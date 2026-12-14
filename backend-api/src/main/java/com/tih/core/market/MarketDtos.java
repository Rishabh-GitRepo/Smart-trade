package com.tih.core.market;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Set;

public final class MarketDtos {

    public static final Set<String> ALLOWED_TIMEFRAMES =
            Set.of("1m", "5m", "15m", "1h", "4h", "1d");

    private MarketDtos() {}

    public record SymbolDto(
            long id,
            String exchange,
            String symbol,
            String baseAsset,
            String quoteAsset,
            BigDecimal tickSize,
            BigDecimal stepSize,
            BigDecimal contractSize,
            BigDecimal pipSize,
            boolean active) {}

    public record CandleDto(
            long time,
            BigDecimal open,
            BigDecimal high,
            BigDecimal low,
            BigDecimal close,
            BigDecimal volume,
            BigDecimal quoteVolume,
            boolean closed) {}

    public record FundingRateDto(
            Instant fundingTimeUtc,
            BigDecimal fundingRate,
            BigDecimal markPrice) {}

    public record DataGapDto(
            long id,
            String exchange,
            String symbol,
            String timeframe,
            Instant gapStartUtc,
            Instant gapEndUtc,
            int missingBars,
            String status,
            Instant detectedAt,
            Instant resolvedAt) {}
}
