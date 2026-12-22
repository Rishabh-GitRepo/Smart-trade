from datetime import datetime, timedelta, timezone
import math
import pytest
from app.quant.backtester import run_event_driven_backtest
from app.quant.data_validator import HistoricalDataError, validate_historical_bars
from app.quant.models import Bar, CostConfig
from app.quant.strategy import get_strategy


def _make_wave_bars(count: int = 120) -> list[Bar]:
    start = datetime(2026, 1, 1, 0, 0, tzinfo=timezone.utc)
    bars: list[Bar] = []
    price = 50000.0
    for i in range(count):
        # Smooth multi-cycle wave so EMA crossovers & RSI swings occur naturally
        drift = math.sin(i / 6.0) * 320.0 + (25.0 if i > count // 2 else -15.0)
        o = price
        c = max(1000.0, o + drift)
        h = max(o, c) + 80.0
        l = min(o, c) - 80.0
        bars.append(
            Bar(
                ts_utc=start + timedelta(minutes=15 * i),
                open=round(o, 2),
                high=round(h, 2),
                low=round(l, 2),
                close=round(c, 2),
                volume=100.0 + (i % 7) * 10.0,
                funding_rate=0.0001,
            )
        )
        price = c
    return bars


def test_data_validator_rejects_duplicate_and_inconsistent_bars() -> None:
    bars = _make_wave_bars(40)
    assert len(validate_historical_bars(bars, "15m")) == 40

    bad_order = list(bars)
    bad_order[10] = bad_order[9]
    with pytest.raises(HistoricalDataError):
        validate_historical_bars(bad_order, "15m")

    bad_env = list(bars)
    b = bad_env[5]
    bad_env[5] = Bar(b.ts_utc, b.open, b.low - 10.0, b.low, b.close, b.volume)
    with pytest.raises(HistoricalDataError):
        validate_historical_bars(bad_env, "15m")


def test_zero_lookahead_future_mutation_leaves_past_trades_identical() -> None:
    base_bars = _make_wave_bars(120)
    mutated_bars = list(base_bars)
    cutoff = 75
    for i in range(cutoff, len(mutated_bars)):
        b = mutated_bars[i]
        mutated_bars[i] = Bar(
            ts_utc=b.ts_utc,
            open=b.open * 1.4,
            high=b.high * 1.45,
            low=b.low * 1.3,
            close=b.close * 1.38,
            volume=b.volume * 5.0,
            funding_rate=b.funding_rate,
        )

    strat = get_strategy("EMA_CROSS")
    params = {"fast_period": 8, "slow_period": 18, "rsi_period": 10}
    res_a = run_event_driven_backtest(base_bars, strat, params)
    res_b = run_event_driven_backtest(mutated_bars, strat, params)

    early_a = [t for t in res_a.trades if t.exit_idx < cutoff]
    early_b = [t for t in res_b.trades if t.exit_idx < cutoff]
    assert len(early_a) > 0
    assert early_a == early_b
    assert res_a.equity_curve[:cutoff] == res_b.equity_curve[:cutoff]


def test_reconciles_fees_slippage_funding_and_is_reproducible() -> None:
    bars = _make_wave_bars(120)
    strat = get_strategy("EMA_CROSS")
    params = {"fast_period": 8, "slow_period": 18, "rsi_period": 10}

    zero_costs = CostConfig(
        initial_capital=10000.0,
        taker_fee_bps=0.0,
        slippage_bps=0.0,
        funding_rate_per_8h=0.0,
        position_fraction=0.5,
    )
    # Zero out bar-level funding for frictionless comparison
    bars_no_fr = [Bar(b.ts_utc, b.open, b.high, b.low, b.close, b.volume, 0.0) for b in bars]
    res_free = run_event_driven_backtest(bars_no_fr, strat, params, zero_costs)

    real_costs = CostConfig(
        initial_capital=10000.0,
        taker_fee_bps=5.0,
        slippage_bps=2.0,
        funding_rate_per_8h=0.0001,
        position_fraction=0.5,
    )
    res_real_1 = run_event_driven_backtest(bars, strat, params, real_costs)
    res_real_2 = run_event_driven_backtest(bars, strat, params, real_costs)

    assert res_real_1.config_hash == res_real_2.config_hash
    assert res_real_1.trades == res_real_2.trades
    assert res_real_1.trades_count > 0
    assert res_real_1.total_fees_usd > 0
    assert res_real_1.total_slippage_usd > 0
    assert res_real_1.net_profit_usd < res_free.net_profit_usd

    # Net profit must reconcile against initial capital & costs within rounding tolerance
    assert abs((10000.0 + res_real_1.net_profit_usd) - res_real_1.ending_equity) <= 0.05
    expected_net = (
        res_real_1.gross_profit_usd
        - res_real_1.total_fees_usd
        - res_real_1.total_slippage_usd
        - res_real_1.total_funding_usd
    )
    assert abs(expected_net - res_real_1.net_profit_usd) <= 0.25


def test_additional_strategies_are_registered_and_strictly_causal() -> None:
    base_bars = _make_wave_bars(160)
    mutated_bars = list(base_bars)
    cutoff = 95
    for i in range(cutoff, len(mutated_bars)):
        b = mutated_bars[i]
        mutated_bars[i] = Bar(
            ts_utc=b.ts_utc,
            open=b.open * 1.25,
            high=b.high * 1.30,
            low=b.low * 1.15,
            close=b.close * 1.22,
            volume=b.volume * 2.0,
            funding_rate=b.funding_rate,
        )

    for code in ("MACD_TREND", "BOLLINGER_REVERSION", "DONCHIAN_BREAKOUT"):
        strat = get_strategy(code)
        res_a = run_event_driven_backtest(base_bars, strat, strat.default_params)
        res_b = run_event_driven_backtest(mutated_bars, strat, strat.default_params)
        early_a = [t for t in res_a.trades if t.exit_idx < cutoff]
        early_b = [t for t in res_b.trades if t.exit_idx < cutoff]
        assert early_a == early_b
        assert res_a.equity_curve[:cutoff] == res_b.equity_curve[:cutoff]

