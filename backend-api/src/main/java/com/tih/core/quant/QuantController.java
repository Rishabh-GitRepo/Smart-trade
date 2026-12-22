package com.tih.core.quant;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.common.ApiException;
import com.tih.core.quant.QuantRepository.ExperimentSummaryDto;
import com.tih.core.quant.QuantRepository.StrategyCatalogDto;
import java.net.http.HttpClient;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@RestController
@RequestMapping("/api/quant")
public class QuantController {

    private final QuantRepository repository;
    private final RestClient workerClient;
    private final ObjectMapper objectMapper;
    private final String internalToken;

    public QuantController(
            QuantRepository repository,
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

    @GetMapping("/strategies")
    public List<StrategyCatalogDto> listStrategies() {
        return repository.findAllStrategies();
    }

    @GetMapping("/experiments")
    public List<ExperimentSummaryDto> listExperiments(Authentication auth) {
        return repository.findExperimentsForUser(UUID.fromString(auth.getName()), 30);
    }

    @PostMapping("/backtest")
    public JsonNode runBacktest(Authentication auth, @RequestBody Map<String, Object> body) {
        Map<String, Object> forwarded = new LinkedHashMap<>(body);
        forwarded.put("userId", auth.getName());
        String jsonPayload;
        try {
            jsonPayload = objectMapper.writeValueAsString(forwarded);
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid backtest payload: " + ex.getMessage());
        }
        try {
            return workerClient.post()
                    .uri("/internal/quant/backtest")
                    .header("X-Internal-Token", internalToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(jsonPayload)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "Quant worker failed (" + ex.getStatusCode().value() + "): " + ex.getResponseBodyAsString());
        } catch (RestClientException ex) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "Quant worker failed to execute backtest: " + ex.getMessage());
        }
    }
}
