import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelPaperOrder,
  clearRiskCooldown,
  closePaperPosition,
  evaluatePaperMarkPrice,
  fetchJournalEntries,
  fetchPaperAccounts,
  fetchPaperAccountSummary,
  fetchPortfolioAnalytics,
  fetchRiskStatus,
  placePaperOrder,
  submitPreTradeQuestionnaire,
  toggleKillSwitch,
  updateJournalEntry,
  updateRiskProfile,
  type AuthSession,
  type JournalEntry,
  type PaperAccountSummary,
  type PlacePaperOrderPayload,
  type PortfolioAnalytics,
  type PreTradeQuestionnaire,
  type RiskStatusSnapshot,
  type SubmitQuestionnairePayload,
  type UpdateJournalEntryPayload,
  type UpdateRiskProfilePayload,
} from '../services/apiClient';

function createClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ui-${crypto.randomUUID()}`;
  }
  return `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function usePaperTrading(authSession: AuthSession | null, enabled: boolean) {
  const [summary, setSummary] = useState<PaperAccountSummary | null>(null);
  const [riskStatus, setRiskStatus] = useState<RiskStatusSnapshot | null>(null);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null);
  const [activeQuestionnaire, setActiveQuestionnaire] =
    useState<PreTradeQuestionnaire | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastNotice, setLastNotice] = useState<string | null>(null);

  const accountIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const refreshSummary = useCallback(async (clearError = true) => {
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
      const [nextSummary, nextRisk, nextJournal, nextAnalytics] = await Promise.all([
        fetchPaperAccountSummary(token, targetAccountId),
        fetchRiskStatus(token, targetAccountId),
        fetchJournalEntries(token, targetAccountId),
        fetchPortfolioAnalytics(token, targetAccountId),
      ]);
      setSummary(nextSummary);
      setRiskStatus(nextRisk);
      setJournalEntries(nextJournal);
      setAnalytics(nextAnalytics);
      if (clearError) {
        setError(null);
      }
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
      setRiskStatus(null);
      setJournalEntries([]);
      setAnalytics(null);
      setActiveQuestionnaire(null);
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
      const matchingQId =
        payload.reduceOnly
          ? undefined
          : payload.questionnaireId ??
            (activeQuestionnaire &&
            activeQuestionnaire.symbol === payload.symbol.toUpperCase() &&
            activeQuestionnaire.side === payload.side &&
            activeQuestionnaire.checklistPassed
              ? activeQuestionnaire.id
              : undefined);

      try {
        const res = await placePaperOrder(
          token,
          { ...payload, accountId, questionnaireId: matchingQId },
          idempKey,
        );
        setLastNotice(
          `${res.order.side} ${res.order.qtyRequested} ${res.order.symbol} (${res.order.orderType}) → ${res.order.status}`,
        );
        if (matchingQId && activeQuestionnaire?.id === matchingQId) {
          setActiveQuestionnaire(null);
        }
        await refreshSummary();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Paper order rejected');
        await refreshSummary(false);
        return false;
      } finally {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    },
    [authSession?.accessToken, summary?.account.id, activeQuestionnaire, refreshSummary],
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
        const nextRisk = await fetchRiskStatus(token, accountId);
        setRiskStatus(nextRisk);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to evaluate mark price');
      }
    },
    [authSession?.accessToken, summary?.account.id],
  );

  const submitQuestionnaire = useCallback(
    async (payload: SubmitQuestionnairePayload): Promise<PreTradeQuestionnaire | null> => {
      const token = authSession?.accessToken;
      if (!token) return null;
      const saved = await submitPreTradeQuestionnaire(token, payload);
      setActiveQuestionnaire(saved);
      setError(null);
      setLastNotice(`Pre-trade checklist approved (${saved.calculatedRr}R)`);
      await refreshSummary();
      return saved;
    },
    [authSession?.accessToken, refreshSummary],
  );

  const saveRiskProfile = useCallback(
    async (payload: UpdateRiskProfilePayload): Promise<boolean> => {
      const token = authSession?.accessToken;
      const accountId = accountIdRef.current ?? summary?.account.id ?? null;
      if (!token || !accountId) return false;
      try {
        const updated = await updateRiskProfile(token, accountId, payload);
        setRiskStatus(updated);
        setError(null);
        setLastNotice('Risk profile updated');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update risk profile');
        return false;
      }
    },
    [authSession?.accessToken, summary?.account.id],
  );

  const setKillSwitchState = useCallback(
    async (active: boolean, reason?: string) => {
      const token = authSession?.accessToken;
      const accountId = accountIdRef.current ?? summary?.account.id ?? null;
      if (!token || !accountId) return;
      try {
        const updated = await toggleKillSwitch(token, accountId, active, reason);
        setRiskStatus(updated);
        setLastNotice(
          active
            ? 'Emergency Kill Switch ACTIVATED — new exposure blocked'
            : 'Emergency Kill Switch cleared',
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to toggle kill switch');
      }
    },
    [authSession?.accessToken, summary?.account.id],
  );

  const resetCooldown = useCallback(async () => {
    const token = authSession?.accessToken;
    const accountId = accountIdRef.current ?? summary?.account.id ?? null;
    if (!token || !accountId) return;
    try {
      const updated = await clearRiskCooldown(token, accountId);
      setRiskStatus(updated);
      setLastNotice('Loss cooldown reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset cooldown');
    }
  }, [authSession?.accessToken, summary?.account.id]);

  const saveJournalEntry = useCallback(
    async (entryId: string, payload: UpdateJournalEntryPayload): Promise<boolean> => {
      const token = authSession?.accessToken;
      if (!token) return false;
      const updated = await updateJournalEntry(token, entryId, payload);
      setJournalEntries((prev) => prev.map((e) => (e.id === entryId ? updated : e)));
      setLastNotice('Journal entry updated');
      await refreshSummary();
      return true;
    },
    [authSession?.accessToken, refreshSummary],
  );

  return {
    summary,
    riskStatus,
    journalEntries,
    analytics,
    activeQuestionnaire,
    loading,
    submitting,
    error,
    lastNotice,
    refreshSummary,
    submitOrder,
    cancelOrder,
    closePosition,
    evaluateMarkPrice,
    submitQuestionnaire,
    saveRiskProfile,
    setKillSwitchState,
    resetCooldown,
    saveJournalEntry,
  };
}
