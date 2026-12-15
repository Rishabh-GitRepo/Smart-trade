import { describe, expect, it, vi } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  CHART_SERIES_STYLES,
  loadChartStyle,
  mapBarsToSeriesData,
  saveChartStyle,
  toHeikinAshiBars,
} from './chartSeries';

const SAMPLE_BARS: CandleBar[] = [
  { time: 1700000000, open: 100, high: 110, low: 95, close: 105, volume: 12 },
  { time: 1700000900, open: 105, high: 116, low: 102, close: 112, volume: 18 },
];

describe('chartSeries', () => {
  it('computes accurate Heikin Ashi candles without mutating source bars', () => {
    const ha = toHeikinAshiBars(SAMPLE_BARS);
    expect(ha).toHaveLength(2);
    // Bar 0: haOpen = (100+105)/2 = 102.5, haClose = (100+110+95+105)/4 = 102.5
    expect(ha[0].open).toBeCloseTo(102.5, 6);
    expect(ha[0].close).toBeCloseTo(102.5, 6);
    expect(ha[0].high).toBe(110);
    expect(ha[0].low).toBe(95);

    // Bar 1: haOpen = (102.5+102.5)/2 = 102.5, haClose = (105+116+102+112)/4 = 108.75
    expect(ha[1].open).toBeCloseTo(102.5, 6);
    expect(ha[1].close).toBeCloseTo(108.75, 6);
    expect(ha[1].high).toBe(116);
    expect(ha[1].low).toBe(102);

    // Source bar remains unmodified
    expect(SAMPLE_BARS[0].close).toBe(105);
  });

  it('maps bars cleanly to OHLC and line/area points for all 6 chart styles', () => {
    expect(CHART_SERIES_STYLES.map((s) => s.id)).toEqual([
      'candles',
      'bars',
      'hollow_candles',
      'heikin_ashi',
      'line',
      'area',
    ]);

    const barPoints = mapBarsToSeriesData(SAMPLE_BARS, 'bars');
    expect(barPoints[0]).toMatchObject({ time: 1700000000, open: 100, close: 105 });

    const areaPoints = mapBarsToSeriesData(SAMPLE_BARS, 'area');
    expect(areaPoints[1]).toEqual({ time: 1700000900, value: 112 });
  });

  it('persists and loads preferred chart style safely', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    expect(loadChartStyle()).toBe('candles');
    saveChartStyle('bars');
    expect(loadChartStyle()).toBe('bars');
    vi.unstubAllGlobals();
  });
});
