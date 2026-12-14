package com.tih.core.auth;

import com.tih.core.auth.AuthDtos.AuthResponse;
import com.tih.core.auth.AuthDtos.LoginRequest;
import com.tih.core.auth.AuthDtos.RefreshRequest;
import com.tih.core.auth.AuthDtos.RegisterRequest;
import com.tih.core.auth.AuthDtos.UserProfile;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/auth/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/auth/refresh")
    public AuthResponse refresh(@Valid @RequestBody RefreshRequest request) {
        return authService.refresh(request);
    }

    @PostMapping("/auth/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(Authentication authentication, @Valid @RequestBody RefreshRequest request) {
        authService.logout(UUID.fromString(authentication.getName()), request);
    }

    @GetMapping("/auth/me")
    public UserProfile me(Authentication authentication) {
        return authService.getProfile(UUID.fromString(authentication.getName()));
    }

    @GetMapping("/admin/ping")
    public Map<String, String> adminPing() {
        return Map.of("status", "ok", "scope", "admin");
    }
}
