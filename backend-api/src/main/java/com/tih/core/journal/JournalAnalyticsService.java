package com.tih.core.journal;

import com.tih.core.common.ApiException;
import com.tih.core.journal.JournalDtos.CalendarDayDto;
import com.tih.core.journal.JournalDtos.ChartCommentDto;
import com.tih.core.journal.JournalDtos.CreateChartCommentRequest;
import com.tih.core.journal.JournalDtos.JournalEntryDto;
import com.tih.core.journal.JournalDtos.PortfolioAnalyticsDto;
import com.tih.core.journal.JournalDtos.SessionBreakdownDto;
import com.tih.core.journal.JournalDtos.UpdateJournalEntryRequest;
import com.tih.core.journal.JournalRepository.OpeningQuestionnaireContext;
import com.tih.core.paper.PaperDtos.AccountDto;
import com.tih.core.paper.PaperDtos.EquitySnapshotDto;
import com.tih.core.paper.PaperDtos.PositionDto;
import com.tih.core.paper.PaperRepository;
import com.tih.core.risk.RiskDisciplineService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class JournalAnalyticsService {

    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
    private static final int MAX_SCREENSHOT_DATA_LEN = 524_288;
    private static final List<String> SAFE_IMAGE_PREFIXES = List.of(
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/webp;base64,");

    private final JournalRepository journalRepository;
    private final PaperRepository paperRepository;

    public JournalAnalyticsService(
            JournalRepository journalRepository,
            PaperRepository paperRepository) {
        this.journalRepository = journalRepository;
        this.paperRepository = paperRepository;
    }

    @Transactional
    public void autoCreateEntryForClosedPosition(PositionDto closedPos) {
        if (closedPos == null || !"CLOSED".equals(closedPos.status())) return;

        var ctxOpt = journalRepository.findOpeningQuestionnaireContext(closedPos.id());

        String session = RiskDisciplineService.resolveUtcSession(closedPos.openedAt());
        String entryRationale = "Paper position opened on " + closedPos.symbol() + " (" + closedPos.side() + ")";
        List<String> violations = new ArrayList<>();
        int score = 100;

        if (ctxOpt.isPresent()) {
            OpeningQuestionnaireContext ctx = ctxOpt.get();
            session = ctx.sessionName();
            entryRationale = ctx.setupThesis() + " | Invalidation: " + ctx.invalidationReason();
            if (!ctx.checklistPassed()) {
                score -= 25;
                violations.add("PRE_TRADE_CHECKLIST_FAILED");
            }
            if (ctx.calculatedRr() != null && ctx.calculatedRr().compareTo(new BigDecimal("1.5")) < 0) {
                score -= 15;
                violations.add("LOW_PLANNED_RR");
            }
        } else {
            score -= 30;
            violations.add("NO_PRE_TRADE_QUESTIONNAIRE");
        }

        if (closedPos.sl() == null) {
            score -= 20;
            violations.add("MISSING_STOP_LOSS");
        }

        String exitRationale = "Closed at " + closedPos.avgExitPrice()
                + " | Realized: " + closedPos.realizedPnl()
                + " | Fees: " + closedPos.feesTotal();

        journalRepository.insertDraftJournalEntry(
                UUID.randomUUID(),
                closedPos.accountId(),
                closedPos.id(),
                "DISCRETIONARY",
                session,
                entryRationale,
                exitRationale,
                Math.max(0, Math.min(100, score)),
                violations);
    }

    @Transactional(readOnly = true)
    public List<JournalEntryDto> listEntries(UUID userId, UUID accountId) {
        requireOwnedAccount(userId, accountId);
        return journalRepository.findEntriesByAccount(accountId, 200);
    }

    @Transactional
    public JournalEntryDto updateEntry(UUID userId, UUID entryId, UpdateJournalEntryRequest req) {
        JournalEntryDto existing = journalRepository.findEntryByIdAndUserForUpdate(entryId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Journal entry not found"));

        String nextTag = (req.strategyTag() != null && !req.strategyTag().isBlank())
                ? req.strategyTag().trim().toUpperCase()
                : existing.strategyTag();
        String nextEntryRat = req.entryRationale() != null ? req.entryRationale().trim() : existing.entryRationale();
        String nextExitRat = req.exitRationale() != null ? req.exitRationale().trim() : existing.exitRationale();
        String nextNotes = req.notes() != null ? req.notes().trim() : existing.notes();
        String nextShotPath = req.screenshotPath() != null ? req.screenshotPath().trim() : existing.screenshotPath();
        String nextShotData = validateScreenshotData(req.screenshotData(), existing.screenshotData());

        boolean tagChanged = !java.util.Objects.equals(existing.strategyTag(), nextTag);
        boolean notesChanged = !java.util.Objects.equals(existing.notes(), nextNotes);
        if (tagChanged || notesChanged) {
            journalRepository.insertRevision(entryId, existing.strategyTag(), nextTag, existing.notes(), nextNotes);
        }

        journalRepository.updateEntryFields(
                entryId, nextTag, nextEntryRat, nextExitRat, nextNotes, nextShotPath, nextShotData);

        return journalRepository.findEntryByIdAndUserForUpdate(entryId, userId).orElse(existing);
    }

    @Transactional(readOnly = true)
    public PortfolioAnalyticsDto computeAnalytics(UUID userId, UUID accountId) {
        AccountDto account = requireOwnedAccount(userId, accountId);
        List<PositionDto> closedPositions = paperRepository.findClosedPositionsForAccount(accountId, 1000);
        List<PositionDto> openPositions = paperRepository.findOpenPositionsForAccount(accountId);
        List<EquitySnapshotDto> equityCurve = paperRepository.findAccountSnapshots(accountId, 1000);
        List<JournalEntryDto> entries = journalRepository.findEntriesByAccount(accountId, 1000);

        Map<UUID, JournalEntryDto> entryByPositionId = new LinkedHashMap<>();
        for (JournalEntryDto e : entries) {
            entryByPositionId.put(e.positionId(), e);
        }

        BigDecimal netClosedPnl = ZERO;
        BigDecimal totalFees = ZERO;
        BigDecimal totalFunding = ZERO;
        BigDecimal grossProfit = ZERO;
        BigDecimal grossLossAbs = ZERO;
        int wins = 0;
        int losses = 0;

        List<Double> tradeReturns = new ArrayList<>();
        double denom = Math.max(1.0, account.initialBalance().doubleValue());

        Map<String, List<JournalAggregateItem>> bySession = new LinkedHashMap<>();
        Map<String, List<JournalAggregateItem>> byCalendar = new TreeMap<>();
        int disciplineSum = 0;
        int disciplineCount = 0;

        for (PositionDto pos : closedPositions) {
            BigDecimal net = pos.realizedPnl().subtract(pos.feesTotal()).subtract(pos.fundingTotal());
            netClosedPnl = netClosedPnl.add(net);
            totalFees = totalFees.add(pos.feesTotal());
            totalFunding = totalFunding.add(pos.fundingTotal());
            tradeReturns.add(net.doubleValue() / denom);

            boolean isWin = net.compareTo(BigDecimal.ZERO) > 0;
            if (isWin) {
                wins++;
                grossProfit = grossProfit.add(net);
            } else {
                losses++;
                grossLossAbs = grossLossAbs.add(net.abs());
            }

            JournalEntryDto j = entryByPositionId.get(pos.id());
            String session = j != null ? j.sessionName() : RiskDisciplineService.resolveUtcSession(pos.openedAt());
            if (j != null) {
                disciplineSum += j.disciplineScore();
                disciplineCount++;
            }

            bySession.computeIfAbsent(session, k -> new ArrayList<>())
                    .add(new JournalAggregateItem(net, isWin));

            Instant closeTime = pos.closedAt() != null ? pos.closedAt() : pos.openedAt();
            String dateKey = closeTime.atZone(ZoneOffset.UTC).toLocalDate().toString();
            byCalendar.computeIfAbsent(dateKey, k -> new ArrayList<>())
                    .add(new JournalAggregateItem(net, isWin));
        }

        BigDecimal openUnrealized = openPositions.stream()
                .map(PositionDto::unrealizedPnl)
                .reduce(ZERO, BigDecimal::add);

        int totalClosed = closedPositions.size();
        BigDecimal winRatePct = totalClosed > 0
                ? BigDecimal.valueOf(wins).multiply(HUNDRED)
                        .divide(BigDecimal.valueOf(totalClosed), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        BigDecimal profitFactor;
        if (grossLossAbs.compareTo(BigDecimal.ZERO) > 0) {
            profitFactor = grossProfit.divide(grossLossAbs, 2, RoundingMode.HALF_UP);
        } else if (grossProfit.compareTo(BigDecimal.ZERO) > 0) {
            profitFactor = new BigDecimal("99.99");
        } else {
            profitFactor = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }

        BigDecimal expectancyUsd = totalClosed > 0
                ? netClosedPnl.divide(BigDecimal.valueOf(totalClosed), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        BigDecimal sharpe = computeSharpe(tradeReturns);
        BigDecimal sortino = computeSortino(tradeReturns);
        BigDecimal maxDrawdownPct = computeMaxDrawdownPct(equityCurve);
        BigDecimal avgDiscipline = disciplineCount > 0
                ? BigDecimal.valueOf(disciplineSum).divide(BigDecimal.valueOf(disciplineCount), 1, RoundingMode.HALF_UP)
                : new BigDecimal("100.0");

        List<SessionBreakdownDto> sessionBreakdown = bySession.entrySet().stream()
                .map(e -> {
                    int cnt = e.getValue().size();
                    int w = (int) e.getValue().stream().filter(i -> i.win).count();
                    BigDecimal sum = e.getValue().stream().map(i -> i.net).reduce(ZERO, BigDecimal::add);
                    BigDecimal wr = BigDecimal.valueOf(w).multiply(HUNDRED)
                            .divide(BigDecimal.valueOf(cnt), 2, RoundingMode.HALF_UP);
                    BigDecimal avg = sum.divide(BigDecimal.valueOf(cnt), 2, RoundingMode.HALF_UP);
                    return new SessionBreakdownDto(e.getKey(), cnt, w, wr, scale4(sum), avg);
                })
                .toList();

        List<CalendarDayDto> calendarDays = byCalendar.entrySet().stream()
                .map(e -> {
                    int cnt = e.getValue().size();
                    int w = (int) e.getValue().stream().filter(i -> i.win).count();
                    BigDecimal sum = e.getValue().stream().map(i -> i.net).reduce(ZERO, BigDecimal::add);
                    return new CalendarDayDto(e.getKey(), cnt, w, scale4(sum));
                })
                .toList();

        return new PortfolioAnalyticsDto(
                accountId,
                account.initialBalance(),
                account.balance(),
                account.equity(),
                scale4(netClosedPnl),
                scale4(openUnrealized),
                scale4(totalFees),
                scale4(totalFunding),
                totalClosed,
                wins,
                losses,
                winRatePct,
                profitFactor,
                expectancyUsd,
                sharpe,
                sortino,
                maxDrawdownPct,
                avgDiscipline,
                equityCurve,
                sessionBreakdown,
                calendarDays);
    }

    @Transactional(readOnly = true)
    public List<ChartCommentDto> listComments(UUID userId, String symbol) {
        return journalRepository.findCommentsByUser(userId, symbol);
    }

    @Transactional
    public ChartCommentDto addComment(UUID userId, CreateChartCommentRequest req) {
        if (req.accountId() != null) {
            requireOwnedAccount(userId, req.accountId());
        }
        ChartCommentDto created = new ChartCommentDto(
                UUID.randomUUID(),
                userId,
                req.accountId(),
                req.symbol().trim().toUpperCase(),
                req.tsUtc(),
                req.price(),
                req.positionId(),
                req.category().trim().toLowerCase(),
                req.body().trim(),
                req.diagnosticReply() != null ? req.diagnosticReply().trim() : null,
                false,
                Instant.now());
        return journalRepository.insertComment(created);
    }

    @Transactional
    public ChartCommentDto toggleCommentResolved(UUID userId, UUID commentId) {
        ChartCommentDto existing = journalRepository.findCommentByIdAndUser(commentId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Chart comment not found"));
        boolean next = !existing.resolved();
        journalRepository.setCommentResolved(commentId, userId, next);
        return journalRepository.findCommentByIdAndUser(commentId, userId).orElse(existing);
    }

    @Transactional
    public void deleteComment(UUID userId, UUID commentId) {
        journalRepository.deleteComment(commentId, userId);
    }

    private AccountDto requireOwnedAccount(UUID userId, UUID accountId) {
        return paperRepository.findAccountsByUserId(userId).stream()
                .filter(a -> a.id().equals(accountId))
                .findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Trading account not found"));
    }

    private static String validateScreenshotData(String incoming, String fallback) {
        if (incoming == null) return fallback;
        String trimmed = incoming.trim();
        if (trimmed.isEmpty()) return null;
        if (trimmed.length() > MAX_SCREENSHOT_DATA_LEN) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Screenshot exceeds 512KB limit");
        }
        boolean safePrefix = SAFE_IMAGE_PREFIXES.stream().anyMatch(trimmed::startsWith);
        if (!safePrefix) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "Screenshot must be a valid PNG, JPEG, or WebP base64 data URI");
        }
        return trimmed;
    }

    private static BigDecimal computeSharpe(List<Double> returns) {
        if (returns.size() < 2) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        double mean = returns.stream().mapToDouble(Double::doubleValue).average().orElse(0.0);
        double variance = returns.stream()
                .mapToDouble(r -> Math.pow(r - mean, 2))
                .sum() / (returns.size() - 1);
        double std = Math.sqrt(variance);
        if (std <= 1e-12) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        double raw = (mean / std) * Math.sqrt(returns.size());
        return BigDecimal.valueOf(raw).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal computeSortino(List<Double> returns) {
        if (returns.size() < 2) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        double mean = returns.stream().mapToDouble(Double::doubleValue).average().orElse(0.0);
        double downSumSq = returns.stream()
                .filter(r -> r < 0.0)
                .mapToDouble(r -> r * r)
                .sum();
        double downDev = Math.sqrt(downSumSq / returns.size());
        if (downDev <= 1e-12) {
            return mean > 0 ? new BigDecimal("9.99") : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        double raw = (mean / downDev) * Math.sqrt(returns.size());
        return BigDecimal.valueOf(raw).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal computeMaxDrawdownPct(List<EquitySnapshotDto> curve) {
        if (curve.isEmpty()) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal peak = BigDecimal.ZERO;
        BigDecimal maxDd = BigDecimal.ZERO;
        for (EquitySnapshotDto pt : curve) {
            if (pt.equity().compareTo(peak) > 0) {
                peak = pt.equity();
            }
            if (peak.compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal dd = peak.subtract(pt.equity()).max(BigDecimal.ZERO)
                        .multiply(HUNDRED)
                        .divide(peak, 4, RoundingMode.HALF_UP);
                if (dd.compareTo(maxDd) > 0) {
                    maxDd = dd;
                }
            }
        }
        return maxDd.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale4(BigDecimal v) {
        return v.setScale(4, RoundingMode.HALF_UP);
    }

    private record JournalAggregateItem(BigDecimal net, boolean win) {}
}
