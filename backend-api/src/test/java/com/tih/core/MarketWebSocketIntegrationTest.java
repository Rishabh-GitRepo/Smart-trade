package com.tih.core;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MarketWebSocketIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Test
    void relaysRedisCandleUpdateToConnectedWebSocketClients() throws Exception {
        CompletableFuture<String> received = new CompletableFuture<>();
        StandardWebSocketClient client = new StandardWebSocketClient();

        WebSocketSession session = client.execute(
                        new TextWebSocketHandler() {
                            @Override
                            protected void handleTextMessage(WebSocketSession s, TextMessage message) {
                                received.complete(message.getPayload());
                            }
                        },
                        URI.create("ws://127.0.0.1:" + port + "/ws/market").toString())
                .get(5, TimeUnit.SECONDS);

        try {
            // Brief yield so subscription registration settles cleanly
            Thread.sleep(200);
            String payload = "{\"type\":\"kline\",\"symbol\":\"BTCUSDT\",\"timeframe\":\"15m\",\"close\":\"90150.00\"}";
            redisTemplate.convertAndSend("tih:pubsub:candles:binance_perp:BTCUSDT:15m", payload);

            String got = received.get(5, TimeUnit.SECONDS);
            assertThat(got).isEqualTo(payload);
        } finally {
            session.close();
        }
    }
}
