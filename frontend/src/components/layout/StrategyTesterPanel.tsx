import { useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  ListChecks,
  MessageSquare,
  Trash2,
} from 'lucide-react';
import type {
  BacktestMetrics,
  ChartComment,
  EquityPoint,
  SkippedSignal,
  TradeRecord,
} from '../../types/engine';
import {
  formatCurrency,
  formatPct,
  formatPrice,
  formatIstTimestamp,
} from '../../utils/formatters';
import { EquityCurveChart } from '../chart/EquityCurveChart';

type TesterTab = 'overview' | 'trades' | 'comments' | 'skipped';

interface StrategyTesterPanelProps {
  metrics: BacktestMetrics;
  initialCapital: number;
  visibleEquity: EquityPoint[];
  visibleTrades: TradeRecord[];
  visibleSkipped: SkippedSignal[];
  comments: ChartComment[];
  selectedTradeId: string | null;
  onSelectTrade: (trade: TradeRecord) => void;
  onJumpToTime: (time: number) => void;
  onToggleResolveComment: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
}

export function StrategyTesterPanel({
  metrics,
  initialCapital,
  visibleEquity,
  visibleTrades,
  visibleSkipped,
  comments,
  selectedTradeId,
  onSelectTrade,
  onJumpToTime,
  onToggleResolveComment,
  onDeleteComment,
}: StrategyTesterPanelProps) {
  const [activeTab, setActiveTab] = useState<TesterTab>('trades');

  const tabs: { id: TesterTab; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview & Equity', icon: <Activity className="w-3.5 h-3.5" /> },
    {
      id: 'trades',
      label: 'Trade Reasons',
      count: visibleTrades.length,
      icon: <ListChecks className="w-3.5 h-3.5" />,
    },
    {
      id: 'comments',
      label: 'Chart Notes & Bugs',
      count: comments.length,
      icon: <MessageSquare className="w-3.5 h-3.5" />,
    },
    {
      id: 'skipped',
      label: 'Skipped Signals',
      count: visibleSkipped.length,
      icon: <Ban className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <section className="h-[260px] border-t border-[#1e2536] bg-[#0b0e14] flex flex-col">
      {/* Tab Header + Quick KPI Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 border-b border-[#1e2536] bg-[#0f131b]">
        <div className="flex items-center gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-sky-500 text-sky-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#1a2232] text-[10px] font-mono text-slate-300">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Live Replay KPI Strip */}
        <div className="hidden xl:flex items-center gap-5 text-xs font-mono py-1.5">
          <span>
            Net:{' '}
            <strong className={metrics.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {metrics.netProfit >= 0 ? '+' : ''}
              {formatCurrency(metrics.netProfit)} ({formatPct(metrics.netProfitPct)})
            </strong>
          </span>
          <span>
            Win Rate: <strong className="text-slate-100">{metrics.winRatePct.toFixed(1)}%</strong>
          </span>
          <span>
            PF:{' '}
            <strong className="text-slate-100">
              {Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞'}
            </strong>
          </span>
          <span>
            Max DD: <strong className="text-amber-400">{metrics.maxDrawdownPct.toFixed(2)}%</strong>
          </span>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'overview' && (
          <div className="h-full grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-4 border-r border-[#1e2536] p-3 grid grid-cols-2 gap-2.5 text-xs content-start">
              <MetricCard
                label="Net Profit"
                value={`${metrics.netProfit >= 0 ? '+' : ''}${formatCurrency(metrics.netProfit)}`}
                sub={formatPct(metrics.netProfitPct)}
                tone={metrics.netProfit >= 0 ? 'good' : 'bad'}
              />
              <MetricCard
                label="Profit Factor"
                value={Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞'}
                sub={`${metrics.winningTrades}W / ${metrics.losingTrades}L`}
                tone={metrics.profitFactor >= 1.2 ? 'good' : 'neutral'}
              />
              <MetricCard
                label="Max Drawdown"
                value={`${metrics.maxDrawdownPct.toFixed(2)}%`}
                sub="Peak-to-trough"
                tone="warn"
              />
              <MetricCard
                label="Expectancy / Trade"
                value={formatCurrency(metrics.expectancy)}
                sub={`Avg Win ${formatCurrency(metrics.avgWin)}`}
                tone={metrics.expectancy >= 0 ? 'good' : 'bad'}
              />
              <MetricCard
                label="Total Costs"
                value={formatCurrency(metrics.totalFees + metrics.totalSlippage)}
                sub={`Fee ${formatCurrency(metrics.totalFees)} + Slip ${formatCurrency(metrics.totalSlippage)}`}
                tone="neutral"
              />
              <MetricCard
                label="Avg Loss"
                value={formatCurrency(metrics.avgLoss)}
                sub={`${metrics.totalTrades} closed`}
                tone="bad"
              />
            </div>
            <div className="lg:col-span-8 h-full">
              <EquityCurveChart points={visibleEquity} initialCapital={initialCapital} />
            </div>
          </div>
        )}

        {activeTab === 'trades' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0f131b] text-slate-400 border-b border-[#1e2536] text-[11px] uppercase">
              <tr>
                <th className="px-3 py-2">Trade</th>
                <th className="px-3 py-2">Side</th>
                <th className="px-3 py-2">Entry → Exit</th>
                <th className="px-3 py-2 text-right">PnL</th>
                <th className="px-3 py-2">Buy Basis (Why Entered)</th>
                <th className="px-3 py-2">Sell Basis (Why Exited)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161c28]">
              {visibleTrades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No closed trades up to this replay candle yet. Step forward to inspect trades.
                  </td>
                </tr>
              ) : (
                visibleTrades.map((t) => {
                  const isSelected = t.id === selectedTradeId;
                  const isWin = t.pnl >= 0;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onSelectTrade(t)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? 'bg-sky-500/15 hover:bg-sky-500/20'
                          : 'hover:bg-[#131823]'
                      }`}
                    >
                      <td className="px-3 py-2 font-mono font-semibold text-slate-200 whitespace-nowrap">
                        {t.id}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            t.side === 'long'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-orange-500/15 text-orange-400'
                          }`}
                        >
                          {t.side}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                        {formatPrice(t.entryPrice)} → {formatPrice(t.exitPrice)}
                        <div className="text-[10px] text-slate-500">
                          {formatIstTimestamp(t.entryTime)} IST
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-semibold whitespace-nowrap ${
                          isWin ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isWin ? '+' : ''}
                        {formatCurrency(t.pnl)}
                        <div className="text-[10px] font-normal">
                          {formatPct(t.pnlPct)}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-300 max-w-[260px] truncate" title={t.entryReason}>
                        {t.entryReason}
                      </td>
                      <td className="px-3 py-2 text-slate-400 max-w-[240px] truncate" title={t.exitReason}>
                        {t.exitReason}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'comments' && (
          <div className="p-3 space-y-2 text-xs">
            {comments.length === 0 ? (
              <div className="py-8 text-center text-slate-500">
                No chart notes yet. Turn on &ldquo;Pin Comment&rdquo; or Shift+Click any candle to log a question or bug.
              </div>
            ) : (
              comments.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#1e2536] bg-[#0f131b] p-3"
                >
                  <div
                    onClick={() => onJumpToTime(c.time)}
                    className="flex-1 cursor-pointer space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold uppercase">
                        {c.category}
                      </span>
                      <span className="font-mono text-sky-400">
                        {formatIstTimestamp(c.time)} IST
                      </span>
                      {c.tradeId && (
                        <span className="font-mono text-slate-400">· {c.tradeId}</span>
                      )}
                      {c.resolved && (
                        <span className="flex items-center gap-1 text-emerald-400 text-[10px]">
                          <CheckCircle2 className="w-3 h-3" /> Resolved
                        </span>
                      )}
                    </div>
                    <p className="text-slate-200">{c.text}</p>
                    {c.engineReply && (
                      <p className="text-slate-400 border-l-2 border-sky-500/50 pl-2">
                        {c.engineReply}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleResolveComment(c.id)}
                      className="px-2 py-1 rounded border border-[#283247] text-[11px] text-slate-300 hover:bg-[#1a2232]"
                    >
                      {c.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteComment(c.id)}
                      className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-[#1a2232]"
                      title="Delete comment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'skipped' && (
          <div className="p-3 space-y-2 text-xs">
            {visibleSkipped.length === 0 ? (
              <div className="py-8 text-center text-slate-500">
                No skipped signals recorded up to this candle.
              </div>
            ) : (
              visibleSkipped.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onJumpToTime(s.time)}
                  className="cursor-pointer rounded-lg border border-[#1e2536] bg-[#0f131b] hover:bg-[#141a26] p-3 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-200 font-semibold">{s.id}</span>
                      <span className="font-mono text-sky-400">
                        {formatIstTimestamp(s.time)} IST
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-700/40 text-slate-300 text-[10px] uppercase">
                        {s.side} blocked
                      </span>
                    </div>
                    <p className="text-slate-300">{s.reason}</p>
                  </div>
                  {s.ruleBlockedBy && (
                    <span className="font-mono text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded shrink-0">
                      {s.ruleBlockedBy}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'good' | 'bad' | 'warn' | 'neutral';
}) {
  const valueClass =
    tone === 'good'
      ? 'text-emerald-400'
      : tone === 'bad'
        ? 'text-rose-400'
        : tone === 'warn'
          ? 'text-amber-400'
          : 'text-slate-100';

  return (
    <div className="rounded-lg border border-[#1e2536] bg-[#0f131b] p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`font-mono text-sm font-semibold mt-0.5 ${valueClass}`}>{value}</div>
      <div className="text-[10px] text-slate-400 mt-0.5 truncate">{sub}</div>
    </div>
  );
}
