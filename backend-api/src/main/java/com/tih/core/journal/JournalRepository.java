package com.tih.core.journal;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.journal.JournalDtos.ChartCommentDto;
import com.tih.core.journal.JournalDtos.JournalEntryDto;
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
public class JournalRepository {

    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() {};

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public JournalRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    public record OpeningQuestionnaireContext(
            String setupThesis,
            String invalidationReason,
            BigDecimal calculatedRr,
            String emotionalState,
            String sessionName,
            boolean checklistPassed) {}

    public Optional<OpeningQuestionnaireContext> findOpeningQuestionnaireContext(UUID positionId) {
        List<OpeningQuestionnaireContext> rows = jdbc.query(
                "SELECT q.setup_thesis, q.invalidation_reason, q.calculated_rr, q.emotional_state, q.session_name, q.checklist_passed "
                        + "FROM fills f "
                        + "JOIN orders o ON o.id = f.order_id "
                        + "JOIN pre_trade_questionnaires q ON q.id = o.questionnaire_id "
                        + "WHERE f.position_id = :positionId "
                        + "ORDER BY f.executed_at ASC LIMIT 1",
                new MapSqlParameterSource().addValue("positionId", positionId),
                (rs, rowNum) -> new OpeningQuestionnaireContext(
                        rs.getString("setup_thesis"),
                        rs.getString("invalidation_reason"),
                        rs.getBigDecimal("calculated_rr"),
                        rs.getString("emotional_state"),
                        rs.getString("session_name"),
                        rs.getBoolean("checklist_passed")));
        return rows.stream().findFirst();
    }

    public void insertDraftJournalEntry(
            UUID id,
            UUID accountId,
            UUID positionId,
            String strategyTag,
            String sessionName,
            String entryRationale,
            String exitRationale,
            int disciplineScore,
            List<String> violations) {
        String violationsJson = "[]";
        try {
            violationsJson = objectMapper.writeValueAsString(violations);
        } catch (Exception ignored) {
            violationsJson = "[]";
        }
        jdbc.update(
                "INSERT INTO journal_entries (id, account_id, position_id, strategy_tag, session_name, "
                        + "entry_rationale, exit_rationale, discipline_score, rule_violations_json) "
                        + "VALUES (:id, :accountId, :positionId, :tag, :session, :entryRat, :exitRat, :score, CAST(:violations AS jsonb)) "
                        + "ON CONFLICT (position_id) DO NOTHING",
                new MapSqlParameterSource()
                        .addValue("id", id)
                        .addValue("accountId", accountId)
                        .addValue("positionId", positionId)
                        .addValue("tag", strategyTag)
                        .addValue("session", sessionName)
                        .addValue("entryRat", entryRationale)
                        .addValue("exitRat", exitRationale)
                        .addValue("score", disciplineScore)
                        .addValue("violations", violationsJson));
    }

    public List<JournalEntryDto> findEntriesByAccount(UUID accountId, int limit) {
        return jdbc.query(
                "SELECT j.*, p.symbol, p.side, p.qty, p.avg_entry_price, p.avg_exit_price, "
                        + "p.realized_pnl, p.fees_total, p.funding_total, p.opened_at, p.closed_at "
                        + "FROM journal_entries j JOIN positions p ON p.id = j.position_id "
                        + "WHERE j.account_id = :accountId ORDER BY p.closed_at DESC NULLS LAST LIMIT :limit",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                (rs, rowNum) -> mapEntry(rs));
    }

    public Optional<JournalEntryDto> findEntryByIdAndUserForUpdate(UUID entryId, UUID userId) {
        List<JournalEntryDto> rows = jdbc.query(
                "SELECT j.*, p.symbol, p.side, p.qty, p.avg_entry_price, p.avg_exit_price, "
                        + "p.realized_pnl, p.fees_total, p.funding_total, p.opened_at, p.closed_at "
                        + "FROM journal_entries j "
                        + "JOIN positions p ON p.id = j.position_id "
                        + "JOIN trading_accounts a ON a.id = j.account_id "
                        + "WHERE j.id = :entryId AND a.user_id = :userId FOR UPDATE OF j",
                new MapSqlParameterSource().addValue("entryId", entryId).addValue("userId", userId),
                (rs, rowNum) -> mapEntry(rs));
        return rows.stream().findFirst();
    }

    public void insertRevision(
            UUID entryId,
            String prevTag,
            String newTag,
            String prevNotes,
            String newNotes) {
        jdbc.update(
                "INSERT INTO journal_revisions (journal_entry_id, previous_strategy_tag, new_strategy_tag, previous_notes, new_notes) "
                        + "VALUES (:entryId, :prevTag, :newTag, :prevNotes, :newNotes)",
                new MapSqlParameterSource()
                        .addValue("entryId", entryId)
                        .addValue("prevTag", prevTag)
                        .addValue("newTag", newTag)
                        .addValue("prevNotes", prevNotes)
                        .addValue("newNotes", newNotes));
    }

    public void updateEntryFields(
            UUID entryId,
            String strategyTag,
            String entryRationale,
            String exitRationale,
            String notes,
            String screenshotPath,
            String screenshotData) {
        jdbc.update(
                "UPDATE journal_entries SET strategy_tag = :tag, entry_rationale = :entryRat, exit_rationale = :exitRat, "
                        + "notes = :notes, screenshot_path = :shotPath, screenshot_data = :shotData, updated_at = NOW() "
                        + "WHERE id = :id",
                new MapSqlParameterSource()
                        .addValue("id", entryId)
                        .addValue("tag", strategyTag)
                        .addValue("entryRat", entryRationale)
                        .addValue("exitRat", exitRationale)
                        .addValue("notes", notes)
                        .addValue("shotPath", screenshotPath)
                        .addValue("shotData", screenshotData));
    }

    public ChartCommentDto insertComment(ChartCommentDto c) {
        jdbc.update(
                "INSERT INTO chart_comments (id, user_id, account_id, symbol, ts_utc, price, position_id, category, body, diagnostic_reply, resolved) "
                        + "VALUES (:id, :userId, :accountId, :symbol, :tsUtc, :price, :positionId, :category, :body, :reply, :resolved)",
                new MapSqlParameterSource()
                        .addValue("id", c.id())
                        .addValue("userId", c.userId())
                        .addValue("accountId", c.accountId())
                        .addValue("symbol", c.symbol())
                        .addValue("tsUtc", c.tsUtc())
                        .addValue("price", c.price())
                        .addValue("positionId", c.positionId())
                        .addValue("category", c.category())
                        .addValue("body", c.body())
                        .addValue("reply", c.diagnosticReply())
                        .addValue("resolved", c.resolved()));
        return findCommentByIdAndUser(c.id(), c.userId()).orElse(c);
    }

    public List<ChartCommentDto> findCommentsByUser(UUID userId, String symbol) {
        StringBuilder sql = new StringBuilder("SELECT * FROM chart_comments WHERE user_id = :userId");
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("userId", userId);
        if (symbol != null && !symbol.isBlank()) {
            sql.append(" AND symbol = :symbol");
            params.addValue("symbol", symbol.trim().toUpperCase());
        }
        sql.append(" ORDER BY created_at DESC LIMIT 200");
        return jdbc.query(sql.toString(), params, (rs, rowNum) -> mapComment(rs));
    }

    public Optional<ChartCommentDto> findCommentByIdAndUser(UUID commentId, UUID userId) {
        List<ChartCommentDto> rows = jdbc.query(
                "SELECT * FROM chart_comments WHERE id = :id AND user_id = :userId",
                new MapSqlParameterSource().addValue("id", commentId).addValue("userId", userId),
                (rs, rowNum) -> mapComment(rs));
        return rows.stream().findFirst();
    }

    public void setCommentResolved(UUID commentId, UUID userId, boolean resolved) {
        jdbc.update(
                "UPDATE chart_comments SET resolved = :resolved WHERE id = :id AND user_id = :userId",
                new MapSqlParameterSource()
                        .addValue("id", commentId)
                        .addValue("userId", userId)
                        .addValue("resolved", resolved));
    }

    public void deleteComment(UUID commentId, UUID userId) {
        jdbc.update(
                "DELETE FROM chart_comments WHERE id = :id AND user_id = :userId",
                new MapSqlParameterSource().addValue("id", commentId).addValue("userId", userId));
    }

    private JournalEntryDto mapEntry(ResultSet rs) throws SQLException {
        BigDecimal realized = rs.getBigDecimal("realized_pnl");
        BigDecimal fees = rs.getBigDecimal("fees_total");
        BigDecimal funding = rs.getBigDecimal("funding_total");
        BigDecimal netPnl = realized.subtract(fees).subtract(funding);

        List<String> violations = List.of();
        String rawJson = rs.getString("rule_violations_json");
        if (rawJson != null && !rawJson.isBlank()) {
            try {
                violations = objectMapper.readValue(rawJson, STRING_LIST_TYPE);
            } catch (Exception ignored) {
                violations = List.of();
            }
        }

        Timestamp closedTs = rs.getTimestamp("closed_at");
        return new JournalEntryDto(
                rs.getObject("id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getObject("position_id", UUID.class),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getBigDecimal("qty"),
                rs.getBigDecimal("avg_entry_price"),
                rs.getBigDecimal("avg_exit_price"),
                realized,
                fees,
                funding,
                netPnl,
                rs.getString("strategy_tag"),
                rs.getString("session_name"),
                rs.getString("entry_rationale"),
                rs.getString("exit_rationale"),
                rs.getInt("discipline_score"),
                violations,
                rs.getString("notes"),
                rs.getString("screenshot_path"),
                rs.getString("screenshot_data"),
                rs.getTimestamp("opened_at").toInstant(),
                closedTs != null ? closedTs.toInstant() : null,
                rs.getTimestamp("updated_at").toInstant());
    }

    private static ChartCommentDto mapComment(ResultSet rs) throws SQLException {
        return new ChartCommentDto(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getObject("account_id", UUID.class),
                rs.getString("symbol"),
                rs.getLong("ts_utc"),
                rs.getBigDecimal("price"),
                rs.getObject("position_id", UUID.class),
                rs.getString("category"),
                rs.getString("body"),
                rs.getString("diagnostic_reply"),
                rs.getBoolean("resolved"),
                rs.getTimestamp("created_at").toInstant());
    }
}
