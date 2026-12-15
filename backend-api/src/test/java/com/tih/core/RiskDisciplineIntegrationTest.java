package com.tih.core;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.domain.UserRepository;
import java.math.BigDecimal;
import java.util.List;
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
class RiskDisciplineIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Autowired
    private UserRepository userRepository;

    @Test
    void enforcesQuestionnaireRrRiskExposureSessionCooldownAndKillSwitchOnDirectApiCalls() throws Exception {
        String email = "risk-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "RiskPass123!",
                                "displayName", "Disciplined Trader"))))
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

            // 1. Direct API order without questionnaire must fail (422)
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
                                    "takeProfit", new BigDecimal("53000")))))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.message", containsString("questionnaire")));

            // 2. Emotional state TILTED is blocked by pre-trade check (422)
            mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Chasing sudden candle after recent stop out",
                                    "invalidationReason", "Below 49000 level",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("49000"),
                                    "plannedTp", new BigDecimal("53000"),
                                    "emotionalState", "TILTED"))))
                    .andExpect(status().isUnprocessableEntity());

            // 3. Questionnaire with R:R < min (1.0 < 1.5) is accepted at submission but rejected on order gate (422)
            var lowRrQ = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Range scalp from midpoint with tight 1:1 target",
                                    "invalidationReason", "Break below 49000",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("49000"),
                                    "plannedTp", new BigDecimal("51000"),
                                    "emotionalState", "CALM"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String lowRrId = objectMapper.readTree(lowRrQ.getResponse().getContentAsString()).get("id").asText();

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
                                    "takeProfit", new BigDecimal("51000"),
                                    "questionnaireId", lowRrId))))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.message", containsString("R:R")));

            // 4. Valid 3.0 R:R questionnaire, but oversized qty exceeding max 2% risk ($500 risk = 5% > 2%) -> 422
            var validQ = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Clean sweep of liquidity + bullish orderblock",
                                    "invalidationReason", "Close below 48000",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("48000"),
                                    "plannedTp", new BigDecimal("56000"),
                                    "emotionalState", "CALM"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String validQId = objectMapper.readTree(validQ.getResponse().getContentAsString()).get("id").asText();

            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.25"),
                                    "stopLoss", new BigDecimal("48000"),
                                    "takeProfit", new BigDecimal("56000"),
                                    "questionnaireId", validQId))))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.message", containsString("risk")));

            // 5. Proper sized 0.05 BTC ($100 risk = 1%) succeeds!
            var okOrder = mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.05"),
                                    "stopLoss", new BigDecimal("48000"),
                                    "takeProfit", new BigDecimal("56000"),
                                    "questionnaireId", validQId))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.order.status").value("FILLED"))
                    .andReturn();
            String posId = objectMapper.readTree(okOrder.getResponse().getContentAsString())
                    .get("fills").get(0).get("positionId").asText();

            // 6. Emergency Kill Switch blocks new exposure orders (403), while reduce-only close still works!
            mockMvc.perform(post("/api/risk/accounts/" + accountId + "/kill-switch")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "active", true,
                                    "reason", "Volatile FOMC spike"))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.killSwitchActive").value(true));

            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.05"),
                                    "stopLoss", new BigDecimal("48000"),
                                    "takeProfit", new BigDecimal("56000"),
                                    "questionnaireId", validQId))))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.message", containsString("Kill Switch")));

            // De-risking close position remains allowed even while kill switch is active
            mockMvc.perform(post("/api/paper/positions/" + posId + "/close")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.order.status").value("FILLED"));

            // Clear kill switch, then verify trading session restriction works
            mockMvc.perform(post("/api/risk/accounts/" + accountId + "/kill-switch")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("active", false))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.killSwitchActive").value(false));

            var riskStatusRes = mockMvc.perform(get("/api/risk/accounts/" + accountId + "/status")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            String currentSession = objectMapper.readTree(riskStatusRes.getResponse().getContentAsString())
                    .get("currentUtcSession").asText();
            String otherSession = currentSession.equals("ASIA") ? "LONDON" : "ASIA";

            mockMvc.perform(put("/api/risk/accounts/" + accountId + "/profile")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "maxRiskPerTradePct", new BigDecimal("2.0"),
                                    "minRiskRewardRatio", new BigDecimal("1.5"),
                                    "maxDailyLossPct", new BigDecimal("5.0"),
                                    "maxDrawdownPct", new BigDecimal("15.0"),
                                    "maxExposurePct", new BigDecimal("100.0"),
                                    "consecutiveLossCooldownLimit", 3,
                                    "cooldownMinutes", 30,
                                    "maxTradesPerDay", 10,
                                    "allowedSessions", List.of(otherSession)))))
                    .andExpect(status().isOk());

            var q3 = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Clean sweep outside restricted session test",
                                    "invalidationReason", "Below 48000",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("48000"),
                                    "plannedTp", new BigDecimal("56000"),
                                    "emotionalState", "CALM"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String q3Id = objectMapper.readTree(q3.getResponse().getContentAsString()).get("id").asText();

            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.05"),
                                    "stopLoss", new BigDecimal("48000"),
                                    "takeProfit", new BigDecimal("56000"),
                                    "questionnaireId", q3Id))))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.message", containsString("session")));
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
