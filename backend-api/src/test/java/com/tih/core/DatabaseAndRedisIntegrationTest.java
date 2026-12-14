package com.tih.core;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DatabaseAndRedisIntegrationTest {

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private RedisConnectionFactory redisConnectionFactory;

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void flywayMigrationAndNativePostgresAndRedisAreOperational() throws Exception {
        try (var conn = dataSource.getConnection()) {
            assertThat(conn.isValid(2)).isTrue();
        }

        Integer tableCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables "
                        + "WHERE table_schema = 'public' AND table_name IN ('users', 'user_sessions', 'audit_events')",
                Integer.class);
        assertThat(tableCount).isEqualTo(3);

        try (var redisConn = redisConnectionFactory.getConnection()) {
            assertThat(redisConn.ping()).isEqualToIgnoringCase("PONG");
        }

        ResponseEntity<Map> response = restTemplate.getForEntity("/api/health", Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("status", "UP");
        assertThat(response.getBody()).containsEntry("database", "UP");
        assertThat(response.getBody()).containsEntry("redis", "UP");
    }
}
