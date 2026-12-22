import itertools
import json
import math
import random
from typing import Any, Sequence
import uuid
import psycopg
from app.quant.backtester import run_event_driven_backtest
from app.quant.models import Bar, CostConfig
from app.quant.strategy import Strategy, get_strategy


def run_walk_forward(
    bars: Sequence[Bar],
    strategy: Strategy,
    params: dict[str, Any],
    costs: CostConfig,
    symbol: str,
    timeframe: str,
    n_folds: int = 3,
    train_ratio: float = 0.70,
) -> dict[str, Any]:
    total = len(bars)
    if total < 90:
        return {
            "folds": [],
            "meanOosReturnPct": 0.0,
            "meanOosSharpe": 0.0,
            "isOosValidated": False,
            "note": "Requires >= 90 bars for multi-fold walk-forward validation.",
        }

    fold_size = max(40, total // n_folds)
    folds: list[dict[str, Any]] = []

    for f in range(n_folds):
        start_idx = f * (fold_size // 2) if f * (fold_size // 2) + fold_size <= total else max(0, total - fold_size)
        end_idx = min(total, start_idx + fold_size)
        window = bars[start_idx:end_idx]
        split = int(len(window) * train_ratio)
        if split < 30 or (len(window) - split) < 15:
            continue

        is_slice = window[:split]
        oos_slice = window[split:]
        is_res = run_event_driven_backtest(is_slice, strategy, params, costs, symbol, timeframe, min_bars=25)
        oos_res = run_event_driven_backtest(oos_slice, strategy, params, costs, symbol, timeframe, min_bars=15)

        folds.append({
            "fold": len(folds) + 1,
            "isBars": len(is_slice),
            "oosBars": len(oos_slice),
            "isReturnPct": is_res.total_return_pct,
            "isSharpe": is_res.sharpe_ratio,
            "oosReturnPct": oos_res.total_return_pct,
            "oosSharpe": oos_res.sharpe_ratio,
            "oosTrades": oos_res.trades_count,
        })

    if not folds:
        return {
            "folds": [],
            "meanOosReturnPct": 0.0,
            "meanOosSharpe": 0.0,
            "isOosValidated": False,
        }

    mean_ret = round(sum(x["oosReturnPct"] for x in folds) / len(folds), 2)
    mean_sharpe = round(sum(x["oosSharpe"] for x in folds) / len(folds), 2)
    validated = any(x["oosTrades"] > 0 for x in folds) and mean_ret > 0.0
    return {
        "folds": folds,
        "meanOosReturnPct": mean_ret,
        "meanOosSharpe": mean_sharpe,
        "isOosValidated": validated,
    }


def run_purged_cv(
    bars: Sequence[Bar],
    strategy: Strategy,
    params: dict[str, Any],
    costs: CostConfig,
    symbol: str,
    timeframe: str,
    n_splits: int = 4,
    purge_bars: int = 4,
    embargo_bars: int = 4,
) -> dict[str, Any]:
    total = len(bars)
    if total < n_splits * 20:
        return {
            "nSplits": n_splits,
            "purgeBars": purge_bars,
            "embargoBars": embargo_bars,
            "folds": [],
            "meanOosSharpe": 0.0,
        }

    block = total // n_splits
    folds: list[dict[str, Any]] = []

    for idx in range(n_splits):
        t_start = idx * block
        t_end = (idx + 1) * block if idx < n_splits - 1 else total
        test_slice = bars[t_start:t_end]
        purge_start = max(0, t_start - purge_bars)
        embargo_end = min(total, t_end + embargo_bars)

        # Purged training segments strictly exclude [purge_start, embargo_end)
        train_left = bars[:purge_start]
        train_right = bars[embargo_end:]
        purged_removed = (t_start - purge_start) + (embargo_end - t_end)

        is_scores: list[float] = []
        for seg in (train_left, train_right):
            if len(seg) >= 30:
                seg_res = run_event_driven_backtest(seg, strategy, params, costs, symbol, timeframe, min_bars=30)
                is_scores.append(seg_res.sharpe_ratio)

        oos_res = run_event_driven_backtest(test_slice, strategy, params, costs, symbol, timeframe, min_bars=15)
        folds.append({
            "fold": idx + 1,
            "testStartIdx": t_start,
            "testEndIdx": t_end,
            "purgedAndEmbargoedBars": purged_removed,
            "trainMeanSharpe": round(sum(is_scores) / len(is_scores), 2) if is_scores else 0.0,
            "oosSharpe": oos_res.sharpe_ratio,
            "oosReturnPct": oos_res.total_return_pct,
            "oosTrades": oos_res.trades_count,
        })

    mean_oos = round(sum(f["oosSharpe"] for f in folds) / len(folds), 2) if folds else 0.0
    return {
        "nSplits": n_splits,
        "purgeBars": purge_bars,
        "embargoBars": embargo_bars,
        "folds": folds,
        "meanOosSharpe": mean_oos,
    }


def run_monte_carlo(
    trade_pnls: Sequence[float],
    initial_capital: float = 10000.0,
    iterations: int = 200,
    seed: int = 42,
) -> dict[str, Any]:
    if not trade_pnls:
        return {
            "iterations": 0,
            "medianReturnPct": 0.0,
            "p5ReturnPct": 0.0,
            "p95ReturnPct": 0.0,
            "p95MaxDrawdownPct": 0.0,
            "probPositivePct": 0.0,
        }

    rng = random.Random(seed)
    n = len(trade_pnls)
    returns_pct: list[float] = []
    max_dds_pct: list[float] = []

    for _ in range(iterations):
        eq = initial_capital
        peak = initial_capital
        max_dd = 0.0
        for _ in range(n):
            pnl = trade_pnls[rng.randrange(n)]
            eq += pnl
            if eq > peak:
                peak = eq
            dd = ((peak - eq) / peak) * 100.0 if peak > 0 else 0.0
            if dd > max_dd:
                max_dd = dd
        returns_pct.append(((eq - initial_capital) / initial_capital) * 100.0)
        max_dds_pct.append(max_dd)

    returns_pct.sort()
    max_dds_pct.sort()

    def pct(arr: list[float], q: float) -> float:
        idx = min(len(arr) - 1, max(0, int(q * (len(arr) - 1))))
        return round(arr[idx], 2)

    pos_prob = round(sum(1 for r in returns_pct if r > 0) / len(returns_pct) * 100.0, 2)
    return {
        "iterations": iterations,
        "medianReturnPct": pct(returns_pct, 0.50),
        "p5ReturnPct": pct(returns_pct, 0.05),
        "p95ReturnPct": pct(returns_pct, 0.95),
        "p95MaxDrawdownPct": pct(max_dds_pct, 0.95),
        "probPositivePct": pos_prob,
    }


def _candidate_param_grid(strategy: Strategy, base_params: dict[str, Any]) -> list[dict[str, Any]]:
    if strategy.code == "EMA_CROSS":
        fast_base = int(base_params.get("fast_period", 12))
        slow_base = int(base_params.get("slow_period", 26))
        fasts = sorted({max(3, fast_base - 3), fast_base, fast_base + 3})
        slows = sorted({max(8, slow_base - 6), slow_base, slow_base + 6})
        grid = []
        for f, s in itertools.product(fasts, slows):
            if f < s:
                grid.append({**base_params, "fast_period": f, "slow_period": s})
        return grid

    # RSI_MEAN_REVERSION grid
    os_base = float(base_params.get("oversold", 30.0))
    ob_base = float(base_params.get("overbought", 70.0))
    oss = sorted({max(15.0, os_base - 5.0), os_base, min(42.0, os_base + 5.0)})
    obs = sorted({max(58.0, ob_base - 5.0), ob_base, min(85.0, ob_base + 5.0)})
    return [{**base_params, "oversold": o1, "overbought": o2} for o1, o2 in itertools.product(oss, obs)]


def run_sensitivity_and_pbo(
    bars: Sequence[Bar],
    strategy: Strategy,
    base_params: dict[str, Any],
    costs: CostConfig,
    symbol: str,
    timeframe: str,
) -> tuple[list[dict[str, Any]], float]:
    grid = _candidate_param_grid(strategy, base_params)
    if len(bars) < 60 or len(grid) < 2:
        return [], 0.0

    # Partition into S=4 chronological sub-blocks for Combinatorially Symmetric Cross-Validation (PBO)
    s_blocks = 4
    block_len = len(bars) // s_blocks
    blocks = [bars[i * block_len : (i + 1) * block_len if i < s_blocks - 1 else len(bars)] for i in range(s_blocks)]
    combos = list(itertools.combinations(range(s_blocks), s_blocks // 2))  # 6 symmetric IS/OOS splits

    # Compute block Sharpe matrix: block_scores[cand_idx][block_idx]
    block_sharpes: list[list[float]] = []
    sensitivity_rows: list[dict[str, Any]] = []

    half = len(bars) // 2
    is_bars = bars[:half]
    oos_bars = bars[half:]

    for cand in grid:
        is_r = run_event_driven_backtest(is_bars, strategy, cand, costs, symbol, timeframe, min_bars=20)
        oos_r = run_event_driven_backtest(oos_bars, strategy, cand, costs, symbol, timeframe, min_bars=20)
        sensitivity_rows.append({
            "params": cand,
            "isReturnPct": is_r.total_return_pct,
            "isSharpe": is_r.sharpe_ratio,
            "oosReturnPct": oos_r.total_return_pct,
            "oosSharpe": oos_r.sharpe_ratio,
        })

        per_block = []
        for blk in blocks:
            if len(blk) >= 20:
                per_block.append(run_event_driven_backtest(blk, strategy, cand, costs, symbol, timeframe, min_bars=20).sharpe_ratio)
            else:
                per_block.append(0.0)
        block_sharpes.append(per_block)

    overfit_count = 0
    for is_indices in combos:
        oos_indices = [idx for idx in range(s_blocks) if idx not in is_indices]
        is_means = [
            sum(block_sharpes[c][b] for b in is_indices) / len(is_indices)
            for c in range(len(grid))
        ]
        oos_means = [
            sum(block_sharpes[c][b] for b in oos_indices) / len(oos_indices)
            for c in range(len(grid))
        ]
        best_is_idx = max(range(len(grid)), key=lambda c: is_means[c])
        sorted_oos = sorted(oos_means)
        median_oos = sorted_oos[len(sorted_oos) // 2]
        if oos_means[best_is_idx] < median_oos:
            overfit_count += 1

    pbo = round(overfit_count / len(combos), 4) if combos else 0.0
    return sensitivity_rows, pbo


def save_experiment_to_postgres(
    dsn: str,
    strategy_code: str,
    user_id: str | None,
    symbol: str,
    timeframe: str,
    start_utc: Any,
    end_utc: Any,
    config_hash: str,
    params: dict[str, Any],
    metrics: dict[str, Any],
    walk_forward: dict[str, Any],
    purged_cv: dict[str, Any],
    monte_carlo: dict[str, Any],
    sensitivity: list[dict[str, Any]],
    pbo_score: float,
    is_oos_validated: bool,
) -> str:
    exp_id = str(uuid.uuid4())
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM strategies WHERE code = %s", (strategy_code,))
            row = cur.fetchone()
            if not row:
                strat_obj = get_strategy(strategy_code)
                generated_strat_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tih.strategy.{strat_obj.code}"))
                cur.execute(
                    """
                    INSERT INTO strategies (id, code, name, version, description, parameters_schema_json, code_ref)
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s)
                    ON CONFLICT (code) DO NOTHING
                    """,
                    (
                        generated_strat_id,
                        strat_obj.code,
                        strat_obj.name,
                        strat_obj.version,
                        strat_obj.description,
                        json.dumps(strat_obj.default_params),
                        f"app.quant.strategy:{type(strat_obj).__name__}",
                    ),
                )
                cur.execute("SELECT id FROM strategies WHERE code = %s", (strategy_code,))
                row = cur.fetchone()
                if not row:
                    raise ValueError(f"Strategy not registered in database: {strategy_code}")
            strategy_id = row[0]

            cur.execute(
                """
                INSERT INTO backtest_experiments (
                    id, strategy_id, user_id, symbol, timeframe, start_utc, end_utc,
                    config_hash, params_json, metrics_json, walk_forward_json,
                    purged_cv_json, monte_carlo_json, sensitivity_json, pbo_score, is_oos_validated
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s,
                    %s, %s::jsonb, %s::jsonb, %s::jsonb,
                    %s::jsonb, %s::jsonb, %s::jsonb, %s, %s
                )
                """,
                (
                    exp_id,
                    strategy_id,
                    user_id,
                    symbol,
                    timeframe,
                    start_utc,
                    end_utc,
                    config_hash,
                    json.dumps(params),
                    json.dumps(metrics),
                    json.dumps(walk_forward),
                    json.dumps(purged_cv),
                    json.dumps(monte_carlo),
                    json.dumps(sensitivity),
                    pbo_score,
                    is_oos_validated,
                ),
            )
        conn.commit()
    return exp_id


def list_experiments_from_postgres(dsn: str, user_id: str | None = None, limit: int = 30) -> list[dict[str, Any]]:
    sql = """
        SELECT e.id, s.code, s.name, e.symbol, e.timeframe, e.config_hash,
               e.params_json, e.metrics_json, e.walk_forward_json, e.purged_cv_json,
               e.monte_carlo_json, e.sensitivity_json, e.pbo_score, e.is_oos_validated, e.created_at
        FROM backtest_experiments e
        JOIN strategies s ON s.id = e.strategy_id
        WHERE (%s::uuid IS NULL OR e.user_id = %s::uuid OR e.user_id IS NULL)
        ORDER BY e.created_at DESC
        LIMIT %s
    """
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (user_id, user_id, limit))
            rows = cur.fetchall()
    return [
        {
            "id": str(r[0]),
            "strategyCode": r[1],
            "strategyName": r[2],
            "symbol": r[3],
            "timeframe": r[4],
            "configHash": r[5],
            "params": r[6],
            "metrics": r[7],
            "walkForward": r[8],
            "purgedCv": r[9],
            "monteCarlo": r[10],
            "sensitivity": r[11],
            "pboScore": float(r[12]),
            "isOosValidated": bool(r[13]),
            "createdAt": r[14].isoformat(),
        }
        for r in rows
    ]
