package com.tih.core;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.domain.UserRepository;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class IntelligenceIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private UserRepository userRepository;

    @Test
    void intelligenceHistoryRequiresAuthAndReadsRegimeSnapshots() throws Exception {
        mockMvc.perform(get("/api/intelligence/history")).andExpect(status().isUnauthorized());

        String email = "intel-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "IntelPass123!",
                                "displayName", "Intel Analyst"))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString()).get("accessToken").asText();

        UUID id = UUID.randomUUID();
        try {
            jdbcTemplate.update(
                    "INSERT INTO market_regimes (id, symbol, timeframe, ts_utc, regime_label, volatility_state, trend_state, "
                            + "structure_bias, recommended_strategy, calibrated_win_prob, confidence_low, confidence_high, "
                            + "brier_score, oos_sample_count, insufficient_evidence, evidence_summary, details_json) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}'::jsonb)",
                    id, "BTCUSDT", "15m", Timestamp.from(Instant.now()), "BULLISH_NORMAL_VOL", "NORMAL", "BULLISH",
                    "HIGHER_HIGHS", "EMA_CROSS", new BigDecimal("0.6250"), new BigDecimal("0.4500"),
                    new BigDecimal("0.7800"), new BigDecimal("0.2100"), 24, false,
                    "Validated OOS sample");

            mockMvc.perform(get("/api/intelligence/history")
                            .param("symbol", "BTCUSDT")
                            .param("timeframe", "15m")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[0].id").value(id.toString()))
                    .andExpect(jsonPath("$[0].regimeLabel").value("BULLISH_NORMAL_VOL"))
                    .andExpect(jsonPath("$[0].recommendedStrategy").value("EMA_CROSS"));
        } finally {
            jdbcTemplate.update("DELETE FROM market_regimes WHERE id = ?", id);
            userRepository.findByEmailIgnoreCase(email).ifPresent(userRepository::delete);
        }
    }
}
