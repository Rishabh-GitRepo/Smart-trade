package com.tih.core.ws;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final MarketStreamHandler marketStreamHandler;
    private final String[] allowedOrigins;

    public WebSocketConfig(
            MarketStreamHandler marketStreamHandler,
            @Value("${tih.security.cors-allowed-origins:http://localhost:5173}") String origins) {
        this.marketStreamHandler = marketStreamHandler;
        this.allowedOrigins = origins.split(",");
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(marketStreamHandler, "/ws/market")
                .setAllowedOrigins(allowedOrigins);
    }
}
