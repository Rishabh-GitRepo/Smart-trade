package com.tih.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
class PaperTradingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Autowired
    private UserRepository userRepository;

    @Test
    void paperAccountLifecycleOrdersIdempotencySlTpAndFundingReconcile() throws Exception {
        mockMvc.perform(get("/api/paper/accounts")).andExpect(status().isUnauthorized());

        String email = "paper-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "PaperPass123!",
                                "displayName", "Paper Trader"))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString()).get("accessToken").asText();

        String tickKey = "tih:tick:binance_perp:BTCUSDT";
        String prevTick = redisTemplate.opsForValue().get(tickKey);
        redisTemplate.opsForValue().set(tickKey, "{\"symbol\":\"BTCUSDT\",\"markPrice\":\"50000.00\"}");

        try {
            // 1. Default account auto-created with 10,000 USDT
            var accountsRes = mockMvc.perform(get("/api/paper/accounts")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].initialBalance").value(10000.0))
                    .andReturn();
            String accountId = objectMapper.readTree(accountsRes.getResponse().getContentAsString())
                    .get(0).get("id").asText();

            // 2. Submit mandatory Pre-Trade Questionnaire before MARKET BUY 0.10 BTCUSDT
            var q1Res = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Reclaimed London low with bullish FVG confirmation",
                                    "invalidationReason", "Break below 48000 swing low",
                                    "plannedEntry", new BigDecimal("50000"),
                                    "plannedSl", new BigDecimal("48000"),
                                    "plannedTp", new BigDecimal("55000"),
                                    "emotionalState", "CALM"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String q1Id = objectMapper.readTree(q1Res.getResponse().getContentAsString()).get("id").asText();

            // MARKET BUY 0.10 BTCUSDT with SL=48000, TP=55000, questionnaireId and Idempotency-Key
            String idempKey = "ord-" + UUID.randomUUID();
            String orderBody = objectMapper.writeValueAsString(Map.of(
                    "accountId", accountId,
                    "symbol", "BTCUSDT",
                    "orderType", "MARKET",
                    "side", "BUY",
                    "qty", new BigDecimal("0.10"),
                    "stopLoss", new BigDecimal("48000"),
                    "takeProfit", new BigDecimal("55000"),
                    "questionnaireId", q1Id));

            var firstPlace = mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .header("Idempotency-Key", idempKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(orderBody))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.idempotentReplay").value(false))
                    .andExpect(jsonPath("$.order.status").value("FILLED"))
                    .andExpect(jsonPath("$.fills.length()").value(1))
                    .andReturn();

            JsonNode firstJson = objectMapper.readTree(firstPlace.getResponse().getContentAsString());
            BigDecimal balanceAfterOpen = firstJson.get("account").get("balance").decimalValue();
            // Fill price = 50000 * 1.0002 = 50010, notional = 5001.0, fee = 2.5005
            assertThat(balanceAfterOpen).isEqualByComparingTo("9997.4995");

            // 3. Re-submit identical request + key -> idempotentReplay=true, no duplicate fill!
            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .header("Idempotency-Key", idempKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(orderBody))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.idempotentReplay").value(true))
                    .andExpect(jsonPath("$.account.balance").value(9997.4995));

            // Different payload with same key -> 409 Conflict
            mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .header("Idempotency-Key", idempKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "MARKET",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.20")))))
                    .andExpect(status().isConflict());

            // 4. Submit Pre-Trade Questionnaire & resting LIMIT BUY at 49000 -> PENDING, then cancel via DELETE
            var q2Res = mockMvc.perform(post("/api/risk/questionnaires")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "side", "BUY",
                                    "setupThesis", "Pullback add at 49000 demand zone above support",
                                    "invalidationReason", "Close below 47500",
                                    "plannedEntry", new BigDecimal("49000"),
                                    "plannedSl", new BigDecimal("47500"),
                                    "plannedTp", new BigDecimal("54000"),
                                    "emotionalState", "FOCUSED"))))
                    .andExpect(status().isCreated())
                    .andReturn();
            String q2Id = objectMapper.readTree(q2Res.getResponse().getContentAsString()).get("id").asText();

            var limitRes = mockMvc.perform(post("/api/paper/orders")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "accountId", accountId,
                                    "symbol", "BTCUSDT",
                                    "orderType", "LIMIT",
                                    "side", "BUY",
                                    "qty", new BigDecimal("0.05"),
                                    "limitPrice", new BigDecimal("49000"),
                                    "stopLoss", new BigDecimal("47500"),
                                    "takeProfit", new BigDecimal("54000"),
                                    "questionnaireId", q2Id))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.order.status").value("PENDING"))
                    .andReturn();
            String pendingOrderId = objectMapper.readTree(limitRes.getResponse().getContentAsString())
                    .get("order").get("id").asText();

            mockMvc.perform(delete("/api/paper/orders/" + pendingOrderId)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("CANCELLED"));

            // 5. Funding settlement: +0.0001 on 0.1 BTC @ 51000 = 0.5100 USDT paid by LONG
            mockMvc.perform(post("/api/paper/accounts/" + accountId + "/funding")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "symbol", "BTCUSDT",
                                    "fundingRate", new BigDecimal("0.0001"),
                                    "markPrice", new BigDecimal("51000")))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.openPositions[0].fundingTotal").value(0.51))
                    .andExpect(jsonPath("$.account.balance").value(9996.9895));

            // 6. Mark price rises to TP=55000 -> auto-closes LONG position!
            var tpSummaryRes = mockMvc.perform(post("/api/paper/accounts/" + accountId + "/evaluate")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "symbol", "BTCUSDT",
                                    "markPrice", new BigDecimal("55000")))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.openPositions.length()").value(0))
                    .andExpect(jsonPath("$.closedPositions.length()").value(1))
                    .andReturn();

            JsonNode summary = objectMapper.readTree(tpSummaryRes.getResponse().getContentAsString());
            BigDecimal finalBalance = summary.get("account").get("balance").decimalValue();
            BigDecimal realizedPnl = summary.get("closedPositions").get(0).get("realizedPnl").decimalValue();
            BigDecimal feesTotal = summary.get("closedPositions").get(0).get("feesTotal").decimalValue();
            BigDecimal fundingTotal = summary.get("closedPositions").get(0).get("fundingTotal").decimalValue();

            // Balance must reconcile exactly: initialBalance + realizedPnl - feesTotal - fundingTotal
            BigDecimal expectedBalance = new BigDecimal("10000.0000")
                    .add(realizedPnl)
                    .subtract(feesTotal)
                    .subtract(fundingTotal);
            assertThat(finalBalance).isEqualByComparingTo(expectedBalance);
        } finally {
            if (prevTick != null) {
                redisTemplate.opsForValue().set(tickKey, prevTick);
            } else {
                redisTemplate.delete(tickKey);
            }
            userRepository.findByEmailIgnoreCase(email).ifPresent(userRepository::delete);
        }
    }
}
