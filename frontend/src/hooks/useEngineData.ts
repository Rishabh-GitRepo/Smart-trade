import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCommentsForRun, saveCommentsForRun } from '../services/commentStorage';
import { parseEngineJson, parseOhlcvCsv } from '../services/engineAdapter';
import { fetchPublicBinanceCandles } from '../services/publicMarketFeed';
import {
  buildCausalEngineRunFromBars,
  createSampleEngineRun,
} from '../services/sampleEngineRun';
import type { ChartComment, CommentCategory, EngineRun } from '../types/engine';
import type { SupportedTimeframe } from '../utils/marketStream';

export interface CommentTarget {
  time: number;
  price?: number;
  tradeId?: string;
}

export function useEngineData() {
  const [{ run: initialRun, starterComments }] = useState(() => createSampleEngineRun());
  const [run, setRun] = useState<EngineRun>(initialRun);
  const [comments, setComments] = useState<ChartComment[]>(() => {
    const saved = loadCommentsForRun(initialRun.runId);
    return saved.length > 0 ? saved : starterComments;
  });
  const [loadingMarketRun, setLoadingMarketRun] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(
    initialRun.trades[2]?.id ?? initialRun.trades[0]?.id ?? null,
  );
  const [commentTarget, setCommentTarget] = useState<CommentTarget | null>(null);
  const manualOverrideRef = useRef(false);
  const tfAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveCommentsForRun(run.runId, comments);
  }, [run.runId, comments]);

  const applyEngineRun = useCallback((nextRun: EngineRun) => {
    setLoadError(null);
    setRun(nextRun);
    const saved = loadCommentsForRun(nextRun.runId);
    setComments(saved);
    setSelectedTradeId(nextRun.trades[0]?.id ?? null);
    setCommentTarget(null);
  }, []);

  const loadMarketHistoryRun = useCallback(
    async (symbol: string, timeframe: SupportedTimeframe, markManual = true) => {
      if (markManual) {
        manualOverrideRef.current = true;
      }
      tfAbortRef.current?.abort();
      const controller = new AbortController();
      tfAbortRef.current = controller;
      setLoadingMarketRun(true);
      setLoadError(null);
      try {
        const { bars } = await fetchPublicBinanceCandles(symbol, timeframe, 1000, controller.signal);
        if (controller.signal.aborted) return;
        const nextRun = buildCausalEngineRunFromBars({ symbol, timeframe, bars });
        applyEngineRun(nextRun);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (markManual) {
          setLoadError(
            err instanceof Error
              ? err.message
              : `Unable to load ${symbol} ${timeframe} market history.`,
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingMarketRun(false);
        }
      }
    },
    [applyEngineRun],
  );

  // Auto-upgrade from the 180-bar deterministic sample to full 1,000 live historical bars on mount.
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoadingMarketRun(true);
    void fetchPublicBinanceCandles('BTCUSDT', '15m', 1000, controller.signal)
      .then(({ bars }) => {
        if (!active || manualOverrideRef.current || bars.length === 0) return;
        const liveRun = buildCausalEngineRunFromBars({
          symbol: 'BTCUSDT',
          timeframe: '15m',
          bars,
        });
        applyEngineRun(liveRun);
      })
      .catch(() => {
        // Offline / blocked fallback: stay cleanly on built-in sample dataset.
      })
      .finally(() => {
        if (active) setLoadingMarketRun(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [applyEngineRun]);

  const switchTimeframe = useCallback(
    (timeframe: SupportedTimeframe) => {
      void loadMarketHistoryRun(run.symbol, timeframe, true);
    },
    [loadMarketHistoryRun, run.symbol],
  );

  const loadRunFromFile = useCallback(async (file: File) => {
    manualOverrideRef.current = true;
    setLoadError(null);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const nextRun = lower.endsWith('.csv')
        ? parseOhlcvCsv(text, file.name)
        : parseEngineJson(text, file.name);
      applyEngineRun(nextRun);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to parse engine file.');
    }
  }, [applyEngineRun]);

  const resetToDemoRun = useCallback(() => {
    manualOverrideRef.current = true;
    const demo = createSampleEngineRun();
    setLoadError(null);
    setRun(demo.run);
    const saved = loadCommentsForRun(demo.run.runId);
    setComments(saved.length > 0 ? saved : demo.starterComments);
    setSelectedTradeId(demo.run.trades[2]?.id ?? demo.run.trades[0]?.id ?? null);
    setCommentTarget(null);
  }, []);

  const addComment = useCallback(
    (payload: {
      time: number;
      price?: number;
      tradeId?: string;
      category: CommentCategory;
      text: string;
      engineReply?: string;
    }) => {
      const next: ChartComment = {
        id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        runId: run.runId,
        time: payload.time,
        price: payload.price,
        tradeId: payload.tradeId,
        category: payload.category,
        text: payload.text.trim(),
        engineReply: payload.engineReply?.trim() || undefined,
        createdAt: new Date().toISOString(),
        resolved: false,
      };
      setComments((prev) => [next, ...prev]);
    },
    [run.runId],
  );

  const toggleCommentResolved = useCallback((commentId: string) => {
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, resolved: !c.resolved } : c)),
    );
  }, []);

  const attachEngineReply = useCallback((commentId: string, reply: string) => {
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, engineReply: reply.trim() } : c)),
    );
  }, []);

  const deleteComment = useCallback((commentId: string) => {
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }, []);

  return {
    run,
    comments,
    loadingMarketRun,
    loadError,
    selectedTradeId,
    setSelectedTradeId,
    commentTarget,
    setCommentTarget,
    switchTimeframe,
    loadMarketHistoryRun,
    applyEngineRun,
    loadRunFromFile,
    resetToDemoRun,
    addComment,
    toggleCommentResolved,
    attachEngineReply,
    deleteComment,
  };
}
