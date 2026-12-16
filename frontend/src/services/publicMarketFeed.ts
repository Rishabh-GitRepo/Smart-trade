import type { MarketSymbol } from '../services/apiClient';
import type { CandleBar } from '../types/engine';
import type { MarketWsEvent, SupportedTimeframe } from '../utils/marketStream';

export const PUBLIC_STARTER_SYMBOLS: MarketSymbol[] = [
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
  {
    id: 4,
    exchange: 'binance_perp',
    symbol: 'BNBUSDT',
    baseAsset: 'BNB',
    quoteAsset: 'USDT',
    tickSize: 0.01,
    stepSize: 0.01,
    contractSize: 1,
    pipSize: 0.01,
    active: true,
  },
  {
    id: 5,
    exchange: 'binance_perp',
    symbol: 'XRPUSDT',
    baseAsset: 'XRP',
    quoteAsset: 'USDT',
    tickSize: 0.0001,
    stepSize: 0.1,
    contractSize: 1,
    pipSize: 0.0001,
    active: true,
  },
  {
    id: 6,
    exchange: 'binance_perp',
    symbol: 'DOGEUSDT',
    baseAsset: 'DOGE',
    quoteAsset: 'USDT',
    tickSize: 0.00001,
    stepSize: 1,
    contractSize: 1,
    pipSize: 0.00001,
    active: true,
  },
  {
    id: 7,
    exchange: 'binance_perp',
    symbol: 'ADAUSDT',
    baseAsset: 'ADA',
    quoteAsset: 'USDT',
    tickSize: 0.0001,
    stepSize: 1,
    contractSize: 1,
    pipSize: 0.0001,
    active: true,
  },
  {
    id: 8,
    exchange: 'binance_perp',
    symbol: 'AVAXUSDT',
    baseAsset: 'AVAX',
    quoteAsset: 'USDT',
    tickSize: 0.001,
    stepSize: 0.1,
    contractSize: 1,
    pipSize: 0.001,
    active: true,
  },
];

export interface PublicTickerSnapshot {
  symbol: string;
  price: number;
  changePct24h?: number;
  fundingRate?: number;
}

const FAPI_BASE = 'https://fapi.binance.com';
const SPOT_BASE = 'https://api.binance.com';
const VISION_BASE = 'https://data-api.binance.vision';

export function buildBinancePublicWsUrl(symbol: string, timeframe: SupportedTimeframe): string {
  const lower = symbol.trim().toLowerCase();
  return `wss://fstream.binance.com/stream?streams=${lower}@kline_${timeframe}/${lower}@markPrice@1s`;
}

export function parseBinanceRestKlines(rows: unknown): CandleBar[] {
  if (!Array.isArray(rows)) return [];
  const parsed: CandleBar[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const openTimeMs = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (
      !Number.isFinite(openTimeMs) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    parsed.push({
      time: Math.floor(openTimeMs / 1000),
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
    });
  }
  return parsed;
}

export function parseBinanceCombinedWsFrame(raw: string): MarketWsEvent | null {
  try {
    const outer = JSON.parse(raw) as { stream?: string; data?: Record<string, unknown> };
    const payload = outer.data ?? (outer as unknown as Record<string, unknown>);
    const eventType = payload?.e;

    if (eventType === 'kline') {
      const k = payload.k as Record<string, unknown> | undefined;
      if (!k) return null;
      const t = Math.floor(Number(k.t) / 1000);
      const open = Number(k.o);
      const high = Number(k.h);
      const low = Number(k.l);
      const close = Number(k.c);
      const volume = Number(k.v ?? 0);
      if (!Number.isFinite(t) || !Number.isFinite(open) || !Number.isFinite(close)) return null;

      return {
        type: 'kline',
        exchange: 'binance_perp',
        symbol: String(k.s ?? payload.s ?? '').toUpperCase(),
        timeframe: String(k.i ?? ''),
        time: t,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(volume) ? volume : 0,
        closed: Boolean(k.x),
        eventTimeUtc: new Date().toISOString(),
      };
    }

    if (eventType === 'markPriceUpdate') {
      const markPrice = Number(payload.p);
      const fundingRate = Number(payload.r ?? 0);
      if (!Number.isFinite(markPrice)) return null;
      return {
        type: 'markPrice',
        exchange: 'binance_perp',
        symbol: String(payload.s ?? '').toUpperCase(),
        markPrice,
        fundingRate: Number.isFinite(fundingRate) ? fundingRate : 0,
        eventTimeUtc: new Date().toISOString(),
      };
    }

    return null;
  } catch {
    return null;
  }
}

export async function fetchPublicBinanceCandles(
  symbol: string,
  timeframe: SupportedTimeframe,
  limit = 1000,
  signal?: AbortSignal,
  endTimeMs?: number,
): Promise<{ bars: CandleBar[]; source: 'binance_perp' | 'binance_spot' }> {
  const cleanSym = symbol.trim().toUpperCase();
  const clamped = Math.min(Math.max(limit, 50), 1000);
  const endParam = endTimeMs !== undefined && Number.isFinite(endTimeMs) ? `&endTime=${Math.floor(endTimeMs)}` : '';

  try {
    const fapiRes = await fetch(
      `${FAPI_BASE}/fapi/v1/klines?symbol=${encodeURIComponent(cleanSym)}&interval=${encodeURIComponent(timeframe)}&limit=${clamped}${endParam}`,
      { signal },
    );
    if (fapiRes.ok) {
      const bars = parseBinanceRestKlines(await fapiRes.json());
      if (bars.length > 0) {
        return { bars, source: 'binance_perp' };
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall back cleanly to Binance Spot / Vision public endpoints.
  }

  for (const base of [SPOT_BASE, VISION_BASE]) {
    try {
      const res = await fetch(
        `${base}/api/v3/klines?symbol=${encodeURIComponent(cleanSym)}&interval=${encodeURIComponent(timeframe)}&limit=${clamped}${endParam}`,
        { signal },
      );
      if (res.ok) {
        const bars = parseBinanceRestKlines(await res.json());
        if (bars.length > 0) {
          return { bars, source: 'binance_spot' };
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  throw new Error(`Unable to fetch public historical candles for ${cleanSym}`);
}

export async function fetchPublicWatchlistTickers(
  symbols: string[],
): Promise<Record<string, PublicTickerSnapshot>> {
  const wanted = new Set(symbols.map((s) => s.trim().toUpperCase()));
  const result: Record<string, PublicTickerSnapshot> = {};

  try {
    const [tickerRes, premiumRes] = await Promise.all([
      fetch(`${FAPI_BASE}/fapi/v1/ticker/24hr`),
      fetch(`${FAPI_BASE}/fapi/v1/premiumIndex`),
    ]);

    if (tickerRes.ok) {
      const rows = (await tickerRes.json()) as Array<{
        symbol?: string;
        lastPrice?: string;
        priceChangePercent?: string;
      }>;
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const sym = String(r.symbol ?? '').toUpperCase();
          if (!wanted.has(sym)) continue;
          const price = Number(r.lastPrice);
          const chg = Number(r.priceChangePercent);
          if (Number.isFinite(price)) {
            result[sym] = {
              symbol: sym,
              price,
              changePct24h: Number.isFinite(chg) ? chg : undefined,
            };
          }
        }
      }
    }

    if (premiumRes.ok) {
      const premRows = (await premiumRes.json()) as Array<{
        symbol?: string;
        markPrice?: string;
        lastFundingRate?: string;
      }>;
      if (Array.isArray(premRows)) {
        for (const p of premRows) {
          const sym = String(p.symbol ?? '').toUpperCase();
          if (!wanted.has(sym)) continue;
          const mark = Number(p.markPrice);
          const fr = Number(p.lastFundingRate);
          result[sym] = {
            symbol: sym,
            price: result[sym]?.price ?? (Number.isFinite(mark) ? mark : 0),
            changePct24h: result[sym]?.changePct24h,
            fundingRate: Number.isFinite(fr) ? fr : result[sym]?.fundingRate,
          };
        }
      }
    }
  } catch {
    // Non-fatal: callers handle partial or offline ticker snapshots gracefully.
  }

  return result;
}

export function makeCustomMarketSymbol(rawSymbol: string): MarketSymbol {
  const clean = rawSymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const quoteAsset = clean.endsWith('USDT')
    ? 'USDT'
    : clean.endsWith('USD')
      ? 'USD'
      : 'USDT';
  const baseAsset = clean.endsWith(quoteAsset)
    ? clean.slice(0, clean.length - quoteAsset.length) || clean
    : clean;

  return {
    id: Date.now(),
    exchange: 'binance_perp',
    symbol: clean,
    baseAsset,
    quoteAsset,
    tickSize: 0.01,
    stepSize: 0.001,
    contractSize: 1,
    pipSize: 0.01,
    active: true,
  };
}

const LOCAL_WATCHLIST_KEY = 'tih_local_watchlist_v1';

export async function loadLocalWatchlistSymbols(): Promise<MarketSymbol[]> {
  try {
    const res = await fetch('/local-api/data/watchlist');
    if (res.ok) {
      const data = (await res.json()) as MarketSymbol[] | null;
      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    }
  } catch {
    // Fallback to browser localStorage when not served via Vite Node middleware.
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_WATCHLIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MarketSymbol[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch {
    // Ignore storage parse failure.
  }

  return PUBLIC_STARTER_SYMBOLS;
}

export async function saveLocalWatchlistSymbols(symbols: MarketSymbol[]): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_WATCHLIST_KEY, JSON.stringify(symbols));
    }
  } catch {
    // Ignore browser quota failure.
  }

  try {
    await fetch('/local-api/data/watchlist', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(symbols),
    });
  } catch {
    // Non-fatal in static preview mode.
  }
}
