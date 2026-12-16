import type { MarketSymbol } from '../services/apiClient';
import type { CandleBar } from '../types/engine';

export const SUPPORTED_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type SupportedTimeframe = (typeof SUPPORTED_TIMEFRAMES)[number];

export interface MarketWsKlineEvent {
  type: 'kline';
  exchange: string;
  symbol: string;
  timeframe: string;
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume?: number;
  closed: boolean;
  eventTimeUtc?: string;
}

export interface MarketWsMarkPriceEvent {
  type: 'markPrice';
  exchange: string;
  symbol: string;
  markPrice: number;
  fundingRate: number;
  nextFundingTimeMs?: number;
  eventTimeUtc?: string;
}

export type MarketWsEvent = MarketWsKlineEvent | MarketWsMarkPriceEvent;

export const DEFAULT_WATCHLIST_SYMBOLS: MarketSymbol[] = [
  {
    id: 1,
    exchange: 'binance_perp',
    symbol: 'BTCUSDT',
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
    tickSize: 0.1,
    stepSize: 0.001,
    contractSize: 1,
    pipSize: 0.1,
    active: true,
  },
  {
    id: 2,
    exchange: 'binance_perp',
    symbol: 'ETHUSDT',
    baseAsset: 'ETH',
    quoteAsset: 'USDT',
    tickSize: 0.01,
    stepSize: 0.001,
    contractSize: 1,
    pipSize: 0.01,
    active: true,
  },
  {
    id: 3,
    exchange: 'binance_perp',
    symbol: 'SOLUSDT',
    baseAsset: 'SOL',
    quoteAsset: 'USDT',
    tickSize: 0.01,
    stepSize: 0.01,
    contractSize: 1,
    pipSize: 0.01,
    active: true,
  },
];

function isFiniteOhlcv(bar: CandleBar): boolean {
  return (
    Number.isFinite(bar.time) &&
    Number.isFinite(bar.open) &&
    Number.isFinite(bar.high) &&
    Number.isFinite(bar.low) &&
    Number.isFinite(bar.close)
  );
}

/**
 * Deduplicates OHLCV bars by epoch-second timestamp (latest wins) and sorts ascending.
 */
export function normalizeAndSortBars(bars: CandleBar[]): CandleBar[] {
  if (bars.length === 0) return [];
  const byTime = new Map<number, CandleBar>();
  for (const raw of bars) {
    const bar: CandleBar = {
      time: Number(raw.time),
      open: Number(raw.open),
      high: Number(raw.high),
      low: Number(raw.low),
      close: Number(raw.close),
      volume: raw.volume !== undefined ? Number(raw.volume) : 0,
    };
    if (!isFiniteOhlcv(bar)) continue;
    byTime.set(bar.time, bar);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

/**
 * Merges a live WebSocket candle into an ordered array without introducing duplicate timestamps.
 * Sets `updatedLastOnly: true` when the update is strictly at the tail (update in place or append),
 * allowing chart consumers to call `series.update(...)` instead of `series.setData(...)`.
 */
export function upsertLiveBar(
  bars: CandleBar[],
  incoming: CandleBar,
  maxBars = 1500,
): { bars: CandleBar[]; updatedLastOnly: boolean } {
  const clean: CandleBar = {
    time: Number(incoming.time),
    open: Number(incoming.open),
    high: Number(incoming.high),
    low: Number(incoming.low),
    close: Number(incoming.close),
    volume: incoming.volume !== undefined ? Number(incoming.volume) : 0,
  };
  if (!isFiniteOhlcv(clean)) {
    return { bars, updatedLastOnly: false };
  }

  if (bars.length === 0) {
    return { bars: [clean], updatedLastOnly: false };
  }

  const last = bars[bars.length - 1];
  if (clean.time === last.time) {
    const next = bars.slice();
    next[next.length - 1] = clean;
    return { bars: next, updatedLastOnly: true };
  }

  if (clean.time > last.time) {
    const next = bars.length >= maxBars ? bars.slice(bars.length - maxBars + 1) : bars.slice();
    next.push(clean);
    return { bars: next, updatedLastOnly: true };
  }

  // Out-of-order historical backfill frame: merge safely without duplicates
  const idx = bars.findIndex((b) => b.time === clean.time);
  if (idx >= 0) {
    const next = bars.slice();
    next[idx] = clean;
    return { bars: next, updatedLastOnly: false };
  }
  const merged = normalizeAndSortBars([...bars, clean]);
  return {
    bars: merged.length > maxBars ? merged.slice(merged.length - maxBars) : merged,
    updatedLastOnly: false,
  };
}

/**
 * Safely validates and parses JSON payloads broadcast from Spring Boot `/ws/market`.
 */
export function parseMarketWsMessage(raw: string): MarketWsEvent | null {
  if (!raw || raw.length > 16_384) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.type === 'kline') {
    const time = Number(obj.time);
    const open = Number(obj.open);
    const high = Number(obj.high);
    const low = Number(obj.low);
    const close = Number(obj.close);
    const volume = Number(obj.volume ?? 0);
    if (
      typeof obj.symbol !== 'string' ||
      typeof obj.timeframe !== 'string' ||
      !Number.isFinite(time) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      return null;
    }
    return {
      type: 'kline',
      exchange: typeof obj.exchange === 'string' ? obj.exchange : 'binance_perp',
      symbol: obj.symbol.toUpperCase(),
      timeframe: obj.timeframe,
      time,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
      quoteVolume: Number.isFinite(Number(obj.quoteVolume)) ? Number(obj.quoteVolume) : undefined,
      closed: Boolean(obj.closed),
      eventTimeUtc: typeof obj.eventTimeUtc === 'string' ? obj.eventTimeUtc : undefined,
    };
  }

  if (obj.type === 'markPrice') {
    const markPrice = Number(obj.markPrice);
    const fundingRate = Number(obj.fundingRate ?? 0);
    if (typeof obj.symbol !== 'string' || !Number.isFinite(markPrice)) {
      return null;
    }
    return {
      type: 'markPrice',
      exchange: typeof obj.exchange === 'string' ? obj.exchange : 'binance_perp',
      symbol: obj.symbol.toUpperCase(),
      markPrice,
      fundingRate: Number.isFinite(fundingRate) ? fundingRate : 0,
      nextFundingTimeMs: Number.isFinite(Number(obj.nextFundingTimeMs))
        ? Number(obj.nextFundingTimeMs)
        : undefined,
      eventTimeUtc: typeof obj.eventTimeUtc === 'string' ? obj.eventTimeUtc : undefined,
    };
  }

  return null;
}

export function resolveMarketWsUrl(): string {
  const override = (import.meta.env?.VITE_WS_BASE_URL as string | undefined) ?? '';
  if (override) {
    return `${override.replace(/\/$/, '')}/ws/market`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/market`;
}

export interface SeriesSyncMeta {
  firstTime: number;
  lastTime: number;
  length: number;
  showVolume: boolean;
}

export type SeriesSyncDecision = 'clear' | 'incremental' | 'prepend' | 'full';

/**
 * Determines whether Lightweight Charts can perform a zero-churn `series.update()`,
 * preserve viewport on left-edge historical prepend, or requires a full `series.setData()`.
 */
export function decideSeriesSyncMode(
  prev: SeriesSyncMeta | undefined,
  bars: CandleBar[],
  showVolume: boolean,
): { mode: SeriesSyncDecision; nextMeta?: SeriesSyncMeta; prependedCount?: number } {
  if (bars.length === 0) {
    return { mode: 'clear' };
  }

  const firstTime = bars[0].time;
  const lastTime = bars[bars.length - 1].time;
  const nextMeta: SeriesSyncMeta = {
    firstTime,
    lastTime,
    length: bars.length,
    showVolume,
  };

  if (!prev || prev.showVolume !== showVolume) {
    return { mode: 'full', nextMeta };
  }

  if (firstTime < prev.firstTime && bars.length > prev.length && lastTime >= prev.lastTime) {
    return { mode: 'prepend', nextMeta, prependedCount: bars.length - prev.length };
  }

  if (prev.firstTime !== firstTime) {
    return { mode: 'full', nextMeta };
  }

  const sameTailUpdate = bars.length === prev.length && lastTime === prev.lastTime;
  const monotonicAppend = bars.length === prev.length + 1 && lastTime > prev.lastTime;
  if (sameTailUpdate || monotonicAppend) {
    return { mode: 'incremental', nextMeta };
  }

  return { mode: 'full', nextMeta };
}

const candleSyncRegistry = new WeakMap<object, SeriesSyncMeta>();

export function getCandleSyncMeta(seriesKey: object): SeriesSyncMeta | undefined {
  return candleSyncRegistry.get(seriesKey);
}

export function setCandleSyncMeta(seriesKey: object, meta: SeriesSyncMeta | undefined): void {
  if (!meta) {
    candleSyncRegistry.delete(seriesKey);
    return;
  }
  candleSyncRegistry.set(seriesKey, meta);
}
