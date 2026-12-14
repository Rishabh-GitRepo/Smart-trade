package com.tih.core.market;

import com.tih.core.common.ApiException;
import com.tih.core.market.MarketDtos.CandleDto;
import com.tih.core.market.MarketDtos.DataGapDto;
import com.tih.core.market.MarketDtos.FundingRateDto;
import com.tih.core.market.MarketDtos.SymbolDto;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/market")
public class MarketDataController {

    private static final Pattern SYMBOL_PATTERN = Pattern.compile("^[A-Z0-9._-]{3,32}$");
    private static final Pattern EXCHANGE_PATTERN = Pattern.compile("^[a-z0-9_]{2,32}$");

    private final MarketDataRepository repository;

    public MarketDataController(MarketDataRepository repository) {
        this.repository = repository;
    }

    @GetMapping("/symbols")
    public List<SymbolDto> getSymbols(
            @RequestParam(required = false) String exchange,
            @RequestParam(defaultValue = "true") boolean activeOnly) {
        String normExchange = null;
        if (exchange != null && !exchange.isBlank()) {
            normExchange = normalizeExchange(exchange);
        }
        return repository.findSymbols(normExchange, activeOnly);
    }

    @GetMapping("/candles")
    public List<CandleDto> getCandles(
            @RequestParam(defaultValue = "binance_perp") String exchange,
            @RequestParam String symbol,
            @RequestParam(defaultValue = "15m") String timeframe,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "500") int limit) {
        String normExchange = normalizeExchange(exchange);
        String normSymbol = normalizeSymbol(symbol);
        String normTf = normalizeTimeframe(timeframe);
        int boundedLimit = Math.max(1, Math.min(2000, limit));

        Instant fromUtc = parseOptionalInstant(from, "from");
        Instant toUtc = parseOptionalInstant(to, "to");
        if (fromUtc != null && toUtc != null && fromUtc.isAfter(toUtc)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "'from' must not be after 'to'");
        }

        return repository.findCandles(normExchange, normSymbol, normTf, fromUtc, toUtc, boundedLimit);
    }

    @GetMapping("/funding-rates")
    public List<FundingRateDto> getFundingRates(
            @RequestParam(defaultValue = "binance_perp") String exchange,
            @RequestParam String symbol,
            @RequestParam(defaultValue = "100") int limit) {
        String normExchange = normalizeExchange(exchange);
        String normSymbol = normalizeSymbol(symbol);
        int boundedLimit = Math.max(1, Math.min(500, limit));
        return repository.findFundingRates(normExchange, normSymbol, boundedLimit);
    }

    @GetMapping("/gaps")
    public List<DataGapDto> getDataGaps(
            @RequestParam(defaultValue = "binance_perp") String exchange,
            @RequestParam String symbol,
            @RequestParam(defaultValue = "100") int limit) {
        String normExchange = normalizeExchange(exchange);
        String normSymbol = normalizeSymbol(symbol);
        int boundedLimit = Math.max(1, Math.min(500, limit));
        return repository.findDataGaps(normExchange, normSymbol, boundedLimit);
    }

    private static String normalizeExchange(String exchange) {
        String clean = exchange == null ? "" : exchange.trim().toLowerCase();
        if (!EXCHANGE_PATTERN.matcher(clean).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid exchange identifier");
        }
        return clean;
    }

    private static String normalizeSymbol(String symbol) {
        String clean = symbol == null ? "" : symbol.trim().toUpperCase();
        if (!SYMBOL_PATTERN.matcher(clean).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid symbol format");
        }
        return clean;
    }

    private static String normalizeTimeframe(String timeframe) {
        String clean = timeframe == null ? "" : timeframe.trim();
        if (!MarketDtos.ALLOWED_TIMEFRAMES.contains(clean)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported timeframe: " + clean);
        }
        return clean;
    }

    private static Instant parseOptionalInstant(String raw, String fieldName) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid ISO-8601 UTC timestamp for " + fieldName);
        }
    }
}
