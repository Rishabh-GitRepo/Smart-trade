package com.tih.core.api;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final ObjectProvider<DataSource> dataSourceProvider;
    private final ObjectProvider<RedisConnectionFactory> redisFactoryProvider;

    public HealthController(
            ObjectProvider<DataSource> dataSourceProvider,
            ObjectProvider<RedisConnectionFactory> redisFactoryProvider) {
        this.dataSourceProvider = dataSourceProvider;
        this.redisFactoryProvider = redisFactoryProvider;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        String dbStatus = checkDatabase();
        String redisStatus = checkRedis();
        boolean allUp = !"DOWN".equals(dbStatus) && !"DOWN".equals(redisStatus);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", allUp ? "UP" : "DEGRADED");
        body.put("service", "tih-core-api");
        body.put("database", dbStatus);
        body.put("redis", redisStatus);
        body.put("timestampUtc", Instant.now().toString());

        return ResponseEntity.status(allUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                .body(body);
    }

    private String checkDatabase() {
        DataSource ds = dataSourceProvider.getIfAvailable();
        if (ds == null) {
            return "NOT_CONFIGURED";
        }
        try (var conn = ds.getConnection();
             var stmt = conn.createStatement();
             var rs = stmt.executeQuery("SELECT 1")) {
            return rs.next() ? "UP" : "DOWN";
        } catch (Exception ex) {
            return "DOWN";
        }
    }

    private String checkRedis() {
        RedisConnectionFactory factory = redisFactoryProvider.getIfAvailable();
        if (factory == null) {
            return "NOT_CONFIGURED";
        }
        try (var conn = factory.getConnection()) {
            String pong = conn.ping();
            return "PONG".equalsIgnoreCase(pong) ? "UP" : "DOWN";
        } catch (Exception ex) {
            return "DOWN";
        }
    }
}
