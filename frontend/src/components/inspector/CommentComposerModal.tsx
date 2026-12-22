import { useState } from 'react';
import { ClipboardCheck, Copy, MessageSquarePlus, X } from 'lucide-react';
import { buildEngineDiagnosticPrompt } from '../../services/commentStorage';
import type { CommentCategory, EngineRun } from '../../types/engine';
import { formatIstTimestamp, formatPrice } from '../../utils/formatters';

interface CommentComposerModalProps {
  run: EngineRun;
  target: { time: number; price?: number; tradeId?: string };
  onClose: () => void;
  onSave: (payload: {
    time: number;
    price?: number;
    tradeId?: string;
    category: CommentCategory;
    text: string;
    engineReply?: string;
  }) => void;
}

const CATEGORIES: { value: CommentCategory; label: string }[] = [
  { value: 'question', label: 'Question ("Why did it do this?")' },
  { value: 'bug', label: 'Engine Bug / Failure' },
  { value: 'upgrade-idea', label: 'Upgrade Idea (Steps 2–7)' },
  { value: 'hypothesis', label: 'Research Hypothesis' },
];

export function CommentComposerModal({
  run,
  target,
  onClose,
  onSave,
}: CommentComposerModalProps) {
  const [category, setCategory] = useState<CommentCategory>('question');
  const [text, setText] = useState('');
  const [engineReply, setEngineReply] = useState('');
  const [copied, setCopied] = useState(false);

  const bar = run.bars.find((b) => b.time === target.time);
  const trade = target.tradeId
    ? run.trades.find((t) => t.id === target.tradeId)
    : undefined;

  const handleCopyDiagnosticPrompt = async () => {
    const prompt = buildEngineDiagnosticPrompt({
      run,
      commentText:
        text.trim() ||
        'Why did my engine act (or fail) at this candle, and what rule should be upgraded?',
      bar,
      trade,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure.
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSave({
      time: target.time,
      price: target.price ?? bar?.close,
      tradeId: target.tradeId,
      category,
      text,
      engineReply,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#263044] bg-[#0f131b] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2536] bg-[#131823]">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Pin Comment / Ask Engine Why
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1e2536] text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
          {/* Context Badge */}
          <div className="rounded-lg border border-[#1e2536] bg-[#0b0e14] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-slate-300">
            <span>
              Candle:{' '}
              <strong className="font-mono text-slate-100">
                {formatIstTimestamp(target.time)} IST
              </strong>
              {(target.price ?? bar?.close) !== undefined && (
                <>
                  {' '}
                  @{' '}
                  <strong className="font-mono text-sky-400">
                    {formatPrice((target.price ?? bar?.close)!)}
                  </strong>
                </>
              )}
            </span>
            {trade && (
              <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono">
                Linked: {trade.id} ({trade.side.toUpperCase()})
              </span>
            )}
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Note Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CommentCategory)}
              className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              Your Comment / Question to Engine
            </label>
            <textarea
              rows={3}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='e.g. "Why did you buy right into resistance here? What research/indicator made you enter?"'
              className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              Diagnostic Answer / Resolution Note (optional)
            </label>
            <textarea
              rows={2}
              value={engineReply}
              onChange={(e) => setEngineReply(e.target.value)}
              placeholder="Paste AI explanation or your Step-2 fix note here..."
              className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#1e2536]">
            <button
              type="button"
              onClick={handleCopyDiagnosticPrompt}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#283247] bg-[#161c28] hover:bg-[#1f2838] text-slate-200 transition"
              title="Copies candle + indicators + trade reason + your question to paste into Claude/AI"
            >
              {copied ? (
                <>
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Prompt Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-sky-400" />
                  Copy AI Debug Prompt
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 rounded-md text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium transition"
              >
                Save Pin on Chart
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
