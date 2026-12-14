import asyncio
import time


class BinanceWeightRateLimiter:
    """Async sliding-window weight rate limiter respecting Binance X-MBX-USED-WEIGHT-1M."""

    def __init__(self, max_weight_per_minute: int = 1200, safety_margin: float = 0.85) -> None:
        self.max_weight = max(1, int(max_weight_per_minute * safety_margin))
        self.used_weight = 0
        self.window_started_at = time.monotonic()
        self.cooldown_until = 0.0
        self._lock = asyncio.Lock()

    async def acquire(self, weight: int = 1) -> None:
        async with self._lock:
            now = time.monotonic()
            if now < self.cooldown_until:
                await asyncio.sleep(self.cooldown_until - now)
                now = time.monotonic()

            if now - self.window_started_at >= 60.0:
                self.used_weight = 0
                self.window_started_at = now

            if self.used_weight + weight > self.max_weight:
                sleep_for = max(0.05, 60.0 - (now - self.window_started_at))
                await asyncio.sleep(sleep_for)
                self.used_weight = 0
                self.window_started_at = time.monotonic()

            self.used_weight += weight

    def update_from_headers(self, headers: dict[str, str] | object) -> None:
        raw = None
        if hasattr(headers, "get"):
            raw = headers.get("X-MBX-USED-WEIGHT-1M") or headers.get("x-mbx-used-weight-1m")
        if raw is not None:
            try:
                reported = int(raw)
                if reported > self.used_weight:
                    self.used_weight = reported
            except ValueError:
                pass

    def trigger_backoff(self, retry_after_seconds: float) -> None:
        self.cooldown_until = max(self.cooldown_until, time.monotonic() + max(0.1, retry_after_seconds))
