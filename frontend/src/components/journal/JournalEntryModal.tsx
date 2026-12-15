import { useRef, useState } from 'react';
import { BookOpen, ImagePlus, Trash2, X } from 'lucide-react';
import type { JournalEntry, UpdateJournalEntryPayload } from '../../services/apiClient';
import { formatPrice } from '../../utils/formatters';

interface JournalEntryModalProps {
  entry: JournalEntry;
  onSave: (entryId: string, payload: UpdateJournalEntryPayload) => Promise<boolean>;
  onClose: () => void;
}

const PRESET_TAGS = [
  'DISCRETIONARY',
  'EMA_CROSS',
  'FVG_SWEEP',
  'BREAKOUT',
  'MEAN_REVERSION',
  'KILLZONE_REVERSAL',
];

const MAX_UPLOAD_BYTES = 350 * 1024;

export function JournalEntryModal({ entry, onSave, onClose }: JournalEntryModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [strategyTag, setStrategyTag] = useState(entry.strategyTag || 'DISCRETIONARY');
  const [entryRationale, setEntryRationale] = useState(entry.entryRationale ?? '');
  const [exitRationale, setExitRationale] = useState(entry.exitRationale ?? '');
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [screenshotData, setScreenshotData] = useState<string>(entry.screenshotData ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFileChange = (file?: File) => {
    setError(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Only PNG, JPEG, or WebP screenshots are allowed.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Screenshot must be <= 350 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const ok = await onSave(entry.id, {
        strategyTag: strategyTag.trim() || 'DISCRETIONARY',
        entryRationale,
        exitRationale,
        notes,
        screenshotData,
      });
      if (ok) {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save journal entry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[#263044] bg-[#0b0e14] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1e2536] flex items-center justify-between bg-[#0f131b]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Trade Journal · {entry.symbol} ({entry.side})
              </h2>
              <div className="text-[11px] font-mono text-slate-400">
                Entry {formatPrice(entry.avgEntryPrice)} → Exit{' '}
                {entry.avgExitPrice ? formatPrice(entry.avgExitPrice) : '—'} · Net{' '}
                <span className={entry.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {entry.netPnl >= 0 ? '+' : ''}${entry.netPnl.toFixed(2)}
                </span>{' '}
                · Session {entry.sessionName} · Discipline {entry.disciplineScore}/100
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto"
        >
          {entry.ruleViolations.length > 0 && (
            <div className="flex flex-wrap gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200 font-mono text-[11px]">
              {entry.ruleViolations.map((v) => (
                <span
                  key={v}
                  className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/35"
                >
                  {v}
                </span>
              ))}
            </div>
          )}

          {/* Strategy Tag */}
          <div className="space-y-1.5">
            <span className="text-slate-300 font-medium">Strategy Tag</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setStrategyTag(tag)}
                  className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                    strategyTag === tag
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-[#141a26] border-[#263044] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={64}
              value={strategyTag}
              onChange={(e) => setStrategyTag(e.target.value)}
              className="w-full rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-slate-300 font-medium">Entry Rationale</span>
              <textarea
                rows={2}
                value={entryRationale}
                onChange={(e) => setEntryRationale(e.target.value)}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-slate-300 font-medium">Exit Rationale</span>
              <textarea
                rows={2}
                value={exitRationale}
                onChange={(e) => setExitRationale(e.target.value)}
                className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-slate-300 font-medium">Execution & Psychology Notes</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What worked well? Any hesitation, FOMO, or plan improvements?"
              className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500"
            />
          </label>

          {/* Screenshot Upload & Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-medium">Trade Screenshot (PNG/JPEG/WebP)</span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleFileChange(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#141a26] hover:bg-[#1c2436] border border-[#263044] text-slate-200"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                  Attach Screenshot
                </button>
                {screenshotData && (
                  <button
                    type="button"
                    onClick={() => setScreenshotData('')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
            {screenshotData && (
              <div className="rounded border border-[#263044] bg-[#0f131b] p-2">
                <img
                  src={screenshotData}
                  alt={`Screenshot for ${entry.symbol}`}
                  className="max-h-44 rounded mx-auto object-contain"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#1e2536]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[#263044] text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-45"
            >
              {saving ? 'Saving...' : 'Save Journal Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
