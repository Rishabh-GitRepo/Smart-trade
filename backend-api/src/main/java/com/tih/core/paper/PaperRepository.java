package com.tih.core.paper;

import com.tih.core.paper.PaperDtos.AccountDto;
import com.tih.core.paper.PaperDtos.EquitySnapshotDto;
import com.tih.core.paper.PaperDtos.FillDto;
import com.tih.core.paper.PaperDtos.OrderDto;
import com.tih.core.paper.PaperDtos.PositionDto;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class PaperRepository {

    private final NamedParameterJdbcTemplate jdbc;

    public PaperRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean symbolExists(String exchange, String symbol) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM symbols WHERE exchange = :exchange AND symbol = :symbol AND active = TRUE",
                new MapSqlParameterSource().addValue("exchange", exchange).addValue("symbol", symbol),
                Integer.class);
        return cnt != null && cnt > 0;
    }

    public Optional<BigDecimal> findLatestCandleClose(String exchange, String symbol) {
        List<BigDecimal> rows = jdbc.query(
                "SELECT close FROM market_candles WHERE exchange = :exchange AND symbol = :symbol ORDER BY ts_utc DESC LIMIT 1",
                new MapSqlParameterSource().addValue("exchange", exchange).addValue("symbol", symbol),
                (rs, rowNum) -> rs.getBigDecimal("close"));
        return rows.stream().findFirst();
    }

    public List<AccountDto> findAccountsByUserId(UUID userId) {
        return jdbc.query(
                "SELECT * FROM trading_accounts WHERE user_id = :userId ORDER BY created_at ASC",
                new MapSqlParameterSource().addValue("userId", userId),
                (rs, rowNum) -> mapAccount(rs));
    }

    public Optional<AccountDto> findAccountByIdAndUserForUpdate(UUID accountId, UUID userId) {
        List<AccountDto> rows = jdbc.query(
                "SELECT * FROM trading_accounts WHERE id = :id AND user_id = :userId FOR UPDATE",
                new MapSqlParameterSource().addValue("id", accountId).addValue("userId", userId),
                (rs, rowNum) -> mapAccount(rs));
        return rows.stream().findFirst();
    }

    public Optional<AccountDto> findAccountByIdForUpdate(UUID accountId) {
        List<AccountDto> rows = jdbc.query(
                "SELECT * FROM trading_accounts WHERE id = :id FOR UPDATE",
                new MapSqlParameterSource().addValue("id", accountId),
                (rs, rowNum) -> mapAccount(rs));
        return rows.stream().findFirst();
    }

    public List<UUID> findPaperAccountIdsActiveForSymbol(String symbol) {
        return jdbc.queryForList(
                "SELECT DISTINCT id FROM trading_accounts WHERE account_mode = 'PAPER' AND is_read_only = FALSE "
                        + "AND (id IN (SELECT account_id FROM positions WHERE symbol = :symbol AND status = 'OPEN') "
                        + "OR id IN (SELECT account_id FROM orders WHERE symbol = :symbol AND status = 'PENDING'))",
                new MapSqlParameterSource().addValue("symbol", symbol),
                UUID.class);
    }

    public AccountDto insertAccount(AccountDto account) {
        jdbc.update(
                "INSERT INTO trading_accounts (id, user_id, name, account_mode, broker, currency, initial_balance, "
                        + "balance, equity, peak_equity, leverage, taker_fee_bps, maker_fee_bps, slippage_bps, is_read_only) "
                        + "VALUES (:id, :userId, :name, :mode, :broker, :currency, :initialBalance, "
                        + ":balance, :equity, :peakEquity, :leverage, :takerFeeBps, :makerFeeBps, :slippageBps, :readOnly)",
                new MapSqlParameterSource()
                        .addValue("id", account.id())
                        .addValue("userId", account.userId())
                        .addValue("name", account.name())
                        .addValue("mode", account.accountMode())
                        .addValue("broker", account.broker())
                        .addValue("currency", account.currency())
                        .addValue("initialBalance", account.initialBalance())
                        .addValue("balance", account.balance())
                        .addValue("equity", account.equity())
                        .addValue("peakEquity", account.peakEquity())
                        .addValue("leverage", account.leverage())
                        .addValue("takerFeeBps", account.takerFeeBps())
                        .addValue("makerFeeBps", account.makerFeeBps())
                        .addValue("slippageBps", account.slippageBps())
                        .addValue("readOnly", account.readOnly()));
        return findAccountByIdForUpdate(account.id()).orElse(account);
    }

    public void updateAccountBalances(UUID accountId, BigDecimal balance, BigDecimal equity, BigDecimal peakEquity) {
        jdbc.update(
                "UPDATE trading_accounts SET balance = :balance, equity = :equity, peak_equity = :peakEquity, updated_at = NOW() "
                        + "WHERE id = :id",
                new MapSqlParameterSource()
                        .addValue("id", accountId)
                        .addValue("balance", balance)
                        .addValue("equity", equity)
                        .addValue("peakEquity", peakEquity));
    }

    public Optional<OrderDto> findOrderByIdempotencyKey(String scopedKey) {
        List<OrderDto> rows = jdbc.query(
                "SELECT * FROM orders WHERE idempotency_key = :key",
                new MapSqlParameterSource().addValue("key", scopedKey),
                (rs, rowNum) -> mapOrder(rs));
        return rows.stream().findFirst();
    }

    public Optional<OrderDto> findOrderByIdForUserForUpdate(UUID orderId, UUID userId) {
        List<OrderDto> rows = jdbc.query(
                "SELECT o.* FROM orders o JOIN trading_accounts a ON a.id = o.account_id "
                        + "WHERE o.id = :orderId AND a.user_id = :userId FOR UPDATE OF o",
                new MapSqlParameterSource().addValue("orderId", orderId).addValue("userId", userId),
                (rs, rowNum) -> mapOrder(rs));
        return rows.stream().findFirst();
    }

    public OrderDto insertOrder(OrderDto order) {
        jdbc.update(
                "INSERT INTO orders (id, account_id, questionnaire_id, idempotency_key, symbol, order_type, side, qty_requested, qty_filled, "
                        + "price_requested, trigger_price, stop_loss, take_profit, reduce_only, status, reject_reason) "
                        + "VALUES (:id, :accountId, :questionnaireId, :idempotencyKey, :symbol, :orderType, :side, :qtyRequested, :qtyFilled, "
                        + ":priceRequested, :triggerPrice, :stopLoss, :takeProfit, :reduceOnly, :status, :rejectReason)",
                new MapSqlParameterSource()
                        .addValue("id", order.id())
                        .addValue("accountId", order.accountId())
                        .addValue("questionnaireId", order.questionnaireId())
                        .addValue("idempotencyKey", order.idempotencyKey())
                        .addValue("symbol", order.symbol())
                        .addValue("orderType", order.orderType())
                        .addValue("side", order.side())
                        .addValue("qtyRequested", order.qtyRequested())
                        .addValue("qtyFilled", order.qtyFilled())
                        .addValue("priceRequested", order.priceRequested())
                        .addValue("triggerPrice", order.triggerPrice())
                        .addValue("stopLoss", order.stopLoss())
                        .addValue("takeProfit", order.takeProfit())
                        .addValue("reduceOnly", order.reduceOnly())
                        .addValue("status", order.status())
                        .addValue("rejectReason", order.rejectReason()));
        return order;
    }

    public void updateOrderStatus(UUID orderId, BigDecimal qtyFilled, String status, String rejectReason) {
        jdbc.update(
                "UPDATE orders SET qty_filled = :qtyFilled, status = :status, reject_reason = :rejectReason, updated_at = NOW() "
                        + "WHERE id = :id",
                new MapSqlParameterSource()
                        .addValue("id", orderId)
                        .addValue("qtyFilled", qtyFilled)
                        .addValue("status", status)
                        .addValue("rejectReason", rejectReason));
    }

    public List<OrderDto> findPendingOrdersForSymbolForUpdate(UUID accountId, String symbol) {
        return jdbc.query(
                "SELECT * FROM orders WHERE account_id = :accountId AND symbol = :symbol AND status = 'PENDING' ORDER BY created_at ASC FOR UPDATE",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("symbol", symbol),
                (rs, rowNum) -> mapOrder(rs));
    }

    public List<OrderDto> findOrdersByAccount(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM orders WHERE account_id = :accountId ORDER BY created_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> mapOrder(rs));
    }

    public Optional<PositionDto> findOpenPositionForUpdate(UUID accountId, String symbol) {
        List<PositionDto> rows = jdbc.query(
                "SELECT * FROM positions WHERE account_id = :accountId AND symbol = :symbol AND status = 'OPEN' FOR UPDATE",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("symbol", symbol),
                (rs, rowNum) -> mapPosition(rs));
        return rows.stream().findFirst();
    }

    public Optional<PositionDto> findOpenPositionByIdAndUserForUpdate(UUID positionId, UUID userId) {
        List<PositionDto> rows = jdbc.query(
                "SELECT p.* FROM positions p JOIN trading_accounts a ON a.id = p.account_id "
                        + "WHERE p.id = :positionId AND a.user_id = :userId FOR UPDATE OF p",
                new MapSqlParameterSource().addValue("positionId", positionId).addValue("userId", userId),
                (rs, rowNum) -> mapPosition(rs));
        return rows.stream().findFirst();
    }

    public List<PositionDto> findOpenPositionsForAccount(UUID accountId) {
        return jdbc.query(
                "SELECT * FROM positions WHERE account_id = :accountId AND status = 'OPEN' ORDER BY opened_at DESC",
                new MapSqlParameterSource().addValue("accountId", accountId),
                (rs, rowNum) -> mapPosition(rs));
    }

    public List<PositionDto> findClosedPositionsForAccount(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM positions WHERE account_id = :accountId AND status = 'CLOSED' ORDER BY closed_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> mapPosition(rs));
    }

    public void insertPosition(PositionDto p) {
        jdbc.update(
                "INSERT INTO positions (id, account_id, symbol, side, status, qty, avg_entry_price, avg_exit_price, "
                        + "sl, tp, realized_pnl, unrealized_pnl, fees_total, funding_total, opened_at, closed_at) "
                        + "VALUES (:id, :accountId, :symbol, :side, :status, :qty, :avgEntryPrice, :avgExitPrice, "
                        + ":sl, :tp, :realizedPnl, :unrealizedPnl, :feesTotal, :fundingTotal, :openedAt, :closedAt)",
                new MapSqlParameterSource()
                        .addValue("id", p.id())
                        .addValue("accountId", p.accountId())
                        .addValue("symbol", p.symbol())
                        .addValue("side", p.side())
                        .addValue("status", p.status())
                        .addValue("qty", p.qty())
                        .addValue("avgEntryPrice", p.avgEntryPrice())
                        .addValue("avgExitPrice", p.avgExitPrice())
                        .addValue("sl", p.sl())
                        .addValue("tp", p.tp())
                        .addValue("realizedPnl", p.realizedPnl())
                        .addValue("unrealizedPnl", p.unrealizedPnl())
                        .addValue("feesTotal", p.feesTotal())
                        .addValue("fundingTotal", p.fundingTotal())
                        .addValue("openedAt", Timestamp.from(p.openedAt()))
                        .addValue("closedAt", p.closedAt() != null ? Timestamp.from(p.closedAt()) : null));
    }

    public void updatePosition(PositionDto p) {
        jdbc.update(
                "UPDATE positions SET status = :status, qty = :qty, avg_entry_price = :avgEntryPrice, "
                        + "avg_exit_price = :avgExitPrice, sl = :sl, tp = :tp, realized_pnl = :realizedPnl, "
                        + "unrealized_pnl = :unrealizedPnl, fees_total = :feesTotal, funding_total = :fundingTotal, "
                        + "closed_at = :closedAt WHERE id = :id",
                new MapSqlParameterSource()
                        .addValue("id", p.id())
                        .addValue("status", p.status())
                        .addValue("qty", p.qty())
                        .addValue("avgEntryPrice", p.avgEntryPrice())
                        .addValue("avgExitPrice", p.avgExitPrice())
                        .addValue("sl", p.sl())
                        .addValue("tp", p.tp())
                        .addValue("realizedPnl", p.realizedPnl())
                        .addValue("unrealizedPnl", p.unrealizedPnl())
                        .addValue("feesTotal", p.feesTotal())
                        .addValue("fundingTotal", p.fundingTotal())
                        .addValue("closedAt", p.closedAt() != null ? Timestamp.from(p.closedAt()) : null));
    }

    public void insertFill(FillDto f) {
        jdbc.update(
                "INSERT INTO fills (id, account_id, order_id, position_id, symbol, side, qty, price, fee, funding_cost, slippage, realized_pnl, executed_at) "
                        + "VALUES (:id, :accountId, :orderId, :positionId, :symbol, :side, :qty, :price, :fee, :fundingCost, :slippage, :realizedPnl, :executedAt)",
                new MapSqlParameterSource()
                        .addValue("id", f.id())
                        .addValue("accountId", f.accountId())
                        .addValue("orderId", f.orderId())
                        .addValue("positionId", f.positionId())
                        .addValue("symbol", f.symbol())
                        .addValue("side", f.side())
                        .addValue("qty", f.qty())
                        .addValue("price", f.price())
                        .addValue("fee", f.fee())
                        .addValue("fundingCost", f.fundingCost())
                        .addValue("slippage", f.slippage())
                        .addValue("realizedPnl", f.realizedPnl())
                        .addValue("executedAt", Timestamp.from(f.executedAt())));
    }

    public List<FillDto> findFillsByOrderId(UUID orderId) {
        return jdbc.query(
                "SELECT * FROM fills WHERE order_id = :orderId ORDER BY executed_at ASC",
                new MapSqlParameterSource().addValue("orderId", orderId),
                (rs, rowNum) -> mapFill(rs));
    }

    public List<FillDto> findRecentFillsByAccount(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM fills WHERE account_id = :accountId ORDER BY executed_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> mapFill(rs));
    }

    public void insertAccountSnapshot(UUID accountId, Instant tsUtc, BigDecimal balance, BigDecimal equity, BigDecimal drawdownPct, BigDecimal marginUsed) {
        jdbc.update(
                "INSERT INTO account_snapshots (account_id, ts_utc, balance, equity, drawdown_pct, margin_used) "
                        + "VALUES (:accountId, :tsUtc, :balance, :equity, :drawdownPct, :marginUsed) "
                        + "ON CONFLICT (account_id, ts_utc) DO UPDATE SET balance = EXCLUDED.balance, "
                        + "equity = EXCLUDED.equity, drawdown_pct = EXCLUDED.drawdown_pct, margin_used = EXCLUDED.margin_used",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("tsUtc", Timestamp.from(tsUtc))
                        .addValue("balance", balance)
                        .addValue("equity", equity)
                        .addValue("drawdownPct", drawdownPct)
                        .addValue("marginUsed", marginUsed));
    }

    public List<EquitySnapshotDto> findAccountSnapshots(UUID accountId, int limit) {
        List<EquitySnapshotDto> desc = jdbc.query(
                "SELECT ts_utc, balance, equity, drawdown_pct, margin_used FROM account_snapshots "
                        + "WHERE account_id = :accountId ORDER BY ts_utc DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> new EquitySnapshotDto(
                        rs.getTimestamp("ts_utc").toInstant(),
                        rs.getBigDecimal("balance"),
                        rs.getBigDecimal("equity"),
                        rs.getBigDecimal("drawdown_pct"),
                        rs.getBigDecimal("margin_used")));
        java.util.Collections.reverse(desc);
        return desc;
    }

    private static AccountDto mapAccount(ResultSet rs) throws SQLException {
        return new AccountDto(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getString("name"),
                rs.getString("account_mode"),
                rs.getString("broker"),
                rs.getString("currency"),
                rs.getBigDecimal("initial_balance"),
                rs.getBigDecimal("balance"),
                rs.getBigDecimal("equity"),
                rs.getBigDecimal("peak_equity"),
                rs.getInt("leverage"),
                rs.getBigDecimal("taker_fee_bps"),
                rs.getBigDecimal("maker_fee_bps"),
                rs.getBigDecimal("slippage_bps"),
                rs.getBoolean("is_read_only"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant());
    }

    private static OrderDto mapOrder(ResultSet rs) throws SQLException {
        return new OrderDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getObject("questionnaire_id", UUID.class),
                rs.getString("idempotency_key"),
                rs.getString("symbol"),
                rs.getString("order_type"),
                rs.getString("side"),
                rs.getBigDecimal("qty_requested"),
                rs.getBigDecimal("qty_filled"),
                rs.getBigDecimal("price_requested"),
                rs.getBigDecimal("trigger_price"),
                rs.getBigDecimal("stop_loss"),
                rs.getBigDecimal("take_profit"),
                rs.getBoolean("reduce_only"),
                rs.getString("status"),
                rs.getString("reject_reason"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant());
    }

    private static PositionDto mapPosition(ResultSet rs) throws SQLException {
        Timestamp closed = rs.getTimestamp("closed_at");
        return new PositionDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getString("status"),
                rs.getBigDecimal("qty"),
                rs.getBigDecimal("avg_entry_price"),
                rs.getBigDecimal("avg_exit_price"),
                rs.getBigDecimal("sl"),
                rs.getBigDecimal("tp"),
                rs.getBigDecimal("realized_pnl"),
                rs.getBigDecimal("unrealized_pnl"),
                rs.getBigDecimal("fees_total"),
                rs.getBigDecimal("funding_total"),
                rs.getTimestamp("opened_at").toInstant(),
                closed != null ? closed.toInstant() : null);
    }

    private static FillDto mapFill(ResultSet rs) throws SQLException {
        return new FillDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getObject("order_id", UUID.class),
                rs.getObject("position_id", UUID.class),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getBigDecimal("qty"),
                rs.getBigDecimal("price"),
                rs.getBigDecimal("fee"),
                rs.getBigDecimal("funding_cost"),
                rs.getBigDecimal("slippage"),
                rs.getBigDecimal("realized_pnl"),
                rs.getTimestamp("executed_at").toInstant());
    }
}
