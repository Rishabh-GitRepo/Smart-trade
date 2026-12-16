import type { CandleBar, IndicatorSeries } from '../types/engine';
import {
  atrArray,
  demaArray,
  emaArray,
  hmaArray,
  linregArray,
  rmaArray,
  rollingHighest,
  rollingLowest,
  rsiArray,
  smaArray,
  stddevArray,
  temaArray,
  toPoints,
  trueRangeArray,
  wmaArray,
} from './taMath';

export type IndicatorCategory =
  | 'Moving Averages'
  | 'Trend & Channels'
  | 'Momentum & Oscillators'
  | 'Volatility & Directional'
  | 'Volume & Money Flow'
  | 'Price & Structure';

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  pane: 'price' | 'sub';
  defaultPeriod: number;
  defaultColor: string;
  hasPeriod: boolean;
}

export interface ActiveIndicatorInstance {
  instanceId: string;
  indicatorId: string;
  name: string;
  period: number;
  color: string;
  enabled: boolean;
  customFormula?: string;
  paneOverride?: 'price' | 'sub';
}

export interface CustomIndicatorSpec {
  id: string;
  name: string;
  pane: 'price' | 'sub';
  color: string;
  formula: string;
  description?: string;
  fileName?: string;
}

const MA_COLORS = ['#2962ff', '#f59e0b', '#089981', '#a855f7', '#06b6d4', '#ec4899'];

export const INDICATOR_CATALOG: readonly IndicatorDefinition[] = [
  // Moving Averages (16)
  { id: 'SMA', name: 'Simple Moving Average', shortName: 'SMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#2962ff', hasPeriod: true },
  { id: 'EMA', name: 'Exponential Moving Average', shortName: 'EMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#38bdf8', hasPeriod: true },
  { id: 'WMA', name: 'Weighted Moving Average', shortName: 'WMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#f59e0b', hasPeriod: true },
  { id: 'HMA', name: 'Hull Moving Average', shortName: 'HMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 16, defaultColor: '#10b981', hasPeriod: true },
  { id: 'DEMA', name: 'Double Exponential Moving Average', shortName: 'DEMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 21, defaultColor: '#ec4899', hasPeriod: true },
  { id: 'TEMA', name: 'Triple Exponential Moving Average', shortName: 'TEMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 21, defaultColor: '#a855f7', hasPeriod: true },
  { id: 'RMA', name: "Smoothed Moving Average (Wilder's RMA)", shortName: 'RMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 14, defaultColor: '#14b8a6', hasPeriod: true },
  { id: 'VWMA', name: 'Volume Weighted Moving Average', shortName: 'VWMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#f97316', hasPeriod: true },
  { id: 'ZLEMA', name: 'Zero-Lag EMA', shortName: 'ZLEMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#22d3ee', hasPeriod: true },
  { id: 'KAMA', name: 'Kaufman Adaptive Moving Average', shortName: 'KAMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 10, defaultColor: '#eab308', hasPeriod: true },
  { id: 'T3', name: 'Tillson T3 Moving Average', shortName: 'T3', category: 'Moving Averages', pane: 'price', defaultPeriod: 12, defaultColor: '#6366f1', hasPeriod: true },
  { id: 'TRIMA', name: 'Triangular Moving Average', shortName: 'TRIMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 20, defaultColor: '#84cc16', hasPeriod: true },
  { id: 'LSMA', name: 'Least Squares Moving Average (LinReg)', shortName: 'LSMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 25, defaultColor: '#f43f5e', hasPeriod: true },
  { id: 'MCGINLEY', name: 'McGinley Dynamic', shortName: 'MD', category: 'Moving Averages', pane: 'price', defaultPeriod: 14, defaultColor: '#0ea5e9', hasPeriod: true },
  { id: 'ALMA', name: 'Arnaud Legoux Moving Average', shortName: 'ALMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 9, defaultColor: '#c084fc', hasPeriod: true },
  { id: 'GMA', name: 'Geometric Moving Average', shortName: 'GMA', category: 'Moving Averages', pane: 'price', defaultPeriod: 14, defaultColor: '#2dd4bf', hasPeriod: true },

  // Trend & Channels (16)
  { id: 'BB', name: 'Bollinger Bands (2σ)', shortName: 'BB', category: 'Trend & Channels', pane: 'price', defaultPeriod: 20, defaultColor: '#2962ff', hasPeriod: true },
  { id: 'BB_WIDTH', name: 'Bollinger BandWidth', shortName: 'BBW', category: 'Trend & Channels', pane: 'sub', defaultPeriod: 20, defaultColor: '#38bdf8', hasPeriod: true },
  { id: 'BB_PCT_B', name: 'Bollinger %B', shortName: '%B', category: 'Trend & Channels', pane: 'sub', defaultPeriod: 20, defaultColor: '#a855f7', hasPeriod: true },
  { id: 'KELTNER', name: 'Keltner Channels', shortName: 'KC', category: 'Trend & Channels', pane: 'price', defaultPeriod: 20, defaultColor: '#089981', hasPeriod: true },
  { id: 'DONCHIAN', name: 'Donchian Channels', shortName: 'DC', category: 'Trend & Channels', pane: 'price', defaultPeriod: 20, defaultColor: '#0ea5e9', hasPeriod: true },
  { id: 'SUPERTREND', name: 'SuperTrend (ATR Trail)', shortName: 'ST', category: 'Trend & Channels', pane: 'price', defaultPeriod: 10, defaultColor: '#10b981', hasPeriod: true },
  { id: 'PSAR', name: 'Parabolic SAR', shortName: 'PSAR', category: 'Trend & Channels', pane: 'price', defaultPeriod: 2, defaultColor: '#eab308', hasPeriod: false },
  { id: 'ICHIMOKU', name: 'Ichimoku Cloud (Base & Span)', shortName: 'ICHI', category: 'Trend & Channels', pane: 'price', defaultPeriod: 9, defaultColor: '#ef4444', hasPeriod: true },
  { id: 'ALLIGATOR', name: 'Williams Alligator (Jaw/Teeth/Lips)', shortName: 'ALLIG', category: 'Trend & Channels', pane: 'price', defaultPeriod: 13, defaultColor: '#3b82f6', hasPeriod: false },
  { id: 'ENVELOPE', name: 'Moving Average Envelope (±2%)', shortName: 'ENV', category: 'Trend & Channels', pane: 'price', defaultPeriod: 20, defaultColor: '#f59e0b', hasPeriod: true },
  { id: 'PIVOT_STD', name: 'Rolling Pivot Levels (R1/PP/S1)', shortName: 'PIVOT', category: 'Trend & Channels', pane: 'price', defaultPeriod: 24, defaultColor: '#94a3b8', hasPeriod: true },
  { id: 'PRICE_CHANNEL', name: 'High-Low Midpoint Channel', shortName: 'PC', category: 'Trend & Channels', pane: 'price', defaultPeriod: 14, defaultColor: '#22d3ee', hasPeriod: true },
  { id: 'VWAP', name: 'Session Anchored VWAP', shortName: 'VWAP', category: 'Trend & Channels', pane: 'price', defaultPeriod: 1, defaultColor: '#f97316', hasPeriod: false },
  { id: 'VWAP_BANDS', name: 'VWAP Standard Deviation Bands', shortName: 'VWAP-B', category: 'Trend & Channels', pane: 'price', defaultPeriod: 1, defaultColor: '#fb923c', hasPeriod: false },
  { id: 'HIGH_LOW_BOX', name: 'Rolling Range Ceiling/Floor', shortName: 'HL-BOX', category: 'Trend & Channels', pane: 'price', defaultPeriod: 30, defaultColor: '#64748b', hasPeriod: true },
  { id: 'LINREG_CHANNEL', name: 'Linear Regression Channel', shortName: 'LRC', category: 'Trend & Channels', pane: 'price', defaultPeriod: 30, defaultColor: '#8b5cf6', hasPeriod: true },

  // Momentum & Oscillators (24)
  { id: 'RSI', name: 'Relative Strength Index', shortName: 'RSI', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#a855f7', hasPeriod: true },
  { id: 'STOCH_K', name: 'Stochastic %K', shortName: '%K', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#2962ff', hasPeriod: true },
  { id: 'STOCH_D', name: 'Stochastic %D (Smoothed)', shortName: '%D', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#f97316', hasPeriod: true },
  { id: 'STOCH_RSI', name: 'Stochastic RSI', shortName: 'SRSI', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#ec4899', hasPeriod: true },
  { id: 'MACD', name: 'MACD (12/26/9)', shortName: 'MACD', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 12, defaultColor: '#38bdf8', hasPeriod: false },
  { id: 'PPO', name: 'Percentage Price Oscillator', shortName: 'PPO', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 12, defaultColor: '#089981', hasPeriod: false },
  { id: 'CCI', name: 'Commodity Channel Index', shortName: 'CCI', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 20, defaultColor: '#14b8a6', hasPeriod: true },
  { id: 'WILLR', name: 'Williams %R', shortName: '%R', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#f43f5e', hasPeriod: true },
  { id: 'ROC', name: 'Rate of Change (%)', shortName: 'ROC', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 12, defaultColor: '#3b82f6', hasPeriod: true },
  { id: 'MOM', name: 'Momentum (Price Delta)', shortName: 'MOM', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 10, defaultColor: '#22c55e', hasPeriod: true },
  { id: 'CMO', name: 'Chande Momentum Oscillator', shortName: 'CMO', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#eab308', hasPeriod: true },
  { id: 'UO', name: 'Ultimate Oscillator', shortName: 'UO', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#6366f1', hasPeriod: false },
  { id: 'AO', name: 'Awesome Oscillator', shortName: 'AO', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 5, defaultColor: '#089981', hasPeriod: false },
  { id: 'AC', name: 'Accelerator Oscillator', shortName: 'AC', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 5, defaultColor: '#2dd4bf', hasPeriod: false },
  { id: 'TSI', name: 'True Strength Index', shortName: 'TSI', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 13, defaultColor: '#0ea5e9', hasPeriod: true },
  { id: 'KST', name: 'Know Sure Thing (KST)', shortName: 'KST', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 10, defaultColor: '#f59e0b', hasPeriod: false },
  { id: 'TRIX', name: 'TRIX Triple Exponential Osc', shortName: 'TRIX', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 15, defaultColor: '#c084fc', hasPeriod: true },
  { id: 'DPO', name: 'Detrended Price Oscillator', shortName: 'DPO', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 20, defaultColor: '#84cc16', hasPeriod: true },
  { id: 'FISHER', name: 'Fisher Transform', shortName: 'FISH', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 9, defaultColor: '#2962ff', hasPeriod: true },
  { id: 'RVI', name: 'Relative Vigor Index', shortName: 'RVI', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 10, defaultColor: '#10b981', hasPeriod: true },
  { id: 'BULL_POWER', name: 'Elder Ray Bull Power', shortName: 'BULLP', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 13, defaultColor: '#089981', hasPeriod: true },
  { id: 'BEAR_POWER', name: 'Elder Ray Bear Power', shortName: 'BEARP', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 13, defaultColor: '#f23645', hasPeriod: true },
  { id: 'COPPOCK', name: 'Coppock Curve', shortName: 'COPP', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 10, defaultColor: '#38bdf8', hasPeriod: true },
  { id: 'BOP', name: 'Balance of Power', shortName: 'BOP', category: 'Momentum & Oscillators', pane: 'sub', defaultPeriod: 14, defaultColor: '#f97316', hasPeriod: true },

  // Volatility & Directional (15)
  { id: 'ATR', name: 'Average True Range', shortName: 'ATR', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#14b8a6', hasPeriod: true },
  { id: 'NATR', name: 'Normalized ATR (%)', shortName: 'NATR', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#22d3ee', hasPeriod: true },
  { id: 'TR', name: 'True Range', shortName: 'TR', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 1, defaultColor: '#94a3b8', hasPeriod: false },
  { id: 'ADX', name: 'Average Directional Index', shortName: 'ADX', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#f59e0b', hasPeriod: true },
  { id: 'DMI_PLUS', name: 'Directional Movement +DI', shortName: '+DI', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#089981', hasPeriod: true },
  { id: 'DMI_MINUS', name: 'Directional Movement -DI', shortName: '-DI', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#f23645', hasPeriod: true },
  { id: 'AROON_UP', name: 'Aroon Up', shortName: 'ARN+', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#089981', hasPeriod: true },
  { id: 'AROON_DOWN', name: 'Aroon Down', shortName: 'ARN-', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#f23645', hasPeriod: true },
  { id: 'AROON_OSC', name: 'Aroon Oscillator', shortName: 'ARNO', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#3b82f6', hasPeriod: true },
  { id: 'CHOP', name: 'Choppiness Index', shortName: 'CHOP', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#a855f7', hasPeriod: true },
  { id: 'VORTEX', name: 'Vortex Indicator (VI+ / VI-)', shortName: 'VTX', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#0ea5e9', hasPeriod: true },
  { id: 'STDDEV', name: 'Rolling Standard Deviation', shortName: 'STD', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 20, defaultColor: '#eab308', hasPeriod: true },
  { id: 'HV', name: 'Historical Volatility (%)', shortName: 'HV', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 20, defaultColor: '#ec4899', hasPeriod: true },
  { id: 'MASS', name: 'Mass Index', shortName: 'MASS', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 25, defaultColor: '#84cc16', hasPeriod: true },
  { id: 'ULCER', name: 'Ulcer Index (Downside Vol)', shortName: 'UI', category: 'Volatility & Directional', pane: 'sub', defaultPeriod: 14, defaultColor: '#f43f5e', hasPeriod: true },

  // Volume & Money Flow (13)
  { id: 'OBV', name: 'On-Balance Volume', shortName: 'OBV', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 1, defaultColor: '#2962ff', hasPeriod: false },
  { id: 'ADL', name: 'Accumulation / Distribution', shortName: 'A/D', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 1, defaultColor: '#089981', hasPeriod: false },
  { id: 'CMF', name: 'Chaikin Money Flow', shortName: 'CMF', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 20, defaultColor: '#10b981', hasPeriod: true },
  { id: 'MFI', name: 'Money Flow Index', shortName: 'MFI', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 14, defaultColor: '#a855f7', hasPeriod: true },
  { id: 'EMV', name: 'Ease of Movement', shortName: 'EMV', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 14, defaultColor: '#38bdf8', hasPeriod: true },
  { id: 'FORCE', name: 'Elder Force Index', shortName: 'EFI', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 13, defaultColor: '#f97316', hasPeriod: true },
  { id: 'VROC', name: 'Volume Rate of Change (%)', shortName: 'VROC', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 14, defaultColor: '#eab308', hasPeriod: true },
  { id: 'PVT', name: 'Price Volume Trend', shortName: 'PVT', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 1, defaultColor: '#14b8a6', hasPeriod: false },
  { id: 'KVO', name: 'Klinger Volume Oscillator', shortName: 'KVO', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 34, defaultColor: '#ec4899', hasPeriod: false },
  { id: 'NVI', name: 'Negative Volume Index', shortName: 'NVI', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 1, defaultColor: '#6366f1', hasPeriod: false },
  { id: 'PVI', name: 'Positive Volume Index', shortName: 'PVI', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 1, defaultColor: '#22d3ee', hasPeriod: false },
  { id: 'VOL_SMA', name: 'Volume Moving Average', shortName: 'VSMA', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 20, defaultColor: '#f59e0b', hasPeriod: true },
  { id: 'VW_MACD', name: 'Volume-Weighted MACD', shortName: 'VWMACD', category: 'Volume & Money Flow', pane: 'sub', defaultPeriod: 12, defaultColor: '#0ea5e9', hasPeriod: false },

  // Price & Structure (8) -> total = 92
  { id: 'TYPICAL_PRICE', name: 'Typical Price ((H+L+C)/3)', shortName: 'HLC3', category: 'Price & Structure', pane: 'price', defaultPeriod: 1, defaultColor: '#94a3b8', hasPeriod: false },
  { id: 'MEDIAN_PRICE', name: 'Median Price ((H+L)/2)', shortName: 'HL2', category: 'Price & Structure', pane: 'price', defaultPeriod: 1, defaultColor: '#cbd5e1', hasPeriod: false },
  { id: 'WEIGHTED_CLOSE', name: 'Weighted Close ((H+L+2C)/4)', shortName: 'WCL', category: 'Price & Structure', pane: 'price', defaultPeriod: 1, defaultColor: '#38bdf8', hasPeriod: false },
  { id: 'HEIKIN_CLOSE', name: 'Heikin Ashi Trend Line', shortName: 'HAC', category: 'Price & Structure', pane: 'price', defaultPeriod: 1, defaultColor: '#089981', hasPeriod: false },
  { id: 'HA_DIFF', name: 'Heikin Ashi Body Spread', shortName: 'HAD', category: 'Price & Structure', pane: 'sub', defaultPeriod: 1, defaultColor: '#f59e0b', hasPeriod: false },
  { id: 'GAP_PCT', name: 'Bar Opening Gap (%)', shortName: 'GAP', category: 'Price & Structure', pane: 'sub', defaultPeriod: 1, defaultColor: '#f43f5e', hasPeriod: false },
  { id: 'RANGE_PCT', name: 'Bar High-Low Range (%)', shortName: 'RNG%', category: 'Price & Structure', pane: 'sub', defaultPeriod: 1, defaultColor: '#22d3ee', hasPeriod: false },
  { id: 'ZSCORE', name: 'Rolling Price Z-Score', shortName: 'ZSC', category: 'Price & Structure', pane: 'sub', defaultPeriod: 20, defaultColor: '#c084fc', hasPeriod: true },
] as const;

export function pickIndicatorColor(index: number): string {
  return MA_COLORS[index % MA_COLORS.length];
}

function safeDiv(num: number, den: number, fallback = 0): number {
  return den === 0 || !Number.isFinite(den) ? fallback : num / den;
}

/**
 * Safe recursive-descent math expression evaluator for custom-indicators/*.json formulas.
 * Supports: open, high, low, close, volume, hl2, hlc3, ohlc4,
 * sma(series, n), ema(series, n), rma(series, n), rsi(n), atr(n),
 * plus arithmetic +, -, *, /, parentheses. Never uses eval or Function().
 */
export function evaluateSafeCustomFormula(bars: CandleBar[], formula: string): Array<number | null> {
  if (bars.length === 0) return [];
  const closes = bars.map((b) => b.close);
  const tokens = formula
    .replace(/\s+/g, '')
    .match(/[a-zA-Z_][a-zA-Z0-9_]*|\d+(?:\.\d+)?|[()+\-*/,]/g);
  if (!tokens || tokens.length === 0) {
    return new Array(bars.length).fill(null);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const resolveVar = (name: string): number[] => {
    const low = name.toLowerCase();
    switch (low) {
      case 'open':
        return bars.map((b) => b.open);
      case 'high':
        return bars.map((b) => b.high);
      case 'low':
        return bars.map((b) => b.low);
      case 'close':
        return closes;
      case 'volume':
        return bars.map((b) => b.volume ?? 0);
      case 'hl2':
        return bars.map((b) => (b.high + b.low) / 2);
      case 'hlc3':
        return bars.map((b) => (b.high + b.low + b.close) / 3);
      case 'ohlc4':
        return bars.map((b) => (b.open + b.high + b.low + b.close) / 4);
      default:
        throw new Error(`Unknown identifier: ${name}`);
    }
  };

  const combine = (
    a: Array<number | null>,
    b: Array<number | null>,
    op: (x: number, y: number) => number,
  ): Array<number | null> =>
    a.map((av, i) => (av === null || b[i] === null ? null : op(av, b[i] as number)));

  const parseExpr = (): Array<number | null> => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = combine(left, right, op === '+' ? (x, y) => x + y : (x, y) => x - y);
    }
    return left;
  };

  const parseTerm = (): Array<number | null> => {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      left = combine(
        left,
        right,
        op === '*' ? (x, y) => x * y : (x, y) => (y === 0 ? 0 : x / y),
      );
    }
    return left;
  };

  const parseFactor = (): Array<number | null> => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of formula');
    if (tok === '-') {
      consume();
      return parseFactor().map((v) => (v === null ? null : -v));
    }
    if (tok === '(') {
      consume();
      const inner = parseExpr();
      if (consume() !== ')') throw new Error('Expected )');
      return inner;
    }
    if (/^\d/.test(tok)) {
      consume();
      const num = Number(tok);
      return new Array(bars.length).fill(Number.isFinite(num) ? num : 0);
    }
    if (/^[a-zA-Z_]/.test(tok)) {
      consume();
      if (peek() === '(') {
        consume();
        const args: Array<Array<number | null>> = [];
        if (peek() !== ')') {
          args.push(parseExpr());
          while (peek() === ',') {
            consume();
            args.push(parseExpr());
          }
        }
        if (consume() !== ')') throw new Error('Expected ) after function');
        const fn = tok.toLowerCase();
        const toNumeric = (arr: Array<number | null>) => arr.map((v) => v ?? 0);
        const lastNum = (idx: number, def: number) =>
          Math.max(1, Math.round(args[idx]?.[bars.length - 1] ?? def));

        if (fn === 'sma') {
          return smaArray(toNumeric(args[0] ?? closes), lastNum(1, 20));
        }
        if (fn === 'ema') {
          return emaArray(toNumeric(args[0] ?? closes), lastNum(1, 20));
        }
        if (fn === 'rma') {
          return rmaArray(toNumeric(args[0] ?? closes), lastNum(1, 14));
        }
        if (fn === 'rsi') {
          const p = args.length >= 2 ? lastNum(1, 14) : lastNum(0, 14);
          return rsiArray(args.length >= 2 ? toNumeric(args[0]) : closes, p);
        }
        if (fn === 'atr') {
          return atrArray(bars, lastNum(0, 14));
        }
        throw new Error(`Unknown function: ${tok}`);
      }
      return resolveVar(tok);
    }
    throw new Error(`Unexpected token: ${tok}`);
  };

  try {
    const out = parseExpr();
    return pos === tokens.length ? out : new Array(bars.length).fill(null);
  } catch {
    return new Array(bars.length).fill(null);
  }
}

function computeSingleSeriesValues(
  bars: CandleBar[],
  id: string,
  period: number,
): { series: Array<{ suffix?: string; color?: string; kind?: 'line' | 'histogram'; pane?: 'price' | 'sub'; values: Array<number | null> }> } {
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const vols = bars.map((b) => b.volume ?? 0);
  const p = Math.max(1, Math.floor(period));

  switch (id) {
    case 'SMA':
      return { series: [{ values: smaArray(closes, p) }] };
    case 'EMA':
      return { series: [{ values: emaArray(closes, p) }] };
    case 'WMA':
      return { series: [{ values: wmaArray(closes, p) }] };
    case 'HMA':
      return { series: [{ values: hmaArray(closes, p) }] };
    case 'DEMA':
      return { series: [{ values: demaArray(closes, p) }] };
    case 'TEMA':
      return { series: [{ values: temaArray(closes, p) }] };
    case 'RMA':
      return { series: [{ values: rmaArray(closes, p) }] };
    case 'LSMA':
      return { series: [{ values: linregArray(closes, p) }] };
    case 'TRIMA': {
      const s1 = smaArray(closes, Math.max(1, Math.ceil((p + 1) / 2))).map((v) => v ?? closes[0]);
      return { series: [{ values: smaArray(s1, Math.max(1, Math.floor((p + 1) / 2))) }] };
    }
    case 'VWMA': {
      const pv = bars.map((b) => b.close * (b.volume ?? 0));
      const pvSma = smaArray(pv, p);
      const vSma = smaArray(vols, p);
      return {
        series: [{
          values: bars.map((_, i) =>
            pvSma[i] !== null && vSma[i] !== null ? safeDiv(pvSma[i] as number, vSma[i] as number, closes[i]) : null,
          ),
        }],
      };
    }
    case 'ZLEMA': {
      const lag = Math.max(0, Math.floor((p - 1) / 2));
      const adj = closes.map((c, i) => 2 * c - closes[Math.max(0, i - lag)]);
      return { series: [{ values: emaArray(adj, p) }] };
    }
    case 'KAMA': {
      const out: Array<number | null> = new Array(bars.length).fill(null);
      if (bars.length === 0) return { series: [{ values: out }] };
      let prev = closes[0];
      const fastSc = 2 / 3;
      const slowSc = 2 / 31;
      for (let i = 0; i < bars.length; i += 1) {
        if (i < p) {
          prev = closes[i];
          out[i] = prev;
          continue;
        }
        const change = Math.abs(closes[i] - closes[i - p]);
        let volatility = 0;
        for (let j = i - p + 1; j <= i; j += 1) {
          volatility += Math.abs(closes[j] - closes[j - 1]);
        }
        const er = safeDiv(change, volatility, 0);
        const sc = Math.pow(er * (fastSc - slowSc) + slowSc, 2);
        prev = prev + sc * (closes[i] - prev);
        out[i] = prev;
      }
      return { series: [{ values: out }] };
    }
    case 'T3': {
      const v = 0.7;
      const e1 = emaArray(closes, p).map((x) => x ?? closes[0]);
      const e2 = emaArray(e1, p).map((x) => x ?? closes[0]);
      const e3 = emaArray(e2, p).map((x) => x ?? closes[0]);
      const e4 = emaArray(e3, p).map((x) => x ?? closes[0]);
      const e5 = emaArray(e4, p).map((x) => x ?? closes[0]);
      const e6 = emaArray(e5, p).map((x) => x ?? closes[0]);
      const c1 = -v * v * v;
      const c2 = 3 * v * v + 3 * v * v * v;
      const c3 = -6 * v * v - 3 * v - 3 * v * v * v;
      const c4 = 1 + 3 * v + v * v * v + 3 * v * v;
      return { series: [{ values: closes.map((_, i) => c1 * e6[i] + c2 * e5[i] + c3 * e4[i] + c4 * e3[i]) }] };
    }
    case 'MCGINLEY': {
      const out: Array<number | null> = [];
      let md = closes[0] ?? 0;
      for (let i = 0; i < closes.length; i += 1) {
        if (i > 0 && md > 0) {
          md = md + (closes[i] - md) / Math.max(1, p * Math.pow(closes[i] / md, 4));
        } else {
          md = closes[i];
        }
        out.push(md);
      }
      return { series: [{ values: out }] };
    }
    case 'ALMA': {
      const m = 0.85 * (p - 1);
      const s = p / 6;
      const out: Array<number | null> = new Array(closes.length).fill(null);
      for (let i = p - 1; i < closes.length; i += 1) {
        let sum = 0;
        let wSum = 0;
        for (let j = 0; j < p; j += 1) {
          const w = Math.exp(-((j - m) * (j - m)) / (2 * s * s));
          sum += closes[i - p + 1 + j] * w;
          wSum += w;
        }
        out[i] = safeDiv(sum, wSum, closes[i]);
      }
      return { series: [{ values: out }] };
    }
    case 'GMA': {
      const out: Array<number | null> = new Array(closes.length).fill(null);
      for (let i = p - 1; i < closes.length; i += 1) {
        let logSum = 0;
        for (let j = 0; j < p; j += 1) {
          logSum += Math.log(Math.max(1e-8, closes[i - j]));
        }
        out[i] = Math.exp(logSum / p);
      }
      return { series: [{ values: out }] };
    }
    case 'BB': {
      const mid = smaArray(closes, p);
      const sd = stddevArray(closes, p);
      return {
        series: [
          { suffix: 'Upper', values: mid.map((m, i) => (m !== null && sd[i] !== null ? m + 2 * (sd[i] as number) : null)) },
          { suffix: 'Basis', values: mid },
          { suffix: 'Lower', values: mid.map((m, i) => (m !== null && sd[i] !== null ? m - 2 * (sd[i] as number) : null)) },
        ],
      };
    }
    case 'BB_WIDTH': {
      const mid = smaArray(closes, p);
      const sd = stddevArray(closes, p);
      return { series: [{ values: mid.map((m, i) => (m && sd[i] !== null ? ((4 * (sd[i] as number)) / m) * 100 : null)) }] };
    }
    case 'BB_PCT_B': {
      const mid = smaArray(closes, p);
      const sd = stddevArray(closes, p);
      return {
        series: [{
          values: mid.map((m, i) => {
            if (m === null || sd[i] === null) return null;
            const upper = m + 2 * (sd[i] as number);
            const lower = m - 2 * (sd[i] as number);
            return safeDiv(closes[i] - lower, upper - lower, 0.5);
          }),
        }],
      };
    }
    case 'KELTNER': {
      const mid = emaArray(closes, p);
      const atr = atrArray(bars, p);
      return {
        series: [
          { suffix: 'Upper', values: mid.map((m, i) => (m !== null && atr[i] !== null ? m + 2 * (atr[i] as number) : null)) },
          { suffix: 'Basis', values: mid },
          { suffix: 'Lower', values: mid.map((m, i) => (m !== null && atr[i] !== null ? m - 2 * (atr[i] as number) : null)) },
        ],
      };
    }
    case 'DONCHIAN': {
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      return {
        series: [
          { suffix: 'Upper', values: hi },
          { suffix: 'Mid', values: hi.map((h, i) => (h !== null && lo[i] !== null ? (h + (lo[i] as number)) / 2 : null)) },
          { suffix: 'Lower', values: lo },
        ],
      };
    }
    case 'SUPERTREND': {
      const atr = atrArray(bars, p);
      const mult = 3;
      const st: Array<number | null> = new Array(bars.length).fill(null);
      let upBand = 0;
      let dnBand = 0;
      let dir = 1;
      for (let i = 0; i < bars.length; i += 1) {
        const a = atr[i] ?? 0;
        const hl2 = (bars[i].high + bars[i].low) / 2;
        const basicUp = hl2 + mult * a;
        const basicDn = hl2 - mult * a;
        if (i === 0) {
          upBand = basicUp;
          dnBand = basicDn;
        } else {
          upBand = basicUp < upBand || bars[i - 1].close > upBand ? basicUp : upBand;
          dnBand = basicDn > dnBand || bars[i - 1].close < dnBand ? basicDn : dnBand;
          if (dir === 1 && bars[i].close < dnBand) dir = -1;
          else if (dir === -1 && bars[i].close > upBand) dir = 1;
        }
        st[i] = dir === 1 ? dnBand : upBand;
      }
      return { series: [{ values: st }] };
    }
    case 'PSAR': {
      const sar: Array<number | null> = [];
      let bull = true;
      let af = 0.02;
      let ep = bars[0]?.high ?? 0;
      let cur = bars[0]?.low ?? 0;
      for (let i = 0; i < bars.length; i += 1) {
        if (i > 0) {
          cur = cur + af * (ep - cur);
          if (bull) {
            if (bars[i].low < cur) {
              bull = false;
              cur = ep;
              ep = bars[i].low;
              af = 0.02;
            } else if (bars[i].high > ep) {
              ep = bars[i].high;
              af = Math.min(0.2, af + 0.02);
            }
          } else if (bars[i].high > cur) {
            bull = true;
            cur = ep;
            ep = bars[i].high;
            af = 0.02;
          } else if (bars[i].low < ep) {
            ep = bars[i].low;
            af = Math.min(0.2, af + 0.02);
          }
        }
        sar.push(cur);
      }
      return { series: [{ values: sar }] };
    }
    case 'ICHIMOKU': {
      const h9 = rollingHighest(highs, Math.max(2, p));
      const l9 = rollingLowest(lows, Math.max(2, p));
      const h26 = rollingHighest(highs, Math.max(4, p * 3));
      const l26 = rollingLowest(lows, Math.max(4, p * 3));
      const tenkan = h9.map((h, i) => (h !== null && l9[i] !== null ? (h + (l9[i] as number)) / 2 : null));
      const kijun = h26.map((h, i) => (h !== null && l26[i] !== null ? (h + (l26[i] as number)) / 2 : null));
      const spanA = tenkan.map((t, i) => (t !== null && kijun[i] !== null ? (t + (kijun[i] as number)) / 2 : null));
      return {
        series: [
          { suffix: 'Tenkan', color: '#2962ff', values: tenkan },
          { suffix: 'Kijun', color: '#ef4444', values: kijun },
          { suffix: 'SpanA', color: '#089981', values: spanA },
        ],
      };
    }
    case 'ALLIGATOR': {
      const med = bars.map((b) => (b.high + b.low) / 2);
      return {
        series: [
          { suffix: 'Jaw', color: '#2962ff', values: rmaArray(med, 13) },
          { suffix: 'Teeth', color: '#f23645', values: rmaArray(med, 8) },
          { suffix: 'Lips', color: '#089981', values: rmaArray(med, 5) },
        ],
      };
    }
    case 'ENVELOPE': {
      const mid = smaArray(closes, p);
      return {
        series: [
          { suffix: 'Upper', values: mid.map((m) => (m !== null ? m * 1.02 : null)) },
          { suffix: 'Basis', values: mid },
          { suffix: 'Lower', values: mid.map((m) => (m !== null ? m * 0.98 : null)) },
        ],
      };
    }
    case 'PIVOT_STD': {
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      const pp = bars.map((b, i) => (hi[i] !== null && lo[i] !== null ? ((hi[i] as number) + (lo[i] as number) + b.close) / 3 : null));
      return {
        series: [
          { suffix: 'R1', color: '#ef4444', values: pp.map((pv, i) => (pv !== null && lo[i] !== null ? 2 * pv - (lo[i] as number) : null)) },
          { suffix: 'PP', color: '#94a3b8', values: pp },
          { suffix: 'S1', color: '#089981', values: pp.map((pv, i) => (pv !== null && hi[i] !== null ? 2 * pv - (hi[i] as number) : null)) },
        ],
      };
    }
    case 'PRICE_CHANNEL':
    case 'HIGH_LOW_BOX': {
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      if (id === 'HIGH_LOW_BOX') {
        return { series: [{ suffix: 'High', values: hi }, { suffix: 'Low', values: lo }] };
      }
      return {
        series: [{ values: hi.map((h, i) => (h !== null && lo[i] !== null ? (h + (lo[i] as number)) / 2 : null)) }],
      };
    }
    case 'VWAP':
    case 'VWAP_BANDS': {
      const vwap: number[] = [];
      const dev: number[] = [];
      let cumPV = 0;
      let cumV = 0;
      let lastDay = -1;
      const sqDiffs: number[] = [];
      for (const b of bars) {
        const day = Math.floor(b.time / 86400);
        if (day !== lastDay) {
          cumPV = 0;
          cumV = 0;
          sqDiffs.length = 0;
          lastDay = day;
        }
        const typ = (b.high + b.low + b.close) / 3;
        const vol = Math.max(1e-6, b.volume ?? 1);
        cumPV += typ * vol;
        cumV += vol;
        const cur = cumPV / cumV;
        vwap.push(cur);
        sqDiffs.push((typ - cur) * (typ - cur));
        const variance = sqDiffs.reduce((a, x) => a + x, 0) / sqDiffs.length;
        dev.push(Math.sqrt(variance));
      }
      if (id === 'VWAP') return { series: [{ values: vwap }] };
      return {
        series: [
          { suffix: '+1σ', values: vwap.map((v, i) => v + dev[i]) },
          { suffix: 'VWAP', values: vwap },
          { suffix: '-1σ', values: vwap.map((v, i) => v - dev[i]) },
        ],
      };
    }
    case 'LINREG_CHANNEL': {
      const mid = linregArray(closes, p);
      const sd = stddevArray(closes, p);
      return {
        series: [
          { suffix: '+1.5σ', values: mid.map((m, i) => (m !== null && sd[i] !== null ? m + 1.5 * (sd[i] as number) : null)) },
          { suffix: 'Reg', values: mid },
          { suffix: '-1.5σ', values: mid.map((m, i) => (m !== null && sd[i] !== null ? m - 1.5 * (sd[i] as number) : null)) },
        ],
      };
    }
    case 'RSI':
      return { series: [{ values: rsiArray(closes, p) }] };
    case 'STOCH_K':
    case 'STOCH_D': {
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      const rawK = bars.map((b, i) =>
        hi[i] !== null && lo[i] !== null ? safeDiv(b.close - (lo[i] as number), (hi[i] as number) - (lo[i] as number), 0.5) * 100 : null,
      );
      const k = smaArray(rawK.map((v) => v ?? 50), 3);
      if (id === 'STOCH_K') return { series: [{ values: k }] };
      return { series: [{ values: smaArray(k.map((v) => v ?? 50), 3) }] };
    }
    case 'STOCH_RSI': {
      const r = rsiArray(closes, p).map((v) => v ?? 50);
      const rH = rollingHighest(r, p);
      const rL = rollingLowest(r, p);
      return {
        series: [{
          values: r.map((v, i) =>
            rH[i] !== null && rL[i] !== null ? safeDiv(v - (rL[i] as number), (rH[i] as number) - (rL[i] as number), 0.5) * 100 : null,
          ),
        }],
      };
    }
    case 'MACD':
    case 'PPO': {
      const fast = emaArray(closes, 12);
      const slow = emaArray(closes, 26);
      const line = fast.map((f, i) => {
        const s = slow[i];
        if (f === null || s === null) return null;
        return id === 'PPO' ? safeDiv(f - s, s, 0) * 100 : f - s;
      });
      const sig = emaArray(line.map((v) => v ?? 0), 9);
      const hist = line.map((v, i) => (v !== null && sig[i] !== null ? v - (sig[i] as number) : null));
      return {
        series: [
          { suffix: 'Hist', kind: 'histogram', color: 'rgba(56,189,248,0.55)', values: hist },
          { suffix: 'Signal', color: '#f59e0b', values: sig },
          { suffix: 'Line', values: line },
        ],
      };
    }
    case 'CCI': {
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      const tpSma = smaArray(tp, p);
      const out: Array<number | null> = new Array(bars.length).fill(null);
      for (let i = p - 1; i < bars.length; i += 1) {
        const mean = tpSma[i] as number;
        let mad = 0;
        for (let j = 0; j < p; j += 1) mad += Math.abs(tp[i - j] - mean);
        mad /= p;
        out[i] = safeDiv(tp[i] - mean, 0.015 * mad, 0);
      }
      return { series: [{ values: out }] };
    }
    case 'WILLR': {
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      return {
        series: [{
          values: bars.map((b, i) =>
            hi[i] !== null && lo[i] !== null ? -100 * safeDiv((hi[i] as number) - b.close, (hi[i] as number) - (lo[i] as number), 0.5) : null,
          ),
        }],
      };
    }
    case 'ROC':
      return { series: [{ values: closes.map((c, i) => (i >= p ? safeDiv(c - closes[i - p], closes[i - p], 0) * 100 : null)) }] };
    case 'MOM':
      return { series: [{ values: closes.map((c, i) => (i >= p ? c - closes[i - p] : null)) }] };
    case 'CMO': {
      const out: Array<number | null> = new Array(closes.length).fill(null);
      for (let i = p; i < closes.length; i += 1) {
        let up = 0;
        let dn = 0;
        for (let j = i - p + 1; j <= i; j += 1) {
          const d = closes[j] - closes[j - 1];
          if (d > 0) up += d;
          else dn += -d;
        }
        out[i] = safeDiv(up - dn, up + dn, 0) * 100;
      }
      return { series: [{ values: out }] };
    }
    case 'UO': {
      const bp = bars.map((b, i) => b.close - Math.min(b.low, i > 0 ? bars[i - 1].close : b.low));
      const tr = trueRangeArray(bars);
      const sumWin = (arr: number[], w: number, idx: number) => {
        let s = 0;
        for (let j = idx - w + 1; j <= idx; j += 1) s += arr[j];
        return s;
      };
      return {
        series: [{
          values: bars.map((_, i) => {
            if (i < 27) return null;
            const a7 = safeDiv(sumWin(bp, 7, i), sumWin(tr, 7, i), 0.5);
            const a14 = safeDiv(sumWin(bp, 14, i), sumWin(tr, 14, i), 0.5);
            const a28 = safeDiv(sumWin(bp, 28, i), sumWin(tr, 28, i), 0.5);
            return ((4 * a7 + 2 * a14 + a28) / 7) * 100;
          }),
        }],
      };
    }
    case 'AO':
    case 'AC': {
      const med = bars.map((b) => (b.high + b.low) / 2);
      const s5 = smaArray(med, 5);
      const s34 = smaArray(med, 34);
      const ao = med.map((_, i) => (s5[i] !== null && s34[i] !== null ? (s5[i] as number) - (s34[i] as number) : null));
      if (id === 'AO') return { series: [{ kind: 'histogram', values: ao }] };
      const aoSma5 = smaArray(ao.map((v) => v ?? 0), 5);
      return { series: [{ kind: 'histogram', values: ao.map((v, i) => (v !== null && aoSma5[i] !== null ? v - (aoSma5[i] as number) : null)) }] };
    }
    case 'TSI': {
      const mom = closes.map((c, i) => (i === 0 ? 0 : c - closes[i - 1]));
      const absMom = mom.map((m) => Math.abs(m));
      const eMom = emaArray(emaArray(mom, 25).map((v) => v ?? 0), p);
      const eAbs = emaArray(emaArray(absMom, 25).map((v) => v ?? 0), p);
      return { series: [{ values: eMom.map((m, i) => (m !== null && eAbs[i] !== null ? safeDiv(m, eAbs[i] as number, 0) * 100 : null)) }] };
    }
    case 'KST': {
      const roc = (n: number) => closes.map((c, i) => (i >= n ? safeDiv(c - closes[i - n], closes[i - n], 0) * 100 : 0));
      const r1 = smaArray(roc(10), 10);
      const r2 = smaArray(roc(15), 10);
      const r3 = smaArray(roc(20), 10);
      const r4 = smaArray(roc(30), 15);
      return {
        series: [{
          values: closes.map((_, i) =>
            r1[i] !== null && r2[i] !== null && r3[i] !== null && r4[i] !== null
              ? (r1[i] as number) + 2 * (r2[i] as number) + 3 * (r3[i] as number) + 4 * (r4[i] as number)
              : null,
          ),
        }],
      };
    }
    case 'TRIX': {
      const e1 = emaArray(closes, p).map((v) => v ?? closes[0]);
      const e2 = emaArray(e1, p).map((v) => v ?? closes[0]);
      const e3 = emaArray(e2, p).map((v) => v ?? closes[0]);
      return { series: [{ values: e3.map((v, i) => (i === 0 ? 0 : safeDiv(v - e3[i - 1], e3[i - 1], 0) * 100)) }] };
    }
    case 'DPO': {
      const shift = Math.floor(p / 2) + 1;
      const ma = smaArray(closes, p);
      return { series: [{ values: closes.map((c, i) => (i >= shift && ma[i - shift] !== null ? c - (ma[i - shift] as number) : null)) }] };
    }
    case 'FISHER': {
      const med = bars.map((b) => (b.high + b.low) / 2);
      const hi = rollingHighest(med, p);
      const lo = rollingLowest(med, p);
      const out: Array<number | null> = new Array(bars.length).fill(null);
      let val = 0;
      let fish = 0;
      for (let i = 0; i < bars.length; i += 1) {
        if (hi[i] === null || lo[i] === null) continue;
        const norm = 2 * safeDiv(med[i] - (lo[i] as number), (hi[i] as number) - (lo[i] as number), 0.5) - 1;
        val = Math.max(-0.999, Math.min(0.999, 0.33 * norm + 0.67 * val));
        fish = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * fish;
        out[i] = fish;
      }
      return { series: [{ values: out }] };
    }
    case 'RVI': {
      const num = smaArray(bars.map((b) => b.close - b.open), p);
      const den = smaArray(bars.map((b) => Math.max(1e-8, b.high - b.low)), p);
      return { series: [{ values: num.map((n, i) => (n !== null && den[i] !== null ? safeDiv(n, den[i] as number, 0) : null)) }] };
    }
    case 'BULL_POWER':
    case 'BEAR_POWER': {
      const e = emaArray(closes, p);
      return {
        series: [{
          kind: 'histogram',
          values: bars.map((b, i) => (e[i] !== null ? (id === 'BULL_POWER' ? b.high : b.low) - (e[i] as number) : null)),
        }],
      };
    }
    case 'COPPOCK': {
      const r14 = closes.map((c, i) => (i >= 14 ? safeDiv(c - closes[i - 14], closes[i - 14], 0) * 100 : 0));
      const r11 = closes.map((c, i) => (i >= 11 ? safeDiv(c - closes[i - 11], closes[i - 11], 0) * 100 : 0));
      return { series: [{ values: wmaArray(r14.map((v, i) => v + r11[i]), p) }] };
    }
    case 'BOP': {
      const raw = bars.map((b) => safeDiv(b.close - b.open, b.high - b.low, 0));
      return { series: [{ kind: 'histogram', values: smaArray(raw, p) }] };
    }
    case 'ATR':
      return { series: [{ values: atrArray(bars, p) }] };
    case 'NATR': {
      const atr = atrArray(bars, p);
      return { series: [{ values: atr.map((a, i) => (a !== null ? safeDiv(a, closes[i], 0) * 100 : null)) }] };
    }
    case 'TR':
      return { series: [{ values: trueRangeArray(bars) }] };
    case 'ADX':
    case 'DMI_PLUS':
    case 'DMI_MINUS': {
      const tr = trueRangeArray(bars);
      const plusDm = bars.map((b, i) => {
        if (i === 0) return 0;
        const up = b.high - bars[i - 1].high;
        const dn = bars[i - 1].low - b.low;
        return up > dn && up > 0 ? up : 0;
      });
      const minusDm = bars.map((b, i) => {
        if (i === 0) return 0;
        const up = b.high - bars[i - 1].high;
        const dn = bars[i - 1].low - b.low;
        return dn > up && dn > 0 ? dn : 0;
      });
      const rTr = rmaArray(tr, p);
      const rPlus = rmaArray(plusDm, p);
      const rMinus = rmaArray(minusDm, p);
      const diPlus = rTr.map((t, i) => (t ? ((rPlus[i] ?? 0) / t) * 100 : 0));
      const diMinus = rTr.map((t, i) => (t ? ((rMinus[i] ?? 0) / t) * 100 : 0));
      if (id === 'DMI_PLUS') return { series: [{ values: diPlus }] };
      if (id === 'DMI_MINUS') return { series: [{ values: diMinus }] };
      const dx = diPlus.map((dp, i) => safeDiv(Math.abs(dp - diMinus[i]), dp + diMinus[i], 0) * 100);
      return { series: [{ values: rmaArray(dx, p) }] };
    }
    case 'AROON_UP':
    case 'AROON_DOWN':
    case 'AROON_OSC': {
      const upArr: Array<number | null> = new Array(bars.length).fill(null);
      const dnArr: Array<number | null> = new Array(bars.length).fill(null);
      for (let i = p; i < bars.length; i += 1) {
        let maxIdx = i;
        let minIdx = i;
        for (let j = i - p; j <= i; j += 1) {
          if (highs[j] >= highs[maxIdx]) maxIdx = j;
          if (lows[j] <= lows[minIdx]) minIdx = j;
        }
        upArr[i] = ((p - (i - maxIdx)) / p) * 100;
        dnArr[i] = ((p - (i - minIdx)) / p) * 100;
      }
      if (id === 'AROON_UP') return { series: [{ values: upArr }] };
      if (id === 'AROON_DOWN') return { series: [{ values: dnArr }] };
      return { series: [{ values: upArr.map((u, i) => (u !== null && dnArr[i] !== null ? u - (dnArr[i] as number) : null)) }] };
    }
    case 'CHOP': {
      const tr = trueRangeArray(bars);
      const hi = rollingHighest(highs, p);
      const lo = rollingLowest(lows, p);
      return {
        series: [{
          values: bars.map((_, i) => {
            if (i < p || hi[i] === null || lo[i] === null) return null;
            let trSum = 0;
            for (let j = i - p + 1; j <= i; j += 1) trSum += tr[j];
            const range = Math.max(1e-8, (hi[i] as number) - (lo[i] as number));
            return (100 * Math.log10(Math.max(1e-8, trSum / range))) / Math.log10(Math.max(2, p));
          }),
        }],
      };
    }
    case 'VORTEX': {
      const tr = trueRangeArray(bars);
      const vmP = bars.map((b, i) => (i === 0 ? 0 : Math.abs(b.high - bars[i - 1].low)));
      const vmM = bars.map((b, i) => (i === 0 ? 0 : Math.abs(b.low - bars[i - 1].high)));
      const viP: Array<number | null> = new Array(bars.length).fill(null);
      const viM: Array<number | null> = new Array(bars.length).fill(null);
      for (let i = p; i < bars.length; i += 1) {
        let sTr = 0;
        let sP = 0;
        let sM = 0;
        for (let j = i - p + 1; j <= i; j += 1) {
          sTr += tr[j];
          sP += vmP[j];
          sM += vmM[j];
        }
        viP[i] = safeDiv(sP, sTr, 1);
        viM[i] = safeDiv(sM, sTr, 1);
      }
      return { series: [{ suffix: 'VI+', color: '#089981', values: viP }, { suffix: 'VI-', color: '#f23645', values: viM }] };
    }
    case 'STDDEV':
      return { series: [{ values: stddevArray(closes, p) }] };
    case 'HV': {
      const logRet = closes.map((c, i) => (i === 0 ? 0 : Math.log(Math.max(1e-8, c) / Math.max(1e-8, closes[i - 1]))));
      const sd = stddevArray(logRet, p);
      return { series: [{ values: sd.map((v) => (v !== null ? v * Math.sqrt(365) * 100 : null)) }] };
    }
    case 'MASS': {
      const hl = bars.map((b) => b.high - b.low);
      const e1 = emaArray(hl, 9).map((v) => v ?? 0);
      const e2 = emaArray(e1, 9).map((v) => v ?? 1);
      const ratio = e1.map((v, i) => safeDiv(v, e2[i], 1));
      const sum = smaArray(ratio, p).map((v) => (v !== null ? v * p : null));
      return { series: [{ values: sum }] };
    }
    case 'ULCER': {
      const out: Array<number | null> = new Array(bars.length).fill(null);
      for (let i = p - 1; i < bars.length; i += 1) {
        let maxC = -Infinity;
        for (let j = i - p + 1; j <= i; j += 1) if (closes[j] > maxC) maxC = closes[j];
        let sq = 0;
        for (let j = i - p + 1; j <= i; j += 1) {
          const dd = maxC > 0 ? ((closes[j] - maxC) / maxC) * 100 : 0;
          sq += dd * dd;
        }
        out[i] = Math.sqrt(sq / p);
      }
      return { series: [{ values: out }] };
    }
    case 'OBV': {
      let obv = 0;
      return {
        series: [{
          values: bars.map((b, i) => {
            if (i > 0) {
              if (b.close > bars[i - 1].close) obv += b.volume ?? 0;
              else if (b.close < bars[i - 1].close) obv -= b.volume ?? 0;
            }
            return obv;
          }),
        }],
      };
    }
    case 'ADL': {
      let ad = 0;
      return {
        series: [{
          values: bars.map((b) => {
            const mfm = safeDiv((b.close - b.low) - (b.high - b.close), b.high - b.low, 0);
            ad += mfm * (b.volume ?? 0);
            return ad;
          }),
        }],
      };
    }
    case 'CMF': {
      const mfv = bars.map((b) => safeDiv((b.close - b.low) - (b.high - b.close), b.high - b.low, 0) * (b.volume ?? 0));
      const sMfv = smaArray(mfv, p);
      const sVol = smaArray(vols, p);
      return { series: [{ values: sMfv.map((m, i) => (m !== null && sVol[i] !== null ? safeDiv(m, sVol[i] as number, 0) : null)) }] };
    }
    case 'MFI': {
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      const out: Array<number | null> = new Array(bars.length).fill(null);
      for (let i = p; i < bars.length; i += 1) {
        let pos = 0;
        let neg = 0;
        for (let j = i - p + 1; j <= i; j += 1) {
          const mf = tp[j] * (bars[j].volume ?? 0);
          if (tp[j] >= tp[j - 1]) pos += mf;
          else neg += mf;
        }
        out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
      }
      return { series: [{ values: out }] };
    }
    case 'EMV': {
      const raw = bars.map((b, i) => {
        if (i === 0) return 0;
        const dist = (b.high + b.low) / 2 - (bars[i - 1].high + bars[i - 1].low) / 2;
        const box = safeDiv((b.volume ?? 1) / 10000, Math.max(1e-8, b.high - b.low), 1);
        return safeDiv(dist, box, 0);
      });
      return { series: [{ values: smaArray(raw, p) }] };
    }
    case 'FORCE': {
      const raw = bars.map((b, i) => (i === 0 ? 0 : (b.close - bars[i - 1].close) * (b.volume ?? 0)));
      return { series: [{ values: emaArray(raw, p) }] };
    }
    case 'VROC':
      return { series: [{ values: vols.map((v, i) => (i >= p ? safeDiv(v - vols[i - p], vols[i - p], 0) * 100 : null)) }] };
    case 'PVT': {
      let pvt = 0;
      return {
        series: [{
          values: bars.map((b, i) => {
            if (i > 0) pvt += safeDiv(b.close - bars[i - 1].close, bars[i - 1].close, 0) * (b.volume ?? 0);
            return pvt;
          }),
        }],
      };
    }
    case 'KVO': {
      const sv = bars.map((b, i) => {
        const typ = b.high + b.low + b.close;
        const prevTyp = i > 0 ? bars[i - 1].high + bars[i - 1].low + bars[i - 1].close : typ;
        return (typ >= prevTyp ? 1 : -1) * (b.volume ?? 0);
      });
      const e34 = emaArray(sv, 34);
      const e55 = emaArray(sv, 55);
      return { series: [{ values: e34.map((v, i) => (v !== null && e55[i] !== null ? v - (e55[i] as number) : null)) }] };
    }
    case 'NVI':
    case 'PVI': {
      let idxVal = 1000;
      const isNvi = id === 'NVI';
      return {
        series: [{
          values: bars.map((b, i) => {
            if (i > 0) {
              const cond = isNvi ? (b.volume ?? 0) < (bars[i - 1].volume ?? 0) : (b.volume ?? 0) > (bars[i - 1].volume ?? 0);
              if (cond) {
                idxVal *= 1 + safeDiv(b.close - bars[i - 1].close, bars[i - 1].close, 0);
              }
            }
            return idxVal;
          }),
        }],
      };
    }
    case 'VOL_SMA':
      return { series: [{ values: smaArray(vols, p) }] };
    case 'VW_MACD': {
      const vw = (n: number) => {
        const pv = bars.map((b) => b.close * (b.volume ?? 0));
        const pvE = emaArray(pv, n);
        const vE = emaArray(vols, n);
        return pvE.map((x, i) => (x !== null && vE[i] !== null ? safeDiv(x, vE[i] as number, closes[i]) : closes[i]));
      };
      const f = vw(12);
      const s = vw(26);
      const line = f.map((v, i) => v - s[i]);
      return { series: [{ values: line }] };
    }
    case 'TYPICAL_PRICE':
      return { series: [{ values: bars.map((b) => (b.high + b.low + b.close) / 3) }] };
    case 'MEDIAN_PRICE':
      return { series: [{ values: bars.map((b) => (b.high + b.low) / 2) }] };
    case 'WEIGHTED_CLOSE':
      return { series: [{ values: bars.map((b) => (b.high + b.low + 2 * b.close) / 4) }] };
    case 'HEIKIN_CLOSE':
    case 'HA_DIFF': {
      const haC: number[] = [];
      const haDiff: number[] = [];
      let prevO = bars[0] ? (bars[0].open + bars[0].close) / 2 : 0;
      let prevC = bars[0] ? (bars[0].open + bars[0].high + bars[0].low + bars[0].close) / 4 : 0;
      for (let i = 0; i < bars.length; i += 1) {
        const b = bars[i];
        const c = (b.open + b.high + b.low + b.close) / 4;
        const o = i === 0 ? prevO : (prevO + prevC) / 2;
        haC.push(c);
        haDiff.push(c - o);
        prevO = o;
        prevC = c;
      }
      return { series: [{ kind: id === 'HA_DIFF' ? 'histogram' : 'line', values: id === 'HA_DIFF' ? haDiff : haC }] };
    }
    case 'GAP_PCT':
      return { series: [{ kind: 'histogram', values: bars.map((b, i) => (i === 0 ? 0 : safeDiv(b.open - bars[i - 1].close, bars[i - 1].close, 0) * 100)) }] };
    case 'RANGE_PCT':
      return { series: [{ kind: 'histogram', values: bars.map((b) => safeDiv(b.high - b.low, b.low, 0) * 100) }] };
    case 'ZSCORE': {
      const m = smaArray(closes, p);
      const sd = stddevArray(closes, p);
      return { series: [{ values: closes.map((c, i) => (m[i] !== null && sd[i] !== null ? safeDiv(c - (m[i] as number), sd[i] as number, 0) : null)) }] };
    }
    default:
      return { series: [{ values: smaArray(closes, p) }] };
  }
}

export function buildCatalogIndicatorSeries(
  bars: CandleBar[],
  instances: ActiveIndicatorInstance[],
): IndicatorSeries[] {
  if (bars.length === 0 || instances.length === 0) return [];
  const result: IndicatorSeries[] = [];

  for (const inst of instances) {
    if (!inst.enabled) continue;
    const def = INDICATOR_CATALOG.find((d) => d.id === inst.indicatorId);
    const pane = inst.paneOverride ?? def?.pane ?? 'sub';

    if (inst.customFormula) {
      const vals = evaluateSafeCustomFormula(bars, inst.customFormula);
      result.push({
        id: inst.instanceId,
        name: inst.name,
        color: inst.color,
        pane,
        paneId: pane === 'sub' ? inst.instanceId : undefined,
        kind: 'line',
        points: toPoints(bars, vals),
      });
      continue;
    }

    if (!def) continue;
    const computed = computeSingleSeriesValues(bars, def.id, inst.period);
    computed.series.forEach((s, idx) => {
      const subPaneId = (s.pane ?? pane) === 'sub' ? inst.instanceId : undefined;
      result.push({
        id: `${inst.instanceId}-${idx}`,
        name: s.suffix ? `${inst.name} (${s.suffix})` : `${inst.name}${def.hasPeriod ? ` (${inst.period})` : ''}`,
        color: s.color ?? inst.color,
        pane: s.pane ?? pane,
        paneId: subPaneId,
        kind: s.kind ?? 'line',
        points: toPoints(bars, s.values),
      });
    });
  }

  return result;
}
