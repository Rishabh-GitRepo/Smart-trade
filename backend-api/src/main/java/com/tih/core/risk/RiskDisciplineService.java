package com.tih.core.risk;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tih.core.common.ApiException;
import com.tih.core.paper.PaperDtos.AccountDto;
import com.tih.core.paper.PaperDtos.PlaceOrderRequest;
import com.tih.core.paper.PaperDtos.PositionDto;
import com.tih.core.paper.PaperRepository;
import com.tih.core.risk.RiskDtos.PreTradeQuestionnaireDto;
import com.tih.core.risk.RiskDtos.RiskProfileDto;
import com.tih.core.risk.RiskDtos.RiskStatusDto;
import com.tih.core.risk.RiskDtos.SubmitQuestionnaireRequest;
import com.tih.core.risk.RiskDtos.UpdateRiskProfileRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RiskDisciplineService {

    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    private static final Set<String> VALID_SESSIONS = Set.of("ASIA", "LONDON", "NEW_YORK", "OFF_HOURS");
    private static final Set<String> UNHEALTHY_EMOTIONS = Set.of("TILTED", "REVENGE", "FOMO", "PANIC");

    private final RiskRepository riskRepository;
    private final PaperRepository paperRepository;
    private final StringRedisTemplate redisTemplate;
    private final RiskAuditLogger auditLogger;
    private final ObjectMapper objectMapper;

    public RiskDisciplineService(
            RiskRepository riskRepository,
            PaperRepository paperRepository,
            StringRedisTemplate redisTemplate,
            RiskAuditLogger auditLogger,
            ObjectMapper objectMapper) {
        this.riskRepository = riskRepository;
        this.paperRepository = paperRepository;
        this.redisTemplate = redisTemplate;
        this.auditLogger = auditLogger;
        this.objectMapper = objectMapper;
    }

    public static String resolveUtcSession(Instant utcNow) {
        int hour = utcNow.atZone(ZoneOffset.UTC).getHour();
        if (hour < 7) return "ASIA";
        if (hour < 12) return "LONDON";
        if (hour < 21) return "NEW_YORK";
        return "OFF_HOURS";
    }

    @Transactional
    public RiskStatusDto getRiskStatus(UUID userId, UUID accountId) {
        AccountDto account = requireOwnedAccount(userId, accountId);
        return buildStatus(account);
    }

    @Transactional
    public RiskStatusDto updateProfile(UUID userId, UUID accountId, UpdateRiskProfileRequest req) {
        AccountDto account = requireOwnedAccount(userId, accountId);
        List<String> cleanSessions = req.allowedSessions().stream()
                .map(s -> s.trim().toUpperCase())
                .filter(VALID_SESSIONS::contains)
                .distinct()
                .toList();
        if (cleanSessions.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "At least one valid trading session must be enabled");
        }
        UpdateRiskProfileRequest normalized = new UpdateRiskProfileRequest(
                req.maxRiskPerTradePct(),
                req.minRiskRewardRatio(),
                req.maxDailyLossPct(),
                req.maxDrawdownPct(),
                req.maxExposurePct(),
                req.consecutiveLossCooldownLimit(),
                req.cooldownMinutes(),
                req.maxTradesPerDay(),
                cleanSessions);
        RiskProfileDto updated = riskRepository.updateProfile(accountId, normalized);
        auditLogger.recordEvent(
                userId,
                "RISK_PROFILE_UPDATED",
                "INFO",
                Map.of(
                        "accountId", accountId.toString(),
                        "maxRiskPct", updated.maxRiskPerTradePct(),
                        "minRr", updated.minRiskRewardRatio(),
                        "maxTradesPerDay", updated.maxTradesPerDay()));
        return buildStatus(account);
    }

    @Transactional
    public RiskStatusDto setKillSwitch(UUID userId, UUID accountId, boolean active, String reason) {
        AccountDto account = requireOwnedAccount(userId, accountId);
        riskRepository.setKillSwitch(accountId, active);
        String key = killSwitchKey(accountId);
        if (active) {
            redisTemplate.opsForValue().set(key, "1");
        } else {
            redisTemplate.delete(key);
        }
        auditLogger.recordEvent(
                userId,
                active ? "KILL_SWITCH_ACTIVATED" : "KILL_SWITCH_CLEARED",
                active ? "WARN" : "INFO",
                Map.of(
                        "accountId", accountId.toString(),
                        "reason", reason != null ? reason : "Manual user action"));
        return buildStatus(account);
    }

    @Transactional
    public RiskStatusDto clearCooldown(UUID userId, UUID accountId) {
        AccountDto account = requireOwnedAccount(userId, accountId);
        redisTemplate.delete(cooldownKey(accountId));
        auditLogger.recordEvent(
                userId,
                "RISK_COOLDOWN_CLEARED",
                "INFO",
                Map.of("accountId", accountId.toString()));
        return buildStatus(account);
    }

    @Transactional
    public PreTradeQuestionnaireDto submitQuestionnaire(UUID userId, SubmitQuestionnaireRequest req) {
        requireOwnedAccount(userId, req.accountId());

        String symbol = req.symbol().trim().toUpperCase();
        String side = req.side().trim().toUpperCase();
        if (!Set.of("BUY", "SELL").contains(side)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Side must be BUY or SELL");
        }
        String thesis = req.setupThesis().trim();
        String invalidation = req.invalidationReason().trim();
        if (thesis.length() < 10) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Setup thesis must be at least 10 characters");
        }
        if (invalidation.length() < 5) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalidation reason must be at least 5 characters");
        }

        BigDecimal entry = req.plannedEntry();
        BigDecimal sl = req.plannedSl();
        BigDecimal tp = req.plannedTp();
        if ("BUY".equals(side)) {
            if (sl.compareTo(entry) >= 0 || tp.compareTo(entry) <= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "BUY plan requires SL < entry < TP");
            }
        } else {
            if (sl.compareTo(entry) <= 0 || tp.compareTo(entry) >= 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "SELL plan requires TP < entry < SL");
            }
        }

        BigDecimal risk = entry.subtract(sl).abs();
        BigDecimal reward = tp.subtract(entry).abs();
        BigDecimal rr = reward.divide(risk, 4, RoundingMode.HALF_UP);

        String emotion = req.emotionalState().trim().toUpperCase();
        boolean emotionHealthy = !UNHEALTHY_EMOTIONS.contains(emotion);
        String session = resolveUtcSession(Instant.now());

        PreTradeQuestionnaireDto created = riskRepository.insertQuestionnaire(
                new PreTradeQuestionnaireDto(
                        UUID.randomUUID(),
                        req.accountId(),
                        symbol,
                        side,
                        thesis,
                        invalidation,
                        entry,
                        sl,
                        tp,
                        rr,
                        emotion,
                        session,
                        emotionHealthy,
                        null,
                        Instant.now()));

        if (!emotionHealthy) {
            auditLogger.recordEvent(
                    userId,
                    "PRE_TRADE_QUESTIONNAIRE_BLOCKED",
                    "WARN",
                    Map.of(
                            "accountId", req.accountId().toString(),
                            "symbol", symbol,
                            "emotionalState", emotion));
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Discipline check blocked order: emotional state '" + emotion + "' is flagged as high-risk");
        }

        return created;
    }

    /**
     * Enforces mandatory backend risk and discipline controls on every exposure-increasing order,
     * even when called directly via HTTP APIs. Reduce-only exit orders remain permitted so traders
     * are never locked out of closing existing risk.
     */
    @Transactional
    public void validateExposureOrder(
            AccountDto account,
            PlaceOrderRequest req,
            BigDecimal refPrice,
            PositionDto existingOpenOnSymbol,
            List<PositionDto> allOpenPositions) {
        if (Boolean.TRUE.equals(req.reduceOnly())) {
            return;
        }
        String side = req.side().trim().toUpperCase();
        if (existingOpenOnSymbol != null) {
            boolean reducing = ("LONG".equals(existingOpenOnSymbol.side()) && "SELL".equals(side))
                    || ("SHORT".equals(existingOpenOnSymbol.side()) && "BUY".equals(side));
            if (reducing && req.qty().compareTo(existingOpenOnSymbol.qty()) <= 0) {
                return;
            }
        }

        UUID accountId = account.id();
        UUID userId = account.userId();
        RiskProfileDto profile = riskRepository.findOrCreateProfile(accountId);
        Instant now = Instant.now();
        String symbol = req.symbol().trim().toUpperCase();

        // 1. Emergency Kill Switch (<50ms Redis check + DB mirror)
        boolean redisKill = "1".equals(redisTemplate.opsForValue().get(killSwitchKey(accountId)));
        if (redisKill || profile.killSwitchActive()) {
            reject(userId, accountId, symbol, HttpStatus.FORBIDDEN, "KILL_SWITCH",
                    "Emergency Kill Switch is active; new risk orders are disabled");
        }

        // 2. Consecutive-Loss Cooldown
        Long cooldownTtl = redisTemplate.getExpire(cooldownKey(accountId));
        if (cooldownTtl != null && cooldownTtl > 0) {
            reject(userId, accountId, symbol, HttpStatus.TOO_MANY_REQUESTS, "CONSECUTIVE_LOSS_COOLDOWN",
                    "Consecutive-loss cooldown active (" + cooldownTtl + "s remaining)");
        }

        // 3. Allowed UTC Trading Session
        String currentSession = resolveUtcSession(now);
        if (!profile.allowedSessions().contains(currentSession)) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "SESSION_RESTRICTED",
                    "Trading session " + currentSession + " is disabled in your risk profile");
        }

        // 4. Overtrading Daily Limit
        Instant startOfDayUtc = startOfUtcDay(now);
        int tradesToday = riskRepository.countExposureOrdersToday(accountId, startOfDayUtc);
        if (tradesToday >= profile.maxTradesPerDay()) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "OVERTRADING_LIMIT",
                    "Daily trade limit reached (" + tradesToday + "/" + profile.maxTradesPerDay() + ")");
        }

        // 5. Daily Loss Limit
        BigDecimal dailyLossPct = computeDailyLossPct(account, startOfDayUtc);
        if (dailyLossPct.compareTo(profile.maxDailyLossPct()) >= 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "DAILY_LOSS_LIMIT",
                    "Daily loss limit reached (" + dailyLossPct + "% >= " + profile.maxDailyLossPct() + "%)");
        }

        // 6. Maximum Account Drawdown Limit
        BigDecimal drawdownPct = computeDrawdownPct(account);
        if (drawdownPct.compareTo(profile.maxDrawdownPct()) >= 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MAX_DRAWDOWN_LIMIT",
                    "Maximum account drawdown limit reached (" + drawdownPct + "% >= " + profile.maxDrawdownPct() + "%)");
        }

        // 7. Mandatory Pre-Trade Questionnaire + Minimum R:R Validation
        if (req.questionnaireId() == null) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MISSING_QUESTIONNAIRE",
                    "Mandatory pre-trade questionnaire is required before opening risk");
        }
        PreTradeQuestionnaireDto questionnaire = riskRepository.findQuestionnaireForAccount(req.questionnaireId(), accountId)
                .orElse(null);
        if (questionnaire == null) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_QUESTIONNAIRE",
                    "Pre-trade questionnaire was not found for this account");
        }
        if (questionnaire.consumedByOrderId() != null) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "QUESTIONNAIRE_REUSED",
                    "Pre-trade questionnaire has already been used by another order");
        }
        if (!questionnaire.symbol().equals(symbol) || !questionnaire.side().equals(side) || !questionnaire.checklistPassed()) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "QUESTIONNAIRE_MISMATCH",
                    "Pre-trade questionnaire symbol, side, or discipline checklist does not match this order");
        }
        if (questionnaire.calculatedRr().compareTo(profile.minRiskRewardRatio()) < 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MIN_RR_VIOLATION",
                    "Planned R:R (" + questionnaire.calculatedRr() + ") is below minimum (" + profile.minRiskRewardRatio() + ")");
        }

        // 8. Stop-Loss Mandatory & Max Risk Per Trade %
        if (req.stopLoss() == null || req.stopLoss().compareTo(BigDecimal.ZERO) <= 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "STOP_LOSS_REQUIRED",
                    "Stop-loss price is mandatory for risk-per-trade validation");
        }
        BigDecimal entryPrice = resolvePlannedEntryPrice(req, refPrice);
        BigDecimal riskUsd = req.qty().multiply(entryPrice.subtract(req.stopLoss()).abs());
        BigDecimal equity = account.equity().max(BigDecimal.ONE);
        BigDecimal riskPct = riskUsd.multiply(HUNDRED).divide(equity, 4, RoundingMode.HALF_UP);
        if (riskPct.compareTo(profile.maxRiskPerTradePct()) > 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MAX_RISK_PER_TRADE",
                    "Order risk " + riskPct + "% exceeds maximum " + profile.maxRiskPerTradePct() + "% per trade");
        }

        // Validate Order SL/TP R:R if Take-Profit supplied directly on the order
        if (req.takeProfit() != null && req.takeProfit().compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal slDist = entryPrice.subtract(req.stopLoss()).abs();
            BigDecimal tpDist = req.takeProfit().subtract(entryPrice).abs();
            if (slDist.compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal orderRr = tpDist.divide(slDist, 4, RoundingMode.HALF_UP);
                if (orderRr.compareTo(profile.minRiskRewardRatio()) < 0) {
                    reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MIN_RR_VIOLATION",
                            "Order R:R (" + orderRr + ") is below minimum (" + profile.minRiskRewardRatio() + ")");
                }
            }
        }

        // 9. Total Account Position Exposure Limit
        BigDecimal totalNotional = req.qty().multiply(entryPrice);
        for (PositionDto pos : allOpenPositions) {
            BigDecimal mark = resolveSymbolMarkPrice(pos.symbol()).orElse(pos.avgEntryPrice());
            totalNotional = totalNotional.add(pos.qty().multiply(mark));
        }
        BigDecimal exposurePct = totalNotional.multiply(HUNDRED).divide(equity, 4, RoundingMode.HALF_UP);
        if (exposurePct.compareTo(profile.maxExposurePct()) > 0) {
            reject(userId, accountId, symbol, HttpStatus.UNPROCESSABLE_ENTITY, "MAX_EXPOSURE_LIMIT",
                    "Total exposure " + exposurePct + "% exceeds maximum " + profile.maxExposurePct() + "%");
        }
    }

    @Transactional
    public void linkQuestionnaireToOrder(UUID questionnaireId, UUID orderId) {
        if (questionnaireId != null && orderId != null) {
            riskRepository.markQuestionnaireConsumed(questionnaireId, orderId);
        }
    }

    /**
     * Checks recent closed positions after a position exits and activates a Redis cooldown
     * if consecutive net losses meet or exceed the profile limit.
     */
    @Transactional
    public void evaluateCooldownAfterPositionClose(AccountDto account) {
        RiskProfileDto profile = riskRepository.findOrCreateProfile(account.id());
        int consecutive = countConsecutiveLosses(account.id(), profile.consecutiveLossCooldownLimit());
        if (consecutive >= profile.consecutiveLossCooldownLimit()) {
            redisTemplate.opsForValue().set(
                    cooldownKey(account.id()),
                    "1",
                    Duration.ofMinutes(profile.cooldownMinutes()));
            auditLogger.recordEvent(
                    account.userId(),
                    "CONSECUTIVE_LOSS_COOLDOWN_TRIGGERED",
                    "WARN",
                    Map.of(
                            "accountId", account.id().toString(),
                            "consecutiveLosses", consecutive,
                            "cooldownMinutes", profile.cooldownMinutes()));
        }
    }

    private RiskStatusDto buildStatus(AccountDto account) {
        UUID accountId = account.id();
        RiskProfileDto profile = riskRepository.findOrCreateProfile(accountId);
        Instant now = Instant.now();
        Instant startOfDay = startOfUtcDay(now);

        int tradesToday = riskRepository.countExposureOrdersToday(accountId, startOfDay);
        BigDecimal dailyPnl = riskRepository.sumDailyNetRealizedPnl(accountId, startOfDay)
                .setScale(4, RoundingMode.HALF_UP);
        BigDecimal dailyLossPct = computeDailyLossPct(account, startOfDay);
        BigDecimal drawdownPct = computeDrawdownPct(account);
        int consecutiveLosses = countConsecutiveLosses(accountId, Math.max(5, profile.consecutiveLossCooldownLimit()));

        Long ttl = redisTemplate.getExpire(cooldownKey(accountId));
        long cooldownRemaining = ttl != null && ttl > 0 ? ttl : 0L;
        boolean killActive = profile.killSwitchActive()
                || "1".equals(redisTemplate.opsForValue().get(killSwitchKey(accountId)));

        return new RiskStatusDto(
                profile,
                tradesToday,
                dailyPnl,
                dailyLossPct,
                drawdownPct,
                consecutiveLosses,
                cooldownRemaining > 0,
                cooldownRemaining,
                killActive,
                resolveUtcSession(now),
                riskRepository.findRecentQuestionnaires(accountId, 15));
    }

    private int countConsecutiveLosses(UUID accountId, int scanLimit) {
        List<BigDecimal> recent = riskRepository.findRecentClosedNetPnls(accountId, scanLimit);
        int count = 0;
        for (BigDecimal netPnl : recent) {
            if (netPnl != null && netPnl.compareTo(BigDecimal.ZERO) < 0) {
                count++;
            } else {
                break;
            }
        }
        return count;
    }

    private BigDecimal computeDailyLossPct(AccountDto account, Instant startOfDayUtc) {
        BigDecimal dailyNet = riskRepository.sumDailyNetRealizedPnl(account.id(), startOfDayUtc);
        if (dailyNet.compareTo(BigDecimal.ZERO) >= 0 || account.initialBalance().compareTo(BigDecimal.ZERO) <= 0) {
            return ZERO;
        }
        return dailyNet.abs().multiply(HUNDRED)
                .divide(account.initialBalance(), 4, RoundingMode.HALF_UP);
    }

    private static BigDecimal computeDrawdownPct(AccountDto account) {
        if (account.peakEquity().compareTo(BigDecimal.ZERO) <= 0) {
            return ZERO;
        }
        BigDecimal dd = account.peakEquity().subtract(account.equity()).max(BigDecimal.ZERO);
        return dd.multiply(HUNDRED).divide(account.peakEquity(), 4, RoundingMode.HALF_UP);
    }

    private static BigDecimal resolvePlannedEntryPrice(PlaceOrderRequest req, BigDecimal refPrice) {
        String type = req.orderType().trim().toUpperCase();
        if ("LIMIT".equals(type) && req.limitPrice() != null) return req.limitPrice();
        if ("STOP".equals(type) && req.triggerPrice() != null) return req.triggerPrice();
        return refPrice;
    }

    private static Instant startOfUtcDay(Instant now) {
        return now.atZone(ZoneOffset.UTC).toLocalDate().atStartOfDay(ZoneOffset.UTC).toInstant();
    }

    private AccountDto requireOwnedAccount(UUID userId, UUID accountId) {
        return paperRepository.findAccountsByUserId(userId).stream()
                .filter(a -> a.id().equals(accountId))
                .findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));
    }

    private void reject(
            UUID userId,
            UUID accountId,
            String symbol,
            HttpStatus status,
            String ruleCode,
            String message) {
        auditLogger.recordEvent(
                userId,
                "RISK_ORDER_REJECTED",
                "WARN",
                Map.of(
                        "accountId", accountId.toString(),
                        "symbol", symbol,
                        "ruleCode", ruleCode,
                        "reason", message));
        throw new ApiException(status, message);
    }

    private static String killSwitchKey(UUID accountId) {
        return "tih:killswitch:" + accountId;
    }

    private static String cooldownKey(UUID accountId) {
        return "tih:cooldown:" + accountId;
    }

    private java.util.Optional<BigDecimal> resolveSymbolMarkPrice(String symbol) {
        try {
            String json = redisTemplate.opsForValue().get("tih:tick:binance_perp:" + symbol);
            if (json != null && !json.isBlank()) {
                JsonNode node = objectMapper.readTree(json);
                for (String key : List.of("markPrice", "close", "price")) {
                    if (node.hasNonNull(key)) {
                        BigDecimal val = new BigDecimal(node.get(key).asText());
                        if (val.compareTo(BigDecimal.ZERO) > 0) {
                            return java.util.Optional.of(val);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to latest stored PostgreSQL candle close.
        }
        return paperRepository.findLatestCandleClose("binance_perp", symbol);
    }
}
