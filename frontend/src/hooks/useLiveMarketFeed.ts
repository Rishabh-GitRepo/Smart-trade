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
export type MarketDataSource = 'backend' | 'public_binance' | 'disconnected';

export interface WatchlistTicker {
  price?: number;
  changePct24h?: number;
  fundingRate?: number;
  updatedAt?: string;
}

const STALE_AFTER_MS = 8_000;

export function useLiveMarketFeed(
  authSession: AuthSession | null,
  initialFeedMode: FeedMode = 'replay',
) {
  const [feedMode, setFeedMode] = useState<FeedMode>(initialFeedMode);
  const [symbols, setSymbols] = useState<MarketSymbol[]>(PUBLIC_STARTER_SYMBOLS);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTCUSDT');
  const [selectedTimeframe, setSelectedTimeframe] = useState<SupportedTimeframe>('15m');
  const [liveBars, setLiveBars] = useState<CandleBar[]>([]);
  const [loadingCandles, setLoadingCandles] = useState<boolean>(initialFeedMode === 'live');
  const [marketError, setMarketError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('DISCONNECTED');
  const [dataSource, setDataSource] = useState<MarketDataSource>('public_binance');
  const [tickers, setTickers] = useState<Record<string, WatchlistTicker>>({});

  const selectedSymbolRef = useRef(selectedSymbol);
  const selectedTimeframeRef = useRef(selectedTimeframe);
  const symbolsRef = useRef(symbols);
  const liveBarsRef = useRef<CandleBar[]>([]);
  const lastTickAtRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const loadingMoreRef = useRef(false);
  const exhaustedHistoryRef = useRef(false);

  selectedSymbolRef.current = selectedSymbol;
  selectedTimeframeRef.current = selectedTimeframe;
  symbolsRef.current = symbols;
  liveBarsRef.current = liveBars;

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
    if (symbolList.length === 0) return;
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

  // Poll watchlist snapshots on mount & every 15s while live.
  useEffect(() => {
    if (feedMode !== 'live') return undefined;
    void applyPublicSnapshots(symbols);
    const timer = window.setInterval(() => {
      void applyPublicSnapshots(symbolsRef.current);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [feedMode, symbols, applyPublicSnapshots]);

  const loadHistoricalCandles = useCallback(
    async (options?: { preserveExisting?: boolean }) => {
      if (feedMode !== 'live') return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const targetSymbol = selectedSymbolRef.current;
      const targetTf = selectedTimeframeRef.current;
      const token = authSession?.accessToken;
      exhaustedHistoryRef.current = false;
      loadingMoreRef.current = false;

      if (!options?.preserveExisting) {
        setLiveBars([]);
      }
      setLoadingCandles(true);
      setMarketError(null);

      const applyLatestTicker = (
        bars: CandleBar[],
        markPrice?: number,
        fundingRate?: number,
        updatedAt?: string,
      ) => {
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
          const [backendOutcome, publicOutcome] = await Promise.allSettled([
            Promise.all([
              fetchMarketCandles(token, {
                symbol: targetSymbol,
                timeframe: targetTf,
                limit: 1000,
              }),
              fetchFundingRates(token, targetSymbol, 'binance_perp', 1).catch(() => []),
            ]),
            fetchPublicBinanceCandles(targetSymbol, targetTf, 1000, controller.signal),
          ]);

          if (
            controller.signal.aborted ||
            selectedSymbolRef.current !== targetSymbol ||
            selectedTimeframeRef.current !== targetTf
          ) {
            return;
          }

          const backendNormalized =
            backendOutcome.status === 'fulfilled'
              ? normalizeAndSortBars(
                  backendOutcome.value[0].map((c) => ({
                    time: c.time,
                    open: Number(c.open),
                    high: Number(c.high),
                    low: Number(c.low),
                    close: Number(c.close),
                    volume: Number(c.volume ?? 0),
                  })),
                )
              : [];
          const funding = backendOutcome.status === 'fulfilled' ? backendOutcome.value[1] : [];
          const publicBars =
            publicOutcome.status === 'fulfilled'
              ? normalizeAndSortBars(publicOutcome.value.bars)
              : [];

          const backendLast = backendNormalized[backendNormalized.length - 1]?.time ?? 0;
          const publicLast = publicBars[publicBars.length - 1]?.time ?? 0;
          const usePublicFeed =
            publicBars.length > 0 &&
            (backendNormalized.length < 150 || publicLast > backendLast);

          if (usePublicFeed) {
            setLiveBars(publicBars);
            setDataSource('public_binance');
            applyLatestTicker(publicBars);
            void applyPublicSnapshots(symbolsRef.current);
            return;
          }

          if (backendNormalized.length > 0) {
            setLiveBars(backendNormalized);
            setDataSource('backend');
            const latestFunding = funding[0];
            applyLatestTicker(
              backendNormalized,
              latestFunding ? Number(latestFunding.markPrice) : undefined,
              latestFunding ? Number(latestFunding.fundingRate) : undefined,
              latestFunding?.fundingTimeUtc,
            );
            return;
          }
        }

        const publicRes = await fetchPublicBinanceCandles(
          targetSymbol,
          targetTf,
          1000,
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          selectedSymbolRef.current !== targetSymbol ||
          selectedTimeframeRef.current !== targetTf
        ) {
          return;
        }

        const normalized = normalizeAndSortBars(publicRes.bars);
        setLiveBars(normalized);
        setDataSource('public_binance');
        applyLatestTicker(normalized);
        void applyPublicSnapshots(symbolsRef.current);
      } catch (err) {
        if (controller.signal.aborted) return;
        setDataSource('disconnected');
        setMarketError(
          err instanceof Error
            ? `Failed loading ${targetSymbol} (${targetTf}): ${err.message}`
            : `Failed loading ${targetSymbol} (${targetTf}) market candles.`,
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoadingCandles(false);
        }
      }
    },
    [authSession?.accessToken, feedMode, applyPublicSnapshots],
  );

  // Immediately fetch history on mount and whenever symbol or timeframe switches.
  useEffect(() => {
    if (feedMode !== 'live') return;
    void loadHistoricalCandles();
    return () => {
      abortRef.current?.abort();
    };
  }, [feedMode, selectedSymbol, selectedTimeframe, loadHistoricalCandles]);

  // Connect WebSocket: Spring Boot /ws/market when backend-authenticated, or keyless Binance public WSS.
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

      // Update open bar in place when kline x=false, or finalize/append new bar when x=true / new openTime.
      if (
        parsed.symbol === selectedSymbolRef.current &&
        parsed.timeframe === selectedTimeframeRef.current
      ) {
        setLiveBars((prev) => {
          const res = upsertLiveBar(prev, {
            time: parsed.time,
            open: parsed.open,
            high: parsed.high,
            low: parsed.low,
            close: parsed.close,
            volume: parsed.volume,
          });
          return parsed.closed || res.updatedLastOnly ? res.bars : res.bars;
        });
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
          // Backfill any missed bars during disconnect without clearing chart scroll.
          void loadHistoricalCandles({ preserveExisting: true });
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
        // Reconnection handled in onclose.
      };

      socket.onclose = () => {
        if (disposed) return;
        attempt += 1;
        setWsStatus('RECONNECTING');
        const delayMs = Math.min(15_000, 1200 * Math.pow(2, Math.min(attempt, 4)));
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    const staleTimer = window.setInterval(() => {
      if (disposed || !lastTickAtRef.current) return;
      if (Date.now() - lastTickAtRef.current > STALE_AFTER_MS) {
        setWsStatus((prev) => (prev === 'CONNECTED' ? 'STALE' : prev));
      }
    }, 2_000);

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
  }, [feedMode, authSession?.accessToken, dataSource, selectedSymbol, selectedTimeframe, loadHistoricalCandles]);

  const selectLiveInstrument = useCallback((symbol: string, timeframe?: SupportedTimeframe) => {
    const clean = symbol.trim().toUpperCase();
    selectedSymbolRef.current = clean;
    if (timeframe) {
      selectedTimeframeRef.current = timeframe;
      setSelectedTimeframe(timeframe);
    }
    setSelectedSymbol(clean);
    setFeedMode('live');
  }, []);

  const addWatchlistSymbol = useCallback((rawSymbol: string) => {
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
    selectedSymbolRef.current = normalized.symbol;
    setSelectedSymbol(normalized.symbol);
    setFeedMode('live');
  }, []);

  const removeWatchlistSymbol = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    setSymbols((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s.symbol !== clean);
      void saveLocalWatchlistSymbols(next);
      return next;
    });
  }, []);

  const loadMoreHistory = useCallback(async () => {
    if (feedMode !== 'live' || loadingMoreRef.current || exhaustedHistoryRef.current) return;
    const current = liveBarsRef.current;
    if (current.length === 0) return;

    const targetSymbol = selectedSymbolRef.current;
    const targetTf = selectedTimeframeRef.current;
    const earliestSec = current[0].time;
    loadingMoreRef.current = true;
    try {
      const olderRes = await fetchPublicBinanceCandles(
        targetSymbol,
        targetTf,
        1000,
        undefined,
        earliestSec * 1000 - 1,
      );
      if (
        selectedSymbolRef.current !== targetSymbol ||
        selectedTimeframeRef.current !== targetTf
      ) {
        return;
      }
      const olderFiltered = olderRes.bars.filter((b) => b.time < earliestSec);
      if (olderFiltered.length === 0) {
        exhaustedHistoryRef.current = true;
        return;
      }
      setLiveBars((prev) => normalizeAndSortBars([...olderFiltered, ...prev]));
    } catch {
      // Keep existing bars intact if historical pagination hits transient network issue.
    } finally {
      loadingMoreRef.current = false;
    }
  }, [feedMode]);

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
    loadMoreHistory,
    reloadCandles: () => loadHistoricalCandles({ preserveExisting: false }),
  };
}
