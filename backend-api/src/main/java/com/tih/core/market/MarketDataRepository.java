package com.tih.core.market;

import com.tih.core.market.MarketDtos.CandleDto;
import com.tih.core.market.MarketDtos.DataGapDto;
import com.tih.core.market.MarketDtos.FundingRateDto;
import com.tih.core.market.MarketDtos.SymbolDto;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collections;
import java.util.List;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MarketDataRepository {

    private final NamedParameterJdbcTemplate jdbc;

    public MarketDataRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<SymbolDto> findSymbols(String exchange, boolean activeOnly) {
        StringBuilder sql = new StringBuilder(
                "SELECT id, exchange, symbol, base_asset, quote_asset, tick_size, step_size, contract_size, pip_size, active "
                        + "FROM symbols WHERE 1=1");
        MapSqlParameterSource params = new MapSqlParameterSource();
        if (exchange != null && !exchange.isBlank()) {
            sql.append(" AND exchange = :exchange");
            params.addValue("exchange", exchange.trim().toLowerCase());
        }
        if (activeOnly) {
            sql.append(" AND active = TRUE");
        }
        sql.append(" ORDER BY exchange, symbol");

        return jdbc.query(sql.toString(), params, (rs, rowNum) -> new SymbolDto(
                rs.getLong("id"),
                rs.getString("exchange"),
                rs.getString("symbol"),
                rs.getString("base_asset"),
                rs.getString("quote_asset"),
                rs.getBigDecimal("tick_size"),
                rs.getBigDecimal("step_size"),
                rs.getBigDecimal("contract_size"),
                rs.getBigDecimal("pip_size"),
                rs.getBoolean("active")));
    }

    public List<CandleDto> findCandles(
            String exchange,
            String symbol,
            String timeframe,
            Instant fromUtc,
            Instant toUtc,
            int limit) {
        StringBuilder sql = new StringBuilder(
                "SELECT ts_utc, open, high, low, close, volume, quote_volume, is_closed "
                        + "FROM market_candles "
                        + "WHERE exchange = :exchange AND symbol = :symbol AND timeframe = :timeframe");
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("exchange", exchange)
                .addValue("symbol", symbol)
                .addValue("timeframe", timeframe)
                .addValue("limit", limit);

        if (fromUtc != null) {
            sql.append(" AND ts_utc >= :fromUtc");
            params.addValue("fromUtc", Timestamp.from(fromUtc));
        }
        if (toUtc != null) {
            sql.append(" AND ts_utc <= :toUtc");
            params.addValue("toUtc", Timestamp.from(toUtc));
        }

        // Fetch most recent window up to limit, then reverse into ascending chronological order for charts.
        sql.append(" ORDER BY ts_utc DESC LIMIT :limit");

        List<CandleDto> desc = jdbc.query(sql.toString(), params, (rs, rowNum) -> new CandleDto(
                rs.getTimestamp("ts_utc").toInstant().getEpochSecond(),
                rs.getBigDecimal("open"),
                rs.getBigDecimal("high"),
                rs.getBigDecimal("low"),
                rs.getBigDecimal("close"),
                rs.getBigDecimal("volume"),
                rs.getBigDecimal("quote_volume"),
                rs.getBoolean("is_closed")));
        Collections.reverse(desc);
        return desc;
    }

    public List<FundingRateDto> findFundingRates(String exchange, String symbol, int limit) {
        String sql = "SELECT funding_time_utc, funding_rate, mark_price "
                + "FROM funding_rates "
                + "WHERE exchange = :exchange AND symbol = :symbol "
                + "ORDER BY funding_time_utc DESC LIMIT :limit";
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("exchange", exchange)
                .addValue("symbol", symbol)
                .addValue("limit", limit);

        return jdbc.query(sql, params, (rs, rowNum) -> new FundingRateDto(
                rs.getTimestamp("funding_time_utc").toInstant(),
                rs.getBigDecimal("funding_rate"),
                rs.getBigDecimal("mark_price")));
    }

    public List<DataGapDto> findDataGaps(String exchange, String symbol, int limit) {
        String sql = "SELECT id, exchange, symbol, timeframe, gap_start_utc, gap_end_utc, missing_bars, status, detected_at, resolved_at "
                + "FROM data_gap_logs "
                + "WHERE exchange = :exchange AND symbol = :symbol "
                + "ORDER BY detected_at DESC LIMIT :limit";
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("exchange", exchange)
                .addValue("symbol", symbol)
                .addValue("limit", limit);

        return jdbc.query(sql, params, (rs, rowNum) -> {
            Timestamp resolved = rs.getTimestamp("resolved_at");
            return new DataGapDto(
                    rs.getLong("id"),
                    rs.getString("exchange"),
                    rs.getString("symbol"),
                    rs.getString("timeframe"),
                    rs.getTimestamp("gap_start_utc").toInstant(),
                    rs.getTimestamp("gap_end_utc").toInstant(),
                    rs.getInt("missing_bars"),
                    rs.getString("status"),
                    rs.getTimestamp("detected_at").toInstant(),
                    resolved != null ? resolved.toInstant() : null);
        });
    }
}
