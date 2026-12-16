import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchFundingRates,
  fetchMarketCandles,
  fetchMarketSymbols,
  type AuthSession,
  type MarketSymbol,
} from '../services/apiClient';
import {
  buildBinancePublicWsUrl,
  fetchPublicBinanceCandles,
  fetchPublicWatchlistTickers,
  loadLocalWatchlistSymbols,
  makeCustomMarketSymbol,
  parseBinanceCombinedWsFrame,
  PUBLIC_STARTER_SYMBOLS,
  saveLocalWatchlistSymbols,
} from '../services/publicMarketFeed';
import type { CandleBar } from '../types/engine';
import {
  normalizeAndSortBars,
  parseMarketWsMessage,
  resolveMarketWsUrl,
  upsertLiveBar,
  type MarketWsEvent,
  type SupportedTimeframe,
} from '../utils/marketStream';

export type FeedMode = 'replay' | 'live';
export type WsConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'STALE';
export type MarketDataSource = 'backend' | 'public_binance' | 'preview';

export interface WatchlistTicker {
  price?: number;
  changePct24h?: number;
  fundingRate?: number;
  updatedAt?: string;
}

export function useLiveMarketFeed(
  authSession: AuthSession | null,
  initialFeedMode: FeedMode = 'replay',
) {
  const [feedMode, setFeedMode] = useState<FeedMode>(initialFeedMode);
  const [symbols, setSymbols] = useState<MarketSymbol[]>(PUBLIC_STARTER_SYMBOLS);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTCUSDT');
  const [selectedTimeframe, setSelectedTimeframe] = useState<SupportedTimeframe>('15m');
  const [liveBars, setLiveBars] = useState<CandleBar[]>([]);
  const [loadingCandles, setLoadingCandles] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('DISCONNECTED');
  const [dataSource, setDataSource] = useState<MarketDataSource>('preview');
  const [tickers, setTickers] = useState<Record<string, WatchlistTicker>>({});

  const selectedSymbolRef = useRef(selectedSymbol);
  const selectedTimeframeRef = useRef(selectedTimeframe);
  const lastTickAtRef = useRef<number>(0);
  selectedSymbolRef.current = selectedSymbol;
  selectedTimeframeRef.current = selectedTimeframe;

  // Load saved local watchlist + optional Spring Boot registry on startup / login.
  useEffect(() => {
    let cancelled = false;

    const loadSymbols = async () => {
      const localList = await loadLocalWatchlistSymbols();
      if (!cancelled) {
        setSymbols(localList);
      }

      const token = authSession?.accessToken;
      if (!token) return;

      try {
        const backendRows = await fetchMarketSymbols(token);
        if (!cancelled && backendRows.length > 0) {
          const mergedMap = new Map<string, MarketSymbol>();
          for (const row of [...backendRows, ...localList]) {
            mergedMap.set(row.symbol.toUpperCase(), row);
          }
          setSymbols(Array.from(mergedMap.values()));
        }
      } catch {
        // Keep local watchlist if backend is offline.
      }
    };

    void loadSymbols();
    return () => {
      cancelled = true;
    };
  }, [authSession?.accessToken]);

  const applyPublicSnapshots = useCallback(async (symbolList: MarketSymbol[]) => {
    const snapshots = await fetchPublicWatchlistTickers(symbolList.map((s) => s.symbol));
    if (Object.keys(snapshots).length === 0) return;

    setTickers((prev) => {
      const next = { ...prev };
      for (const [sym, snap] of Object.entries(snapshots)) {
        next[sym] = {
          ...prev[sym],
          price: snap.price || prev[sym]?.price,
          changePct24h: snap.changePct24h ?? prev[sym]?.changePct24h,
          fundingRate: snap.fundingRate ?? prev[sym]?.fundingRate,
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
  }, []);

  const loadHistoricalCandles = useCallback(async () => {
    if (feedMode !== 'live') return;

    setLoadingCandles(true);
    setMarketError(null);
    const targetSymbol = selectedSymbol;
    const targetTf = selectedTimeframe;
    const token = authSession?.accessToken;

    const applyLatestTicker = (bars: CandleBar[], markPrice?: number, fundingRate?: number, updatedAt?: string) => {
      const latestBar = bars[bars.length - 1];
      setTickers((prev) => ({
        ...prev,
        [targetSymbol]: {
          ...prev[targetSymbol],
          price: markPrice ?? latestBar?.close ?? prev[targetSymbol]?.price,
          fundingRate: fundingRate ?? prev[targetSymbol]?.fundingRate,
          updatedAt: updatedAt ?? prev[targetSymbol]?.updatedAt,
        },
      }));
    };

    try {
      if (token) {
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
          setDataSource('backend');
          const latestFunding = funding[0];
          applyLatestTicker(
            normalized,
            latestFunding ? Number(latestFunding.markPrice) : undefined,
            latestFunding ? Number(latestFunding.fundingRate) : undefined,
            latestFunding?.fundingTimeUtc,
          );
          return;
        } catch {
          // Fall back cleanly to keyless public Binance REST if backend is down.
        }
      }

      const publicRes = await fetchPublicBinanceCandles(targetSymbol, targetTf, 450);
      if (
        selectedSymbolRef.current !== targetSymbol ||
        selectedTimeframeRef.current !== targetTf
      ) {
        return;
      }

      const normalized = normalizeAndSortBars(publicRes.bars);
      setLiveBars(normalized);
      setDataSource('public_binance');
      applyLatestTicker(normalized);
      void applyPublicSnapshots(symbols);
    } catch (err) {
      setDataSource('preview');
      setMarketError(
        err instanceof Error
          ? `${err.message} — showing offline preview candles.`
          : 'Market stream unavailable — showing offline preview candles.',
      );
    } finally {
      setLoadingCandles(false);
    }
  }, [authSession?.accessToken, feedMode, selectedSymbol, selectedTimeframe, symbols, applyPublicSnapshots]);

  useEffect(() => {
    void loadHistoricalCandles();
  }, [loadHistoricalCandles]);

  // Connect WebSocket: Spring Boot /ws/market when signed into backend, or keyless Binance public WSS in Node standalone mode.
  useEffect(() => {
    if (feedMode !== 'live') {
      setWsStatus('DISCONNECTED');
      return;
    }

    const useBackendWs = Boolean(authSession?.accessToken) && dataSource === 'backend';
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const handleEvent = (parsed: MarketWsEvent | null) => {
      if (!parsed || disposed) return;
      lastTickAtRef.current = Date.now();
      setWsStatus('CONNECTED');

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

    const connect = () => {
      if (disposed) return;
      setWsStatus(attempt === 0 ? 'CONNECTING' : 'RECONNECTING');
      const wsUrl = useBackendWs
        ? resolveMarketWsUrl()
        : buildBinancePublicWsUrl(selectedSymbol, selectedTimeframe);
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (disposed) {
          socket?.close();
          return;
        }
        const wasReconnect = attempt > 0;
        attempt = 0;
        lastTickAtRef.current = Date.now();
        setWsStatus('CONNECTED');
        if (wasReconnect) {
          void loadHistoricalCandles();
        }
      };

      socket.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return;
        const parsed = useBackendWs
          ? parseMarketWsMessage(event.data)
          : parseBinanceCombinedWsFrame(event.data);
        handleEvent(parsed);
      };

      socket.onerror = () => {
        // Reconnection handled cleanly in onclose.
      };

      socket.onclose = () => {
        if (disposed) return;
        attempt += 1;
        setWsStatus('RECONNECTING');
        const delayMs = Math.min(20_000, 1500 * Math.pow(2, Math.min(attempt, 4)));
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    const staleTimer = window.setInterval(() => {
      if (disposed || !lastTickAtRef.current) return;
      if (Date.now() - lastTickAtRef.current > 15_000) {
        setWsStatus((prev) => (prev === 'CONNECTED' ? 'STALE' : prev));
      }
    }, 3000);

    return () => {
      disposed = true;
      window.clearInterval(staleTimer);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close(1000, 'Switching instrument or unmounting');
      }
      setWsStatus('DISCONNECTED');
    };
  }, [feedMode, authSession?.accessToken, dataSource, selectedSymbol, selectedTimeframe]);

  const selectLiveInstrument = useCallback((symbol: string, timeframe?: SupportedTimeframe) => {
    setSelectedSymbol(symbol.trim().toUpperCase());
    if (timeframe) {
      setSelectedTimeframe(timeframe);
    }
    setFeedMode('live');
  }, []);

  const addWatchlistSymbol = useCallback(
    (rawSymbol: string) => {
      const normalized = makeCustomMarketSymbol(rawSymbol);
      if (!normalized.symbol) return;

      setSymbols((prev) => {
        if (prev.some((s) => s.symbol === normalized.symbol)) {
          return prev;
        }
        const next = [normalized, ...prev];
        void saveLocalWatchlistSymbols(next);
        return next;
      });
      setSelectedSymbol(normalized.symbol);
      setFeedMode('live');
    },
    [],
  );

  const removeWatchlistSymbol = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    setSymbols((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s.symbol !== clean);
      void saveLocalWatchlistSymbols(next);
      return next;
    });
  }, []);

  return {
    feedMode,
    setFeedMode,
    dataSource,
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
    addWatchlistSymbol,
    removeWatchlistSymbol,
    reloadCandles: loadHistoricalCandles,
  };
}
