package com.tih.core.risk;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class RiskDtos {

    private RiskDtos() {}

    public record RiskProfileDto(
            UUID id,
            UUID accountId,
            BigDecimal maxRiskPerTradePct,
            BigDecimal minRiskRewardRatio,
            BigDecimal maxDailyLossPct,
            BigDecimal maxDrawdownPct,
            BigDecimal maxExposurePct,
            int consecutiveLossCooldownLimit,
            int cooldownMinutes,
            int maxTradesPerDay,
            List<String> allowedSessions,
            boolean killSwitchActive,
            Instant updatedAt) {}

    public record UpdateRiskProfileRequest(
            @NotNull @DecimalMin("0.10") @DecimalMax("25.00") BigDecimal maxRiskPerTradePct,
            @NotNull @DecimalMin("0.50") @DecimalMax("20.00") BigDecimal minRiskRewardRatio,
            @NotNull @DecimalMin("0.50") @DecimalMax("50.00") BigDecimal maxDailyLossPct,
            @NotNull @DecimalMin("1.00") @DecimalMax("80.00") BigDecimal maxDrawdownPct,
            @NotNull @DecimalMin("5.00") @DecimalMax("500.00") BigDecimal maxExposurePct,
            @NotNull @Min(1) @Max(20) Integer consecutiveLossCooldownLimit,
            @NotNull @Min(1) @Max(1440) Integer cooldownMinutes,
            @NotNull @Min(1) @Max(200) Integer maxTradesPerDay,
            @NotNull List<String> allowedSessions) {}

    public record KillSwitchRequest(
            boolean active,
            String reason) {}

    public record SubmitQuestionnaireRequest(
            @NotNull UUID accountId,
            @NotBlank String symbol,
            @NotBlank String side,
            @NotBlank String setupThesis,
            @NotBlank String invalidationReason,
            @NotNull @DecimalMin("0.00000001") BigDecimal plannedEntry,
            @NotNull @DecimalMin("0.00000001") BigDecimal plannedSl,
            @NotNull @DecimalMin("0.00000001") BigDecimal plannedTp,
            @NotBlank String emotionalState) {}

    public record PreTradeQuestionnaireDto(
            UUID id,
            UUID accountId,
            String symbol,
            String side,
            String setupThesis,
            String invalidationReason,
            BigDecimal plannedEntry,
            BigDecimal plannedSl,
            BigDecimal plannedTp,
            BigDecimal calculatedRr,
            String emotionalState,
            String sessionName,
            boolean checklistPassed,
            UUID consumedByOrderId,
            Instant createdAt) {}

    public record RiskStatusDto(
            RiskProfileDto profile,
            int tradesTodayCount,
            BigDecimal dailyRealizedPnlUsd,
            BigDecimal dailyLossPct,
            BigDecimal currentDrawdownPct,
            int consecutiveLosses,
            boolean cooldownActive,
            long cooldownRemainingSeconds,
            boolean killSwitchActive,
            String currentUtcSession,
            List<PreTradeQuestionnaireDto> recentQuestionnaires) {}
}
