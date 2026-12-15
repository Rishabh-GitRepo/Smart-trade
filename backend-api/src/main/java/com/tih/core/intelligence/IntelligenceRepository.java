package com.tih.core.intelligence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class IntelligenceRepository {

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public IntelligenceRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    public record MarketRegimeSnapshotDto(
            UUID id,
            String symbol,
            String timeframe,
            String tsUtc,
            String regimeLabel,
            String volatilityState,
            String trendState,
            String structureBias,
            String recommendedStrategy,
            double calibratedWinProb,
            double confidenceLow,
            double confidenceHigh,
            double brierScore,
            int oosSampleCount,
            boolean insufficientEvidence,
            String evidenceSummary,
            JsonNode details,
            String createdAt) {}

    public List<MarketRegimeSnapshotDto> findRecentRegimes(String symbol, String timeframe, int limit) {
        StringBuilder sql = new StringBuilder("SELECT * FROM market_regimes WHERE 1=1");
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("limit", limit);
        if (symbol != null && !symbol.isBlank()) {
            sql.append(" AND symbol = :symbol");
            params.addValue("symbol", symbol.trim().toUpperCase());
        }
        if (timeframe != null && !timeframe.isBlank()) {
            sql.append(" AND timeframe = :timeframe");
            params.addValue("timeframe", timeframe.trim());
        }
        sql.append(" ORDER BY created_at DESC LIMIT :limit");

        return jdbc.query(sql.toString(), params, (rs, rowNum) -> {
            JsonNode details = objectMapper.createObjectNode();
            try {
                String raw = rs.getString("details_json");
                if (raw != null && !raw.isBlank()) {
                    details = objectMapper.readTree(raw);
                }
            } catch (Exception ignored) {
                // Keep empty JSON object fallback.
            }
            return new MarketRegimeSnapshotDto(
                    rs.getObject("id", UUID.class),
                    rs.getString("symbol"),
                    rs.getString("timeframe"),
                    rs.getTimestamp("ts_utc").toInstant().toString(),
                    rs.getString("regime_label"),
                    rs.getString("volatility_state"),
                    rs.getString("trend_state"),
                    rs.getString("structure_bias"),
                    rs.getString("recommended_strategy"),
                    rs.getBigDecimal("calibrated_win_prob").doubleValue(),
                    rs.getBigDecimal("confidence_low").doubleValue(),
                    rs.getBigDecimal("confidence_high").doubleValue(),
                    rs.getBigDecimal("brier_score").doubleValue(),
                    rs.getInt("oos_sample_count"),
                    rs.getBoolean("insufficient_evidence"),
                    rs.getString("evidence_summary"),
                    details,
                    rs.getTimestamp("created_at").toInstant().toString());
        });
    }
}
