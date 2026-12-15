from dataclasses import dataclass
import math
from typing import Sequence
from app.quant.models import Bar
from app.quant.strategy import _causal_ema, _causal_rsi


@dataclass(frozen=True)
class RegimeClassification:
    symbol: str
    timeframe: str
    ts_utc: str
    regime_label: str
    volatility_state: str  # "LOW" | "NORMAL" | "HIGH"
    trend_state: str       # "BULLISH" | "BEARISH" | "RANGING"
    structure_bias: str    # "HIGHER_HIGHS" | "LOWER_LOWS" | "CHOPPY" | "NEUTRAL"
    atr_pct: float
    realized_vol_pct: float
    slope_t_stat: float
    rsi_14: float


def _atr_series(bars: Sequence[Bar], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None] * len(bars)
    if len(bars) <= period:
        return out
    trs: list[float] = []
    for i, b in enumerate(bars):
        if i == 0:
            tr = b.high - b.low
        else:
            prev_c = bars[i - 1].close
            tr = max(b.high - b.low, abs(b.high - prev_c), abs(b.low - prev_c))
        trs.append(tr)

    atr = sum(trs[1 : period + 1]) / period
    out[period] = atr
    for i in range(period + 1, len(bars)):
        atr = (atr * (period - 1) + trs[i]) / period
        out[i] = atr
    return out


def _slope_t_stat(closes: Sequence[float], window: int = 20) -> float:
    if len(closes) < window:
        return 0.0
    sub = [math.log(max(1e-9, c)) for c in closes[-window:]]
    n = len(sub)
    mean_x = (n - 1) / 2.0
    mean_y = sum(sub) / n
    sxx = sum((x - mean_x) ** 2 for x in range(n))
    if sxx <= 1e-12:
        return 0.0
    sxy = sum((x - mean_x) * (y - mean_y) for x, y in enumerate(sub))
    slope = sxy / sxx
    intercept = mean_y - slope * mean_x
    residuals = [y - (intercept + slope * x) for x, y in enumerate(sub)]
    sse = sum(r * r for r in residuals)
    if n <= 2 or sse <= 1e-18:
        return 10.0 if slope > 0 else (-10.0 if slope < 0 else 0.0)
    se_slope = math.sqrt((sse / (n - 2)) / sxx)
    return slope / se_slope if se_slope > 1e-12 else 0.0


def _causal_structure_bias(bars: Sequence[Bar], pivot_lookback: int = 2) -> str:
    """Identifies swing highs/lows confirmed by `pivot_lookback` closed right bars (zero future leak)."""
    if len(bars) < pivot_lookback * 2 + 5:
        return "NEUTRAL"

    swing_highs: list[float] = []
    swing_lows: list[float] = []
    limit = len(bars) - pivot_lookback

    for i in range(pivot_lookback, limit):
        left = bars[i - pivot_lookback : i]
        right = bars[i + 1 : i + pivot_lookback + 1]
        cur = bars[i]
        if all(b.high <= cur.high for b in left) and all(b.high < cur.high for b in right):
            swing_highs.append(cur.high)
        if all(b.low >= cur.low for b in left) and all(b.low > cur.low for b in right):
            swing_lows.append(cur.low)

    if len(swing_highs) < 2 or len(swing_lows) < 2:
        return "NEUTRAL"

    hh = swing_highs[-1] > swing_highs[-2]
    hl = swing_lows[-1] > swing_lows[-2]
    lh = swing_highs[-1] < swing_highs[-2]
    ll = swing_lows[-1] < swing_lows[-2]

    if hh and hl:
        return "HIGHER_HIGHS"
    if lh and ll:
        return "LOWER_LOWS"
    return "CHOPPY"


def classify_market_regime(
    bars: Sequence[Bar],
    symbol: str = "BTCUSDT",
    timeframe: str = "15m",
) -> RegimeClassification:
    if len(bars) < 30:
        raise ValueError("Require at least 30 closed bars to classify market regime")

    closes = [b.close for b in bars]
    atrs = _atr_series(bars, period=14)
    atr_pcts = [
        (atrs[i] / bars[i].close) * 100.0
        for i in range(len(bars))
        if atrs[i] is not None and bars[i].close > 0
    ]
    current_atr_pct = atr_pcts[-1] if atr_pcts else 0.0

    # Volatility percentile rank across available causal window
    if len(atr_pcts) >= 10:
        sorted_atr = sorted(atr_pcts)
        p25 = sorted_atr[int(0.25 * (len(sorted_atr) - 1))]
        p75 = sorted_atr[int(0.75 * (len(sorted_atr) - 1))]
        if current_atr_pct <= p25:
            vol_state = "LOW"
        elif current_atr_pct >= p75:
            vol_state = "HIGH"
        else:
            vol_state = "NORMAL"
    else:
        vol_state = "NORMAL"

    # Realized log-return standard deviation (per-bar %)
    rets = [math.log(closes[i] / closes[i - 1]) for i in range(max(1, len(closes) - 20), len(closes)) if closes[i - 1] > 0]
    if len(rets) >= 2:
        mean_r = sum(rets) / len(rets)
        realized_vol = math.sqrt(sum((r - mean_r) ** 2 for r in rets) / (len(rets) - 1)) * 100.0
    else:
        realized_vol = 0.0

    # Trend & Momentum classification
    t_stat = _slope_t_stat(closes, window=min(20, len(closes)))
    ema_fast = _causal_ema(closes, min(20, len(closes) // 2))[-1] or closes[-1]
    ema_slow = _causal_ema(closes, min(50, len(closes)))[-1] or closes[-1]
    rsi_val = _causal_rsi(closes, 14)[-1] or 50.0

    if t_stat >= 1.5 and ema_fast > ema_slow:
        trend_state = "BULLISH"
    elif t_stat <= -1.5 and ema_fast < ema_slow:
        trend_state = "BEARISH"
    else:
        trend_state = "RANGING"

    structure_bias = _causal_structure_bias(bars)
    regime_label = f"{trend_state}_{vol_state}_VOL"

    return RegimeClassification(
        symbol=symbol.upper(),
        timeframe=timeframe,
        ts_utc=bars[-1].ts_utc.isoformat(),
        regime_label=regime_label,
        volatility_state=vol_state,
        trend_state=trend_state,
        structure_bias=structure_bias,
        atr_pct=round(current_atr_pct, 4),
        realized_vol_pct=round(realized_vol, 4),
        slope_t_stat=round(t_stat, 2),
        rsi_14=round(rsi_val, 2),
    )
