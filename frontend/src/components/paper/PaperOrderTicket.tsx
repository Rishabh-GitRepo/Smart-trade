import { useEffect, useMemo, useState } from 'react';
import { Calculator, RefreshCw, ShieldAlert } from 'lucide-react';
import type { PaperAccountSummary, PlacePaperOrderPayload } from '../../services/apiClient';
import { formatPrice } from '../../utils/formatters';
import { calculateRiskBasedSizing, estimateOrderCost } from '../../utils/paperSizing';

interface PaperOrderTicketProps {
  symbol: string;
  currentPrice?: number;
  authenticated: boolean;
  summary: PaperAccountSummary | null;
  submitting: boolean;
  error: string | null;
  lastNotice: string | null;
  onOpenAuth: () => void;
  onSubmitOrder: (payload: Omit<PlacePaperOrderPayload, 'accountId'>) => Promise<boolean>;
  onSyncMarkPrice: (symbol: string, price: number) => void;
}

export function PaperOrderTicket({
  symbol,
  currentPrice,
  authenticated,
  summary,
  submitting,
  error,
  lastNotice,
  onOpenAuth,
  onSubmitOrder,
  onSyncMarkPrice,
}: PaperOrderTicketProps) {
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT' | 'STOP'>('MARKET');
  const [qtyStr, setQtyStr] = useState('0.05');
  const [limitPriceStr, setLimitPriceStr] = useState('');
  const [triggerPriceStr, setTriggerPriceStr] = useState('');
  const [stopLossStr, setStopLossStr] = useState('');
  const [takeProfitStr, setTakeProfitStr] = useState('');
  const [reduceOnly, setReduceOnly] = useState(false);

  useEffect(() => {
    if (currentPrice && orderType === 'LIMIT' && !limitPriceStr) {
      setLimitPriceStr(String(currentPrice));
    }
    if (currentPrice && orderType === 'STOP' && !triggerPriceStr) {
      setTriggerPriceStr(String(currentPrice));
    }
  }, [currentPrice, orderType, limitPriceStr, triggerPriceStr]);

  const account = summary?.account;
  const qty = Number(qtyStr);
  const limitPrice = limitPriceStr ? Number(limitPriceStr) : undefined;
  const triggerPrice = triggerPriceStr ? Number(triggerPriceStr) : undefined;
  const stopLoss = stopLossStr ? Number(stopLossStr) : undefined;
  const takeProfit = takeProfitStr ? Number(takeProfitStr) : undefined;

  const refPrice =
    orderType === 'LIMIT' && limitPrice
      ? limitPrice
      : orderType === 'STOP' && triggerPrice
        ? triggerPrice
        : currentPrice ?? 0;

  const costEstimate = useMemo(
    () =>
      estimateOrderCost({
        qty,
        price: refPrice,
        leverage: account?.leverage ?? 5,
        orderType,
        takerFeeBps: account?.takerFeeBps ?? 5,
        makerFeeBps: account?.makerFeeBps ?? 2,
      }),
    [qty, refPrice, account?.leverage, orderType, account?.takerFeeBps, account?.makerFeeBps],
  );

  const plannedRr = useMemo(() => {
    if (!refPrice || !stopLoss || !takeProfit) return null;
    const risk = Math.abs(refPrice - stopLoss);
    const reward = Math.abs(takeProfit - refPrice);
    return risk > 0 ? Number((reward / risk).toFixed(2)) : null;
  }, [refPrice, stopLoss, takeProfit]);

  const applyRiskPercent = (riskPct: number) => {
    if (!account || !refPrice || !stopLoss) return;
    const est = calculateRiskBasedSizing({
      equity: account.equity,
      riskPct,
      entryPrice: refPrice,
      stopLoss,
      takeProfit,
      leverage: account.leverage,
    });
    if (est) {
      setQtyStr(String(est.qty));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(qty) || qty <= 0) return;

    await onSubmitOrder({
      symbol,
      orderType,
      side,
      qty,
      limitPrice: orderType === 'LIMIT' ? limitPrice : undefined,
      triggerPrice: orderType === 'STOP' ? triggerPrice : undefined,
      stopLoss,
      takeProfit,
      reduceOnly,
    });
  };

  return (
    <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-[#1e2536] bg-[#0b0e14] flex flex-col overflow-y-auto">
      {/* Header & Account Equity */}
      <div className="px-3 py-2 border-b border-[#1e2536] flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-100">Paper Order Ticket</div>
          <div className="text-[10px] font-mono text-slate-400">
            {symbol} · {account ? `${account.leverage}x Isolated Sim` : 'Simulated Perp'}
          </div>
        </div>
        {authenticated && currentPrice && currentPrice > 0 && (
          <button
            type="button"
            onClick={() => onSyncMarkPrice(symbol, currentPrice)}
            title="Evaluate SL/TP and unrealized P&L against latest bar close"
            className="p-1.5 rounded bg-[#141a26] border border-[#263044] text-slate-300 hover:text-white"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        )}
      </div>

      {!authenticated ? (
        <div className="p-4 flex flex-col gap-3 text-xs text-slate-300">
          <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Sign in to access your virtual paper account and submit simulated orders.</span>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full py-1.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-medium"
          >
            Sign In to Trade Paper
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="p-3 flex flex-col gap-2.5 text-xs">
          {/* Account Summary Tiles */}
          {account && (
            <div className="grid grid-cols-2 gap-1.5 rounded border border-[#1e2536] bg-[#0f131b] p-2 font-mono text-[11px]">
              <div>
                <div className="text-[10px] text-slate-500">Balance</div>
                <div className="text-slate-100">${account.balance.toFixed(2)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-500">Equity</div>
                <div
                  className={
                    account.equity >= account.initialBalance ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  ${account.equity.toFixed(2)}
                </div>
              </div>
            </div>
          )}

          {/* Buy / Sell Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setSide('BUY')}
              className={`py-1.5 rounded font-semibold border transition ${
                side === 'BUY'
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-[#121722] border-[#242e42] text-slate-400 hover:text-slate-200'
              }`}
            >
              BUY / LONG
            </button>
            <button
              type="button"
              onClick={() => setSide('SELL')}
              className={`py-1.5 rounded font-semibold border transition ${
                side === 'SELL'
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'bg-[#121722] border-[#242e42] text-slate-400 hover:text-slate-200'
              }`}
            >
              SELL / SHORT
            </button>
          </div>

          {/* Order Type Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded bg-[#0f131b] p-0.5 border border-[#1e2536]">
            {(['MARKET', 'LIMIT', 'STOP'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setOrderType(t)}
                className={`py-1 rounded text-[11px] font-medium transition ${
                  orderType === t
                    ? 'bg-[#1d2638] text-sky-200 border border-sky-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {orderType === 'LIMIT' && (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Limit Price (USDT)</span>
              <input
                type="number"
                step="any"
                required
                value={limitPriceStr}
                onChange={(e) => setLimitPriceStr(e.target.value)}
                placeholder={currentPrice ? formatPrice(currentPrice) : '0.00'}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1 text-slate-100 font-mono"
              />
            </label>
          )}

          {orderType === 'STOP' && (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Stop Trigger Price (USDT)</span>
              <input
                type="number"
                step="any"
                required
                value={triggerPriceStr}
                onChange={(e) => setTriggerPriceStr(e.target.value)}
                placeholder={currentPrice ? formatPrice(currentPrice) : '0.00'}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1 text-slate-100 font-mono"
              />
            </label>
          )}

          {/* Quantity + Risk Quick Sizer */}
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400">Quantity</span>
              {currentPrice ? (
                <span className="text-[10px] font-mono text-slate-500">
                  Mark {formatPrice(currentPrice)}
                </span>
              ) : null}
            </div>
            <input
              type="number"
              step="any"
              min="0.0001"
              required
              value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value)}
              className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1 text-slate-100 font-mono"
            />
          </label>

          {/* Stop Loss / Take Profit */}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-rose-300/90">Stop Loss</span>
              <input
                type="number"
                step="any"
                value={stopLossStr}
                onChange={(e) => setStopLossStr(e.target.value)}
                placeholder="Optional"
                className="rounded bg-[#141a26] border border-[#263044] px-2 py-1 text-slate-100 font-mono text-[11px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-emerald-300/90">Take Profit</span>
              <input
                type="number"
                step="any"
                value={takeProfitStr}
                onChange={(e) => setTakeProfitStr(e.target.value)}
                placeholder="Optional"
                className="rounded bg-[#141a26] border border-[#263044] px-2 py-1 text-slate-100 font-mono text-[11px]"
              />
            </label>
          </div>

          {/* Risk % Quick Sizing Buttons (active when SL set) */}
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Calculator className="w-3 h-3 text-sky-400" />
              Size by Risk
            </span>
            <div className="flex items-center gap-1">
              {[0.5, 1, 2].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={!stopLoss || !refPrice}
                  onClick={() => applyRiskPercent(pct)}
                  title="Auto-size qty using Stop Loss distance"
                  className="px-1.5 py-0.5 rounded bg-[#141a26] border border-[#263044] text-slate-300 hover:border-sky-500/50 disabled:opacity-35"
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={reduceOnly}
              onChange={(e) => setReduceOnly(e.target.checked)}
              className="accent-sky-500"
            />
            Reduce-Only
          </label>

          {/* Pre-Trade Preview */}
          <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2 space-y-1 text-[11px] font-mono text-slate-400">
            <div className="flex justify-between">
              <span>Notional</span>
              <span className="text-slate-200">${costEstimate.notional.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Init Margin</span>
              <span className="text-slate-200">${costEstimate.margin.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Est. Fee</span>
              <span className="text-slate-200">${costEstimate.fee.toFixed(4)}</span>
            </div>
            {plannedRr !== null && (
              <div className="flex justify-between">
                <span>Planned R:R</span>
                <span className="text-sky-300">{plannedRr}R</span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200">
              {error}
            </div>
          )}
          {lastNotice && !error && (
            <div className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
              {lastNotice}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !refPrice}
            className={`w-full py-2 rounded font-semibold transition disabled:opacity-45 ${
              side === 'BUY'
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-rose-600 hover:bg-rose-500 text-white'
            }`}
          >
            {submitting
              ? 'Submitting...'
              : `${side === 'BUY' ? 'Buy / Long' : 'Sell / Short'} ${symbol}`}
          </button>
        </form>
      )}
    </aside>
  );
}
