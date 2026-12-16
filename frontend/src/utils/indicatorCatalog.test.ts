import { describe, expect, it } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  buildCatalogIndicatorSeries,
  evaluateSafeCustomFormula,
  INDICATOR_CATALOG,
  type ActiveIndicatorInstance,
} from './indicatorCatalog';

function makeBars(count = 70): CandleBar[] {
  const start = Math.floor(Date.UTC(2026, 0, 1, 0, 0) / 1000);
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + Math.sin(i * 0.2) * 5 + i * 0.25;
    return {
      time: start + i * 900,
      open: close - 0.5,
      high: close + 1.4,
      low: close - 1.2,
      close,
      volume: 1000 + i * 25,
    };
  });
}

describe('indicatorCatalog (89+ open-math indicators & unlimited stacking)', () => {
  it('contains at least 89 unique indicators and computes every single one safely', () => {
    expect(INDICATOR_CATALOG.length).toBeGreaterThanOrEqual(89);
    const ids = new Set(INDICATOR_CATALOG.map((d) => d.id));
    expect(ids.size).toBe(INDICATOR_CATALOG.length);

    const bars = makeBars(80);
    const allInstances: ActiveIndicatorInstance[] = INDICATOR_CATALOG.map((def, idx) => ({
      instanceId: `all-${idx}-${def.id}`,
      indicatorId: def.id,
      name: def.shortName,
      period: def.defaultPeriod,
      color: def.defaultColor,
      enabled: true,
    }));

    const rendered = buildCatalogIndicatorSeries(bars, allInstances);
    expect(rendered.length).toBeGreaterThanOrEqual(INDICATOR_CATALOG.length);
    for (const series of rendered) {
      expect(series.points.length).toBeGreaterThan(0);
    }
  });

  it('supports unlimited stacked instances of the same indicator with different periods', () => {
    const bars = makeBars(60);
    const stack: ActiveIndicatorInstance[] = [
      { instanceId: 'ema-1', indicatorId: 'EMA', name: 'EMA', period: 9, color: '#2962ff', enabled: true },
      { instanceId: 'ema-2', indicatorId: 'EMA', name: 'EMA', period: 21, color: '#f59e0b', enabled: true },
      { instanceId: 'ema-3', indicatorId: 'EMA', name: 'EMA', period: 50, color: '#089981', enabled: true },
      { instanceId: 'rsi-1', indicatorId: 'RSI', name: 'RSI', period: 7, color: '#a855f7', enabled: true },
      { instanceId: 'rsi-2', indicatorId: 'RSI', name: 'RSI', period: 14, color: '#ec4899', enabled: true },
    ];
    const series = buildCatalogIndicatorSeries(bars, stack);
    expect(series).toHaveLength(5);
    expect(new Set(series.map((s) => s.id)).size).toBe(5);
  });

  it('evaluates safe declarative formulas without eval and handles invalid formulas safely', () => {
    const bars = makeBars(30);
    const vals = evaluateSafeCustomFormula(bars, '(ema(close, 5) - sma(close, 10)) / close * 100');
    expect(vals).toHaveLength(30);
    expect(typeof vals[29]).toBe('number');

    const bad = evaluateSafeCustomFormula(bars, 'process.exit(1)');
    expect(bad.every((v) => v === null)).toBe(true);
  });
});
