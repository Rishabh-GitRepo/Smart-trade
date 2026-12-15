import json
import math
from typing import Any, Sequence
import uuid
import psycopg
from app.intelligence.regime import RegimeClassification, classify_market_regime
from app.quant.backtester import run_event_driven_backtest
from app.quant.models import Bar, CostConfig
from app.quant.strategy import get_strategy, list_strategies

MIN_OOS_TRADES_FOR_EVIDENCE = 12


def wilson_confidence_interval(wins: int, total: int, z: float = 1.96) -> tuple[float, float]:
    if total <= 0:
        return 0.0, 1.0
    p = wins / total
    denom = 1.0 + (z * z) / total
    center = (p + (z * z) / (2.0 * total)) / denom
    half_width = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * total)) / total)) / denom
    return round(max(0.0, center - half_width), 4), round(min(1.0, center + half_width), 4)


def select_strategy_for_regime(regime: RegimeClassification) -> tuple[str, str]:
    if regime.trend_state in ("BULLISH", "BEARISH"):
        return (
            "EMA_CROSS",
            f"Trend state is {regime.trend_state} (slope t={regime.slope_t_stat}, structure={regime.structure_bias}); "
            f"momentum-following EMA_CROSS selected over mean reversion.",
        )
    return (
        "RSI_MEAN_REVERSION",
        f"Market is {regime.trend_state} ({regime.volatility_state} vol, structure={regime.structure_bias}); "
        f"mean-reverting RSI_MEAN_REVERSION selected over trend breakout.",
    )


def evaluate_market_intelligence(
    bars: Sequence[Bar],
    symbol: str = "BTCUSDT",
    timeframe: str = "15m",
    costs: CostConfig = CostConfig(),
) -> dict[str, Any]:
    regime = classify_market_regime(bars, symbol=symbol, timeframe=timeframe)
    rec_code, selection_reason = select_strategy_for_regime(regime)

    # Split out-of-sample tail chronologically (strict holdout, zero leakage)
    split_idx = int(len(bars) * 0.60)
    oos_bars = bars[split_idx:]
    candidate_evals: list[dict[str, Any]] = []

    for meta in list_strategies():
        code = meta["code"]
        strat = get_strategy(code)
        params = strat.merge_params(None)

        if len(oos_bars) < 30:
            candidate_evals.append({
                "strategyCode": code,
                "strategyName": strat.name,
                "oosTrades": 0,
                "oosWinRatePct": 0.0,
                "oosProfitFactor": 0.0,
                "oosReturnPct": 0.0,
                "calibratedWinProb": 0.5,
                "confidenceLow": 0.0,
                "confidenceHigh": 1.0,
                "brierScore": 0.25,
                "insufficientEvidence": True,
                "evidenceNote": "Insufficient out-of-sample window (< 30 OOS bars).",
            })
            continue

        oos_res = run_event_driven_backtest(
            oos_bars,
            strat,
            params,
            costs,
            symbol=symbol,
            timeframe=timeframe,
            min_bars=30,
        )
        n_trades = oos_res.trades_count
        wins = oos_res.wins
        # Laplace-smoothed probability shrinkage toward 0.50 prior to prevent small-sample overconfidence
        calibrated_p = round((wins + 1.0) / (n_trades + 2.0), 4)
        ci_low, ci_high = wilson_confidence_interval(wins, n_trades)
        brier = (
            round(
                sum(
                    (calibrated_p - (1.0 if t.net_pnl > 0 else 0.0)) ** 2
                    for t in oos_res.trades
                )
                / n_trades,
                4,
            )
            if n_trades > 0
            else 0.25
        )

        insufficient = (
            n_trades < MIN_OOS_TRADES_FOR_EVIDENCE
            or oos_res.profit_factor <= 1.0
            or ci_high <= 0.50
        )
        if n_trades < MIN_OOS_TRADES_FOR_EVIDENCE:
            note = (
                f"Insufficient OOS statistical evidence: {n_trades} trades "
                f"(require >= {MIN_OOS_TRADES_FOR_EVIDENCE}); probability shrunk toward 0.50 prior."
            )
        elif oos_res.profit_factor <= 1.0:
            note = (
                f"OOS statistical baseline not profitable net of costs "
                f"(PF={oos_res.profit_factor}, return={oos_res.total_return_pct}%)."
            )
        else:
            note = (
                f"Validated statistical baseline across {n_trades} OOS trades: "
                f"PF={oos_res.profit_factor}, calibrated P(win)={calibrated_p:.2f} "
                f"(95% CI [{ci_low:.2f}, {ci_high:.2f}])."
            )

        candidate_evals.append({
            "strategyCode": code,
            "strategyName": strat.name,
            "oosTrades": n_trades,
            "oosWinRatePct": oos_res.win_rate_pct,
            "oosProfitFactor": oos_res.profit_factor,
            "oosReturnPct": oos_res.total_return_pct,
            "calibratedWinProb": calibrated_p,
            "confidenceLow": ci_low,
            "confidenceHigh": ci_high,
            "brierScore": brier,
            "insufficientEvidence": insufficient,
            "evidenceNote": note,
        })

    primary = next(
        (c for c in candidate_evals if c["strategyCode"] == rec_code),
        candidate_evals[0],
    )

    return {
        "symbol": regime.symbol,
        "timeframe": regime.timeframe,
        "tsUtc": regime.ts_utc,
        "regimeLabel": regime.regime_label,
        "volatilityState": regime.volatility_state,
        "trendState": regime.trend_state,
        "structureBias": regime.structure_bias,
        "atrPct": regime.atr_pct,
        "realizedVolPct": regime.realized_vol_pct,
        "slopeTStat": regime.slope_t_stat,
        "rsi14": regime.rsi_14,
        "recommendedStrategy": rec_code,
        "selectionReason": selection_reason,
        "calibratedWinProb": primary["calibratedWinProb"],
        "confidenceLow": primary["confidenceLow"],
        "confidenceHigh": primary["confidenceHigh"],
        "brierScore": primary["brierScore"],
        "oosSampleCount": primary["oosTrades"],
        "insufficientEvidence": primary["insufficientEvidence"],
        "evidenceSummary": primary["evidenceNote"],
        "candidates": candidate_evals,
    }


def save_intelligence_to_postgres(dsn: str, report: dict[str, Any]) -> str:
    row_id = str(uuid.uuid4())
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO market_regimes (
                    id, symbol, timeframe, ts_utc, regime_label, volatility_state, trend_state,
                    structure_bias, recommended_strategy, calibrated_win_prob, confidence_low,
                    confidence_high, brier_score, oos_sample_count, insufficient_evidence,
                    evidence_summary, details_json
                ) VALUES (
                    %s, %s, %s, %s::timestamptz, %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s::jsonb
                )
                """,
                (
                    row_id,
                    report["symbol"],
                    report["timeframe"],
                    report["tsUtc"],
                    report["regimeLabel"],
                    report["volatilityState"],
                    report["trendState"],
                    report["structureBias"],
                    report["recommendedStrategy"],
                    report["calibratedWinProb"],
                    report["confidenceLow"],
                    report["confidenceHigh"],
                    report["brierScore"],
                    report["oosSampleCount"],
                    report["insufficientEvidence"],
                    report["evidenceSummary"],
                    json.dumps(report),
                ),
            )
        conn.commit()
    return row_id
