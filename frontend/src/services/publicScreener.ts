import { parseBinanceRestKlines } from './publicMarketFeed';
import { emaArray, rsiArray } from '../utils/taMath';
import type { SupportedTimeframe } from '../utils/marketStream';

export type ScreenerPreset =
  | 'all'
  | 'gainers'
  | 'losers'
  | 'volume'
  | 'volatile'
  | 'funding';

export type ScreenerRating =
  | 'Strong Buy'
  | 'Buy'
  | 'Neutral'
  | 'Sell'
  | 'Strong Sell';

export type ScreenerSortKey =
  | 'symbol'
  | 'price'
  | 'changePct24h'
  | 'quoteVolume24h'
  | 'rangePct24h'
  | 'fundingRate'
  | 'rsi14';

export interface ScreenerRow {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
  rangePct24h: number;
  quoteVolume24h: number;
  fundingRate?: number;
  rsi14?: number;
  aboveEma20?: boolean;
  rating: ScreenerRating;
}

export interface ScreenerFilter {
  preset: ScreenerPreset;
  query: string;
  direction: 'all' | 'bullish' | 'bearish';
  minQuoteVolumeMillions: number;
  minAbsChangePct: number;
  sortKey: ScreenerSortKey;
  sortDir: 'asc' | 'desc';
}

export const DEFAULT_SCREENER_FILTER: ScreenerFilter = {
  preset: 'volume',
  query: '',
  direction: 'all',
  minQuoteVolumeMillions: 10,
  minAbsChangePct: 0,
  sortKey: 'quoteVolume24h',
  sortDir: 'desc',
};

const FAPI_BASE = 'https://fapi.binance.com';
const SPOT_BASE = 'https://api.binance.com';

export function computeScreenerRating(params: {
  changePct24h: number;
  rangePosition01: number;
  rsi14?: number;
  aboveEma20?: boolean;
}): ScreenerRating {
  let score = 0;
  if (params.changePct24h >= 4) score += 2;
  else if (params.changePct24h >= 1) score += 1;
  else if (params.changePct24h <= -4) score -= 2;
  else if (params.changePct24h <= -1) score -= 1;

  if (params.rangePosition01 >= 0.75) score += 1;
  else if (params.rangePosition01 <= 0.25) score -= 1;

  if (params.aboveEma20 === true) score += 1;
  else if (params.aboveEma20 === false) score -= 1;

  if (params.rsi14 !== undefined) {
    if (params.rsi14 >= 62) score += 1;
    else if (params.rsi14 <= 38) score -= 1;
  }

  if (score >= 3) return 'Strong Buy';
  if (score >= 1) return 'Buy';
  if (score <= -3) return 'Strong Sell';
  if (score <= -1) return 'Sell';
  return 'Neutral';
}

export function parseBinanceScreenerTickers(
  rawTickers: unknown,
  rawPremiums: unknown = [],
): ScreenerRow[] {
  if (!Array.isArray(rawTickers)) return [];

  const fundingBySym = new Map<string, number>();
  if (Array.isArray(rawPremiums)) {
    for (const p of rawPremiums) {
      const sym = String((p as { symbol?: string }).symbol ?? '').toUpperCase();
      const fr = Number((p as { lastFundingRate?: string }).lastFundingRate);
      if (sym && Number.isFinite(fr)) {
        fundingBySym.set(sym, fr);
      }
    }
  }

  const rows: ScreenerRow[] = [];
  for (const item of rawTickers) {
    const rec = item as {
      symbol?: string;
      lastPrice?: string;
      priceChangePercent?: string;
      highPrice?: string;
      lowPrice?: string;
      quoteVolume?: string;
    };
    const symbol = String(rec.symbol ?? '').toUpperCase();
    if (!symbol.endsWith('USDT')) continue;

    const price = Number(rec.lastPrice);
    const changePct24h = Number(rec.priceChangePercent);
    const high24h = Number(rec.highPrice);
    const low24h = Number(rec.lowPrice);
    const quoteVolume24h = Number(rec.quoteVolume);

    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(changePct24h) ||
      !Number.isFinite(quoteVolume24h)
    ) {
      continue;
    }

    const safeHigh = Number.isFinite(high24h) && high24h > 0 ? high24h : price;
    const safeLow = Number.isFinite(low24h) && low24h > 0 ? low24h : price;
    const rangePct24h = safeLow > 0 ? ((safeHigh - safeLow) / safeLow) * 100 : 0;
    const rangePosition01 =
      safeHigh > safeLow ? (price - safeLow) / (safeHigh - safeLow) : 0.5;

    rows.push({
      symbol,
      baseAsset: symbol.slice(0, -4),
      quoteAsset: 'USDT',
      price,
      changePct24h,
      high24h: safeHigh,
      low24h: safeLow,
      rangePct24h,
      quoteVolume24h,
      fundingRate: fundingBySym.get(symbol),
      rating: computeScreenerRating({ changePct24h, rangePosition01 }),
    });
  }

  return rows;
}

export async function fetchPublicScreenerRows(): Promise<{
  rows: ScreenerRow[];
  source: 'binance_perp' | 'binance_spot';
}> {
  try {
    const [tickerRes, premRes] = await Promise.all([
      fetch(`${FAPI_BASE}/fapi/v1/ticker/24hr`),
      fetch(`${FAPI_BASE}/fapi/v1/premiumIndex`),
    ]);
    if (tickerRes.ok) {
      const tickers = await tickerRes.json();
      const premiums = premRes.ok ? await premRes.json() : [];
      const rows = parseBinanceScreenerTickers(tickers, premiums);
      if (rows.length > 0) {
        return { rows, source: 'binance_perp' };
      }
    }
  } catch {
    // Fall back to Binance Spot public 24h tickers.
  }

  const spotRes = await fetch(`${SPOT_BASE}/api/v3/ticker/24hr`);
  if (!spotRes.ok) {
    throw new Error(`Public screener HTTP ${spotRes.status}`);
  }
  const spotRows = parseBinanceScreenerTickers(await spotRes.json(), []);
  if (spotRows.length === 0) {
    throw new Error('No USDT pairs returned from public screener endpoint');
  }
  return { rows: spotRows, source: 'binance_spot' };
}

export async function enrichRowWithTechnicals(
  row: ScreenerRow,
  timeframe: SupportedTimeframe = '15m',
): Promise<ScreenerRow> {
  try {
    const res = await fetch(
      `${FAPI_BASE}/fapi/v1/klines?symbol=${encodeURIComponent(row.symbol)}&interval=${encodeURIComponent(timeframe)}&limit=60`,
    );
    if (!res.ok) return row;
    const bars = parseBinanceRestKlines(await res.json());
    if (bars.length < 21) return row;

    const closes = bars.map((b) => b.close);
    const rsis = rsiArray(closes, 14);
    const emas = emaArray(closes, 20);
    const lastRsi = rsis[rsis.length - 1] ?? undefined;
    const lastEma = emas[emas.length - 1] ?? undefined;
    const lastClose = closes[closes.length - 1];
    const aboveEma20 = lastEma !== undefined ? lastClose >= lastEma : undefined;
    const rangePosition01 =
      row.high24h > row.low24h
        ? (row.price - row.low24h) / (row.high24h - row.low24h)
        : 0.5;

    return {
      ...row,
      rsi14: lastRsi !== undefined ? Number(lastRsi.toFixed(1)) : undefined,
      aboveEma20,
      rating: computeScreenerRating({
        changePct24h: row.changePct24h,
        rangePosition01,
        rsi14: lastRsi,
        aboveEma20,
      }),
    };
  } catch {
    return row;
  }
}

export function applyScreenerFilter(
  rows: ScreenerRow[],
  filter: ScreenerFilter,
): ScreenerRow[] {
  const q = filter.query.trim().toUpperCase();
  const minVol = Math.max(0, filter.minQuoteVolumeMillions) * 1_000_000;
  const minAbsChg = Math.max(0, filter.minAbsChangePct);

  const filtered = rows.filter((r) => {
    if (q && !r.symbol.includes(q) && !r.baseAsset.includes(q)) return false;
    if (r.quoteVolume24h < minVol) return false;
    if (Math.abs(r.changePct24h) < minAbsChg) return false;
    if (filter.direction === 'bullish' && r.changePct24h < 0) return false;
    if (filter.direction === 'bearish' && r.changePct24h >= 0) return false;
    if (filter.preset === 'gainers' && r.changePct24h <= 0) return false;
    if (filter.preset === 'losers' && r.changePct24h >= 0) return false;
    if (filter.preset === 'funding' && r.fundingRate === undefined) return false;
    return true;
  });

  const dir = filter.sortDir === 'asc' ? 1 : -1;
  return filtered.slice().sort((a, b) => {
    if (filter.sortKey === 'symbol') {
      return a.symbol.localeCompare(b.symbol) * dir;
    }
    const av = a[filter.sortKey] ?? -Infinity;
    const bv = b[filter.sortKey] ?? -Infinity;
    return (Number(av) - Number(bv)) * dir;
  });
}

export function getPresetDefaults(preset: ScreenerPreset): Partial<ScreenerFilter> {
  switch (preset) {
    case 'gainers':
      return { preset, direction: 'bullish', sortKey: 'changePct24h', sortDir: 'desc' };
    case 'losers':
      return { preset, direction: 'bearish', sortKey: 'changePct24h', sortDir: 'asc' };
    case 'volatile':
      return { preset, direction: 'all', sortKey: 'rangePct24h', sortDir: 'desc' };
    case 'funding':
      return { preset, direction: 'all', sortKey: 'fundingRate', sortDir: 'desc' };
    case 'volume':
      return { preset, direction: 'all', sortKey: 'quoteVolume24h', sortDir: 'desc' };
    case 'all':
    default:
      return { preset: 'all', direction: 'all', minQuoteVolumeMillions: 0, sortKey: 'quoteVolume24h', sortDir: 'desc' };
  }
}
