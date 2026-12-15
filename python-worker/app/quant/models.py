from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class Bar:
    ts_utc: datetime
    open: float
    high: float
    low: float
    close: float
    volume: float
    funding_rate: float = 0.0


@dataclass(frozen=True)
class CostConfig:
    initial_capital: float = 10000.0
    taker_fee_bps: float = 5.0
    slippage_bps: float = 2.0
    funding_rate_per_8h: float = 0.0001
    position_fraction: float = 0.50


@dataclass(frozen=True)
class SignalDecision:
    target_side: str  # "LONG" | "SHORT" | "FLAT" | "HOLD"
    reason: str = ""


@dataclass(frozen=True)
class BacktestTrade:
    entry_idx: int
    exit_idx: int
    entry_time: str
    exit_time: str
    side: str
    qty: float
    entry_price: float
    exit_price: float
    gross_pnl: float
    fee_cost: float
    slippage_cost: float
    funding_cost: float
    net_pnl: float
    entry_reason: str
    exit_reason: str


@dataclass(frozen=True)
class EquityPoint:
    time: int
    equity: float
    drawdown_pct: float


@dataclass
class BacktestResult:
    config_hash: str
    strategy_code: str
    symbol: str
    timeframe: str
    params: dict[str, Any]
    total_bars: int
    trades_count: int
    wins: int
    losses: int
    win_rate_pct: float
    profit_factor: float
    expectancy_usd: float
    sharpe_ratio: float
    sortino_ratio: float
    max_drawdown_pct: float
    total_return_pct: float
    gross_profit_usd: float
    net_profit_usd: float
    total_fees_usd: float
    total_slippage_usd: float
    total_funding_usd: float
    ending_equity: float
    trades: list[BacktestTrade] = field(default_factory=list)
    equity_curve: list[EquityPoint] = field(default_factory=list)
