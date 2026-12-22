package com.tih.core;

import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItems;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.domain.UserRepository;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class QuantIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Test
    void quantEndpointsRequireAuthAndExposeSeededStrategiesAndExperiments() throws Exception {
        mockMvc.perform(get("/api/quant/strategies")).andExpect(status().isUnauthorized());

        String email = "quant-" + UUID.randomUUID() + "@example.com";
        var reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "QuantPass123!",
                                "displayName", "Quant Researcher"))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString()).get("accessToken").asText();

        try {
            mockMvc.perform(get("/api/quant/strategies")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(5)))
                    .andExpect(jsonPath("$[*].code", hasItems(
                            "EMA_CROSS",
                            "RSI_MEAN_REVERSION",
                            "MACD_TREND",
                            "BOLLINGER_REVERSION",
                            "DONCHIAN_BREAKOUT")));

            mockMvc.perform(get("/api/quant/experiments")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk());
        } finally {
            userRepository.findByEmailIgnoreCase(email).ifPresent(userRepository::delete);
        }
    }
}
