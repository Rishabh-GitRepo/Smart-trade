import type { Time } from 'lightweight-charts';
import type { CandleBar } from '../types/engine';

export type ChartSeriesStyle =
  | 'bars'
  | 'candles'
  | 'hollow_candles'
  | 'volume_candles'
  | 'heikin_ashi'
  | 'line'
  | 'line_markers'
  | 'step_line'
  | 'area'
  | 'hlc_area'
  | 'baseline'
  | 'columns'
  | 'high_low';

export type ChartStyleGroup =
  | 'candles_bars'
  | 'lines'
  | 'areas_baseline'
  | 'columns_range';

export interface ChartStyleOption {
  id: ChartSeriesStyle;
  label: string;
  shortLabel: string;
  group: ChartStyleGroup;
}

export const CHART_SERIES_STYLES: readonly ChartStyleOption[] = [
  { id: 'bars', label: 'Bars', shortLabel: 'Bars', group: 'candles_bars' },
  { id: 'candles', label: 'Candles', shortLabel: 'Candles', group: 'candles_bars' },
  { id: 'hollow_candles', label: 'Hollow candles', shortLabel: 'Hollow', group: 'candles_bars' },
  { id: 'volume_candles', label: 'Volume candles', shortLabel: 'Vol Candles', group: 'candles_bars' },
  { id: 'heikin_ashi', label: 'Heikin Ashi', shortLabel: 'HA', group: 'candles_bars' },

  { id: 'line', label: 'Line', shortLabel: 'Line', group: 'lines' },
  { id: 'line_markers', label: 'Line with markers', shortLabel: 'Markers', group: 'lines' },
  { id: 'step_line', label: 'Step line', shortLabel: 'Step', group: 'lines' },

  { id: 'area', label: 'Area', shortLabel: 'Area', group: 'areas_baseline' },
  { id: 'hlc_area', label: 'HLC area', shortLabel: 'HLC Area', group: 'areas_baseline' },
  { id: 'baseline', label: 'Baseline', shortLabel: 'Baseline', group: 'areas_baseline' },

  { id: 'columns', label: 'Columns', shortLabel: 'Columns', group: 'columns_range' },
  { id: 'high_low', label: 'High-low', shortLabel: 'High-low', group: 'columns_range' },
] as const;

const CHART_STYLE_STORAGE_KEY = 'tih_chart_series_style_v1';
const CHART_THEME_STORAGE_KEY = 'tih_chart_theme_v1';

export type ChartTheme = 'dark' | 'light';

export function loadChartTheme(): ChartTheme {
  try {
    const raw = getStorage()?.getItem(CHART_THEME_STORAGE_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveChartTheme(theme: ChartTheme): void {
  try {
    getStorage()?.setItem(CHART_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors.
  }
}

const VALID_STYLES = new Set<string>(CHART_SERIES_STYLES.map((s) => s.id));

export function isChartSeriesStyle(value: unknown): value is ChartSeriesStyle {
  return typeof value === 'string' && VALID_STYLES.has(value);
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

export function computeBaselinePrice(bars: CandleBar[]): number {
  if (bars.length === 0) return 0;
  const sorted = bars.map((b) => b.close).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function computeMaxVolume(bars: CandleBar[]): number {
  let max = 0;
  for (const b of bars) {
    if ((b.volume ?? 0) > max) {
      max = b.volume ?? 0;
    }
  }
  return max;
}

export function isOhlcChartStyle(style: ChartSeriesStyle): boolean {
  return (
    style === 'bars' ||
    style === 'candles' ||
    style === 'hollow_candles' ||
    style === 'volume_candles' ||
    style === 'heikin_ashi' ||
    style === 'high_low'
  );
}

export function formatSingleBarPoint(
  bar: CandleBar,
  style: ChartSeriesStyle,
  maxVolume = 0,
):
  | {
      time: Time;
      open: number;
      high: number;
      low: number;
      close: number;
      color?: string;
      borderColor?: string;
      wickColor?: string;
    }
  | { time: Time; value: number; color?: string } {
  const isBull = bar.close >= bar.open;

  if (style === 'volume_candles') {
    const ratio = maxVolume > 0 ? Math.min(1, Math.max(0.22, (bar.volume ?? 0) / maxVolume)) : 0.7;
    const alpha = ratio.toFixed(2);
    const fill = isBull ? `rgba(8, 153, 129, ${alpha})` : `rgba(242, 54, 69, ${alpha})`;
    const edge = isBull ? '#089981' : '#f23645';
    return {
      time: bar.time as Time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      color: fill,
      borderColor: edge,
      wickColor: edge,
    };
  }

  if (style === 'high_low') {
    const capsuleColor = isBull ? '#089981' : '#f23645';
    return {
      time: bar.time as Time,
      open: bar.low,
      high: bar.high,
      low: bar.low,
      close: bar.high,
      color: capsuleColor,
      borderColor: capsuleColor,
      wickColor: capsuleColor,
    };
  }

  if (style === 'columns') {
    return {
      time: bar.time as Time,
      value: bar.close,
      color: isBull ? 'rgba(8, 153, 129, 0.85)' : 'rgba(242, 54, 69, 0.85)',
    };
  }

  if (style === 'hlc_area') {
    return {
      time: bar.time as Time,
      value: (bar.high + bar.low + bar.close) / 3,
    };
  }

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
) {
  const source = style === 'heikin_ashi' ? toHeikinAshiBars(bars) : bars;
  const maxVolume = style === 'volume_candles' ? computeMaxVolume(source) : 0;
  return source.map((bar) => formatSingleBarPoint(bar, style, maxVolume));
}
