package com.tih.core.quant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class QuantRepository {

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public QuantRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    public record StrategyCatalogDto(
            UUID id,
            String code,
            String name,
            String version,
            String description,
            JsonNode parametersSchema,
            String codeRef) {}

    public record ExperimentSummaryDto(
            UUID id,
            String strategyCode,
            String strategyName,
            String symbol,
            String timeframe,
            String configHash,
            JsonNode params,
            JsonNode metrics,
            JsonNode walkForward,
            JsonNode purgedCv,
            JsonNode monteCarlo,
            JsonNode sensitivity,
            double pboScore,
            boolean isOosValidated,
            String createdAt) {}

    public List<StrategyCatalogDto> findAllStrategies() {
        return jdbc.query(
                "SELECT id, code, name, version, description, parameters_schema_json, code_ref FROM strategies ORDER BY code",
                (rs, rowNum) -> new StrategyCatalogDto(
                        rs.getObject("id", UUID.class),
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getString("version"),
                        rs.getString("description"),
                        parseJson(rs.getString("parameters_schema_json")),
                        rs.getString("code_ref")));
    }

    public List<ExperimentSummaryDto> findExperimentsForUser(UUID userId, int limit) {
        return jdbc.query(
                "SELECT e.id, s.code, s.name, e.symbol, e.timeframe, e.config_hash, "
                        + "e.params_json, e.metrics_json, e.walk_forward_json, e.purged_cv_json, "
                        + "e.monte_carlo_json, e.sensitivity_json, e.pbo_score, e.is_oos_validated, e.created_at "
                        + "FROM backtest_experiments e JOIN strategies s ON s.id = e.strategy_id "
                        + "WHERE e.user_id = :userId OR e.user_id IS NULL "
                        + "ORDER BY e.created_at DESC LIMIT :limit",
                new MapSqlParameterSource().addValue("userId", userId).addValue("limit", limit),
                (rs, rowNum) -> mapExperiment(rs));
    }

    private ExperimentSummaryDto mapExperiment(ResultSet rs) throws SQLException {
        return new ExperimentSummaryDto(
                rs.getObject("id", UUID.class),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("symbol"),
                rs.getString("timeframe"),
                rs.getString("config_hash"),
                parseJson(rs.getString("params_json")),
                parseJson(rs.getString("metrics_json")),
                parseJson(rs.getString("walk_forward_json")),
                parseJson(rs.getString("purged_cv_json")),
                parseJson(rs.getString("monte_carlo_json")),
                parseJson(rs.getString("sensitivity_json")),
                rs.getBigDecimal("pbo_score").doubleValue(),
                rs.getBoolean("is_oos_validated"),
                rs.getTimestamp("created_at").toInstant().toString());
    }

    private JsonNode parseJson(String raw) {
        try {
            return raw != null ? objectMapper.readTree(raw) : objectMapper.createObjectNode();
        } catch (Exception ex) {
            return objectMapper.createObjectNode();
        }
    }
}
