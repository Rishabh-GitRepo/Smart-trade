package com.tih.core.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {}

    public record RegisterRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 128) String password,
            @NotBlank @Size(min = 2, max = 120) String displayName,
            String timezone) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password) {}

    public record RefreshRequest(
            @NotBlank String refreshToken) {}

    public record UserProfile(
            UUID id,
            String email,
            String displayName,
            String role,
            String timezone,
            boolean aiExternalConsent,
            Instant createdAt) {}

    public record AuthResponse(
            String accessToken,
            String refreshToken,
            UserProfile user) {}
}
