package com.tih.core.risk;

import com.tih.core.risk.RiskDtos.KillSwitchRequest;
import com.tih.core.risk.RiskDtos.PreTradeQuestionnaireDto;
import com.tih.core.risk.RiskDtos.RiskStatusDto;
import com.tih.core.risk.RiskDtos.SubmitQuestionnaireRequest;
import com.tih.core.risk.RiskDtos.UpdateRiskProfileRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/risk")
public class RiskDisciplineController {

    private final RiskDisciplineService riskService;

    public RiskDisciplineController(RiskDisciplineService riskService) {
        this.riskService = riskService;
    }

    @GetMapping("/accounts/{accountId}/status")
    public RiskStatusDto getRiskStatus(Authentication auth, @PathVariable UUID accountId) {
        return riskService.getRiskStatus(UUID.fromString(auth.getName()), accountId);
    }

    @PutMapping("/accounts/{accountId}/profile")
    public RiskStatusDto updateProfile(
            Authentication auth,
            @PathVariable UUID accountId,
            @Valid @RequestBody UpdateRiskProfileRequest request) {
        return riskService.updateProfile(UUID.fromString(auth.getName()), accountId, request);
    }

    @PostMapping("/accounts/{accountId}/kill-switch")
    public RiskStatusDto toggleKillSwitch(
            Authentication auth,
            @PathVariable UUID accountId,
            @RequestBody KillSwitchRequest request) {
        return riskService.setKillSwitch(
                UUID.fromString(auth.getName()),
                accountId,
                request.active(),
                request.reason());
    }

    @DeleteMapping("/accounts/{accountId}/cooldown")
    public RiskStatusDto clearCooldown(Authentication auth, @PathVariable UUID accountId) {
        return riskService.clearCooldown(UUID.fromString(auth.getName()), accountId);
    }

    @PostMapping("/questionnaires")
    @ResponseStatus(HttpStatus.CREATED)
    public PreTradeQuestionnaireDto submitQuestionnaire(
            Authentication auth,
            @Valid @RequestBody SubmitQuestionnaireRequest request) {
        return riskService.submitQuestionnaire(UUID.fromString(auth.getName()), request);
    }
}
