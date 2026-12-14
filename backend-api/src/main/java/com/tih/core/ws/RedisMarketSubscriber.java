package com.tih.core.ws;

import java.nio.charset.StandardCharsets;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.PatternTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;

@Configuration
public class RedisMarketSubscriber {

    @Bean
    public RedisMessageListenerContainer marketRedisListenerContainer(
            RedisConnectionFactory connectionFactory,
            MarketStreamHandler streamHandler) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        MessageListener listener = (message, pattern) -> {
            String payload = new String(message.getBody(), StandardCharsets.UTF_8);
            streamHandler.broadcast(payload);
        };
        container.addMessageListener(listener, new PatternTopic("tih:pubsub:candles:*"));
        return container;
    }
}
