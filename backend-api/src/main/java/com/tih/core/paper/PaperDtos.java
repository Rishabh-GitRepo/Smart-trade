package com.tih.core.paper;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class PaperDtos {

    private PaperDtos() {}

    public record CreateAccountRequest(
            String name,
            @DecimalMin("10.0") BigDecimal initialBalance,
            @Min(1) @Max(100) Integer leverage,
            @DecimalMin("0.0") BigDecimal takerFeeBps,
            @DecimalMin("0.0") BigDecimal makerFeeBps,
            @DecimalMin("0.0") BigDecimal slippageBps) {}

    public record PlaceOrderRequest(
            @NotNull UUID accountId,
            @NotBlank String symbol,
            @NotBlank String orderType,
            @NotBlank String side,
            @NotNull @DecimalMin("0.00000001") BigDecimal qty,
            BigDecimal limitPrice,
            BigDecimal triggerPrice,
            BigDecimal stopLoss,
            BigDecimal takeProfit,
            Boolean reduceOnly,
            String idempotencyKey,
            UUID questionnaireId) {}

    public record MarkPriceRequest(
            @NotBlank String symbol,
            @NotNull @DecimalMin("0.00000001") BigDecimal markPrice) {}

    public record FundingSettlementRequest(
            @NotBlank String symbol,
            @NotNull BigDecimal fundingRate,
            @NotNull @DecimalMin("0.00000001") BigDecimal markPrice) {}

    public record AccountDto(
            UUID id,
            UUID userId,
            String name,
            String accountMode,
            String broker,
            String currency,
            BigDecimal initialBalance,
            BigDecimal balance,
            BigDecimal equity,
            BigDecimal peakEquity,
            int leverage,
            BigDecimal takerFeeBps,
            BigDecimal makerFeeBps,
            BigDecimal slippageBps,
            boolean readOnly,
            Instant createdAt,
            Instant updatedAt) {}

    public record PositionDto(
            UUID id,
            UUID accountId,
            String symbol,
            String side,
            String status,
            BigDecimal qty,
            BigDecimal avgEntryPrice,
            BigDecimal avgExitPrice,
            BigDecimal sl,
            BigDecimal tp,
            BigDecimal realizedPnl,
            BigDecimal unrealizedPnl,
            BigDecimal feesTotal,
            BigDecimal fundingTotal,
            Instant openedAt,
            Instant closedAt) {}

    public record OrderDto(
            UUID id,
            UUID accountId,
            UUID questionnaireId,
            String idempotencyKey,
            String symbol,
            String orderType,
            String side,
            BigDecimal qtyRequested,
            BigDecimal qtyFilled,
            BigDecimal priceRequested,
            BigDecimal triggerPrice,
            BigDecimal stopLoss,
            BigDecimal takeProfit,
            boolean reduceOnly,
            String status,
            String rejectReason,
            Instant createdAt,
            Instant updatedAt) {}

    public record FillDto(
            UUID id,
            UUID accountId,
            UUID orderId,
            UUID positionId,
            String symbol,
            String side,
            BigDecimal qty,
            BigDecimal price,
            BigDecimal fee,
            BigDecimal fundingCost,
            BigDecimal slippage,
            BigDecimal realizedPnl,
            Instant executedAt) {}

    public record EquitySnapshotDto(
            Instant tsUtc,
            BigDecimal balance,
            BigDecimal equity,
            BigDecimal drawdownPct,
            BigDecimal marginUsed) {}

    public record PlaceOrderResult(
            OrderDto order,
            boolean idempotentReplay,
            AccountDto account,
            List<FillDto> fills) {}

    public record AccountSummaryDto(
            AccountDto account,
            List<PositionDto> openPositions,
            List<PositionDto> closedPositions,
            List<OrderDto> orders,
            List<FillDto> recentFills,
            List<EquitySnapshotDto> equitySnapshots) {}
}
