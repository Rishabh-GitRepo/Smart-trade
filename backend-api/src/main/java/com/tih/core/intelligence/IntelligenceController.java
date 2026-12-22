package com.tih.core.intelligence;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.common.ApiException;
import com.tih.core.intelligence.IntelligenceRepository.MarketRegimeSnapshotDto;
import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@RestController
@RequestMapping("/api/intelligence")
public class IntelligenceController {

    private final IntelligenceRepository repository;
    private final RestClient workerClient;
    private final ObjectMapper objectMapper;
    private final String internalToken;

    public IntelligenceController(
            IntelligenceRepository repository,
            ObjectMapper objectMapper,
            @Value("${tih.worker.base-url:http://127.0.0.1:8090}") String workerBaseUrl,
            @Value("${tih.worker.internal-token:}") String internalToken) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        HttpClient http1Client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        this.workerClient = RestClient.builder()
                .baseUrl(workerBaseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1Client))
                .build();
        this.internalToken = internalToken;
    }

    @GetMapping("/history")
    public List<MarketRegimeSnapshotDto> listHistory(
            @RequestParam(required = false) String symbol,
            @RequestParam(required = false) String timeframe,
            @RequestParam(defaultValue = "20") int limit) {
        int bounded = Math.max(1, Math.min(100, limit));
        return repository.findRecentRegimes(symbol, timeframe, bounded);
    }

    @PostMapping("/analyze")
    public JsonNode analyze(@RequestBody Map<String, Object> body) {
        String jsonPayload;
        try {
            jsonPayload = objectMapper.writeValueAsString(body);
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid intelligence payload: " + ex.getMessage());
        }
        try {
            return workerClient.post()
                    .uri("/internal/intelligence/analyze")
                    .header("X-Internal-Token", internalToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(jsonPayload)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "Intelligence worker failed (" + ex.getStatusCode().value() + "): " + ex.getResponseBodyAsString());
        } catch (RestClientException ex) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "Intelligence worker failed to analyze market regime: " + ex.getMessage());
        }
    }
}
