package com.tih.core.auth;

import com.tih.core.auth.AuthDtos.AuthResponse;
import com.tih.core.auth.AuthDtos.LoginRequest;
import com.tih.core.auth.AuthDtos.RefreshRequest;
import com.tih.core.auth.AuthDtos.RegisterRequest;
import com.tih.core.auth.AuthDtos.UserProfile;
import com.tih.core.common.ApiException;
import com.tih.core.common.CorrelationIdFilter;
import com.tih.core.domain.AuditEventEntity;
import com.tih.core.domain.AuditEventRepository;
import com.tih.core.domain.UserEntity;
import com.tih.core.domain.UserRepository;
import com.tih.core.domain.UserSessionEntity;
import com.tih.core.domain.UserSessionRepository;
import com.tih.core.security.JwtService;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final UserSessionRepository sessionRepository;
    private final AuditEventRepository auditRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(
            UserRepository userRepository,
            UserSessionRepository sessionRepository,
            AuditEventRepository auditRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService) {
        this.userRepository = userRepository;
        this.sessionRepository = sessionRepository;
        this.auditRepository = auditRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "Email already registered");
        }
        String tz = (req.timezone() != null && !req.timezone().isBlank()) ? req.timezone().trim() : "UTC";
        UserEntity user = new UserEntity(
                UUID.randomUUID(),
                email,
                passwordEncoder.encode(req.password()),
                req.displayName().trim(),
                "TRADER",
                tz);
        userRepository.save(user);
        recordAudit(user.getId(), "USER_REGISTERED", "INFO", Map.of("role", user.getRole()));
        return issueSession(user);
    }

    @Transactional
    public AuthResponse login(LoginRequest req) {
        String email = req.email().trim().toLowerCase();
        UserEntity user = userRepository
                .findByEmailIgnoreCase(email)
                .orElseThrow(() -> {
                    recordAudit(null, "LOGIN_FAILED", "WARN", Map.of("reason", "unknown_user"));
                    return new ApiException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
                });
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            recordAudit(user.getId(), "LOGIN_FAILED", "WARN", Map.of("reason", "bad_password"));
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        recordAudit(user.getId(), "USER_LOGIN", "INFO", Map.of("role", user.getRole()));
        return issueSession(user);
    }

    @Transactional
    public AuthResponse refresh(RefreshRequest req) {
        String hash = jwtService.sha256Hex(req.refreshToken());
        UserSessionEntity session = sessionRepository
                .findByRefreshTokenHash(hash)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid refresh token"));
        Instant now = Instant.now();
        if (!session.isActive(now)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Refresh session expired or revoked");
        }
        session.revoke(now);
        UserEntity user = userRepository
                .findById(session.getUserId())
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Account not found"));
        return issueSession(user);
    }

    @Transactional
    public void logout(UUID userId, RefreshRequest req) {
        String hash = jwtService.sha256Hex(req.refreshToken());
        sessionRepository.findByRefreshTokenHash(hash).ifPresent(session -> {
            if (session.getUserId().equals(userId) && session.getRevokedAt() == null) {
                session.revoke(Instant.now());
            }
        });
        recordAudit(userId, "USER_LOGOUT", "INFO", Map.of());
    }

    @Transactional(readOnly = true)
    public UserProfile getProfile(UUID userId) {
        UserEntity user = userRepository
                .findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
        return toProfile(user);
    }

    private AuthResponse issueSession(UserEntity user) {
        String accessToken = jwtService.createAccessToken(user.getId(), user.getEmail(), user.getRole());
        String rawRefresh = jwtService.generateOpaqueRefreshToken();
        UserSessionEntity session = new UserSessionEntity(
                UUID.randomUUID(),
                user.getId(),
                jwtService.sha256Hex(rawRefresh),
                jwtService.refreshExpiryFromNow());
        sessionRepository.save(session);
        return new AuthResponse(accessToken, rawRefresh, toProfile(user));
    }

    private UserProfile toProfile(UserEntity user) {
        return new UserProfile(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getRole(),
                user.getTimezone(),
                user.isAiExternalConsent(),
                user.getCreatedAt());
    }

    private void recordAudit(UUID userId, String eventType, String severity, Map<String, Object> payload) {
        auditRepository.save(new AuditEventEntity(
                userId,
                eventType,
                severity,
                MDC.get(CorrelationIdFilter.MDC_KEY),
                payload));
    }
}
