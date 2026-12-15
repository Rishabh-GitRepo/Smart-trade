import { describe, expect, it, vi } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  CHART_SERIES_STYLES,
  computeBaselinePrice,
  loadChartStyle,
  mapBarsToSeriesData,
  saveChartStyle,
  toHeikinAshiBars,
} from './chartSeries';

const SAMPLE_BARS: CandleBar[] = [
  { time: 1700000000, open: 100, high: 110, low: 95, close: 105, volume: 12 },
  { time: 1700000900, open: 105, high: 116, low: 102, close: 112, volume: 24 },
];

describe('chartSeries', () => {
  it('computes accurate Heikin Ashi candles without mutating source bars', () => {
    const ha = toHeikinAshiBars(SAMPLE_BARS);
    expect(ha).toHaveLength(2);
    expect(ha[0].open).toBeCloseTo(102.5, 6);
    expect(ha[0].close).toBeCloseTo(102.5, 6);
    expect(ha[1].open).toBeCloseTo(102.5, 6);
    expect(ha[1].close).toBeCloseTo(108.75, 6);
    expect(SAMPLE_BARS[0].close).toBe(105);
  });

  it('supports all 13 TradingView-aligned chart styles cleanly', () => {
    expect(CHART_SERIES_STYLES.map((s) => s.id)).toEqual([
      'bars',
      'candles',
      'hollow_candles',
      'volume_candles',
      'heikin_ashi',
      'line',
      'line_markers',
      'step_line',
      'area',
      'hlc_area',
      'baseline',
      'columns',
      'high_low',
    ]);

    expect(mapBarsToSeriesData(SAMPLE_BARS, 'bars')[0]).toMatchObject({
      time: 1700000000,
      open: 100,
      close: 105,
    });
    expect(mapBarsToSeriesData(SAMPLE_BARS, 'area')[1]).toEqual({
      time: 1700000900,
      value: 112,
    });
    expect(mapBarsToSeriesData(SAMPLE_BARS, 'hlc_area')[0]).toMatchObject({
      time: 1700000000,
      value: (110 + 95 + 105) / 3,
    });
    expect(mapBarsToSeriesData(SAMPLE_BARS, 'columns')[1]).toMatchObject({
      time: 1700000900,
      value: 112,
    });
    expect(mapBarsToSeriesData(SAMPLE_BARS, 'high_low')[0]).toMatchObject({
      open: 95,
      close: 110,
      high: 110,
      low: 95,
    });
    expect(mapBarsToSeriesData(SAMPLE_BARS, 'volume_candles')[1]).toMatchObject({
      color: 'rgba(8, 153, 129, 1.00)',
    });
    expect(computeBaselinePrice(SAMPLE_BARS)).toBe(112);
  });

  it('persists and loads preferred chart style safely', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    expect(loadChartStyle()).toBe('candles');
    saveChartStyle('baseline');
    expect(loadChartStyle()).toBe('baseline');
    vi.unstubAllGlobals();
  });
});
