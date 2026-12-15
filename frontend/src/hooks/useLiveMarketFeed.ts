import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchFundingRates,
  fetchMarketCandles,
  fetchMarketSymbols,
  type AuthSession,
  type MarketSymbol,
} from '../services/apiClient';
import type { CandleBar } from '../types/engine';
import {
  DEFAULT_WATCHLIST_SYMBOLS,
  normalizeAndSortBars,
  parseMarketWsMessage,
  resolveMarketWsUrl,
  upsertLiveBar,
  type SupportedTimeframe,
} from '../utils/marketStream';

export type FeedMode = 'replay' | 'live';
export type WsConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';

export interface WatchlistTicker {
  price?: number;
  fundingRate?: number;
  updatedAt?: string;
}

export function useLiveMarketFeed(
  authSession: AuthSession | null,
  initialFeedMode: FeedMode = 'replay',
) {
  const [feedMode, setFeedMode] = useState<FeedMode>(initialFeedMode);
  const [symbols, setSymbols] = useState<MarketSymbol[]>(DEFAULT_WATCHLIST_SYMBOLS);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTCUSDT');
  const [selectedTimeframe, setSelectedTimeframe] = useState<SupportedTimeframe>('15m');
  const [liveBars, setLiveBars] = useState<CandleBar[]>([]);
  const [loadingCandles, setLoadingCandles] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('DISCONNECTED');
  const [tickers, setTickers] = useState<Record<string, WatchlistTicker>>({});

  const selectedSymbolRef = useRef(selectedSymbol);
  const selectedTimeframeRef = useRef(selectedTimeframe);
  selectedSymbolRef.current = selectedSymbol;
  selectedTimeframeRef.current = selectedTimeframe;

  // Fetch PostgreSQL symbol registry when authenticated.
  useEffect(() => {
    const token = authSession?.accessToken;
    if (!token) {
      setSymbols(DEFAULT_WATCHLIST_SYMBOLS);
      return;
    }

    let cancelled = false;
    fetchMarketSymbols(token)
      .then((rows) => {
        if (!cancelled && rows.length > 0) {
          setSymbols(rows);
        }
      })
      .catch(() => {
        // Keep default seeded watchlist when backend is restarting or offline.
      });

    return () => {
      cancelled = true;
    };
  }, [authSession?.accessToken]);

  const loadHistoricalCandles = useCallback(async () => {
    const token = authSession?.accessToken;
    if (feedMode !== 'live') return;
    if (!token) {
      setLiveBars([]);
      setMarketError('Sign in to load PostgreSQL market candles.');
      return;
    }

    setLoadingCandles(true);
    setMarketError(null);
    const targetSymbol = selectedSymbol;
    const targetTf = selectedTimeframe;

    try {
      const [candles, funding] = await Promise.all([
        fetchMarketCandles(token, {
          symbol: targetSymbol,
          timeframe: targetTf,
          limit: 500,
        }),
        fetchFundingRates(token, targetSymbol, 'binance_perp', 1).catch(() => []),
      ]);

      if (
        selectedSymbolRef.current !== targetSymbol ||
        selectedTimeframeRef.current !== targetTf
      ) {
        return;
      }

      const normalized = normalizeAndSortBars(
        candles.map((c) => ({
          time: c.time,
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
          volume: Number(c.volume ?? 0),
        })),
      );
      setLiveBars(normalized);

      const latestBar = normalized[normalized.length - 1];
      const latestFunding = funding[0];
      setTickers((prev) => ({
        ...prev,
        [targetSymbol]: {
          price: latestFunding ? Number(latestFunding.markPrice) : latestBar?.close ?? prev[targetSymbol]?.price,
          fundingRate: latestFunding ? Number(latestFunding.fundingRate) : prev[targetSymbol]?.fundingRate,
          updatedAt: latestFunding?.fundingTimeUtc ?? prev[targetSymbol]?.updatedAt,
        },
      }));
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : 'Failed to fetch market candles');
    } finally {
      setLoadingCandles(false);
    }
  }, [authSession?.accessToken, feedMode, selectedSymbol, selectedTimeframe]);

  useEffect(() => {
    void loadHistoricalCandles();
  }, [loadHistoricalCandles]);

  // Connect to Spring Boot /ws/market relay when in Live Terminal mode.
  useEffect(() => {
    if (feedMode !== 'live') {
      setWsStatus('DISCONNECTED');
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      setWsStatus(attempt === 0 ? 'CONNECTING' : 'RECONNECTING');
      const wsUrl = resolveMarketWsUrl();
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (disposed) {
          socket?.close();
          return;
        }
        attempt = 0;
        setWsStatus('CONNECTED');
      };

      socket.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return;
        const parsed = parseMarketWsMessage(event.data);
        if (!parsed) return;

        if (parsed.type === 'markPrice') {
          setTickers((prev) => ({
            ...prev,
            [parsed.symbol]: {
              ...prev[parsed.symbol],
              price: parsed.markPrice,
              fundingRate: parsed.fundingRate,
              updatedAt: parsed.eventTimeUtc,
            },
          }));
          return;
        }

        // Kline event
        setTickers((prev) => ({
          ...prev,
          [parsed.symbol]: {
            ...prev[parsed.symbol],
            price: parsed.close,
            updatedAt: parsed.eventTimeUtc,
          },
        }));

        if (
          parsed.symbol === selectedSymbolRef.current &&
          parsed.timeframe === selectedTimeframeRef.current
        ) {
          setLiveBars((prev) =>
            upsertLiveBar(prev, {
              time: parsed.time,
              open: parsed.open,
              high: parsed.high,
              low: parsed.low,
              close: parsed.close,
              volume: parsed.volume,
            }).bars,
          );
        }
      };

      socket.onerror = () => {
        // Close handler manages reconnect scheduling cleanly.
      };

      socket.onclose = () => {
        if (disposed) return;
        attempt += 1;
        setWsStatus('RECONNECTING');
        const delayMs = Math.min(15_000, 1000 * Math.pow(2, Math.min(attempt, 4)));
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close(1000, 'Switching mode or unmounting');
      }
      setWsStatus('DISCONNECTED');
    };
  }, [feedMode]);

  const selectLiveInstrument = useCallback((symbol: string, timeframe?: SupportedTimeframe) => {
    setSelectedSymbol(symbol.toUpperCase());
    if (timeframe) {
      setSelectedTimeframe(timeframe);
    }
    setFeedMode('live');
  }, []);

  return {
    feedMode,
    setFeedMode,
    symbols,
    selectedSymbol,
    setSelectedSymbol,
    selectedTimeframe,
    setSelectedTimeframe,
    liveBars,
    loadingCandles,
    marketError,
    wsStatus,
    tickers,
    selectLiveInstrument,
    reloadCandles: loadHistoricalCandles,
  };
}
