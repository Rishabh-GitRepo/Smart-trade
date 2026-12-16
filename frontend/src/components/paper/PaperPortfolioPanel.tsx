import { lazy, Suspense, useState } from 'react';
import { BookOpen, Image, XCircle } from 'lucide-react';
import type {
  JournalEntry,
  PaperAccountSummary,
  PortfolioAnalytics,
} from '../../services/apiClient';
import { computeUnrealizedPnlClient } from '../../utils/paperSizing';
import { formatPrice } from '../../utils/formatters';

const PortfolioAnalyticsView = lazy(() =>
  import('../journal/PortfolioAnalyticsView').then((m) => ({
    default: m.PortfolioAnalyticsView,
  })),
);

const MarketIntelligenceView = lazy(() =>
  import('../quant/MarketIntelligenceView').then((m) => ({
    default: m.MarketIntelligenceView,
  })),
);

interface PaperPortfolioPanelProps {
  summary: PaperAccountSummary | null;
  journalEntries: JournalEntry[];
  analytics: PortfolioAnalytics | null;
  livePrices: Record<string, { price?: number }>;
  accessToken?: string;
  selectedSymbol?: string;
  selectedTimeframe?: string;
  onCancelOrder: (orderId: string) => void;
  onClosePosition: (positionId: string) => void;
  onEditJournalEntry: (entry: JournalEntry) => void;
}

type PortfolioTab =
  | 'positions'
  | 'orders'
  | 'fills'
  | 'closed'
  | 'journal'
  | 'analytics'
  | 'intelligence';

export function PaperPortfolioPanel({
  summary,
  journalEntries,
  analytics,
  livePrices,
  accessToken,
  selectedSymbol,
  selectedTimeframe,
  onCancelOrder,
  onClosePosition,
  onEditJournalEntry,
}: PaperPortfolioPanelProps) {
  const [tab, setTab] = useState<PortfolioTab>('positions');

  const openPositions = summary?.openPositions ?? [];
  const orders = summary?.orders ?? [];
  const fills = summary?.recentFills ?? [];
  const closedPositions = summary?.closedPositions ?? [];

  const totalUnrealized = openPositions.reduce((acc, p) => {
    const mark = livePrices[p.symbol]?.price ?? p.avgEntryPrice;
    return acc + computeUnrealizedPnlClient(p.side, p.qty, p.avgEntryPrice, mark);
  }, 0);

  return (
    <section className="h-full bg-[#131722] flex flex-col">
      {/* Header Tabs */}
      <div className="px-3 py-1.5 border-b border-[#1e2536] flex flex-wrap items-center justify-between gap-2 bg-[#0f131b]">
        <div className="flex items-center gap-1.5 text-xs">
          {(
            [
              ['positions', `Open Positions (${openPositions.length})`],
              ['orders', `Orders (${orders.length})`],
              ['fills', `Fills (${fills.length})`],
              ['closed', `Closed Trades (${closedPositions.length})`],
              ['journal', `Journal (${journalEntries.length})`],
              ['analytics', 'Analytics'],
              ['intelligence', 'Intelligence'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
                tab === id
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {summary && (
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span className="text-slate-400">
              Balance:{' '}
              <strong className="text-slate-200">${summary.account.balance.toFixed(2)}</strong>
            </span>
            <span className="text-slate-400">
              Unrealized:{' '}
              <strong className={totalUnrealized >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {totalUnrealized >= 0 ? '+' : ''}
                ${totalUnrealized.toFixed(2)}
              </strong>
            </span>
            <span className="text-slate-400">
              Equity:{' '}
              <strong className="text-slate-100">
                ${(summary.account.balance + totalUnrealized).toFixed(2)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Table Body */}
      <div className="flex-1 overflow-auto text-xs">
        {tab === 'positions' && (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0d111a] text-[10px] uppercase text-slate-400 border-b border-[#1e2536]">
              <tr>
                <th className="px-3 py-1.5">Symbol</th>
                <th className="px-3 py-1.5">Side</th>
                <th className="px-3 py-1.5">Qty</th>
                <th className="px-3 py-1.5">Entry</th>
                <th className="px-3 py-1.5">Mark</th>
                <th className="px-3 py-1.5">SL / TP</th>
                <th className="px-3 py-1.5">Unrealized P&L</th>
                <th className="px-3 py-1.5">Fees / Funding</th>
                <th className="px-3 py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b28] font-mono text-[11px]">
              {openPositions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-slate-500 font-sans">
                    No open paper positions.
                  </td>
                </tr>
              ) : (
                openPositions.map((p) => {
                  const mark = livePrices[p.symbol]?.price ?? p.avgEntryPrice;
                  const unreal = computeUnrealizedPnlClient(p.side, p.qty, p.avgEntryPrice, mark);
                  return (
                    <tr key={p.id} className="hover:bg-[#121722]">
                      <td className="px-3 py-1.5 font-semibold text-slate-100">{p.symbol}</td>
                      <td
                        className={`px-3 py-1.5 font-semibold ${
                          p.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {p.side}
                      </td>
                      <td className="px-3 py-1.5">{p.qty}</td>
                      <td className="px-3 py-1.5">{formatPrice(p.avgEntryPrice)}</td>
                      <td className="px-3 py-1.5">{formatPrice(mark)}</td>
                      <td className="px-3 py-1.5 text-slate-400">
                        {p.sl ? formatPrice(p.sl) : '—'} / {p.tp ? formatPrice(p.tp) : '—'}
                      </td>
                      <td
                        className={`px-3 py-1.5 ${
                          unreal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {unreal >= 0 ? '+' : ''}${unreal.toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5 text-slate-400">
                        ${p.feesTotal.toFixed(2)} / ${p.fundingTotal.toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => onClosePosition(p.id)}
                          className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-sans text-[11px]"
                        >
                          Close Mkt
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {tab === 'orders' && (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0d111a] text-[10px] uppercase text-slate-400 border-b border-[#1e2536]">
              <tr>
                <th className="px-3 py-1.5">Symbol</th>
                <th className="px-3 py-1.5">Type</th>
                <th className="px-3 py-1.5">Side</th>
                <th className="px-3 py-1.5">Qty</th>
                <th className="px-3 py-1.5">Price / Trigger</th>
                <th className="px-3 py-1.5">SL / TP</th>
                <th className="px-3 py-1.5">Status</th>
                <th className="px-3 py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b28] font-mono text-[11px]">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500 font-sans">
                    No paper orders yet.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#121722]">
                    <td className="px-3 py-1.5 text-slate-100">{o.symbol}</td>
                    <td className="px-3 py-1.5">{o.orderType}</td>
                    <td
                      className={`px-3 py-1.5 ${
                        o.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {o.side}
                    </td>
                    <td className="px-3 py-1.5">
                      {o.qtyFilled}/{o.qtyRequested}
                    </td>
                    <td className="px-3 py-1.5">
                      {o.priceRequested
                        ? formatPrice(o.priceRequested)
                        : o.triggerPrice
                          ? formatPrice(o.triggerPrice)
                          : 'MKT'}
                    </td>
                    <td className="px-3 py-1.5 text-slate-400">
                      {o.stopLoss ? formatPrice(o.stopLoss) : '—'} /{' '}
                      {o.takeProfit ? formatPrice(o.takeProfit) : '—'}
                    </td>
                    <td className="px-3 py-1.5 text-slate-300">{o.status}</td>
                    <td className="px-3 py-1.5 text-right">
                      {o.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => onCancelOrder(o.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a2233] hover:bg-rose-500/20 border border-[#2a3650] text-slate-300 hover:text-rose-200 font-sans"
                        >
                          <XCircle className="w-3 h-3" />
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'fills' && (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0d111a] text-[10px] uppercase text-slate-400 border-b border-[#1e2536]">
              <tr>
                <th className="px-3 py-1.5">Symbol</th>
                <th className="px-3 py-1.5">Side</th>
                <th className="px-3 py-1.5">Qty</th>
                <th className="px-3 py-1.5">Fill Price</th>
                <th className="px-3 py-1.5">Fee</th>
                <th className="px-3 py-1.5">Slippage</th>
                <th className="px-3 py-1.5">Realized P&L</th>
                <th className="px-3 py-1.5">Time (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b28] font-mono text-[11px]">
              {fills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500 font-sans">
                    No executions recorded yet.
                  </td>
                </tr>
              ) : (
                fills.map((f) => (
                  <tr key={f.id} className="hover:bg-[#121722]">
                    <td className="px-3 py-1.5 text-slate-100">{f.symbol}</td>
                    <td
                      className={`px-3 py-1.5 ${
                        f.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {f.side}
                    </td>
                    <td className="px-3 py-1.5">{f.qty}</td>
                    <td className="px-3 py-1.5">{formatPrice(f.price)}</td>
                    <td className="px-3 py-1.5 text-slate-400">${f.fee.toFixed(4)}</td>
                    <td className="px-3 py-1.5 text-slate-400">${f.slippage.toFixed(4)}</td>
                    <td
                      className={`px-3 py-1.5 ${
                        f.realizedPnl > 0
                          ? 'text-emerald-400'
                          : f.realizedPnl < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {f.realizedPnl >= 0 ? '+' : ''}${f.realizedPnl.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-slate-500">{f.executedAt}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'closed' && (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0d111a] text-[10px] uppercase text-slate-400 border-b border-[#1e2536]">
              <tr>
                <th className="px-3 py-1.5">Symbol</th>
                <th className="px-3 py-1.5">Side</th>
                <th className="px-3 py-1.5">Qty</th>
                <th className="px-3 py-1.5">Avg Entry</th>
                <th className="px-3 py-1.5">Avg Exit</th>
                <th className="px-3 py-1.5">Realized P&L</th>
                <th className="px-3 py-1.5">Fees</th>
                <th className="px-3 py-1.5">Funding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b28] font-mono text-[11px]">
              {closedPositions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500 font-sans">
                    No closed paper positions yet.
                  </td>
                </tr>
              ) : (
                closedPositions.map((p) => (
                  <tr key={p.id} className="hover:bg-[#121722]">
                    <td className="px-3 py-1.5 text-slate-100">{p.symbol}</td>
                    <td
                      className={`px-3 py-1.5 ${
                        p.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p.side}
                    </td>
                    <td className="px-3 py-1.5">{p.qty}</td>
                    <td className="px-3 py-1.5">{formatPrice(p.avgEntryPrice)}</td>
                    <td className="px-3 py-1.5">
                      {p.avgExitPrice ? formatPrice(p.avgExitPrice) : '—'}
                    </td>
                    <td
                      className={`px-3 py-1.5 ${
                        p.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p.realizedPnl >= 0 ? '+' : ''}${p.realizedPnl.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-slate-400">${p.feesTotal.toFixed(2)}</td>
                    <td className="px-3 py-1.5 text-slate-400">${p.fundingTotal.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'journal' && (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#0d111a] text-[10px] uppercase text-slate-400 border-b border-[#1e2536]">
              <tr>
                <th className="px-3 py-1.5">Symbol</th>
                <th className="px-3 py-1.5">Tag</th>
                <th className="px-3 py-1.5">Session</th>
                <th className="px-3 py-1.5">Net P&L</th>
                <th className="px-3 py-1.5">Discipline</th>
                <th className="px-3 py-1.5">Notes / Rationale</th>
                <th className="px-3 py-1.5">Shot</th>
                <th className="px-3 py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b28] font-mono text-[11px]">
              {journalEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500 font-sans">
                    Closed paper trades are automatically drafted into your trading journal.
                  </td>
                </tr>
              ) : (
                journalEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#121722]">
                    <td className="px-3 py-1.5 text-slate-100">
                      {entry.symbol} ·{' '}
                      <span
                        className={
                          entry.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {entry.side}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-sky-300">{entry.strategyTag}</td>
                    <td className="px-3 py-1.5 text-slate-400">{entry.sessionName}</td>
                    <td
                      className={`px-3 py-1.5 ${
                        entry.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {entry.netPnl >= 0 ? '+' : ''}${entry.netPnl.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5">{entry.disciplineScore}/100</td>
                    <td className="px-3 py-1.5 font-sans text-slate-300 max-w-xs truncate">
                      {entry.notes || entry.entryRationale || '—'}
                    </td>
                    <td className="px-3 py-1.5">
                      {entry.screenshotData ? (
                        <Image className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => onEditJournalEntry(entry)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-sans text-[11px]"
                      >
                        <BookOpen className="w-3 h-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'analytics' && (
          <Suspense fallback={<div className="p-4 text-xs text-[#787b86]">Loading analytics...</div>}>
            <PortfolioAnalyticsView analytics={analytics} />
          </Suspense>
        )}

        {tab === 'intelligence' && (
          <Suspense fallback={<div className="p-4 text-xs text-[#787b86]">Loading market intelligence...</div>}>
            <MarketIntelligenceView
              accessToken={accessToken}
              symbol={selectedSymbol ?? 'BTCUSDT'}
              timeframe={selectedTimeframe ?? '15m'}
            />
          </Suspense>
        )}
      </div>
    </section>
  );
}
