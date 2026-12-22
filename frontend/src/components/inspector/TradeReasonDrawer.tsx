import { useState, type CSSProperties } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  MessageSquarePlus,
  Play,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { buildEngineDiagnosticPrompt } from '../../services/commentStorage';
import type { ChartComment, EngineRun, TradeRecord } from '../../types/engine';
import {
  formatCurrency,
  formatDuration,
  formatPct,
  formatIstTimestamp,
  formatPrice,
} from '../../utils/formatters';

interface TradeReasonDrawerProps {
  width?: number;
  run: EngineRun;
  trade: TradeRecord | null;
  comments: ChartComment[];
  onClose: () => void;
  onJumpToTrade: (time: number) => void;
  onAskAboutTrade: (trade: TradeRecord) => void;
  onToggleResolveComment: (commentId: string) => void;
}

export function TradeReasonDrawer({
  width = 320,
  run,
  trade,
  comments,
  onClose,
  onJumpToTrade,
  onAskAboutTrade,
  onToggleResolveComment,
}: TradeReasonDrawerProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  if (!trade) {
    return (
      <aside
        style={{ '--inspector-w': `${width}px` } as CSSProperties}
        className="w-full md:w-[var(--inspector-w)] shrink-0 border-t md:border-t-0 md:border-l border-[var(--tv-border)] bg-[var(--tv-bg-panel)] flex flex-col justify-center items-center p-6 text-center text-[var(--tv-text-muted)] max-h-64 md:max-h-none"
      >
        <Sparkles className="w-8 h-8 text-[#2962ff]/70 mb-3" />
        <p className="text-sm font-medium text-[var(--tv-text-primary)]">Trade Reason Inspector</p>
        <p className="text-xs text-[var(--tv-text-muted)] mt-1.5 leading-relaxed">
          Click any <span className="text-[#089981]">BUY</span> /{' '}
          <span className="text-[#f23645]">EXIT</span> marker on the chart or a row in the
          Trade List below to inspect why your engine took the trade.
        </p>
      </aside>
    );
  }

  const tradeComments = comments.filter(
    (c) => c.tradeId === trade.id || c.time === trade.entryTime || c.time === trade.exitTime,
  );
  const entryBar = run.bars.find((b) => b.time === trade.entryTime);
  const isWin = trade.pnl >= 0;

  const handleCopyPrompt = async () => {
    const prompt = buildEngineDiagnosticPrompt({
      run,
      commentText: `Explain why ${trade.id} (${trade.side.toUpperCase()}) was entered and exited here, and whether any rule or filter failed.`,
      bar: entryBar,
      trade,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      // Clipboard may be restricted in headless contexts.
    }
  };

  return (
    <aside
      style={{ '--inspector-w': `${width}px` } as CSSProperties}
      className="w-full md:w-[var(--inspector-w)] shrink-0 border-t md:border-t-0 md:border-l border-[var(--tv-border)] bg-[var(--tv-bg-panel)] flex flex-col max-h-64 md:max-h-none overflow-y-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--tv-border)] bg-[var(--tv-bg-elevated)]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold text-[var(--tv-text-primary)]">
            {trade.id}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
              trade.side === 'long'
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
            }`}
          >
            {trade.side}
          </span>
          <span
            className={`font-mono text-xs font-semibold ${
              isWin ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isWin ? '+' : ''}
            {formatCurrency(trade.pnl)} ({formatPct(trade.pnlPct)})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-[#1e2536] text-slate-400 hover:text-slate-100"
          title="Close inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onJumpToTrade(trade.exitTime)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1f2838] border border-[#283247] text-slate-200 transition"
          >
            <Play className="w-3.5 h-3.5 text-sky-400" />
            Replay to Exit
          </button>
          <button
            type="button"
            onClick={() => onAskAboutTrade(trade)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-medium transition"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Comment / Ask Why
          </button>
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1f2838] border border-[#283247] text-slate-200 transition"
            title="Copy structured candle + trade + reason context for AI debugging"
          >
            {copiedPrompt ? (
              <>
                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                Copy AI Prompt
              </>
            )}
          </button>
        </div>

        {/* Execution Summary Grid */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#1e2536] bg-[#0f131b] p-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Entry</div>
            <div className="font-mono text-slate-100 mt-0.5">{formatPrice(trade.entryPrice)}</div>
            <div className="text-[11px] text-slate-400">{formatIstTimestamp(trade.entryTime)} IST</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Exit</div>
            <div className="font-mono text-slate-100 mt-0.5">{formatPrice(trade.exitPrice)}</div>
            <div className="text-[11px] text-slate-400">{formatIstTimestamp(trade.exitTime)} IST</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Duration · Qty</div>
            <div className="font-mono text-slate-200 mt-0.5">
              {formatDuration(trade.exitTime - trade.entryTime)} · {trade.qty}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Costs (Fee+Slip)</div>
            <div className="font-mono text-slate-200 mt-0.5">
              {formatCurrency(trade.fee + trade.slippage)}
            </div>
          </div>
          {(trade.mae !== undefined || trade.mfe !== undefined) && (
            <div className="col-span-2 pt-1.5 border-t border-[#1e2536] flex justify-between text-[11px]">
              <span className="text-slate-400">
                MAE: <strong className="text-rose-400 font-mono">{formatCurrency(trade.mae ?? 0)}</strong>
              </span>
              <span className="text-slate-400">
                MFE: <strong className="text-emerald-400 font-mono">{formatCurrency(trade.mfe ?? 0)}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Entry Basis (Buy Reason) */}
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Why Engine Entered ({trade.side === 'long' ? 'Buy' : 'Short'} Basis)
          </div>
          <p className="text-slate-200 leading-relaxed">{trade.entryReason}</p>
        </div>

        {/* Exit Basis (Sell Reason) */}
        <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            Why Engine Exited (Close Basis)
          </div>
          <p className="text-slate-200 leading-relaxed">{trade.exitReason}</p>
        </div>

        {/* Research Thesis */}
        {trade.researchBasis && (
          <div className="rounded-lg border border-[#1e2536] bg-[#0f131b] p-3 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Research Thesis / Signal Family
            </div>
            <p className="text-slate-300 leading-relaxed">{trade.researchBasis}</p>
          </div>
        )}

        {/* Rule & Indicator Evidence Checklist */}
        {trade.evidence && trade.evidence.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Decision Evidence Checklist
            </div>
            <div className="space-y-1.5">
              {trade.evidence.map((ev, i) => (
                <div
                  key={`${ev.label}-${i}`}
                  className="flex items-start justify-between gap-2 rounded border border-[#1e2536] bg-[#0f131b] px-2.5 py-2"
                >
                  <div className="flex items-start gap-2">
                    {ev.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span className="text-slate-200 font-medium">{ev.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 text-right">
                    {ev.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Linked Comments / Bug Notes */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Pinned Notes on This Trade ({tradeComments.length})
            </span>
          </div>
          {tradeComments.length === 0 ? (
            <p className="text-slate-500 italic">
              No comments pinned yet. Click &ldquo;Comment / Ask Why&rdquo; above to log a bug or question.
            </p>
          ) : (
            <div className="space-y-2">
              {tradeComments.map((cmt) => (
                <div
                  key={cmt.id}
                  className="rounded-lg border border-[#263044] bg-[#111622] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] uppercase font-semibold">
                      {cmt.category}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleResolveComment(cmt.id)}
                      className={`text-[10px] px-1.5 py-0.5 rounded border ${
                        cmt.resolved
                          ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                          : 'border-slate-600 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cmt.resolved ? 'Resolved' : 'Mark Resolved'}
                    </button>
                  </div>
                  <p className="text-slate-200 leading-relaxed">{cmt.text}</p>
                  {cmt.engineReply && (
                    <div className="rounded bg-[#0b0e14] border border-[#1e2536] p-2 text-slate-300">
                      <span className="text-[10px] uppercase text-sky-400 font-semibold block mb-0.5">
                        Diagnostic Answer
                      </span>
                      {cmt.engineReply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
