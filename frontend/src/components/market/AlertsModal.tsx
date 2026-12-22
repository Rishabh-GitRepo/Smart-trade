import { useState } from 'react';
import { Bell, BellRing, Plus, Trash2, X } from 'lucide-react';
import {
  CONDITION_LABELS,
  createAlertId,
  type AlertCondition,
  type AlertFrequency,
  type AlertsStoreState,
  type PriceAlertRule,
} from '../../utils/alertsEngine';
import { formatIstTimestamp, formatPrice } from '../../utils/formatters';

interface AlertsModalProps {
  symbol: string;
  currentPrice?: number;
  store: AlertsStoreState;
  onChangeStore: (next: AlertsStoreState) => void;
  onSelectSymbol?: (symbol: string) => void;
  onClose: () => void;
}

export function AlertsModal({
  symbol,
  currentPrice,
  store,
  onChangeStore,
  onSelectSymbol,
  onClose,
}: AlertsModalProps) {
  const [tab, setTab] = useState<'alerts' | 'log'>('alerts');
  const [targetSymbol, setTargetSymbol] = useState(symbol);
  const [condition, setCondition] = useState<AlertCondition>('CROSS_ABOVE');
  const [thresholdStr, setThresholdStr] = useState(() =>
    currentPrice ? String(Number((currentPrice * 1.005).toFixed(2))) : '95000',
  );
  const [frequency, setFrequency] = useState<AlertFrequency>('ONCE');
  const [note, setNote] = useState('');

  const handleConditionChange = (nextCond: AlertCondition) => {
    setCondition(nextCond);
    if (nextCond === 'RSI_ABOVE') setThresholdStr('70');
    else if (nextCond === 'RSI_BELOW') setThresholdStr('30');
    else if (nextCond === 'PCT_MOVE_UP') setThresholdStr('1.5');
    else if (currentPrice) {
      setThresholdStr(
        String(
          Number(
            (currentPrice * (nextCond === 'CROSS_ABOVE' ? 1.005 : 0.995)).toFixed(2),
          ),
        ),
      );
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const threshold = Number(thresholdStr);
    const sym = targetSymbol.trim().toUpperCase();
    if (!sym || !Number.isFinite(threshold)) return;

    const rule: PriceAlertRule = {
      id: createAlertId(),
      symbol: sym,
      condition,
      threshold,
      frequency,
      note: note.trim() || `${sym} ${CONDITION_LABELS[condition]} ${threshold}`,
      active: true,
      createdAtIso: new Date().toISOString(),
    };

    onChangeStore({
      ...store,
      alerts: [rule, ...store.alerts],
    });
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[#2a2e39] bg-[#131722] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2e39] bg-[#1e222d]">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-white">
              Local Price &amp; RSI Alerts (Saved to data/alerts.json)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#9598a1] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-4 pt-2 border-b border-[#2a2e39] bg-[#0c1018] text-xs">
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`px-3 py-2 border-b-2 font-medium ${
              tab === 'alerts'
                ? 'border-[#2962ff] text-white'
                : 'border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            Alerts ({store.alerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('log')}
            className={`px-3 py-2 border-b-2 font-medium ${
              tab === 'log'
                ? 'border-[#2962ff] text-white'
                : 'border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            Trigger Log ({store.logs.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {tab === 'alerts' ? (
            <>
              <form
                onSubmit={handleCreate}
                className="rounded-lg border border-[#2a2e39] bg-[#0c1018] p-3 space-y-2.5"
              >
                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-[#089981]" />
                  Create Local Alert
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#787b86]">Symbol</span>
                    <input
                      type="text"
                      value={targetSymbol}
                      onChange={(e) => setTargetSymbol(e.target.value.toUpperCase())}
                      className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 font-mono text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#787b86]">Condition</span>
                    <select
                      value={condition}
                      onChange={(e) => handleConditionChange(e.target.value as AlertCondition)}
                      className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 text-slate-100"
                    >
                      {Object.entries(CONDITION_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#787b86]">Value</span>
                    <input
                      type="number"
                      step="any"
                      required
                      value={thresholdStr}
                      onChange={(e) => setThresholdStr(e.target.value)}
                      className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 font-mono text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#787b86]">Frequency</span>
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as AlertFrequency)}
                      className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 text-slate-100"
                    >
                      <option value="ONCE">Only Once</option>
                      <option value="EVERY_BAR">Once Per Bar</option>
                    </select>
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional alert message (e.g. Breakout level hit)..."
                    className="flex-1 rounded border border-[#2a2e39] bg-[#131722] px-2.5 py-1.5 text-slate-100"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium"
                  >
                    Create Alert
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                {store.alerts.length === 0 ? (
                  <div className="rounded border border-[#2a2e39] bg-[#0c1018] p-6 text-center text-[#787b86]">
                    No local alerts yet. Alerts evaluate live candles while the app is open.
                  </div>
                ) : (
                  store.alerts.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#2a2e39] bg-[#0c1018] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSymbol?.(a.symbol);
                              onClose();
                            }}
                            className="font-semibold text-white hover:text-[#7aa2ff]"
                          >
                            {a.symbol}
                          </button>
                          <span className="rounded bg-[#1e222d] px-1.5 py-0.5 text-[10px] text-[#9598a1]">
                            {CONDITION_LABELS[a.condition]}: {a.threshold}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              a.active
                                ? 'bg-[#089981]/20 text-[#089981]'
                                : 'bg-[#1e222d] text-[#787b86]'
                            }`}
                          >
                            {a.active ? 'Active' : 'Triggered/Paused'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9598a1] truncate mt-0.5">
                          {a.note} · {a.frequency === 'ONCE' ? 'Only once' : 'Once per bar'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeStore({
                              ...store,
                              alerts: store.alerts.map((x) =>
                                x.id === a.id ? { ...x, active: !x.active } : x,
                              ),
                            })
                          }
                          className="px-2 py-1 rounded border border-[#2a2e39] bg-[#131722] text-[11px] text-[#d1d4dc] hover:text-white"
                        >
                          {a.active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeStore({
                              ...store,
                              alerts: store.alerts.filter((x) => x.id !== a.id),
                            })
                          }
                          className="p-1 text-[#787b86] hover:text-[#f23645]"
                          title="Delete alert"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              {store.logs.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onChangeStore({ ...store, logs: [] })}
                    className="text-[11px] text-[#f23645] hover:underline"
                  >
                    Clear Log
                  </button>
                </div>
              )}
              {store.logs.length === 0 ? (
                <div className="rounded border border-[#2a2e39] bg-[#0c1018] p-6 text-center text-[#787b86]">
                  No triggered alert events recorded yet.
                </div>
              ) : (
                store.logs.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#2a2e39] bg-[#0c1018] px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BellRing className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-white">
                          {l.symbol} · {CONDITION_LABELS[l.condition]} {l.threshold}
                        </div>
                        <div className="text-[11px] text-[#9598a1] truncate">
                          {l.note} (Observed: {formatPrice(l.observedValue)})
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-[#787b86] shrink-0">
                      {formatIstTimestamp(Math.floor(Date.parse(l.triggeredAtIso) / 1000))} IST
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
