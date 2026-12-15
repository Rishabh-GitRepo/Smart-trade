import { useMemo, useState } from 'react';
import { ClipboardCheck, ShieldAlert, X } from 'lucide-react';
import type { PreTradeQuestionnaire, SubmitQuestionnairePayload } from '../../services/apiClient';

interface PreTradeQuestionnaireModalProps {
  accountId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  initialEntry: number;
  initialSl?: number;
  initialTp?: number;
  minRr: number;
  currentSession: string;
  onSubmit: (payload: SubmitQuestionnairePayload) => Promise<PreTradeQuestionnaire | null>;
  onClose: () => void;
}

const EMOTIONS = [
  { id: 'CALM', label: 'Calm & Objective', safe: true },
  { id: 'FOCUSED', label: 'Focused / Plan A', safe: true },
  { id: 'CAUTIOUS', label: 'Cautious / Half Size', safe: true },
  { id: 'FOMO', label: 'FOMO / Chasing Move', safe: false },
  { id: 'REVENGE', label: 'Revenge After Loss', safe: false },
  { id: 'TILTED', label: 'Tilted / Impulsive', safe: false },
] as const;

export function PreTradeQuestionnaireModal({
  accountId,
  symbol,
  side,
  initialEntry,
  initialSl,
  initialTp,
  minRr,
  currentSession,
  onSubmit,
  onClose,
}: PreTradeQuestionnaireModalProps) {
  const [setupThesis, setSetupThesis] = useState('');
  const [invalidationReason, setInvalidationReason] = useState('');
  const [plannedEntry, setPlannedEntry] = useState(
    initialEntry > 0 ? String(initialEntry) : '',
  );
  const [plannedSl, setPlannedSl] = useState(
    initialSl && initialSl > 0 ? String(initialSl) : '',
  );
  const [plannedTp, setPlannedTp] = useState(
    initialTp && initialTp > 0 ? String(initialTp) : '',
  );
  const [emotionalState, setEmotionalState] = useState('CALM');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewRr = useMemo(() => {
    const e = Number(plannedEntry);
    const sl = Number(plannedSl);
    const tp = Number(plannedTp);
    if (!Number.isFinite(e) || !Number.isFinite(sl) || !Number.isFinite(tp)) return null;
    if (side === 'BUY' && !(sl < e && e < tp)) return null;
    if (side === 'SELL' && !(tp < e && e < sl)) return null;
    const risk = Math.abs(e - sl);
    const reward = Math.abs(tp - e);
    return risk > 0 ? Number((reward / risk).toFixed(2)) : null;
  }, [plannedEntry, plannedSl, plannedTp, side]);

  const selectedEmotionMeta = EMOTIONS.find((em) => em.id === emotionalState);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    const e = Number(plannedEntry);
    const sl = Number(plannedSl);
    const tp = Number(plannedTp);
    if (!Number.isFinite(e) || !Number.isFinite(sl) || !Number.isFinite(tp)) {
      setError('Valid Entry, Stop Loss, and Take Profit levels are required.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await onSubmit({
        accountId,
        symbol,
        side,
        setupThesis,
        invalidationReason,
        plannedEntry: e,
        plannedSl: sl,
        plannedTp: tp,
        emotionalState,
      });
      if (saved) {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Questionnaire rejected by backend');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#263044] bg-[#0b0e14] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1e2536] flex items-center justify-between bg-[#0f131b]">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Mandatory Pre-Trade Discipline Checklist
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                {symbol} · {side} · Session {currentSession} · Min R:R {minRr}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">Planned Entry</span>
              <input
                type="number"
                step="any"
                required
                value={plannedEntry}
                onChange={(e) => setPlannedEntry(e.target.value)}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-rose-300">Stop Loss</span>
              <input
                type="number"
                step="any"
                required
                value={plannedSl}
                onChange={(e) => setPlannedSl(e.target.value)}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-emerald-300">Take Profit</span>
              <input
                type="number"
                step="any"
                required
                value={plannedTp}
                onChange={(e) => setPlannedTp(e.target.value)}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
              />
            </label>
          </div>

          <div className="rounded border border-[#1e2536] bg-[#0f131b] px-3 py-2 flex items-center justify-between font-mono">
            <span className="text-slate-400">Calculated R:R</span>
            {previewRr !== null ? (
              <span
                className={
                  previewRr >= minRr ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
                }
              >
                {previewRr}R {previewRr >= minRr ? '(PASS)' : `(< ${minRr}R MIN)`}
              </span>
            ) : (
              <span className="text-amber-300">Set valid directional SL & TP</span>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-slate-300 font-medium">
              Setup Thesis <span className="text-slate-500">(min 10 chars)</span>
            </span>
            <textarea
              rows={2}
              required
              minLength={10}
              value={setupThesis}
              onChange={(e) => setSetupThesis(e.target.value)}
              placeholder="e.g., Swept Asia low in NY Killzone + bullish FVG displacement on 15m"
              className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-slate-300 font-medium">
              Invalidation / Abort Condition <span className="text-slate-500">(min 5 chars)</span>
            </span>
            <input
              type="text"
              required
              minLength={5}
              value={invalidationReason}
              onChange={(e) => setInvalidationReason(e.target.value)}
              placeholder="e.g., 15m candle close below bullish orderblock low"
              className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-slate-300 font-medium">Emotional State Check</span>
            <select
              value={emotionalState}
              onChange={(e) => setEmotionalState(e.target.value)}
              className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100"
            >
              {EMOTIONS.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.label} {em.safe ? '' : '(Blocked by Backend)'}
                </option>
              ))}
            </select>
          </label>

          {selectedEmotionMeta && !selectedEmotionMeta.safe && (
            <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/15 p-2.5 text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Submitting while {selectedEmotionMeta.id} will trigger a discipline rejection. Step
                away and wait until your execution state is objective.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[#263044] text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || previewRr === null}
              className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-45"
            >
              {submitting ? 'Validating...' : 'Approve Checklist & Unlock Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
