import type { Time } from 'lightweight-charts';
import type { CandleBar } from '../types/engine';

export type ChartSeriesStyle =
  | 'candles'
  | 'bars'
  | 'hollow_candles'
  | 'heikin_ashi'
  | 'line'
  | 'area';

export interface ChartStyleOption {
  id: ChartSeriesStyle;
  label: string;
  shortLabel: string;
  group: 'standard' | 'other';
  description: string;
}

export const CHART_SERIES_STYLES: readonly ChartStyleOption[] = [
  {
    id: 'candles',
    label: 'Standard Candle',
    shortLabel: 'Standard Candle',
    group: 'standard',
    description: 'Normal filled OHLC candlesticks (Default)',
  },
  {
    id: 'bars',
    label: 'Standard Bar',
    shortLabel: 'Standard Bar',
    group: 'standard',
    description: 'Traditional Western OHLC open/close tick bars',
  },
  {
    id: 'hollow_candles',
    label: 'Hollow Candles',
    shortLabel: 'Hollow',
    group: 'other',
    description: 'Hollow bullish bodies, filled bearish bodies',
  },
  {
    id: 'heikin_ashi',
    label: 'Heikin Ashi',
    shortLabel: 'HA',
    group: 'other',
    description: 'Smoothed trend-averaged candlesticks (display only)',
  },
  {
    id: 'line',
    label: 'Line',
    shortLabel: 'Line',
    group: 'other',
    description: 'Continuous closing price line',
  },
  {
    id: 'area',
    label: 'Area',
    shortLabel: 'Area',
    group: 'other',
    description: 'Closing price line with gradient fill',
  },
] as const;

const CHART_STYLE_STORAGE_KEY = 'tih_chart_series_style_v1';

export function isChartSeriesStyle(value: unknown): value is ChartSeriesStyle {
  return (
    value === 'candles' ||
    value === 'bars' ||
    value === 'hollow_candles' ||
    value === 'heikin_ashi' ||
    value === 'line' ||
    value === 'area'
  );
}

function getStorage(): Storage | undefined {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    return (globalThis as { localStorage?: Storage }).localStorage;
  }
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

export function loadChartStyle(): ChartSeriesStyle {
  try {
    const raw = getStorage()?.getItem(CHART_STYLE_STORAGE_KEY);
    return isChartSeriesStyle(raw) ? raw : 'candles';
  } catch {
    return 'candles';
  }
}

export function saveChartStyle(style: ChartSeriesStyle): void {
  try {
    getStorage()?.setItem(CHART_STYLE_STORAGE_KEY, style);
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

/**
 * Pure Heikin Ashi transform over chronological OHLCV bars.
 * Leaves input bars untouched so underlying strategy/risk/SL/TP prices remain exact.
 */
export function toHeikinAshiBars(bars: CandleBar[]): CandleBar[] {
  if (bars.length === 0) return [];
  const result: CandleBar[] = [];
  let prevHaOpen = 0;
  let prevHaClose = 0;

  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (prevHaOpen + prevHaClose) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);

    result.push({
      time: b.time,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: b.volume,
    });
    prevHaOpen = haOpen;
    prevHaClose = haClose;
  }

  return result;
}

export function isOhlcChartStyle(style: ChartSeriesStyle): boolean {
  return (
    style === 'candles' ||
    style === 'bars' ||
    style === 'hollow_candles' ||
    style === 'heikin_ashi'
  );
}

export function formatSingleBarPoint(
  bar: CandleBar,
  style: ChartSeriesStyle,
): { time: Time; open: number; high: number; low: number; close: number } | { time: Time; value: number } {
  if (!isOhlcChartStyle(style)) {
    return { time: bar.time as Time, value: bar.close };
  }
  return {
    time: bar.time as Time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
  };
}

export function mapBarsToSeriesData(
  bars: CandleBar[],
  style: ChartSeriesStyle,
): Array<
  | { time: Time; open: number; high: number; low: number; close: number }
  | { time: Time; value: number }
> {
  const source = style === 'heikin_ashi' ? toHeikinAshiBars(bars) : bars;
  return source.map((bar) => formatSingleBarPoint(bar, style));
}
