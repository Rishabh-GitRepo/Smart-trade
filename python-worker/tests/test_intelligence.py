from datetime import datetime, timedelta, timezone
import math
import psycopg
from app.config import settings
from app.intelligence.evaluator import evaluate_market_intelligence, save_intelligence_to_postgres
from app.intelligence.regime import classify_market_regime
from app.quant.models import Bar


def _make_uptrend_bars(count: int = 120) -> list[Bar]:
    start = datetime(2026, 2, 1, 0, 0, tzinfo=timezone.utc)
    bars: list[Bar] = []
    # Clean 6-bar impulse (+300/+300/+300) -> pullback (-200/-200/-100) staircase: guaranteed HH + HL
    deltas = (300.0, 300.0, 300.0, -200.0, -200.0, -100.0)
    price = 40000.0
    for i in range(count):
        step = deltas[i % 6]
        o = price
        c = o + step
        h = max(o, c) + 25.0
        l = min(o, c) - 25.0
        bars.append(Bar(start + timedelta(minutes=15 * i), o, h, l, c, 200.0))
        price = c
    return bars


def _make_ranging_bars(count: int = 120) -> list[Bar]:
    start = datetime(2026, 2, 1, 0, 0, tzinfo=timezone.utc)
    bars: list[Bar] = []
    base = 50000.0
    for i in range(count):
        o = base + math.sin(i / 2.5) * 400.0
        c = base + math.sin((i + 1) / 2.5) * 400.0
        h = max(o, c) + 60.0
        l = min(o, c) - 60.0
        bars.append(Bar(start + timedelta(minutes=15 * i), o, h, l, c, 150.0))
    return bars


def test_regime_classifiers_select_strategy_for_trend_and_range() -> None:
    bull = _make_uptrend_bars(100)
    bull_report = evaluate_market_intelligence(bull, symbol="BTCUSDT", timeframe="15m")
    assert bull_report["trendState"] == "BULLISH"
    assert bull_report["structureBias"] == "HIGHER_HIGHS"
    assert bull_report["recommendedStrategy"] == "EMA_CROSS"

    rng = _make_ranging_bars(100)
    rng_report = evaluate_market_intelligence(rng, symbol="ETHUSDT", timeframe="15m")
    assert rng_report["trendState"] == "RANGING"
    assert rng_report["recommendedStrategy"] == "RSI_MEAN_REVERSION"


def test_regime_classification_is_causal_and_flags_insufficient_evidence() -> None:
    bars = _make_ranging_bars(55)
    early_a = classify_market_regime(bars[:40], "SOLUSDT", "15m")
    mutated = list(bars)
    for i in range(40, len(mutated)):
        b = mutated[i]
        mutated[i] = Bar(b.ts_utc, b.open * 0.5, b.high * 0.6, b.low * 0.4, b.close * 0.45, b.volume)
    early_b = classify_market_regime(mutated[:40], "SOLUSDT", "15m")
    assert early_a == early_b

    short_report = evaluate_market_intelligence(bars, symbol="SOLUSDT", timeframe="15m")
    assert short_report["insufficientEvidence"] is True
    assert short_report["calibratedWinProb"] == 0.5
    assert short_report["confidenceLow"] == 0.0
    assert short_report["confidenceHigh"] == 1.0


def test_market_regime_persists_in_postgres() -> None:
    bars = _make_uptrend_bars(110)
    report = evaluate_market_intelligence(bars, symbol="BTCUSDT", timeframe="1h")
    saved_id = save_intelligence_to_postgres(settings.postgres_dsn, report)
    try:
        with psycopg.connect(settings.postgres_dsn) as conn:
            row = conn.execute(
                "SELECT symbol, timeframe, trend_state, recommended_strategy, insufficient_evidence "
                "FROM market_regimes WHERE id = %s",
                (saved_id,),
            ).fetchone()
            assert row is not None
            assert row[0] == "BTCUSDT"
            assert row[1] == "1h"
            assert row[2] == "BULLISH"
            assert row[3] == "EMA_CROSS"
    finally:
        with psycopg.connect(settings.postgres_dsn) as conn:
            conn.execute("DELETE FROM market_regimes WHERE id = %s", (saved_id,))
            conn.commit()
