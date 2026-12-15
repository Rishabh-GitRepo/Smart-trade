import { describe, expect, it } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  buildIndicatorBundle,
  computeAtr,
  computeEma,
  computeMacd,
  computeRsi,
  computeSma,
  DEFAULT_INDICATOR_CONFIG,
  detectFairValueGaps,
  detectKillzoneSessions,
} from './indicators';

function makeBar(unixSec: number, o: number, h: number, l: number, c: number): CandleBar {
  return { time: unixSec, open: o, high: h, low: l, close: c, volume: 100 };
}

describe('technical indicators & ICT overlays', () => {
  it('computes SMA, EMA, RSI, MACD, and ATR accurately', () => {
    const base = Math.floor(Date.UTC(2026, 0, 1, 0, 0) / 1000);
    const bars: CandleBar[] = Array.from({ length: 30 }, (_, i) =>
      makeBar(base + i * 900, 100 + i, 103 + i, 99 + i, 101 + i),
    );

    const sma = computeSma(bars, 5);
    expect(sma).toHaveLength(26);
    expect(sma[0].value).toBe(103); // avg(101,102,103,104,105)

    const ema = computeEma(bars, 10);
    expect(ema).toHaveLength(30);
    expect(ema[29].value).toBeGreaterThan(ema[0].value);

    const rsi = computeRsi(bars, 14);
    expect(rsi).toHaveLength(30);
    expect(rsi[29].value).toBe(100);

    const macd = computeMacd(bars, 12, 26, 9);
    expect(macd.macdLine).toHaveLength(30);
    expect(macd.histogram[29].value).toBeCloseTo(
      macd.macdLine[29].value - macd.signalLine[29].value,
      4,
    );

    const atr = computeAtr(bars, 14);
    expect(atr).toHaveLength(30);
    expect(atr[29].value).toBeGreaterThan(0);
  });

  it('detects causal bullish and bearish FVGs and respects mitigation', () => {
    const base = Math.floor(Date.UTC(2026, 0, 1, 0, 0) / 1000);
    const bars: CandleBar[] = [
      makeBar(base, 100, 102, 99, 101), // left: high = 102
      makeBar(base + 900, 101, 108, 101, 107), // displacement
      makeBar(base + 1800, 107, 110, 105, 109), // right: low = 105 > 102 -> Bullish FVG [102..105]
      makeBar(base + 2700, 109, 111, 106, 110), // stays above 102 (unmitigated)
    ];

    const unmitigated = detectFairValueGaps(bars, false);
    expect(unmitigated).toHaveLength(1);
    expect(unmitigated[0].direction).toBe('bullish');
    expect(unmitigated[0].bottom).toBe(102);
    expect(unmitigated[0].top).toBe(105);
    expect(unmitigated[0].mitigated).toBe(false);

    // Next candle wicks down through 102 -> mitigates the FVG
    const withMitigation = [...bars, makeBar(base + 3600, 110, 110, 101, 103)];
    expect(detectFairValueGaps(withMitigation, false)).toHaveLength(0);
    const all = detectFairValueGaps(withMitigation, true);
    expect(all).toHaveLength(1);
    expect(all[0].mitigated).toBe(true);
  });

  it('classifies UTC Killzone sessions and builds multi-pane indicator bundle', () => {
    const asia = Math.floor(Date.UTC(2026, 0, 1, 1, 0) / 1000);
    const london = Math.floor(Date.UTC(2026, 0, 1, 8, 0) / 1000);
    const nyAm = Math.floor(Date.UTC(2026, 0, 1, 13, 0) / 1000);

    const bars = [
      makeBar(asia, 100, 101, 99, 100),
      makeBar(asia + 900, 100, 102, 100, 101),
      makeBar(london, 101, 104, 100, 103),
      makeBar(nyAm, 103, 107, 102, 106),
    ];

    const spans = detectKillzoneSessions(bars);
    expect(spans.map((s) => s.name)).toEqual(['Asia', 'London', 'NY_AM']);

    const bundle = buildIndicatorBundle(bars, {
      ...DEFAULT_INDICATOR_CONFIG,
      macd: { enabled: true, fast: 12, slow: 26, signal: 9 },
      atr: { enabled: true, period: 14, color: '#14b8a6' },
    });
    expect(bundle.series.some((s) => s.paneId === 'macd')).toBe(true);
    expect(bundle.series.some((s) => s.paneId === 'atr')).toBe(true);
    expect(bundle.sessions).toHaveLength(3);
  });
});
