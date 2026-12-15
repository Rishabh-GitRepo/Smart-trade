package com.tih.core;

import static org.hamcrest.Matchers.contains;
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
class MarketDataIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private UserRepository userRepository;

    @Test
    void seededSymbolsCandlesAndFundingEndpointsWorkWithAuthAndValidation() throws Exception {
        // Unauthenticated requests are rejected
        mockMvc.perform(get("/api/market/symbols")).andExpect(status().isUnauthorized());

        String email = "mkt-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "MarketPass123!",
                                "displayName", "Market Tester"))))
                .andExpect(status().isCreated())
                .andReturn();

        String token = objectMapper.readTree(reg.getResponse().getContentAsString())
                .get("accessToken")
                .asText();

        try {
            // Seeded Binance perp symbols are returned
            mockMvc.perform(get("/api/market/symbols")
                            .param("exchange", "binance_perp")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(3))
                    .andExpect(jsonPath("$[0].symbol").value("BTCUSDT"))
                    .andExpect(jsonPath("$[1].symbol").value("ETHUSDT"))
                    .andExpect(jsonPath("$[2].symbol").value("SOLUSDT"));

            // Insert 2 chronological candles and 1 funding rate
            Instant t1 = Instant.parse("2026-01-01T00:00:00Z");
            Instant t2 = Instant.parse("2026-01-01T00:15:00Z");
            jdbcTemplate.update(
                    "INSERT INTO market_candles (exchange, symbol, timeframe, ts_utc, open, high, low, close, volume, quote_volume, is_closed) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                    "binance_perp", "BTCUSDT", "15m", Timestamp.from(t1),
                    new BigDecimal("90000.10"), new BigDecimal("90100.00"), new BigDecimal("89950.00"), new BigDecimal("90050.50"),
                    new BigDecimal("12.5"), new BigDecimal("1125631.25"), true);
            jdbcTemplate.update(
                    "INSERT INTO market_candles (exchange, symbol, timeframe, ts_utc, open, high, low, close, volume, quote_volume, is_closed) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                    "binance_perp", "BTCUSDT", "15m", Timestamp.from(t2),
                    new BigDecimal("90050.50"), new BigDecimal("90200.00"), new BigDecimal("90000.00"), new BigDecimal("90180.00"),
                    new BigDecimal("15.0"), new BigDecimal("1352700.00"), true);
            jdbcTemplate.update(
                    "INSERT INTO funding_rates (exchange, symbol, funding_time_utc, funding_rate, mark_price) "
                            + "VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                    "binance_perp", "BTCUSDT", Timestamp.from(t1), new BigDecimal("0.00010000"), new BigDecimal("90055.00"));

            mockMvc.perform(get("/api/market/candles")
                            .param("symbol", "BTCUSDT")
                            .param("timeframe", "15m")
                            .param("from", "2026-01-01T00:00:00Z")
                            .param("to", "2026-01-01T00:15:00Z")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(2))
                    .andExpect(jsonPath("$[0].time").value(t1.getEpochSecond()))
                    .andExpect(jsonPath("$[1].time").value(t2.getEpochSecond()));

            mockMvc.perform(get("/api/market/funding-rates")
                            .param("symbol", "BTCUSDT")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.fundingTimeUtc == '2026-01-01T00:00:00Z')].fundingRate", contains(0.0001)));

            // Invalid timeframe returns 400
            mockMvc.perform(get("/api/market/candles")
                            .param("symbol", "BTCUSDT")
                            .param("timeframe", "99x")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value("Unsupported timeframe: 99x"));
        } finally {
            jdbcTemplate.update("DELETE FROM market_candles WHERE exchange='binance_perp' AND symbol='BTCUSDT' AND ts_utc IN (?, ?)",
                    Timestamp.from(t1Safe()), Timestamp.from(t2Safe()));
            jdbcTemplate.update("DELETE FROM funding_rates WHERE exchange='binance_perp' AND symbol='BTCUSDT' AND funding_time_utc = ?",
                    Timestamp.from(t1Safe()));
            userRepository.findByEmailIgnoreCase(email).ifPresent(userRepository::delete);
        }
    }

    private static Instant t1Safe() {
        return Instant.parse("2026-01-01T00:00:00Z");
    }

    private static Instant t2Safe() {
        return Instant.parse("2026-01-01T00:15:00Z");
    }
}
