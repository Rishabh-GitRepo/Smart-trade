from abc import ABC, abstractmethod
from typing import Any, Sequence
from app.quant.models import Bar, SignalDecision


def _causal_ema(values: Sequence[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    if period <= 0 or len(values) < period:
        return out
    seed = sum(values[:period]) / period
    out[period - 1] = seed
    k = 2.0 / (period + 1.0)
    prev = seed
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1.0 - k)
        out[i] = prev
    return out


def _causal_rsi(closes: Sequence[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(closes)
    if period <= 0 or len(closes) <= period:
        return out
    gains = 0.0
    losses = 0.0
    for i in range(1, period + 1):
        delta = closes[i] - closes[i - 1]
        if delta >= 0:
            gains += delta
        else:
            losses += -delta
    avg_gain = gains / period
    avg_loss = losses / period
    rs = float("inf") if avg_loss == 0 else avg_gain / avg_loss
    out[period] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + rs)

    for i in range(period + 1, len(closes)):
        delta = closes[i] - closes[i - 1]
        gain = delta if delta > 0 else 0.0
        loss = -delta if delta < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        out[i] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    return out


class Strategy(ABC):
    code: str
    name: str
    version: str
    description: str
    default_params: dict[str, Any]

    def merge_params(self, raw_params: dict[str, Any] | None) -> dict[str, Any]:
        merged = dict(self.default_params)
        if raw_params:
            for k, v in raw_params.items():
                if k in merged and v is not None:
                    merged[k] = v
        return merged

    @abstractmethod
    def generate_signal(
        self,
        history: Sequence[Bar],
        params: dict[str, Any],
        current_position_side: str | None,
    ) -> SignalDecision:
        """Evaluates strictly causal bar history `[0..t]` and returns a target position decision."""


class EmaCrossStrategy(Strategy):
    code = "EMA_CROSS"
    name = "Causal EMA Cross + RSI Filter"
    version = "1.0.0"
    description = "Enters on causal EMA fast/slow cross with RSI exhaustion guard."
    default_params = {
        "fast_period": 12,
        "slow_period": 26,
        "rsi_period": 14,
        "rsi_max": 72.0,
    }

    def generate_signal(
        self,
        history: Sequence[Bar],
        params: dict[str, Any],
        current_position_side: str | None,
    ) -> SignalDecision:
        fast_p = int(params["fast_period"])
        slow_p = int(params["slow_period"])
        rsi_p = int(params["rsi_period"])
        rsi_max = float(params["rsi_max"])

        if len(history) < max(slow_p + 2, rsi_p + 2):
            return SignalDecision("HOLD")

        closes = [b.close for b in history]
        fast = _causal_ema(closes, fast_p)
        slow = _causal_ema(closes, slow_p)
        rsi = _causal_rsi(closes, rsi_p)

        f_now, f_prev = fast[-1], fast[-2]
        s_now, s_prev = slow[-1], slow[-2]
        r_now = rsi[-1]
        if f_now is None or f_prev is None or s_now is None or s_prev is None or r_now is None:
            return SignalDecision("HOLD")

        bull_cross = f_prev <= s_prev and f_now > s_now
        bear_cross = f_prev >= s_prev and f_now < s_now

        if bull_cross and r_now <= rsi_max and current_position_side != "LONG":
            return SignalDecision(
                "LONG",
                f"EMA({fast_p})={f_now:.2f} crossed above EMA({slow_p})={s_now:.2f} with RSI={r_now:.1f}",
            )
        if bear_cross and r_now >= (100.0 - rsi_max) and current_position_side != "SHORT":
            return SignalDecision(
                "SHORT",
                f"EMA({fast_p})={f_now:.2f} crossed below EMA({slow_p})={s_now:.2f} with RSI={r_now:.1f}",
            )
        if current_position_side == "LONG" and f_now < s_now:
            return SignalDecision("FLAT", f"EMA({fast_p}) dipped below EMA({slow_p})")
        if current_position_side == "SHORT" and f_now > s_now:
            return SignalDecision("FLAT", f"EMA({fast_p}) rose above EMA({slow_p})")
        return SignalDecision("HOLD")


class RsiMeanReversionStrategy(Strategy):
    code = "RSI_MEAN_REVERSION"
    name = "Causal RSI Mean Reversion"
    version = "1.0.0"
    description = "Enters on Wilder RSI extremes and exits on mean reversion midpoint."
    default_params = {
        "rsi_period": 14,
        "oversold": 30.0,
        "overbought": 70.0,
        "exit_mid": 50.0,
    }

    def generate_signal(
        self,
        history: Sequence[Bar],
        params: dict[str, Any],
        current_position_side: str | None,
    ) -> SignalDecision:
        rsi_p = int(params["rsi_period"])
        oversold = float(params["oversold"])
        overbought = float(params["overbought"])
        exit_mid = float(params["exit_mid"])

        if len(history) < rsi_p + 2:
            return SignalDecision("HOLD")

        closes = [b.close for b in history]
        rsi = _causal_rsi(closes, rsi_p)
        r_now, r_prev = rsi[-1], rsi[-2]
        if r_now is None or r_prev is None:
            return SignalDecision("HOLD")

        if current_position_side is None:
            if r_prev <= oversold and r_now > oversold:
                return SignalDecision("LONG", f"RSI({rsi_p}) reclaimed {oversold:.1f} -> {r_now:.1f}")
            if r_prev >= overbought and r_now < overbought:
                return SignalDecision("SHORT", f"RSI({rsi_p}) rejected {overbought:.1f} -> {r_now:.1f}")
        elif current_position_side == "LONG" and r_now >= exit_mid:
            return SignalDecision("FLAT", f"RSI({rsi_p}) reached midpoint {exit_mid:.1f}")
        elif current_position_side == "SHORT" and r_now <= exit_mid:
            return SignalDecision("FLAT", f"RSI({rsi_p}) reached midpoint {exit_mid:.1f}")
        return SignalDecision("HOLD")


STRATEGY_REGISTRY: dict[str, Strategy] = {
    s.code: s for s in (EmaCrossStrategy(), RsiMeanReversionStrategy())
}


def get_strategy(code: str) -> Strategy:
    key = code.strip().upper()
    if key not in STRATEGY_REGISTRY:
        raise ValueError(f"Unknown strategy code: {code}")
    return STRATEGY_REGISTRY[key]


def list_strategies() -> list[dict[str, Any]]:
    return [
        {
            "code": s.code,
            "name": s.name,
            "version": s.version,
            "description": s.description,
            "defaultParams": s.default_params,
        }
        for s in STRATEGY_REGISTRY.values()
    ]
