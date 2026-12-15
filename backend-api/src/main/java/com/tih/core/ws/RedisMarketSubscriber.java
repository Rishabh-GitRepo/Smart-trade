package com.tih.core.ws;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.paper.PaperExecutionService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.PatternTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;

@Configuration
public class RedisMarketSubscriber {

    private static final Logger log = LoggerFactory.getLogger(RedisMarketSubscriber.class);

    @Bean
    public RedisMessageListenerContainer marketRedisListenerContainer(
            RedisConnectionFactory connectionFactory,
            MarketStreamHandler streamHandler,
            PaperExecutionService paperExecutionService,
            ObjectMapper objectMapper) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        MessageListener listener = (message, pattern) -> {
            String payload = new String(message.getBody(), StandardCharsets.UTF_8);
            streamHandler.broadcast(payload);
            try {
                JsonNode node = objectMapper.readTree(payload);
                String symbol = node.path("symbol").asText("");
                String priceStr = node.hasNonNull("markPrice")
                        ? node.get("markPrice").asText()
                        : node.path("close").asText("");
                if (!symbol.isBlank() && !priceStr.isBlank()) {
                    paperExecutionService.onLiveMarketTick(symbol, new BigDecimal(priceStr));
                }
            } catch (Exception ex) {
                log.debug("Skipping paper tick evaluation on market frame: {}", ex.getMessage());
            }
        };
        container.addMessageListener(listener, new PatternTopic("tih:pubsub:candles:*"));
        return container;
    }
}
