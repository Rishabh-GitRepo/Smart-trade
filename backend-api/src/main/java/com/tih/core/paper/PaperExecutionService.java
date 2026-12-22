package com.tih.core.paper;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.common.ApiException;
import com.tih.core.paper.PaperDtos.AccountDto;
import com.tih.core.paper.PaperDtos.AccountSummaryDto;
import com.tih.core.paper.PaperDtos.CreateAccountRequest;
import com.tih.core.paper.PaperDtos.FillDto;
import com.tih.core.paper.PaperDtos.FundingSettlementRequest;
import com.tih.core.paper.PaperDtos.MarkPriceRequest;
import com.tih.core.paper.PaperDtos.OrderDto;
import com.tih.core.paper.PaperDtos.PlaceOrderRequest;
import com.tih.core.paper.PaperDtos.PlaceOrderResult;
import com.tih.core.paper.PaperDtos.PositionDto;
import com.tih.core.journal.JournalAnalyticsService;
import com.tih.core.risk.RiskDisciplineService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PaperExecutionService {

    private static final String EXCHANGE = "binance_perp";
    private static final BigDecimal BPS_DIVISOR = new BigDecimal("10000");
    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    private static final int PRICE_SCALE = 8;
    private static final int MONEY_SCALE = 4;

    private static final Set<String> ORDER_TYPES = Set.of("MARKET", "LIMIT", "STOP");
    private static final Set<String> SIDES = Set.of("BUY", "SELL");

    private final PaperRepository repository;
    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final RiskDisciplineService riskService;
    private final JournalAnalyticsService journalService;

    public PaperExecutionService(
            PaperRepository repository,
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            RiskDisciplineService riskService,
            JournalAnalyticsService journalService) {
        this.repository = repository;
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.riskService = riskService;
        this.journalService = journalService;
    }

    @Transactional
    public List<AccountDto> listOrCreateDefaultAccounts(UUID userId) {
        List<AccountDto> existing = repository.findAccountsByUserId(userId);
        if (!existing.isEmpty()) {
            return existing;
        }
        AccountDto created = createAccountInternal(
                userId,
                new CreateAccountRequest(
                        "Default Paper Futures",
                        new BigDecimal("10000.0000"),
                        5,
                        new BigDecimal("5.0000"),
                        new BigDecimal("2.0000"),
                        new BigDecimal("2.0000")));
        return List.of(created);
    }

    @Transactional
    public AccountDto createAccount(UUID userId, CreateAccountRequest req) {
        return createAccountInternal(userId, req);
    }

    private AccountDto createAccountInternal(UUID userId, CreateAccountRequest req) {
        String name = (req.name() == null || req.name().isBlank()) ? "Binance Perp Paper" : req.name().trim();
        BigDecimal initial = scaleMoney(req.initialBalance() != null ? req.initialBalance() : new BigDecimal("10000.0000"));
        int leverage = req.leverage() != null ? req.leverage() : 5;
        BigDecimal takerBps = scaleMoney(req.takerFeeBps() != null ? req.takerFeeBps() : new BigDecimal("5.0000"));
        BigDecimal makerBps = scaleMoney(req.makerFeeBps() != null ? req.makerFeeBps() : new BigDecimal("2.0000"));
        BigDecimal slipBps = scaleMoney(req.slippageBps() != null ? req.slippageBps() : new BigDecimal("2.0000"));

        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        AccountDto account = new AccountDto(
                id, userId, name, "PAPER", "binance_sim", "USDT",
                initial, initial, initial, initial, leverage, takerBps, makerBps, slipBps,
                false, now, now);
        AccountDto saved = repository.insertAccount(account);
        repository.insertAccountSnapshot(id, now, initial, initial, ZERO, ZERO);
        return saved;
    }

    @Transactional(readOnly = true)
    public AccountSummaryDto getAccountSummary(UUID userId, UUID accountId) {
        AccountDto account = repository.findAccountsByUserId(userId).stream()
                .filter(a -> a.id().equals(accountId))
                .findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));

        return new AccountSummaryDto(
                account,
                repository.findOpenPositionsForAccount(accountId),
                repository.findClosedPositionsForAccount(accountId, 50),
                repository.findOrdersByAccount(accountId, 100),
                repository.findRecentFillsByAccount(accountId, 100),
                repository.findAccountSnapshots(accountId, 200));
    }

    @Transactional
    public PlaceOrderResult placeOrder(UUID userId, PlaceOrderRequest req, String headerIdempotencyKey) {
        AccountDto account = repository.findAccountByIdAndUserForUpdate(req.accountId(), userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));
        if (account.readOnly()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Account is read-only");
        }

        String symbol = req.symbol().trim().toUpperCase();
        String orderType = req.orderType().trim().toUpperCase();
        String side = req.side().trim().toUpperCase();
        boolean reduceOnly = Boolean.TRUE.equals(req.reduceOnly());

        if (!repository.symbolExists(EXCHANGE, symbol)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown or inactive symbol: " + symbol);
        }
        if (!ORDER_TYPES.contains(orderType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported orderType: " + orderType);
        }
        if (!SIDES.contains(side)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported side: " + side);
        }

        String rawKey = resolveRawIdempotencyKey(req.idempotencyKey(), headerIdempotencyKey);
        String scopedKey = account.id() + ":" + rawKey;

        Optional<OrderDto> existing = repository.findOrderByIdempotencyKey(scopedKey);
        if (existing.isPresent()) {
            OrderDto prior = existing.get();
            if (!prior.symbol().equals(symbol)
                    || !prior.orderType().equals(orderType)
                    || !prior.side().equals(side)
                    || prior.qtyRequested().compareTo(scalePrice(req.qty())) != 0) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "Idempotency-Key already used with different order parameters");
            }
            AccountDto fresh = repository.findAccountByIdForUpdate(account.id()).orElse(account);
            return new PlaceOrderResult(prior, true, fresh, repository.findFillsByOrderId(prior.id()));
        }

        BigDecimal qty = scalePrice(req.qty());
        BigDecimal limitPrice = req.limitPrice() != null ? scalePrice(req.limitPrice()) : null;
        BigDecimal triggerPrice = req.triggerPrice() != null ? scalePrice(req.triggerPrice()) : null;
        BigDecimal stopLoss = req.stopLoss() != null ? scalePrice(req.stopLoss()) : null;
        BigDecimal takeProfit = req.takeProfit() != null ? scalePrice(req.takeProfit()) : null;

        validateOrderPrices(orderType, side, limitPrice, triggerPrice, stopLoss, takeProfit);

        BigDecimal refPrice = getReferenceMarketPrice(symbol)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "No market price available yet for " + symbol + "; ingest candles or supply live ticks first"));

        Optional<PositionDto> openPos = repository.findOpenPositionForUpdate(account.id(), symbol);
        if (reduceOnly) {
            if (openPos.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Reduce-only order requires an open position");
            }
            PositionDto p = openPos.get();
            boolean opposing = (p.side().equals("LONG") && side.equals("SELL"))
                    || (p.side().equals("SHORT") && side.equals("BUY"));
            if (!opposing) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Reduce-only order must oppose open position side");
            }
            if (qty.compareTo(p.qty()) > 0) {
                qty = p.qty();
            }
        }

        BigDecimal estCheckPrice = orderType.equals("LIMIT") && limitPrice != null
                ? limitPrice
                : orderType.equals("STOP") && triggerPrice != null ? triggerPrice : refPrice;
        validateMarginAvailability(account, symbol, side, qty, estCheckPrice, openPos.orElse(null));

        riskService.validateExposureOrder(
                account,
                req,
                refPrice,
                openPos.orElse(null),
                repository.findOpenPositionsForAccount(account.id()));

        Instant now = Instant.now();
        OrderDto order = new OrderDto(
                UUID.randomUUID(), account.id(), req.questionnaireId(), scopedKey, symbol, orderType, side,
                qty, BigDecimal.ZERO.setScale(PRICE_SCALE, RoundingMode.HALF_UP),
                limitPrice, triggerPrice, stopLoss, takeProfit, reduceOnly,
                "PENDING", null, now, now);
        repository.insertOrder(order);
        riskService.linkQuestionnaireToOrder(req.questionnaireId(), order.id());

        List<FillDto> fills = new ArrayList<>();
        boolean immediateFill = switch (orderType) {
            case "MARKET" -> true;
            case "LIMIT" -> (side.equals("BUY") && refPrice.compareTo(limitPrice) <= 0)
                    || (side.equals("SELL") && refPrice.compareTo(limitPrice) >= 0);
            case "STOP" -> (side.equals("BUY") && refPrice.compareTo(triggerPrice) >= 0)
                    || (side.equals("SELL") && refPrice.compareTo(triggerPrice) <= 0);
            default -> false;
        };

        if (immediateFill) {
            boolean isMaker = false;
            BigDecimal baseExecPrice = orderType.equals("LIMIT") && limitPrice != null
                    ? (side.equals("BUY") ? refPrice.min(limitPrice) : refPrice.max(limitPrice))
                    : refPrice;
            fills.add(executeOrderFill(account.id(), order, baseExecPrice, isMaker));
            recomputeAccountEquityAndSnapshot(account.id(), symbol, refPrice, now, true);
        } else {
            // Ensure account equity reflects current refPrice
            recomputeAccountEquityAndSnapshot(account.id(), symbol, refPrice, now, true);
        }

        OrderDto latestOrder = repository.findOrderByIdempotencyKey(scopedKey).orElse(order);
        AccountDto updatedAccount = repository.findAccountByIdForUpdate(account.id()).orElse(account);
        return new PlaceOrderResult(latestOrder, false, updatedAccount, fills);
    }

    @Transactional
    public OrderDto cancelOrder(UUID userId, UUID orderId) {
        OrderDto order = repository.findOrderByIdForUserForUpdate(orderId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Order not found"));
        if (!"PENDING".equals(order.status())) {
            throw new ApiException(HttpStatus.CONFLICT, "Only PENDING orders can be cancelled (current: " + order.status() + ")");
        }
        repository.updateOrderStatus(order.id(), order.qtyFilled(), "CANCELLED", null);
        return repository.findOrderByIdForUserForUpdate(orderId, userId).orElse(order);
    }

    @Transactional
    public PlaceOrderResult closePosition(UUID userId, UUID positionId) {
        PositionDto pos = repository.findOpenPositionByIdAndUserForUpdate(positionId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Position not found"));
        if (!"OPEN".equals(pos.status())) {
            throw new ApiException(HttpStatus.CONFLICT, "Position is already closed");
        }
        String closeSide = pos.side().equals("LONG") ? "SELL" : "BUY";
        PlaceOrderRequest req = new PlaceOrderRequest(
                pos.accountId(), pos.symbol(), "MARKET", closeSide, pos.qty(),
                null, null, null, null, true, "close-" + positionId + "-" + Instant.now().toEpochMilli(), null);
        return placeOrder(userId, req, null);
    }

    @Transactional
    public AccountSummaryDto evaluateMarkPrice(UUID userId, UUID accountId, MarkPriceRequest req) {
        AccountDto account = repository.findAccountByIdAndUserForUpdate(accountId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));
        String symbol = req.symbol().trim().toUpperCase();
        BigDecimal scaled = scalePrice(req.markPrice());
        try {
            redisTemplate.opsForValue().set(
                    "tih:tick:" + EXCHANGE + ":" + symbol,
                    "{\"markPrice\":" + scaled.toPlainString() + "}",
                    java.time.Duration.ofMinutes(5));
        } catch (Exception ignored) {
            // Redis unavailable; position evaluation still completes below.
        }
        evaluateAccountOnPrice(account.id(), symbol, scaled, true);
        return getAccountSummary(userId, accountId);
    }

    @Transactional
    public AccountSummaryDto applyFundingSettlement(UUID userId, UUID accountId, FundingSettlementRequest req) {
        AccountDto account = repository.findAccountByIdAndUserForUpdate(accountId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));
        String symbol = req.symbol().trim().toUpperCase();
        BigDecimal markPrice = scalePrice(req.markPrice());
        BigDecimal fundingRate = req.fundingRate();

        Optional<PositionDto> openPos = repository.findOpenPositionForUpdate(accountId, symbol);
        if (openPos.isPresent()) {
            PositionDto pos = openPos.get();
            BigDecimal notional = pos.qty().multiply(markPrice);
            BigDecimal rawFunding = notional.multiply(fundingRate);
            // Positive fundingRate: LONG pays (+cost), SHORT receives (-cost)
            BigDecimal signedFundingCost = pos.side().equals("LONG")
                    ? scaleMoney(rawFunding)
                    : scaleMoney(rawFunding.negate());

            BigDecimal newBalance = scaleMoney(account.balance().subtract(signedFundingCost));
            BigDecimal newFundingTotal = scaleMoney(pos.fundingTotal().add(signedFundingCost));
            BigDecimal newUnrealized = computeUnrealizedPnl(pos.side(), pos.qty(), pos.avgEntryPrice(), markPrice);

            PositionDto updatedPos = new PositionDto(
                    pos.id(), pos.accountId(), pos.symbol(), pos.side(), pos.status(),
                    pos.qty(), pos.avgEntryPrice(), pos.avgExitPrice(), pos.sl(), pos.tp(),
                    pos.realizedPnl(), newUnrealized, pos.feesTotal(), newFundingTotal,
                    pos.openedAt(), pos.closedAt());
            repository.updatePosition(updatedPos);
            repository.updateAccountBalances(accountId, newBalance, account.equity(), account.peakEquity());
            recomputeAccountEquityAndSnapshot(accountId, symbol, markPrice, Instant.now(), true);
        }
        return getAccountSummary(userId, accountId);
    }

    @Transactional
    public void onLiveMarketTick(String symbol, BigDecimal markPrice) {
        if (symbol == null || markPrice == null || markPrice.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        String cleanSymbol = symbol.trim().toUpperCase();
        BigDecimal scaled = scalePrice(markPrice);
        List<UUID> accountIds = repository.findPaperAccountIdsActiveForSymbol(cleanSymbol);
        for (UUID accountId : accountIds) {
            evaluateAccountOnPrice(accountId, cleanSymbol, scaled, false);
        }
    }

    private void evaluateAccountOnPrice(UUID accountId, String symbol, BigDecimal markPrice, boolean forceSnapshot) {
        AccountDto account = repository.findAccountByIdForUpdate(accountId).orElse(null);
        if (account == null || account.readOnly()) return;

        Instant now = Instant.now();
        boolean hadFill = false;

        // 1. Check resting LIMIT and STOP orders
        List<OrderDto> pendingOrders = repository.findPendingOrdersForSymbolForUpdate(accountId, symbol);
        for (OrderDto ord : pendingOrders) {
            boolean triggered = false;
            boolean isMaker = false;
            BigDecimal execRefPrice = markPrice;

            if ("LIMIT".equals(ord.orderType()) && ord.priceRequested() != null) {
                if ("BUY".equals(ord.side()) && markPrice.compareTo(ord.priceRequested()) <= 0) {
                    triggered = true;
                    isMaker = true;
                    execRefPrice = ord.priceRequested();
                } else if ("SELL".equals(ord.side()) && markPrice.compareTo(ord.priceRequested()) >= 0) {
                    triggered = true;
                    isMaker = true;
                    execRefPrice = ord.priceRequested();
                }
            } else if ("STOP".equals(ord.orderType()) && ord.triggerPrice() != null) {
                if ("BUY".equals(ord.side()) && markPrice.compareTo(ord.triggerPrice()) >= 0) {
                    triggered = true;
                    isMaker = false;
                    execRefPrice = markPrice;
                } else if ("SELL".equals(ord.side()) && markPrice.compareTo(ord.triggerPrice()) <= 0) {
                    triggered = true;
                    isMaker = false;
                    execRefPrice = markPrice;
                }
            }

            if (triggered) {
                executeOrderFill(accountId, ord, execRefPrice, isMaker);
                hadFill = true;
            }
        }

        // 2. Check open position SL / TP triggers
        Optional<PositionDto> openOpt = repository.findOpenPositionForUpdate(accountId, symbol);
        if (openOpt.isPresent()) {
            PositionDto pos = openOpt.get();
            boolean hitSl = false;
            boolean hitTp = false;
            if ("LONG".equals(pos.side())) {
                hitSl = pos.sl() != null && markPrice.compareTo(pos.sl()) <= 0;
                hitTp = pos.tp() != null && markPrice.compareTo(pos.tp()) >= 0;
            } else {
                hitSl = pos.sl() != null && markPrice.compareTo(pos.sl()) >= 0;
                hitTp = pos.tp() != null && markPrice.compareTo(pos.tp()) <= 0;
            }

            if (hitSl || hitTp) {
                String exitType = hitSl ? "SL" : "TP";
                String closeSide = "LONG".equals(pos.side()) ? "SELL" : "BUY";
                BigDecimal triggerExecPrice = hitSl ? markPrice : (pos.tp() != null ? pos.tp() : markPrice);
                boolean makerExit = hitTp; // TP limit exits without taker slippage

                OrderDto autoCloseOrder = new OrderDto(
                        UUID.randomUUID(), accountId, null,
                        "auto-" + exitType.toLowerCase() + ":" + pos.id() + ":" + now.toEpochMilli(),
                        symbol, "MARKET", closeSide, pos.qty(),
                        BigDecimal.ZERO.setScale(PRICE_SCALE, RoundingMode.HALF_UP),
                        null, null, null, null, true, "PENDING", null, now, now);
                repository.insertOrder(autoCloseOrder);
                executeOrderFill(accountId, autoCloseOrder, triggerExecPrice, makerExit);
                hadFill = true;
            }
        }

        recomputeAccountEquityAndSnapshot(accountId, symbol, markPrice, now, forceSnapshot || hadFill);
    }

    private FillDto executeOrderFill(UUID accountId, OrderDto order, BigDecimal refPrice, boolean isMaker) {
        AccountDto account = repository.findAccountByIdForUpdate(accountId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Account missing during fill"));

        BigDecimal fillPrice = refPrice;
        if (!isMaker && account.slippageBps().compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal slipFactor = account.slippageBps().divide(BPS_DIVISOR, 8, RoundingMode.HALF_UP);
            fillPrice = "BUY".equals(order.side())
                    ? scalePrice(refPrice.multiply(BigDecimal.ONE.add(slipFactor)))
                    : scalePrice(refPrice.multiply(BigDecimal.ONE.subtract(slipFactor)));
        }

        BigDecimal qty = order.qtyRequested();
        BigDecimal notional = qty.multiply(fillPrice);
        BigDecimal feeRateBps = isMaker ? account.makerFeeBps() : account.takerFeeBps();
        BigDecimal fee = scaleMoney(notional.multiply(feeRateBps).divide(BPS_DIVISOR, 8, RoundingMode.HALF_UP));
        BigDecimal slippageUsd = scaleMoney(fillPrice.subtract(refPrice).abs().multiply(qty));

        Instant now = Instant.now();
        Optional<PositionDto> openOpt = repository.findOpenPositionForUpdate(accountId, order.symbol());
        BigDecimal realizedPnl = ZERO;
        UUID affectedPositionId;
        boolean positionClosed = false;
        PositionDto closedSnapshot = null;

        if (openOpt.isEmpty()) {
            String posSide = "BUY".equals(order.side()) ? "LONG" : "SHORT";
            affectedPositionId = UUID.randomUUID();
            PositionDto opened = new PositionDto(
                    affectedPositionId, accountId, order.symbol(), posSide, "OPEN",
                    qty, fillPrice, null, order.stopLoss(), order.takeProfit(),
                    ZERO, ZERO, fee, ZERO, now, null);
            repository.insertPosition(opened);
        } else {
            PositionDto pos = openOpt.get();
            affectedPositionId = pos.id();
            boolean sameSide = (pos.side().equals("LONG") && order.side().equals("BUY"))
                    || (pos.side().equals("SHORT") && order.side().equals("SELL"));

            if (sameSide) {
                BigDecimal newQty = scalePrice(pos.qty().add(qty));
                BigDecimal weightedCost = pos.qty().multiply(pos.avgEntryPrice()).add(qty.multiply(fillPrice));
                BigDecimal newAvg = scalePrice(weightedCost.divide(newQty, PRICE_SCALE, RoundingMode.HALF_UP));
                BigDecimal nextSl = order.stopLoss() != null ? order.stopLoss() : pos.sl();
                BigDecimal nextTp = order.takeProfit() != null ? order.takeProfit() : pos.tp();
                PositionDto increased = new PositionDto(
                        pos.id(), pos.accountId(), pos.symbol(), pos.side(), "OPEN",
                        newQty, newAvg, null, nextSl, nextTp,
                        pos.realizedPnl(), pos.unrealizedPnl(),
                        scaleMoney(pos.feesTotal().add(fee)), pos.fundingTotal(),
                        pos.openedAt(), null);
                repository.updatePosition(increased);
            } else {
                int cmp = qty.compareTo(pos.qty());
                BigDecimal closeQty = cmp <= 0 ? qty : pos.qty();
                realizedPnl = computeRealizedPnl(pos.side(), closeQty, pos.avgEntryPrice(), fillPrice);

                if (cmp < 0) {
                    BigDecimal remQty = scalePrice(pos.qty().subtract(closeQty));
                    PositionDto reduced = new PositionDto(
                            pos.id(), pos.accountId(), pos.symbol(), pos.side(), "OPEN",
                            remQty, pos.avgEntryPrice(), null, pos.sl(), pos.tp(),
                            scaleMoney(pos.realizedPnl().add(realizedPnl)), pos.unrealizedPnl(),
                            scaleMoney(pos.feesTotal().add(fee)), pos.fundingTotal(),
                            pos.openedAt(), null);
                    repository.updatePosition(reduced);
                } else {
                    PositionDto closed = new PositionDto(
                            pos.id(), pos.accountId(), pos.symbol(), pos.side(), "CLOSED",
                            pos.qty(), pos.avgEntryPrice(), fillPrice, pos.sl(), pos.tp(),
                            scaleMoney(pos.realizedPnl().add(realizedPnl)), ZERO,
                            scaleMoney(pos.feesTotal().add(fee)), pos.fundingTotal(),
                            pos.openedAt(), now);
                    repository.updatePosition(closed);
                    positionClosed = true;
                    closedSnapshot = closed;

                    if (cmp > 0) {
                        BigDecimal flipQty = scalePrice(qty.subtract(pos.qty()));
                        String flipSide = pos.side().equals("LONG") ? "SHORT" : "LONG";
                        affectedPositionId = UUID.randomUUID();
                        PositionDto flipped = new PositionDto(
                                affectedPositionId, accountId, order.symbol(), flipSide, "OPEN",
                                flipQty, fillPrice, null, order.stopLoss(), order.takeProfit(),
                                ZERO, ZERO, ZERO, ZERO, now, null);
                        repository.insertPosition(flipped);
                    }
                }
            }
        }

        BigDecimal newBalance = scaleMoney(account.balance().subtract(fee).add(realizedPnl));
        repository.updateAccountBalances(accountId, newBalance, account.equity(), account.peakEquity());
        repository.updateOrderStatus(order.id(), qty, "FILLED", null);

        FillDto fill = new FillDto(
                UUID.randomUUID(), accountId, order.id(), affectedPositionId,
                order.symbol(), order.side(), qty, fillPrice, fee, ZERO, slippageUsd, realizedPnl, now);
        repository.insertFill(fill);
        if (positionClosed) {
            riskService.evaluateCooldownAfterPositionClose(
                    repository.findAccountByIdForUpdate(accountId).orElse(account));
            journalService.autoCreateEntryForClosedPosition(closedSnapshot);
        }
        return fill;
    }

    private void recomputeAccountEquityAndSnapshot(
            UUID accountId, String updatedSymbol, BigDecimal updatedPrice, Instant tsUtc, boolean writeSnapshot) {
        AccountDto account = repository.findAccountByIdForUpdate(accountId).orElse(null);
        if (account == null) return;

        List<PositionDto> openPositions = repository.findOpenPositionsForAccount(accountId);
        BigDecimal totalUnrealized = ZERO;
        BigDecimal totalMarginUsed = ZERO;

        for (PositionDto pos : openPositions) {
            BigDecimal mark = pos.symbol().equals(updatedSymbol)
                    ? updatedPrice
                    : getReferenceMarketPrice(pos.symbol()).orElse(pos.avgEntryPrice());

            BigDecimal unreal = computeUnrealizedPnl(pos.side(), pos.qty(), pos.avgEntryPrice(), mark);
            totalUnrealized = scaleMoney(totalUnrealized.add(unreal));
            BigDecimal margin = pos.qty().multiply(mark)
                    .divide(BigDecimal.valueOf(account.leverage()), MONEY_SCALE, RoundingMode.HALF_UP);
            totalMarginUsed = scaleMoney(totalMarginUsed.add(margin));

            if (unreal.compareTo(pos.unrealizedPnl()) != 0) {
                PositionDto updated = new PositionDto(
                        pos.id(), pos.accountId(), pos.symbol(), pos.side(), pos.status(),
                        pos.qty(), pos.avgEntryPrice(), pos.avgExitPrice(), pos.sl(), pos.tp(),
                        pos.realizedPnl(), unreal, pos.feesTotal(), pos.fundingTotal(),
                        pos.openedAt(), pos.closedAt());
                repository.updatePosition(updated);
            }
        }

        BigDecimal equity = scaleMoney(account.balance().add(totalUnrealized));
        BigDecimal peakEquity = equity.max(account.peakEquity());
        BigDecimal drawdownPct = peakEquity.compareTo(BigDecimal.ZERO) > 0
                ? peakEquity.subtract(equity).max(BigDecimal.ZERO)
                        .multiply(HUNDRED)
                        .divide(peakEquity, MONEY_SCALE, RoundingMode.HALF_UP)
                : ZERO;

        repository.updateAccountBalances(accountId, account.balance(), equity, peakEquity);
        if (writeSnapshot) {
            repository.insertAccountSnapshot(accountId, tsUtc, account.balance(), equity, drawdownPct, totalMarginUsed);
        }
    }

    private void validateMarginAvailability(
            AccountDto account,
            String symbol,
            String side,
            BigDecimal qty,
            BigDecimal price,
            PositionDto existingOnSymbol) {
        if (existingOnSymbol != null) {
            boolean reducing = (existingOnSymbol.side().equals("LONG") && side.equals("SELL"))
                    || (existingOnSymbol.side().equals("SHORT") && side.equals("BUY"));
            if (reducing && qty.compareTo(existingOnSymbol.qty()) <= 0) {
                return;
            }
        }

        List<PositionDto> openPositions = repository.findOpenPositionsForAccount(account.id());
        BigDecimal otherMargin = ZERO;
        for (PositionDto p : openPositions) {
            if (!p.symbol().equals(symbol)) {
                BigDecimal mark = getReferenceMarketPrice(p.symbol()).orElse(p.avgEntryPrice());
                otherMargin = otherMargin.add(p.qty().multiply(mark)
                        .divide(BigDecimal.valueOf(account.leverage()), MONEY_SCALE, RoundingMode.HALF_UP));
            }
        }

        BigDecimal targetQty = qty;
        if (existingOnSymbol != null) {
            boolean sameSide = (existingOnSymbol.side().equals("LONG") && side.equals("BUY"))
                    || (existingOnSymbol.side().equals("SHORT") && side.equals("SELL"));
            targetQty = sameSide
                    ? existingOnSymbol.qty().add(qty)
                    : qty.subtract(existingOnSymbol.qty()).abs();
        }

        BigDecimal newSymbolMargin = targetQty.multiply(price)
                .divide(BigDecimal.valueOf(account.leverage()), MONEY_SCALE, RoundingMode.HALF_UP);
        BigDecimal estFee = qty.multiply(price).multiply(account.takerFeeBps())
                .divide(BPS_DIVISOR, MONEY_SCALE, RoundingMode.HALF_UP);

        if (otherMargin.add(newSymbolMargin).add(estFee).compareTo(account.balance()) > 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Insufficient available margin for order");
        }
    }

    private static void validateOrderPrices(
            String orderType,
            String side,
            BigDecimal limitPrice,
            BigDecimal triggerPrice,
            BigDecimal stopLoss,
            BigDecimal takeProfit) {
        if ("LIMIT".equals(orderType) && (limitPrice == null || limitPrice.compareTo(BigDecimal.ZERO) <= 0)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "LIMIT orders require positive limitPrice");
        }
        if ("STOP".equals(orderType) && (triggerPrice == null || triggerPrice.compareTo(BigDecimal.ZERO) <= 0)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "STOP orders require positive triggerPrice");
        }
        BigDecimal entryRef = limitPrice != null ? limitPrice : triggerPrice;
        if (entryRef != null && stopLoss != null) {
            if ("BUY".equals(side) && stopLoss.compareTo(entryRef) >= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "BUY stopLoss must be below planned entry price");
            }
            if ("SELL".equals(side) && stopLoss.compareTo(entryRef) <= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "SELL stopLoss must be above planned entry price");
            }
        }
        if (entryRef != null && takeProfit != null) {
            if ("BUY".equals(side) && takeProfit.compareTo(entryRef) <= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "BUY takeProfit must be above planned entry price");
            }
            if ("SELL".equals(side) && takeProfit.compareTo(entryRef) >= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "SELL takeProfit must be below planned entry price");
            }
        }
    }

    public Optional<BigDecimal> getReferenceMarketPrice(String symbol) {
        try {
            String json = redisTemplate.opsForValue().get("tih:tick:" + EXCHANGE + ":" + symbol);
            if (json != null && !json.isBlank()) {
                JsonNode node = objectMapper.readTree(json);
                for (String key : List.of("markPrice", "close", "price")) {
                    if (node.hasNonNull(key)) {
                        BigDecimal val = new BigDecimal(node.get(key).asText());
                        if (val.compareTo(BigDecimal.ZERO) > 0) {
                            return Optional.of(scalePrice(val));
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to latest persisted PostgreSQL candle close.
        }
        return repository.findLatestCandleClose(EXCHANGE, symbol).map(PaperExecutionService::scalePrice);
    }

    private static String resolveRawIdempotencyKey(String bodyKey, String headerKey) {
        if (headerKey != null && !headerKey.isBlank()) {
            return headerKey.trim();
        }
        if (bodyKey != null && !bodyKey.isBlank()) {
            return bodyKey.trim();
        }
        return "auto-" + UUID.randomUUID();
    }

    private static BigDecimal computeRealizedPnl(String posSide, BigDecimal closeQty, BigDecimal avgEntry, BigDecimal fillPrice) {
        BigDecimal delta = "LONG".equals(posSide) ? fillPrice.subtract(avgEntry) : avgEntry.subtract(fillPrice);
        return scaleMoney(delta.multiply(closeQty));
    }

    private static BigDecimal computeUnrealizedPnl(String posSide, BigDecimal qty, BigDecimal avgEntry, BigDecimal markPrice) {
        BigDecimal delta = "LONG".equals(posSide) ? markPrice.subtract(avgEntry) : avgEntry.subtract(markPrice);
        return scaleMoney(delta.multiply(qty));
    }

    private static BigDecimal scalePrice(BigDecimal v) {
        return v.setScale(PRICE_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal scaleMoney(BigDecimal v) {
        return v.setScale(MONEY_SCALE, RoundingMode.HALF_UP);
    }
}
