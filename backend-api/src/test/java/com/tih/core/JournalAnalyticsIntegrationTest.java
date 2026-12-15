package com.tih.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.domain.UserRepository;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class JournalAnalyticsIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Autowired
    private UserRepository userRepository;

    @Test
    void autoJournalsClosedTradesValidatesScreenshotsAndReconcilesAnalytics() throws Exception {
        String email = "journal-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "JournalPass123!",
                                "displayName", "Journal Trader"))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString()).get("accessToken").asText();

        String tickKey = "tih:tick:binance_perp:BTCUSDT";
        String prevTick = redisTemplate.opsForValue().get(tickKey);
        redisTemplate.opsForValue().set(tickKey, "{\"symbol\":\"BTCUSDT\",\"markPrice\":\"50000.00\"}");

        String accountId = null;
        try {
            var accountsRes = mockMvc.perform(get("/api/paper/accounts")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            accountId = objectMapper.readTree(accountsRes.getResponse().getContentAsString()).get(0).get("id").asText();

            // Trade 1: Winning LONG BTCUSDT (closed at TP 53000)
            var q1 = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Reclaimed prior day low with bullish FVG",
                                    "invalidationReason", "Close below 49000",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("49000"),
                                    "plannedTp", new BigDecimal("53000"),
                                    "emotionalState", "CALM"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String q1Id = objectMapper.readTree(q1.getResponse().getContentAsString()).get("id").asText();

            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.05"),
                                    "stopLoss", new BigDecimal("49000"),
                                    "takeProfit", new BigDecimal("53000"),
                                    "questionnaireId", q1Id))))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/paper/accounts/" + accountId + "/evaluate")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "symbol", "BTCUSDT",
                                    "markPrice", new BigDecimal("53000")))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.closedPositions.length()").value(1));

            // Trade 2: Losing SHORT BTCUSDT (entry 53000, SL hit at 54000)
            redisTemplate.opsForValue().set(tickKey, "{\"symbol\":\"BTCUSDT\",\"markPrice\":\"53000.00\"}");
            var q2 = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "SELL",
                                    "setupThesis", "Bearish sweep of 53000 resistance high",
                                    "invalidationReason", "Accept above 54000",
                                    "plannedEntry", new BigDecimal("53000"),
                                    "plannedSl", new BigDecimal("54000"),
                                    "plannedTp", new BigDecimal("50000"),
                                    "emotionalState", "FOCUSED"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String q2Id = objectMapper.readTree(q2.getResponse().getContentAsString()).get("id").asText();

            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "SELL",
                                    "qty", new BigDecimal("0.05"),
                                    "stopLoss", new BigDecimal("54000"),
                                    "takeProfit", new BigDecimal("50000"),
                                    "questionnaireId", q2Id))))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/paper/accounts/" + accountId + "/evaluate")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "symbol", "BTCUSDT",
                                    "markPrice", new BigDecimal("54000")))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.closedPositions.length()").value(2));

            // 3. Auto-drafted journal entries exist for both closed trades
            var entriesRes = mockMvc.perform(get("/api/journal/accounts/" + accountId + "/entries")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(2))
                    .andReturn();
            JsonNode entries = objectMapper.readTree(entriesRes.getResponse().getContentAsString());
            String entryId = entries.get(0).get("id").asText();
            assertThat(entries.get(0).get("disciplineScore").asInt()).isEqualTo(100);

            // Reject unsafe screenshot URI (XSS/HTML)
            mockMvc.perform(patch("/api/journal/entries/" + entryId)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "strategyTag", "FVG_SWEEP",
                                    "screenshotData", "data:text/html,<script>alert(1)</script>"))))
                    .andExpect(status().isBadRequest());

            // Accept safe PNG base64 screenshot & notes edit
            mockMvc.perform(patch("/api/journal/entries/" + entryId)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "strategyTag", "FVG_SWEEP",
                                    "notes", "Executed according to plan; stopped by news wick.",
                                    "screenshotData", "data:image/png;base64,iVBORw0KGgo="))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.strategyTag").value("FVG_SWEEP"))
                    .andExpect(jsonPath("$.notes").value("Executed according to plan; stopped by news wick."));

            // 4. Reconciled portfolio analytics match closed positions & account balance 1:1
            var analyticsRes = mockMvc.perform(get("/api/journal/accounts/" + accountId + "/analytics")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalClosedTrades").value(2))
                    .andExpect(jsonPath("$.wins").value(1))
                    .andExpect(jsonPath("$.losses").value(1))
                    .andExpect(jsonPath("$.winRatePct").value(50.0))
                    .andExpect(jsonPath("$.sessionBreakdown.length()").value(1))
                    .andExpect(jsonPath("$.calendarDays.length()").value(1))
                    .andReturn();

            JsonNode analytics = objectMapper.readTree(analyticsRes.getResponse().getContentAsString());
            BigDecimal initialBal = analytics.get("initialBalance").decimalValue();
            BigDecimal netClosedPnl = analytics.get("netClosedPnl").decimalValue();
            BigDecimal currentBal = analytics.get("currentBalance").decimalValue();
            assertThat(initialBal.add(netClosedPnl)).isEqualByComparingTo(currentBal);
            assertThat(analytics.get("profitFactor").decimalValue()).isGreaterThan(BigDecimal.ONE);
            assertThat(analytics.get("avgDisciplineScore").decimalValue()).isEqualByComparingTo("100.0");

            // 5. Chart comment CRUD in Postgres
            var cmtRes = mockMvc.perform(post("/api/journal/comments")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "tsUtc", 1765728000L,
                                    "price", new BigDecimal("53000"),
                                    "category", "observation",
                                    "body", "Clean NY session TP fill"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String cmtId = objectMapper.readTree(cmtRes.getResponse().getContentAsString()).get("id").asText();

            mockMvc.perform(patch("/api/journal/comments/" + cmtId + "/toggle")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.resolved").value(true));

            mockMvc.perform(delete("/api/journal/comments/" + cmtId)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isNoContent());
        } finally {
            if (accountId != null) {
                redisTemplate.delete("tih:killswitch:" + accountId);
                redisTemplate.delete("tih:cooldown:" + accountId);
            }
            if (prevTick != null) {
                redisTemplate.opsForValue().set(tickKey, prevTick);
            } else {
                redisTemplate.delete(tickKey);
            }
            userRepository.findByEmailIgnoreCase(email).ifPresent(userRepository::delete);
        }
    }
}
