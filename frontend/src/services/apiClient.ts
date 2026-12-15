export interface BackendHealth {
  status: 'UP' | 'DEGRADED' | 'OFFLINE';
  service?: string;
  database?: string;
  redis?: string;
  timestampUtc?: string;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  aiExternalConsent: boolean;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUserProfile;
}

export interface MarketSymbol {
  id: number;
  exchange: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  tickSize: number;
  stepSize: number;
  contractSize: number;
  pipSize: number;
  active: boolean;
}

export interface MarketCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  closed: boolean;
}

export interface FundingRateEntry {
  fundingTimeUtc: string;
  fundingRate: number;
  markPrice: number;
}

const API_BASE = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const msg =
      typeof data.message === 'string' && data.message
        ? data.message
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  try {
    return await requestJson<BackendHealth>('/api/health');
  } catch {
    return { status: 'OFFLINE' };
  }
}

export function registerAccount(payload: {
  email: string;
  password: string;
  displayName: string;
  timezone?: string;
}): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(accessToken: string): Promise<AuthUserProfile> {
  return requestJson<AuthUserProfile>('/api/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function logoutAccount(accessToken: string, refreshToken: string): Promise<void> {
  return requestJson<void>('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ refreshToken }),
  });
}

export function fetchMarketSymbols(
  accessToken: string,
  exchange = 'binance_perp',
): Promise<MarketSymbol[]> {
  const qs = new URLSearchParams({ exchange, activeOnly: 'true' });
  return requestJson<MarketSymbol[]>(`/api/market/symbols?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchMarketCandles(
  accessToken: string,
  params: {
    exchange?: string;
    symbol: string;
    timeframe: string;
    limit?: number;
  },
): Promise<MarketCandle[]> {
  const qs = new URLSearchParams({
    exchange: params.exchange ?? 'binance_perp',
    symbol: params.symbol,
    timeframe: params.timeframe,
    limit: String(params.limit ?? 500),
  });
  return requestJson<MarketCandle[]>(`/api/market/candles?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchFundingRates(
  accessToken: string,
  symbol: string,
  exchange = 'binance_perp',
  limit = 20,
): Promise<FundingRateEntry[]> {
  const qs = new URLSearchParams({
    exchange,
    symbol,
    limit: String(limit),
  });
  return requestJson<FundingRateEntry[]>(`/api/market/funding-rates?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}
