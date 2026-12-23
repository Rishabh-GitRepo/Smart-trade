import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Calculator,
  ClipboardCheck,
  Eye,
  EyeOff,
  OctagonAlert,
  RefreshCw,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  PaperAccountSummary,
  PlacePaperOrderPayload,
  PreTradeQuestionnaire,
  RiskStatusSnapshot,
  SubmitQuestionnairePayload,
} from '../../services/apiClient';
import { formatPrice } from '../../utils/formatters';
import {
  calculateCapitalAllocationPlan,
  estimateOrderCost,
} from '../../utils/paperSizing';
import type { OrderPreviewZone } from '../chart/positionZonePrimitive';

interface PaperOrderTicketProps {
  width?: number;
  symbol: string;
  currentPrice?: number;
  authenticated: boolean;
  backendAvailable?: boolean;
  summary: PaperAccountSummary | null;
  riskStatus: RiskStatusSnapshot | null;
  activeQuestionnaire: PreTradeQuestionnaire | null;
  submitting: boolean;
  error: string | null;
  lastNotice: string | null;
  onOpenAuth: () => void;
  onClose?: () => void;
  onOpenQuestionnaire: (draft: {
    side: 'BUY' | 'SELL';
    entry: number;
    sl?: number;
    tp?: number;
    pendingOrder?: Omit<PlacePaperOrderPayload, 'accountId' | 'questionnaireId' | 'symbol' | 'side'>;
  }) => void;
  onQuickApproveQuestionnaire?: (
    payload: SubmitQuestionnairePayload,
  ) => Promise<PreTradeQuestionnaire | null>;
  onOpenRiskSettings: () => void;
  onToggleKillSwitch: (active: boolean) => void;
  onSubmitOrder: (payload: Omit<PlacePaperOrderPayload, 'accountId'>) => Promise<boolean>;
  onSyncMarkPrice: (symbol: string, price: number) => Promise<void> | void;
  onChangeOrderPreview?: (preview: OrderPreviewZone | null) => void;
}

const CAPITAL_PRESETS = [10, 25, 50, 100];
const RR_PRESETS = [1.5, 2, 3];

export function PaperOrderTicket({
  width = 290,
  symbol,
  currentPrice,
  authenticated,
  backendAvailable = true,
  summary,
  riskStatus,
  activeQuestionnaire,
  submitting,
  error,
  lastNotice,
  onOpenAuth,
  onClose,
  onOpenQuestionnaire,
  onQuickApproveQuestionnaire,
  onOpenRiskSettings,
  onToggleKillSwitch,
  onSubmitOrder,
  onSyncMarkPrice,
  onChangeOrderPreview,
}: PaperOrderTicketProps) {
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT' | 'STOP'>('MARKET');
  const [entryPriceStr, setEntryPriceStr] = useState('');
  const [capitalPctStr, setCapitalPctStr] = useState('15');
  const [stopPctStr, setStopPctStr] = useState('1');
  const [rrRatioStr, setRrRatioStr] = useState('2');
  const [autoSizeEnabled, setAutoSizeEnabled] = useState(true);
  const [showChartPreview, setShowChartPreview] = useState(false);
  const [manualQtyStr, setManualQtyStr] = useState('0.05');
  const [manualSlStr, setManualSlStr] = useState('');
  const [manualTpStr, setManualTpStr] = useState('');
  const [reduceOnly, setReduceOnly] = useState(false);
  const [inlineThesis, setInlineThesis] = useState('');
  const [inlineInvalidation, setInlineInvalidation] = useState('');
  const [localHint, setLocalHint] = useState<string | null>(null);

  const lastSymbolRef = useRef(symbol);
  const userEditedEntryRef = useRef(false);

  // Reset user-edited entry only on explicit symbol change, never on live price ticks while typing.
  useEffect(() => {
    if (lastSymbolRef.current !== symbol) {
      lastSymbolRef.current = symbol;
      userEditedEntryRef.current = false;
      setEntryPriceStr('');
      setManualSlStr('');
      setManualTpStr('');
      setLocalHint(null);
    }
  }, [symbol]);

  const handleOrderTypeSwitch = (nextType: 'MARKET' | 'LIMIT' | 'STOP') => {
    setOrderType(nextType);
    if (nextType !== 'MARKET' && !entryPriceStr && currentPrice && currentPrice > 0) {
      userEditedEntryRef.current = false;
      setEntryPriceStr(formatPrice(currentPrice).replace(/,/g, ''));
    }
  };

  const account = summary?.account;
  const effectiveEquity = account?.equity ?? 10_000;
  const effectiveLeverage = account?.leverage ?? 5;

  const typedEntry = Number(entryPriceStr);
  const refPrice =
    orderType === 'MARKET'
      ? Number.isFinite(typedEntry) && typedEntry > 0 && userEditedEntryRef.current
        ? typedEntry
        : currentPrice ?? 0
      : Number.isFinite(typedEntry) && typedEntry > 0
        ? typedEntry
        : 0;

  const capitalPct = Number(capitalPctStr);
  const stopPct = Number(stopPctStr);
  const rrRatio = Number(rrRatioStr);

  const allocationPlan = useMemo(
    () =>
      calculateCapitalAllocationPlan({
        equity: effectiveEquity,
        capitalPct: Number.isFinite(capitalPct) ? capitalPct : 0,
        leverage: effectiveLeverage,
        side,
        entryPrice: refPrice,
        stopPct: Number.isFinite(stopPct) ? stopPct : 0,
        rrRatio: Number.isFinite(rrRatio) ? rrRatio : 0,
      }),
    [effectiveEquity, capitalPct, effectiveLeverage, side, refPrice, stopPct, rrRatio],
  );

  const qty = autoSizeEnabled && allocationPlan ? allocationPlan.qty : Number(manualQtyStr);
  const stopLoss =
    autoSizeEnabled && allocationPlan
      ? allocationPlan.stopLoss
      : manualSlStr
        ? Number(manualSlStr)
        : undefined;
  const takeProfit =
    autoSizeEnabled && allocationPlan
      ? allocationPlan.takeProfit
      : manualTpStr
        ? Number(manualTpStr)
        : undefined;

  const displayQtyStr =
    autoSizeEnabled && allocationPlan ? String(allocationPlan.qty) : manualQtyStr;
  const displaySlStr =
    autoSizeEnabled && allocationPlan ? String(allocationPlan.stopLoss) : manualSlStr;
  const displayTpStr =
    autoSizeEnabled && allocationPlan ? String(allocationPlan.takeProfit) : manualTpStr;

  const costEstimate = useMemo(
    () =>
      estimateOrderCost({
        qty: Number.isFinite(qty) ? qty : 0,
        price: refPrice,
        leverage: effectiveLeverage,
        orderType,
        takerFeeBps: account?.takerFeeBps ?? 5,
        makerFeeBps: account?.makerFeeBps ?? 2,
      }),
    [qty, refPrice, effectiveLeverage, orderType, account?.takerFeeBps, account?.makerFeeBps],
  );

  const livePnlEstimate = useMemo(() => {
    if (!Number.isFinite(qty) || qty <= 0 || refPrice <= 0) {
      return { profitUsd: null, lossUsd: null, rr: null, riskPctEquity: null };
    }
    const lossUsd =
      stopLoss && stopLoss > 0 ? Number((qty * Math.abs(refPrice - stopLoss)).toFixed(2)) : null;
    const profitUsd =
      takeProfit && takeProfit > 0 ? Number((qty * Math.abs(takeProfit - refPrice)).toFixed(2)) : null;
    const rr =
      lossUsd && lossUsd > 0 && profitUsd && profitUsd > 0
        ? Number((profitUsd / lossUsd).toFixed(2))
        : null;
    const riskPctEquity =
      lossUsd !== null
        ? Number(((lossUsd / Math.max(1, effectiveEquity)) * 100).toFixed(2))
        : null;
    return { profitUsd, lossUsd, rr, riskPctEquity };
  }, [qty, refPrice, stopLoss, takeProfit, effectiveEquity]);

  useEffect(() => {
    if (!onChangeOrderPreview) return;
    if (!showChartPreview || !authenticated || refPrice <= 0 || !Number.isFinite(qty) || qty <= 0) {
      onChangeOrderPreview(null);
      return;
    }
    onChangeOrderPreview({
      side: side === 'BUY' ? 'long' : 'short',
      entryPrice: refPrice,
      stopLoss: stopLoss && stopLoss > 0 ? stopLoss : null,
      takeProfit: takeProfit && takeProfit > 0 ? takeProfit : null,
      qty,
      expectedProfitUsd: livePnlEstimate.profitUsd ?? undefined,
      expectedLossUsd: livePnlEstimate.lossUsd ?? undefined,
      rrRatio: livePnlEstimate.rr ?? undefined,
      capitalPct: Number.isFinite(capitalPct) ? capitalPct : undefined,
    });
  }, [
    showChartPreview,
    authenticated,
    onChangeOrderPreview,
    side,
    refPrice,
    stopLoss,
    takeProfit,
    qty,
    livePnlEstimate.profitUsd,
    livePnlEstimate.lossUsd,
    livePnlEstimate.rr,
    capitalPct,
  ]);

  useEffect(() => {
    return () => {
      onChangeOrderPreview?.(null);
    };
  }, [onChangeOrderPreview]);

  const checklistReady = Boolean(
    activeQuestionnaire &&
      activeQuestionnaire.symbol === symbol &&
      activeQuestionnaire.side === side &&
      activeQuestionnaire.checklistPassed,
  );

  const killSwitchActive = Boolean(riskStatus?.killSwitchActive);
  const cooldownActive = Boolean(riskStatus?.cooldownActive);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalHint(null);
    if (refPrice <= 0 || !Number.isFinite(qty) || qty <= 0) {
      setLocalHint('Enter a valid price and capital allocation % to size your order.');
      return;
    }

    if (!authenticated || !backendAvailable || !account) {
      setLocalHint('Preview active on chart. Sign in with backend running to execute simulated orders.');
      return;
    }

    let questionnaireId: string | undefined = checklistReady ? activeQuestionnaire?.id : undefined;

    if (!reduceOnly && !questionnaireId) {
      if (inlineThesis.trim().length >= 3 && stopLoss && takeProfit && onQuickApproveQuestionnaire) {
        try {
          const created = await onQuickApproveQuestionnaire({
            accountId: account.id,
            symbol,
            side,
            setupThesis: inlineThesis.trim(),
            invalidationReason:
              inlineInvalidation.trim() || `Stop loss invalidated at ${formatPrice(stopLoss)}`,
            plannedEntry: refPrice,
            plannedSl: stopLoss,
            plannedTp: takeProfit,
            emotionalState: 'CALM',
          });
          if (!created) return;
          questionnaireId = created.id;
        } catch (err) {
          setLocalHint(err instanceof Error ? err.message : 'Checklist validation failed.');
          return;
        }
      } else {
        onOpenQuestionnaire({
          side,
          entry: refPrice,
          sl: stopLoss,
          tp: takeProfit,
          pendingOrder: {
            orderType,
            qty,
            limitPrice: orderType === 'LIMIT' ? refPrice : undefined,
            triggerPrice: orderType === 'STOP' ? refPrice : undefined,
            stopLoss,
            takeProfit,
            reduceOnly,
          },
        });
        return;
      }
    }

    if (orderType === 'MARKET' && refPrice > 0) {
      await onSyncMarkPrice(symbol, refPrice);
    }

    const ok = await onSubmitOrder({
      symbol,
      orderType,
      side,
      qty,
      limitPrice: orderType === 'LIMIT' ? refPrice : undefined,
      triggerPrice: orderType === 'STOP' ? refPrice : undefined,
      stopLoss,
      takeProfit,
      reduceOnly,
      questionnaireId,
    });
    if (ok) {
      setShowChartPreview(false);
      setInlineThesis('');
      setInlineInvalidation('');
    }
  };

  const canSubmit =
    !submitting &&
    refPrice > 0 &&
    Number.isFinite(qty) &&
    qty > 0 &&
    !(!reduceOnly && (killSwitchActive || cooldownActive));

  return (
    <aside
      style={{ '--ticket-w': `${width}px` } as CSSProperties}
      className="w-full md:w-[var(--ticket-w)] shrink-0 border-t md:border-t-0 md:border-l border-[var(--tv-border)] bg-[var(--tv-bg-panel)] flex flex-col max-h-72 md:max-h-none overflow-y-auto"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--tv-border)] flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[var(--tv-text-primary)]">Order Ticket</div>
          <div className="text-[10px] font-mono text-[var(--tv-text-muted)]">
            {symbol} · {effectiveLeverage}x {account ? 'Sim' : 'Preview'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {authenticated && currentPrice && currentPrice > 0 && (
            <button
              type="button"
              onClick={() => onSyncMarkPrice(symbol, currentPrice)}
              title="Evaluate SL/TP and unrealized P&L against latest bar close"
              className="p-1.5 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)]"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Collapse Order Ticket"
              className="p-1 rounded text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-3 flex flex-col gap-2.5 text-xs">
        {!authenticated && (
          <div className="flex items-center justify-between gap-2 rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-500">
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              Calculator &amp; chart preview live
            </span>
            {backendAvailable && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2 py-0.5 rounded bg-[#2962ff] text-white font-semibold hover:bg-[#1e53e5]"
              >
                Sign In
              </button>
            )}
          </div>
        )}

        {/* Balance & Equity */}
        <div className="grid grid-cols-2 gap-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg-app)] p-2 font-mono text-[11px]">
          <div>
            <div className="text-[10px] text-[var(--tv-text-dim)]">
              {account ? 'Balance' : 'Demo Capital'}
            </div>
            <div className="text-[var(--tv-text-primary)]">
              ${(account?.balance ?? effectiveEquity).toFixed(2)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-[var(--tv-text-dim)]">Equity</div>
            <div
              className={
                !account || account.equity >= account.initialBalance
                  ? 'text-[#089981]'
                  : 'text-[#f23645]'
              }
            >
              ${effectiveEquity.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Buy / Sell */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSide('BUY')}
            className={`py-1.5 rounded font-semibold border transition ${
              side === 'BUY'
                ? 'bg-[#089981]/20 border-[#089981] text-[#089981]'
                : 'bg-[var(--tv-bg-app)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
            }`}
          >
            BUY / LONG
          </button>
          <button
            type="button"
            onClick={() => setSide('SELL')}
            className={`py-1.5 rounded font-semibold border transition ${
              side === 'SELL'
                ? 'bg-[#f23645]/20 border-[#f23645] text-[#f23645]'
                : 'bg-[var(--tv-bg-app)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
            }`}
          >
            SELL / SHORT
          </button>
        </div>

        {/* Order Type */}
        <div className="grid grid-cols-3 gap-1 rounded bg-[var(--tv-bg-app)] p-0.5 border border-[var(--tv-border)]">
          {(['MARKET', 'LIMIT', 'STOP'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleOrderTypeSwitch(t)}
              className={`py-1 rounded text-[11px] font-medium transition ${
                orderType === t
                  ? 'bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/40'
                  : 'text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Entry Price */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--tv-text-muted)]">
              {orderType === 'MARKET'
                ? 'Entry Price (Mark / Custom)'
                : orderType === 'LIMIT'
                  ? 'Limit Price (USDT)'
                  : 'Stop Trigger Price (USDT)'}
            </span>
            {currentPrice && currentPrice > 0 && (
              <button
                type="button"
                onClick={() => {
                  userEditedEntryRef.current = true;
                  setEntryPriceStr(String(currentPrice));
                }}
                className="text-[10px] font-mono text-[#2962ff] hover:underline"
              >
                Last {formatPrice(currentPrice)}
              </button>
            )}
          </div>
          <input
            type="number"
            step="any"
            value={
              orderType === 'MARKET' && !userEditedEntryRef.current && !entryPriceStr
                ? currentPrice ? String(currentPrice) : ''
                : entryPriceStr
            }
            onChange={(e) => {
              userEditedEntryRef.current = true;
              setEntryPriceStr(e.target.value);
            }}
            placeholder={currentPrice ? formatPrice(currentPrice) : '0.00'}
            className="rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2.5 py-1.5 text-[var(--tv-text-primary)] font-mono focus:outline-none focus:border-[#2962ff]"
          />
        </label>

        {/* Capital % & Auto Win/Loss Calculator */}
        <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg-app)] p-2 space-y-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--tv-text-secondary)]">
              <Calculator className="w-3 h-3 text-[#2962ff]" />
              Capital &amp; Win/Loss
            </span>
            <div className="flex items-center gap-1">
              {authenticated && (
                <button
                  type="button"
                  onClick={() => setShowChartPreview((v) => !v)}
                  title={showChartPreview ? 'Hide Order Preview box from chart' : 'Show Order Preview box on chart'}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition ${
                    showChartPreview
                      ? 'bg-[#089981]/20 border-[#089981]/60 text-[#089981]'
                      : 'border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
                  }`}
                >
                  {showChartPreview ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                  {showChartPreview ? 'Hide Box' : 'Preview'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoSizeEnabled((v) => !v)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                  autoSizeEnabled
                    ? 'bg-[#2962ff]/15 border-[#2962ff]/50 text-[#2962ff]'
                    : 'border-[var(--tv-border)] text-[var(--tv-text-muted)]'
                }`}
              >
                {autoSizeEnabled ? 'Auto' : 'Manual'}
              </button>
            </div>
          </div>

          {/* Capital % slider & presets */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[var(--tv-text-muted)]">Amount (% of Capital)</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step="any"
                  min="1"
                  max="100"
                  aria-label="Capital Percentage"
                  value={capitalPctStr}
                  onChange={(e) => {
                    setAutoSizeEnabled(true);
                    setCapitalPctStr(e.target.value);
                  }}
                  className="w-12 rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-1 py-0.5 text-right font-mono text-[11px] text-[var(--tv-text-primary)]"
                />
                <span className="text-[var(--tv-text-dim)]">%</span>
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={Number.isFinite(capitalPct) ? Math.min(100, Math.max(1, capitalPct)) : 15}
              onChange={(e) => {
                setAutoSizeEnabled(true);
                setCapitalPctStr(e.target.value);
              }}
              aria-label="Capital allocation slider"
              className="w-full accent-[#2962ff] cursor-pointer h-1.5"
            />
            <div className="grid grid-cols-4 gap-1">
              {CAPITAL_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setAutoSizeEnabled(true);
                    setCapitalPctStr(String(pct));
                  }}
                  className={`py-0.5 rounded text-[10px] font-mono border transition ${
                    Number(capitalPctStr) === pct
                      ? 'bg-[#2962ff]/20 border-[#2962ff]/60 text-[#2962ff]'
                      : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)]'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {/* Stop % and Win/Loss Ratio */}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[var(--tv-text-muted)]">Stop Dist %</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={stopPctStr}
                onChange={(e) => {
                  setAutoSizeEnabled(true);
                  setStopPctStr(e.target.value);
                }}
                className="rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 font-mono text-[11px] text-[var(--tv-text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[var(--tv-text-muted)]">Win / Loss (R:R)</span>
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-mono text-[var(--tv-text-dim)]">1:</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.2"
                  value={rrRatioStr}
                  onChange={(e) => {
                    setAutoSizeEnabled(true);
                    setRrRatioStr(e.target.value);
                  }}
                  className="w-full rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 font-mono text-[11px] text-[var(--tv-text-primary)]"
                />
              </div>
            </label>
          </div>
          <div className="flex items-center justify-end gap-1">
            {RR_PRESETS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setAutoSizeEnabled(true);
                  setRrRatioStr(String(r));
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                  Number(rrRatioStr) === r
                    ? 'bg-[#089981]/20 border-[#089981]/60 text-[#089981]'
                    : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)]'
                }`}
              >
                1:{r}
              </button>
            ))}
          </div>
        </div>

        {/* Quantity + SL / TP (editable anytime) */}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--tv-text-muted)]">Quantity (Units)</span>
          <input
            type="number"
            step="any"
            min="0.0001"
            value={displayQtyStr}
            onChange={(e) => {
              if (autoSizeEnabled) {
                setAutoSizeEnabled(false);
                setManualSlStr(displaySlStr);
                setManualTpStr(displayTpStr);
              }
              setManualQtyStr(e.target.value);
            }}
            className="rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2.5 py-1 text-[var(--tv-text-primary)] font-mono"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#f23645]">Stop Loss</span>
            <input
              type="number"
              step="any"
              value={displaySlStr}
              onChange={(e) => {
                if (autoSizeEnabled) {
                  setAutoSizeEnabled(false);
                  setManualQtyStr(displayQtyStr);
                  setManualTpStr(displayTpStr);
                }
                setManualSlStr(e.target.value);
              }}
              placeholder="SL price"
              className="rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 text-[var(--tv-text-primary)] font-mono text-[11px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#089981]">Take Profit</span>
            <input
              type="number"
              step="any"
              value={displayTpStr}
              onChange={(e) => {
                if (autoSizeEnabled) {
                  setAutoSizeEnabled(false);
                  setManualQtyStr(displayQtyStr);
                  setManualSlStr(displaySlStr);
                }
                setManualTpStr(e.target.value);
              }}
              placeholder="TP price"
              className="rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 text-[var(--tv-text-primary)] font-mono text-[11px]"
            />
          </label>
        </div>

        {/* Live Projected Profit / Loss Box */}
        <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg-app)] p-2 space-y-1 text-[11px] font-mono text-[var(--tv-text-muted)]">
          <div className="flex justify-between">
            <span>Est. Profit (TP)</span>
            <span className="text-[#089981] font-semibold">
              {livePnlEstimate.profitUsd !== null
                ? `+$${livePnlEstimate.profitUsd.toFixed(2)}`
                : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Max Loss (SL)</span>
            <span className="text-[#f23645] font-semibold">
              {livePnlEstimate.lossUsd !== null
                ? `-$${livePnlEstimate.lossUsd.toFixed(2)}`
                : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Margin / Notional</span>
            <span className="text-[var(--tv-text-primary)]">
              ${costEstimate.margin.toFixed(0)} / ${costEstimate.notional.toFixed(0)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Est. Fee · R:R</span>
            <span className="text-[var(--tv-text-secondary)]">
              ${costEstimate.fee.toFixed(2)} · {livePnlEstimate.rr ? `1:${livePnlEstimate.rr}` : '—'}
            </span>
          </div>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-[var(--tv-text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={reduceOnly}
            onChange={(e) => setReduceOnly(e.target.checked)}
            className="accent-[#2962ff]"
          />
          Reduce-Only
        </label>

        {riskStatus && (
          <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)]">
            <button
              type="button"
              onClick={onOpenRiskSettings}
              className="inline-flex items-center gap-1 text-[#2962ff] hover:underline"
            >
              <Shield className="w-3 h-3" />
              Rules ({riskStatus.tradesTodayCount}/{riskStatus.profile.maxTradesPerDay})
            </button>
            <button
              type="button"
              onClick={() => onToggleKillSwitch(!killSwitchActive)}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${
                killSwitchActive
                  ? 'bg-[#f23645]/20 border-[#f23645] text-[#f23645]'
                  : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)]'
              }`}
            >
              <OctagonAlert className="w-3 h-3" />
              {killSwitchActive ? 'KILL ON' : 'Kill Switch'}
            </button>
          </div>
        )}

        {authenticated && !reduceOnly && (
          <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg-app)] p-2 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[var(--tv-text-secondary)] font-medium">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#089981]" />
                {checklistReady && activeQuestionnaire
                  ? `Approved (${activeQuestionnaire.calculatedRr}R)`
                  : 'Quick Risk Check'}
              </span>
              <button
                type="button"
                disabled={!refPrice}
                onClick={() =>
                  onOpenQuestionnaire({
                    side,
                    entry: refPrice,
                    sl: stopLoss,
                    tp: takeProfit,
                  })
                }
                className="text-[10px] text-[#2962ff] hover:underline disabled:opacity-40"
              >
                {checklistReady ? 'Edit Modal' : 'Open Modal'}
              </button>
            </div>
            {!checklistReady && (
              <div className="space-y-1">
                <input
                  type="text"
                  value={inlineThesis}
                  onChange={(e) => setInlineThesis(e.target.value)}
                  placeholder="Setup reason (e.g. Support bounce)"
                  className="w-full rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 text-[10px] text-[var(--tv-text-primary)]"
                />
                <input
                  type="text"
                  value={inlineInvalidation}
                  onChange={(e) => setInlineInvalidation(e.target.value)}
                  placeholder="Invalidation (optional, defaults to SL)"
                  className="w-full rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] px-2 py-1 text-[10px] text-[var(--tv-text-primary)]"
                />
              </div>
            )}
          </div>
        )}

        {(error || localHint) && (
          <div className="rounded border border-[#f23645]/40 bg-[#f23645]/10 px-2.5 py-1.5 text-[11px] text-[#f23645]">
            {error ?? localHint}
          </div>
        )}
        {lastNotice && !error && !localHint && (
          <div className="rounded border border-[#089981]/40 bg-[#089981]/10 px-2.5 py-1.5 text-[11px] text-[#089981]">
            {lastNotice}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full py-2 rounded font-semibold transition disabled:opacity-45 ${
            side === 'BUY'
              ? 'bg-[#089981] hover:bg-[#06826d] text-white'
              : 'bg-[#f23645] hover:bg-[#d92b3a] text-white'
          }`}
        >
          {submitting
            ? 'Submitting...'
            : `${side === 'BUY' ? 'Buy / Long' : 'Sell / Short'} ${symbol}`}
        </button>
      </form>
    </aside>
  );
}
