import hashlib
import json
import math
from typing import Any, Sequence
from app.quant.data_validator import validate_historical_bars
from app.quant.models import (
    BacktestResult,
    BacktestTrade,
    Bar,
    CostConfig,
    EquityPoint,
    SignalDecision,
)
from app.quant.strategy import Strategy

EIGHT_HOURS_SEC = 8 * 3600.0


def compute_config_hash(
    strategy_code: str,
    symbol: str,
    timeframe: str,
    params: dict[str, Any],
    costs: CostConfig,
    bars: Sequence[Bar],
) -> str:
    payload = {
        "strategy": strategy_code,
        "symbol": symbol,
        "timeframe": timeframe,
        "params": params,
        "costs": {
            "initial_capital": costs.initial_capital,
            "taker_fee_bps": costs.taker_fee_bps,
            "slippage_bps": costs.slippage_bps,
            "funding_rate_per_8h": costs.funding_rate_per_8h,
            "position_fraction": costs.position_fraction,
        },
        "first_ts": bars[0].ts_utc.isoformat(),
        "last_ts": bars[-1].ts_utc.isoformat(),
        "count": len(bars),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _apply_slippage(raw_price: float, side: str, slippage_bps: float) -> float:
    slip = slippage_bps / 10000.0
    return raw_price * (1.0 + slip) if side == "BUY" else raw_price * (1.0 - slip)


def _compute_sharpe_sortino(returns: Sequence[float]) -> tuple[float, float]:
    n = len(returns)
    if n < 2:
        return 0.0, 0.0
    mean = sum(returns) / n
    var = sum((r - mean) ** 2 for r in returns) / (n - 1)
    std = math.sqrt(var)
    sharpe = (mean / std) * math.sqrt(n) if std > 1e-12 else 0.0

    down_sq = sum(r * r for r in returns if r < 0.0)
    down_dev = math.sqrt(down_sq / n)
    if down_dev <= 1e-12:
        sortino = 9.99 if mean > 0 else 0.0
    else:
        sortino = (mean / down_dev) * math.sqrt(n)
    return round(sharpe, 2), round(sortino, 2)


def run_event_driven_backtest(
    raw_bars: Sequence[Bar],
    strategy: Strategy,
    raw_params: dict[str, Any] | None = None,
    costs: CostConfig = CostConfig(),
    symbol: str = "BTCUSDT",
    timeframe: str = "15m",
    min_bars: int = 30,
) -> BacktestResult:
    bars = validate_historical_bars(raw_bars, timeframe=timeframe, min_bars=min_bars)
    params = strategy.merge_params(raw_params)
    cfg_hash = compute_config_hash(strategy.code, symbol, timeframe, params, costs, bars)

    cash = float(costs.initial_capital)
    peak_equity = cash
    max_drawdown_pct = 0.0

    # Active position state
    pos_side: str | None = None
    pos_qty = 0.0
    pos_entry_idx = 0
    pos_raw_entry = 0.0
    pos_fill_entry = 0.0
    pos_entry_fee = 0.0
    pos_entry_slip = 0.0
    pos_funding = 0.0
    pos_entry_reason = ""

    pending_decision: SignalDecision | None = None
    trades: list[BacktestTrade] = []
    equity_curve: list[EquityPoint] = []
    total_fees = 0.0
    total_slippage = 0.0
    total_funding = 0.0

    def close_position_at(idx: int, raw_exit: float, reason: str) -> None:
        nonlocal cash, pos_side, pos_qty, pos_entry_fee, pos_entry_slip, pos_funding
        nonlocal total_fees, total_slippage, total_funding

        if pos_side is None or pos_qty <= 0:
            return
        exit_order_side = "SELL" if pos_side == "LONG" else "BUY"
        fill_exit = _apply_slippage(raw_exit, exit_order_side, costs.slippage_bps)
        exit_fee = pos_qty * fill_exit * (costs.taker_fee_bps / 10000.0)
        exit_slip = abs(fill_exit - raw_exit) * pos_qty

        ideal_gross = (
            (raw_exit - pos_raw_entry) * pos_qty
            if pos_side == "LONG"
            else (pos_raw_entry - raw_exit) * pos_qty
        )
        fee_total = pos_entry_fee + exit_fee
        slip_total = pos_entry_slip + exit_slip
        net_pnl = ideal_gross - fee_total - slip_total - pos_funding

        cash = cash - exit_fee + (
            (fill_exit - pos_fill_entry) * pos_qty
            if pos_side == "LONG"
            else (pos_fill_entry - fill_exit) * pos_qty
        )

        total_fees += fee_total
        total_slippage += slip_total
        total_funding += pos_funding

        trades.append(
            BacktestTrade(
                entry_idx=pos_entry_idx,
                exit_idx=idx,
                entry_time=bars[pos_entry_idx].ts_utc.isoformat(),
                exit_time=bars[idx].ts_utc.isoformat(),
                side=pos_side,
                qty=round(pos_qty, 8),
                entry_price=round(pos_fill_entry, 6),
                exit_price=round(fill_exit, 6),
                gross_pnl=round(ideal_gross, 4),
                fee_cost=round(fee_total, 4),
                slippage_cost=round(slip_total, 4),
                funding_cost=round(pos_funding, 4),
                net_pnl=round(net_pnl, 4),
                entry_reason=pos_entry_reason,
                exit_reason=reason,
            )
        )
        pos_side = None
        pos_qty = 0.0
        pos_funding = 0.0

    def open_position_at(idx: int, side: str, raw_entry: float, reason: str) -> None:
        nonlocal cash, pos_side, pos_qty, pos_entry_idx, pos_raw_entry, pos_fill_entry
        nonlocal pos_entry_fee, pos_entry_slip, pos_funding, pos_entry_reason

        order_side = "BUY" if side == "LONG" else "SELL"
        fill_entry = _apply_slippage(raw_entry, order_side, costs.slippage_bps)
        notional = max(0.0, cash) * float(costs.position_fraction)
        if notional <= 0 or fill_entry <= 0:
            return
        qty = notional / fill_entry
        fee = qty * fill_entry * (costs.taker_fee_bps / 10000.0)
        slip = abs(fill_entry - raw_entry) * qty

        cash -= fee
        pos_side = side
        pos_qty = qty
        pos_entry_idx = idx
        pos_raw_entry = raw_entry
        pos_fill_entry = fill_entry
        pos_entry_fee = fee
        pos_entry_slip = slip
        pos_funding = 0.0
        pos_entry_reason = reason

    for t, bar in enumerate(bars):
        # 1. Accrue perpetual funding over bar interval if holding an open position
        if t > 0 and pos_side is not None and pos_qty > 0:
            dt_sec = max(0.0, (bar.ts_utc - bars[t - 1].ts_utc).total_seconds())
            rate = bar.funding_rate if bar.funding_rate != 0.0 else costs.funding_rate_per_8h
            signed = 1.0 if pos_side == "LONG" else -1.0
            bar_funding = pos_qty * bar.open * rate * (dt_sec / EIGHT_HOURS_SEC) * signed
            pos_funding += bar_funding
            cash -= bar_funding

        # 2. Execute prior bar's signal strictly at current bar's open (zero lookahead)
        if pending_decision is not None:
            target = pending_decision.target_side
            if target == "FLAT" and pos_side is not None:
                close_position_at(t, bar.open, pending_decision.reason)
            elif target in ("LONG", "SHORT"):
                if pos_side is not None and pos_side != target:
                    close_position_at(t, bar.open, f"Flip to {target}: {pending_decision.reason}")
                if pos_side is None:
                    open_position_at(t, target, bar.open, pending_decision.reason)
            pending_decision = None

        # 3. Record equity curve at bar close
        unrealized = 0.0
        if pos_side is not None and pos_qty > 0:
            unrealized = (
                (bar.close - pos_fill_entry) * pos_qty
                if pos_side == "LONG"
                else (pos_fill_entry - bar.close) * pos_qty
            )
        equity = cash + unrealized
        if equity > peak_equity:
            peak_equity = equity
        dd_pct = ((peak_equity - equity) / peak_equity) * 100.0 if peak_equity > 0 else 0.0
        if dd_pct > max_drawdown_pct:
            max_drawdown_pct = dd_pct
        equity_curve.append(
            EquityPoint(
                time=int(bar.ts_utc.timestamp()),
                equity=round(equity, 2),
                drawdown_pct=round(dd_pct, 2),
            )
        )

        # 4. Ask strategy using ONLY closed bars up to index t (tuple slice prevents future visibility)
        if t < len(bars) - 1:
            causal_history = tuple(bars[: t + 1])
            decision = strategy.generate_signal(causal_history, params, pos_side)
            if decision.target_side != "HOLD":
                pending_decision = decision

    # Liquidate open position at final close so realized metrics reconcile 1:1
    if pos_side is not None:
        close_position_at(len(bars) - 1, bars[-1].close, "End of backtest window")
        last_pt = equity_curve[-1]
        if cash > peak_equity:
            peak_equity = cash
        final_dd = ((peak_equity - cash) / peak_equity) * 100.0 if peak_equity > 0 else 0.0
        max_drawdown_pct = max(max_drawdown_pct, final_dd)
        equity_curve[-1] = EquityPoint(
            time=last_pt.time,
            equity=round(cash, 2),
            drawdown_pct=round(final_dd, 2),
        )

    wins = sum(1 for tr in trades if tr.net_pnl > 0)
    losses = len(trades) - wins
    win_rate_pct = (wins / len(trades) * 100.0) if trades else 0.0
    gross_wins = sum(tr.net_pnl for tr in trades if tr.net_pnl > 0)
    gross_losses_abs = abs(sum(tr.net_pnl for tr in trades if tr.net_pnl < 0))
    if gross_losses_abs > 0:
        profit_factor = gross_wins / gross_losses_abs
    elif gross_wins > 0:
        profit_factor = 99.99
    else:
        profit_factor = 0.0

    net_profit = cash - costs.initial_capital
    gross_profit_ideal = sum(tr.gross_pnl for tr in trades)
    expectancy = (net_profit / len(trades)) if trades else 0.0
    trade_returns = [tr.net_pnl / max(1.0, costs.initial_capital) for tr in trades]
    sharpe, sortino = _compute_sharpe_sortino(trade_returns)

    return BacktestResult(
        config_hash=cfg_hash,
        strategy_code=strategy.code,
        symbol=symbol,
        timeframe=timeframe,
        params=params,
        total_bars=len(bars),
        trades_count=len(trades),
        wins=wins,
        losses=losses,
        win_rate_pct=round(win_rate_pct, 2),
        profit_factor=round(profit_factor, 2),
        expectancy_usd=round(expectancy, 2),
        sharpe_ratio=sharpe,
        sortino_ratio=sortino,
        max_drawdown_pct=round(max_drawdown_pct, 2),
        total_return_pct=round((net_profit / costs.initial_capital) * 100.0, 2),
        gross_profit_usd=round(gross_profit_ideal, 2),
        net_profit_usd=round(net_profit, 2),
        total_fees_usd=round(total_fees, 2),
        total_slippage_usd=round(total_slippage, 2),
        total_funding_usd=round(total_funding, 2),
        ending_equity=round(cash, 2),
        trades=trades,
        equity_curve=equity_curve,
    )
