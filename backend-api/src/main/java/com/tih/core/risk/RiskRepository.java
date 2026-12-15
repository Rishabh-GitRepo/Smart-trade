package com.tih.core.risk;

import com.tih.core.risk.RiskDtos.PreTradeQuestionnaireDto;
import com.tih.core.risk.RiskDtos.RiskProfileDto;
import com.tih.core.risk.RiskDtos.UpdateRiskProfileRequest;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RiskRepository {

    private final NamedParameterJdbcTemplate jdbc;

    public RiskRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public RiskProfileDto findOrCreateProfile(UUID accountId) {
        List<RiskProfileDto> existing = jdbc.query(
                "SELECT * FROM risk_profiles WHERE account_id = :accountId",
                new MapSqlParameterSource().addValue("accountId", accountId),
                (rs, rowNum) -> mapProfile(rs));
        if (!existing.isEmpty()) {
            return existing.get(0);
        }

        UUID id = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO risk_profiles (id, account_id) VALUES (:id, :accountId) ON CONFLICT (account_id) DO NOTHING",
                new MapSqlParameterSource().addValue("id", id).addValue("accountId", accountId));

        return jdbc.query(
                        "SELECT * FROM risk_profiles WHERE account_id = :accountId",
                        new MapSqlParameterSource().addValue("accountId", accountId),
                        (rs, rowNum) -> mapProfile(rs))
                .get(0);
    }

    public RiskProfileDto updateProfile(UUID accountId, UpdateRiskProfileRequest req) {
        findOrCreateProfile(accountId);
        String sessionsCsv = String.join(",", req.allowedSessions());
        jdbc.update(
                "UPDATE risk_profiles SET max_risk_per_trade_pct = :maxRisk, min_risk_reward_ratio = :minRr, "
                        + "max_daily_loss_pct = :maxDailyLoss, max_drawdown_pct = :maxDd, max_exposure_pct = :maxExp, "
                        + "consecutive_loss_cooldown_limit = :lossLimit, cooldown_minutes = :cooldownMin, "
                        + "max_trades_per_day = :maxTrades, allowed_sessions = :sessions, updated_at = NOW() "
                        + "WHERE account_id = :accountId",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("maxRisk", req.maxRiskPerTradePct())
                        .addValue("minRr", req.minRiskRewardRatio())
                        .addValue("maxDailyLoss", req.maxDailyLossPct())
                        .addValue("maxDd", req.maxDrawdownPct())
                        .addValue("maxExp", req.maxExposurePct())
                        .addValue("lossLimit", req.consecutiveLossCooldownLimit())
                        .addValue("cooldownMin", req.cooldownMinutes())
                        .addValue("maxTrades", req.maxTradesPerDay())
                        .addValue("sessions", sessionsCsv));
        return findOrCreateProfile(accountId);
    }

    public RiskProfileDto setKillSwitch(UUID accountId, boolean active) {
        findOrCreateProfile(accountId);
        jdbc.update(
                "UPDATE risk_profiles SET kill_switch_active = :active, updated_at = NOW() WHERE account_id = :accountId",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("active", active));
        return findOrCreateProfile(accountId);
    }

    public PreTradeQuestionnaireDto insertQuestionnaire(PreTradeQuestionnaireDto q) {
        jdbc.update(
                "INSERT INTO pre_trade_questionnaires (id, account_id, symbol, side, setup_thesis, invalidation_reason, "
                        + "planned_entry, planned_sl, planned_tp, calculated_rr, emotional_state, session_name, checklist_passed) "
                        + "VALUES (:id, :accountId, :symbol, :side, :thesis, :invalidation, :entry, :sl, :tp, :rr, :emotion, :session, :passed)",
                new MapSqlParameterSource()
                        .addValue("id", q.id())
                        .addValue("accountId", q.accountId())
                        .addValue("symbol", q.symbol())
                        .addValue("side", q.side())
                        .addValue("thesis", q.setupThesis())
                        .addValue("invalidation", q.invalidationReason())
                        .addValue("entry", q.plannedEntry())
                        .addValue("sl", q.plannedSl())
                        .addValue("tp", q.plannedTp())
                        .addValue("rr", q.calculatedRr())
                        .addValue("emotion", q.emotionalState())
                        .addValue("session", q.sessionName())
                        .addValue("passed", q.checklistPassed()));
        return findQuestionnaireForAccount(q.id(), q.accountId()).orElse(q);
    }

    public Optional<PreTradeQuestionnaireDto> findQuestionnaireForAccount(UUID id, UUID accountId) {
        List<PreTradeQuestionnaireDto> rows = jdbc.query(
                "SELECT * FROM pre_trade_questionnaires WHERE id = :id AND account_id = :accountId",
                new MapSqlParameterSource().addValue("id", id).addValue("accountId", accountId),
                (rs, rowNum) -> mapQuestionnaire(rs));
        return rows.stream().findFirst();
    }

    public List<PreTradeQuestionnaireDto> findRecentQuestionnaires(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT * FROM pre_trade_questionnaires WHERE account_id = :accountId ORDER BY created_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> mapQuestionnaire(rs));
    }

    public void markQuestionnaireConsumed(UUID questionnaireId, UUID orderId) {
        jdbc.update(
                "UPDATE pre_trade_questionnaires SET consumed_by_order_id = :orderId WHERE id = :id",
                new MapSqlParameterSource().addValue("id", questionnaireId).addValue("orderId", orderId));
    }

    public int countExposureOrdersToday(UUID accountId, Instant startOfDayUtc) {
        Integer cnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM orders WHERE account_id = :accountId "
                        + "AND reduce_only = FALSE AND status <> 'REJECTED' AND status <> 'CANCELLED' "
                        + "AND created_at >= :startOfDay",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("startOfDay", Timestamp.from(startOfDayUtc)),
                Integer.class);
        return cnt != null ? cnt : 0;
    }

    public BigDecimal sumDailyNetRealizedPnl(UUID accountId, Instant startOfDayUtc) {
        BigDecimal sum = jdbc.queryForObject(
                "SELECT COALESCE(SUM(realized_pnl - fee - funding_cost), 0) FROM fills "
                        + "WHERE account_id = :accountId AND executed_at >= :startOfDay",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("startOfDay", Timestamp.from(startOfDayUtc)),
                BigDecimal.class);
        return sum != null ? sum : BigDecimal.ZERO;
    }

    public List<BigDecimal> findRecentClosedNetPnls(UUID accountId, int limit) {
        return jdbc.queryForList(
                "SELECT (realized_pnl - fees_total - funding_total) FROM positions "
                        + "WHERE account_id = :accountId AND status = 'CLOSED' ORDER BY closed_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                BigDecimal.class);
    }

    private static RiskProfileDto mapProfile(ResultSet rs) throws SQLException {
        String rawSessions = rs.getString("allowed_sessions");
        List<String> sessions = rawSessions == null || rawSessions.isBlank()
                ? List.of()
                : Arrays.stream(rawSessions.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        return new RiskProfileDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getBigDecimal("max_risk_per_trade_pct"),
                rs.getBigDecimal("min_risk_reward_ratio"),
                rs.getBigDecimal("max_daily_loss_pct"),
                rs.getBigDecimal("max_drawdown_pct"),
                rs.getBigDecimal("max_exposure_pct"),
                rs.getInt("consecutive_loss_cooldown_limit"),
                rs.getInt("cooldown_minutes"),
                rs.getInt("max_trades_per_day"),
                sessions,
                rs.getBoolean("kill_switch_active"),
                rs.getTimestamp("updated_at").toInstant());
    }

    private static PreTradeQuestionnaireDto mapQuestionnaire(ResultSet rs) throws SQLException {
        return new PreTradeQuestionnaireDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getString("setup_thesis"),
                rs.getString("invalidation_reason"),
                rs.getBigDecimal("planned_entry"),
                rs.getBigDecimal("planned_sl"),
                rs.getBigDecimal("planned_tp"),
                rs.getBigDecimal("calculated_rr"),
                rs.getString("emotional_state"),
                rs.getString("session_name"),
                rs.getBoolean("checklist_passed"),
                rs.getObject("consumed_by_order_id", UUID.class),
                rs.getTimestamp("created_at").toInstant());
    }
}
