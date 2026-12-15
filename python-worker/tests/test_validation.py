from dataclasses import asdict
import psycopg
from app.config import settings
from app.quant.backtester import run_event_driven_backtest
from app.quant.models import CostConfig
from app.quant.strategy import get_strategy
from app.quant.validation import (
    list_experiments_from_postgres,
    run_monte_carlo,
    run_purged_cv,
    run_sensitivity_and_pbo,
    run_walk_forward,
    save_experiment_to_postgres,
)
from tests.test_backtester import _make_wave_bars


def test_walk_forward_purged_cv_monte_carlo_and_pbo() -> None:
    bars = _make_wave_bars(180)
    strat = get_strategy("EMA_CROSS")
    params = {"fast_period": 8, "slow_period": 18, "rsi_period": 10}
    costs = CostConfig()

    base = run_event_driven_backtest(bars, strat, params, costs)
    wf = run_walk_forward(bars, strat, params, costs, "BTCUSDT", "15m", n_folds=3)
    assert len(wf["folds"]) >= 2

    cv = run_purged_cv(bars, strat, params, costs, "BTCUSDT", "15m", n_splits=4, purge_bars=5, embargo_bars=5)
    assert len(cv["folds"]) == 4
    assert cv["folds"][1]["purgedAndEmbargoedBars"] == 10

    mc_1 = run_monte_carlo([t.net_pnl for t in base.trades], iterations=150, seed=7)
    mc_2 = run_monte_carlo([t.net_pnl for t in base.trades], iterations=150, seed=7)
    assert mc_1 == mc_2
    assert mc_1["p5ReturnPct"] <= mc_1["medianReturnPct"] <= mc_1["p95ReturnPct"]

    sensitivity, pbo = run_sensitivity_and_pbo(bars, strat, params, costs, "BTCUSDT", "15m")
    assert len(sensitivity) >= 4
    assert 0.0 <= pbo <= 1.0


def test_experiment_persists_reproducibly_in_postgres() -> None:
    bars = _make_wave_bars(150)
    strat = get_strategy("RSI_MEAN_REVERSION")
    params = strat.merge_params({"rsi_period": 10, "oversold": 35.0, "overbought": 65.0})
    costs = CostConfig()
    res = run_event_driven_backtest(bars, strat, params, costs, "ETHUSDT", "15m")
    metrics = {
        "tradesCount": res.trades_count,
        "winRatePct": res.win_rate_pct,
        "profitFactor": res.profit_factor,
        "netProfitUsd": res.net_profit_usd,
        "sharpeRatio": res.sharpe_ratio,
        "sortinoRatio": res.sortino_ratio,
        "maxDrawdownPct": res.max_drawdown_pct,
    }
    exp_id = save_experiment_to_postgres(
        settings.postgres_dsn,
        strategy_code=strat.code,
        user_id=None,
        symbol="ETHUSDT",
        timeframe="15m",
        start_utc=bars[0].ts_utc,
        end_utc=bars[-1].ts_utc,
        config_hash=res.config_hash,
        params=params,
        metrics=metrics,
        walk_forward={"isOosValidated": True},
        purged_cv={"meanOosSharpe": res.sharpe_ratio},
        monte_carlo={"iterations": 50},
        sensitivity=[],
        pbo_score=0.25,
        is_oos_validated=True,
    )
    try:
        saved = list_experiments_from_postgres(settings.postgres_dsn, user_id=None, limit=20)
        matched = [x for x in saved if x["id"] == exp_id]
        assert len(matched) == 1
        assert matched[0]["configHash"] == res.config_hash
        assert matched[0]["strategyCode"] == "RSI_MEAN_REVERSION"
    finally:
        with psycopg.connect(settings.postgres_dsn) as conn:
            conn.execute("DELETE FROM backtest_experiments WHERE id = %s", (exp_id,))
            conn.commit()
