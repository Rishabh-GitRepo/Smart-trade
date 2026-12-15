package com.tih.core.journal;

import com.tih.core.paper.PaperDtos.EquitySnapshotDto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class JournalDtos {

    private JournalDtos() {}

    public record JournalEntryDto(
            UUID id,
            UUID accountId,
            UUID positionId,
            String symbol,
            String side,
            BigDecimal qty,
            BigDecimal avgEntryPrice,
            BigDecimal avgExitPrice,
            BigDecimal realizedPnl,
            BigDecimal feesTotal,
            BigDecimal fundingTotal,
            BigDecimal netPnl,
            String strategyTag,
            String sessionName,
            String entryRationale,
            String exitRationale,
            int disciplineScore,
            List<String> ruleViolations,
            String notes,
            String screenshotPath,
            String screenshotData,
            Instant openedAt,
            Instant closedAt,
            Instant updatedAt) {}

    public record UpdateJournalEntryRequest(
            String strategyTag,
            String entryRationale,
            String exitRationale,
            String notes,
            String screenshotPath,
            String screenshotData) {}

    public record SessionBreakdownDto(
            String sessionName,
            int tradesCount,
            int winsCount,
            BigDecimal winRatePct,
            BigDecimal netPnl,
            BigDecimal avgPnl) {}

    public record CalendarDayDto(
            String dateUtc,
            int tradesCount,
            int winsCount,
            BigDecimal netPnl) {}

    public record PortfolioAnalyticsDto(
            UUID accountId,
            BigDecimal initialBalance,
            BigDecimal currentBalance,
            BigDecimal currentEquity,
            BigDecimal netClosedPnl,
            BigDecimal openUnrealizedPnl,
            BigDecimal totalFees,
            BigDecimal totalFunding,
            int totalClosedTrades,
            int wins,
            int losses,
            BigDecimal winRatePct,
            BigDecimal profitFactor,
            BigDecimal expectancyUsd,
            BigDecimal sharpeRatio,
            BigDecimal sortinoRatio,
            BigDecimal maxDrawdownPct,
            BigDecimal avgDisciplineScore,
            List<EquitySnapshotDto> equityCurve,
            List<SessionBreakdownDto> sessionBreakdown,
            List<CalendarDayDto> calendarDays) {}

    public record CreateChartCommentRequest(
            UUID accountId,
            @NotBlank String symbol,
            @NotNull Long tsUtc,
            BigDecimal price,
            UUID positionId,
            @NotBlank String category,
            @NotBlank String body,
            String diagnosticReply) {}

    public record ChartCommentDto(
            UUID id,
            UUID userId,
            UUID accountId,
            String symbol,
            long tsUtc,
            BigDecimal price,
            UUID positionId,
            String category,
            String body,
            String diagnosticReply,
            boolean resolved,
            Instant createdAt) {}
}
