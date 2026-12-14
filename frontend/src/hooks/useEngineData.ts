import { useCallback, useEffect, useState } from 'react';
import { loadCommentsForRun, saveCommentsForRun } from '../services/commentStorage';
import { parseEngineJson, parseOhlcvCsv } from '../services/engineAdapter';
import { createSampleEngineRun } from '../services/sampleEngineRun';
import type { ChartComment, CommentCategory, EngineRun } from '../types/engine';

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(
    initialRun.trades[2]?.id ?? initialRun.trades[0]?.id ?? null,
  );
  const [commentTarget, setCommentTarget] = useState<CommentTarget | null>(null);

  useEffect(() => {
    saveCommentsForRun(run.runId, comments);
  }, [run.runId, comments]);

  const loadRunFromFile = useCallback(async (file: File) => {
    setLoadError(null);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const nextRun = lower.endsWith('.csv')
        ? parseOhlcvCsv(text, file.name)
        : parseEngineJson(text, file.name);
      setRun(nextRun);
      setComments(loadCommentsForRun(nextRun.runId));
      setSelectedTradeId(nextRun.trades[0]?.id ?? null);
      setCommentTarget(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to parse engine file.');
    }
  }, []);

  const resetToDemoRun = useCallback(() => {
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
    loadError,
    selectedTradeId,
    setSelectedTradeId,
    commentTarget,
    setCommentTarget,
    loadRunFromFile,
    resetToDemoRun,
    addComment,
    toggleCommentResolved,
    attachEngineReply,
    deleteComment,
  };
}
