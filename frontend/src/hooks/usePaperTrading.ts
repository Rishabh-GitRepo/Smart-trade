import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelPaperOrder,
  closePaperPosition,
  evaluatePaperMarkPrice,
  fetchPaperAccounts,
  fetchPaperAccountSummary,
  placePaperOrder,
  type AuthSession,
  type PaperAccountSummary,
  type PlacePaperOrderPayload,
} from '../services/apiClient';

function createClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ui-${crypto.randomUUID()}`;
  }
  return `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function usePaperTrading(authSession: AuthSession | null, enabled: boolean) {
  const [summary, setSummary] = useState<PaperAccountSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastNotice, setLastNotice] = useState<string | null>(null);

  const accountIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const refreshSummary = useCallback(async () => {
    const token = authSession?.accessToken;
    if (!token || !enabled) return;

    setLoading(true);
    try {
      let targetAccountId = accountIdRef.current;
      if (!targetAccountId) {
        const accounts = await fetchPaperAccounts(token);
        targetAccountId = accounts[0]?.id ?? null;
        accountIdRef.current = targetAccountId;
      }
      if (!targetAccountId) return;
      const next = await fetchPaperAccountSummary(token, targetAccountId);
      setSummary(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load paper account');
    } finally {
      setLoading(false);
    }
  }, [authSession?.accessToken, enabled]);

  useEffect(() => {
    if (!authSession?.accessToken) {
      accountIdRef.current = null;
      setSummary(null);
      setError(null);
      setLastNotice(null);
      return;
    }
    if (enabled) {
      void refreshSummary();
    }
  }, [authSession?.accessToken, enabled, refreshSummary]);

  const submitOrder = useCallback(
    async (payload: Omit<PlacePaperOrderPayload, 'accountId'>): Promise<boolean> => {
      const token = authSession?.accessToken;
      const accountId = accountIdRef.current ?? summary?.account.id ?? null;
      if (!token || !accountId) {
        setError('Sign in to place simulated paper orders.');
        return false;
      }
      if (inFlightRef.current) return false;

      inFlightRef.current = true;
      setSubmitting(true);
      setError(null);
      setLastNotice(null);

      const idempKey = createClientIdempotencyKey();
      try {
        const res = await placePaperOrder(
          token,
          { ...payload, accountId },
          idempKey,
        );
        setLastNotice(
          `${res.order.side} ${res.order.qtyRequested} ${res.order.symbol} (${res.order.orderType}) → ${res.order.status}`,
        );
        await refreshSummary();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Paper order rejected');
        return false;
      } finally {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    },
    [authSession?.accessToken, summary?.account.id, refreshSummary],
  );

  const cancelOrder = useCallback(
    async (orderId: string) => {
      const token = authSession?.accessToken;
      if (!token) return;
      setError(null);
      try {
        await cancelPaperOrder(token, orderId);
        setLastNotice('Pending order cancelled');
        await refreshSummary();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to cancel order');
      }
    },
    [authSession?.accessToken, refreshSummary],
  );

  const closePosition = useCallback(
    async (positionId: string) => {
      const token = authSession?.accessToken;
      if (!token) return;
      setError(null);
      try {
        const res = await closePaperPosition(token, positionId);
        setLastNotice(`Closed position on ${res.order.symbol}`);
        await refreshSummary();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to close position');
      }
    },
    [authSession?.accessToken, refreshSummary],
  );

  const evaluateMarkPrice = useCallback(
    async (symbol: string, markPrice: number) => {
      const token = authSession?.accessToken;
      const accountId = accountIdRef.current ?? summary?.account.id ?? null;
      if (!token || !accountId) return;
      try {
        const updated = await evaluatePaperMarkPrice(token, accountId, symbol, markPrice);
        setSummary(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to evaluate mark price');
      }
    },
    [authSession?.accessToken, summary?.account.id],
  );

  return {
    summary,
    loading,
    submitting,
    error,
    lastNotice,
    refreshSummary,
    submitOrder,
    cancelOrder,
    closePosition,
    evaluateMarkPrice,
  };
}
