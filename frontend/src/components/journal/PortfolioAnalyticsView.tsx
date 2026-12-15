import type { PortfolioAnalytics } from '../../services/apiClient';

interface PortfolioAnalyticsViewProps {
  analytics: PortfolioAnalytics | null;
}

export function PortfolioAnalyticsView({ analytics }: PortfolioAnalyticsViewProps) {
  if (!analytics) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
        Sign in and close at least one simulated trade to inspect reconciled portfolio analytics.
      </div>
    );
  }

  const curve = analytics.equityCurve;
  const equities = curve.map((c) => c.equity);
  const minEq = equities.length > 0 ? Math.min(...equities) : analytics.initialBalance;
  const maxEq = equities.length > 0 ? Math.max(...equities) : analytics.initialBalance;
  const range = Math.max(1, maxEq - minEq);

  const svgPoints =
    curve.length > 1
      ? curve
          .map((pt, idx) => {
            const x = (idx / (curve.length - 1)) * 300;
            const y = 56 - ((pt.equity - minEq) / range) * 48;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : `0,30 300,30`;

  const kpis = [
    {
      label: 'Win Rate',
      value: `${analytics.winRatePct.toFixed(1)}%`,
      sub: `${analytics.wins}W / ${analytics.losses}L`,
      tone: analytics.winRatePct >= 50 ? 'text-emerald-400' : 'text-amber-300',
    },
    {
      label: 'Profit Factor',
      value: analytics.profitFactor.toFixed(2),
      sub: `Net $${analytics.netClosedPnl.toFixed(2)}`,
      tone: analytics.profitFactor >= 1.2 ? 'text-emerald-400' : 'text-slate-200',
    },
    {
      label: 'Expectancy',
      value: `${analytics.expectancyUsd >= 0 ? '+' : ''}$${analytics.expectancyUsd.toFixed(2)}`,
      sub: `${analytics.totalClosedTrades} closed`,
      tone: analytics.expectancyUsd >= 0 ? 'text-emerald-400' : 'text-rose-400',
    },
    {
      label: 'Sharpe / Sortino',
      value: `${analytics.sharpeRatio.toFixed(2)} / ${analytics.sortinoRatio.toFixed(2)}`,
      sub: `Max DD ${analytics.maxDrawdownPct.toFixed(2)}%`,
      tone: 'text-sky-300',
    },
    {
      label: 'Discipline Score',
      value: `${analytics.avgDisciplineScore.toFixed(1)}/100`,
      sub: `Fees $${analytics.totalFees.toFixed(2)} · FR $${analytics.totalFunding.toFixed(2)}`,
      tone: analytics.avgDisciplineScore >= 85 ? 'text-emerald-400' : 'text-amber-300',
    },
  ];

  return (
    <div className="p-3 space-y-3 text-xs">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded border border-[#1e2536] bg-[#0f131b] px-2.5 py-1.5 font-mono"
          >
            <div className="text-[10px] text-slate-500 font-sans">{k.label}</div>
            <div className={`text-sm font-semibold ${k.tone}`}>{k.value}</div>
            <div className="text-[10px] text-slate-400">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Equity Curve + Session Breakdown + Calendar Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Equity Curve */}
        <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-slate-200">Reconciled Equity Curve</span>
            <span className="font-mono text-slate-400">
              ${analytics.initialBalance.toFixed(0)} → ${analytics.currentEquity.toFixed(2)}
            </span>
          </div>
          <svg viewBox="0 0 300 64" className="w-full h-16">
            <polyline
              fill="none"
              stroke={analytics.currentEquity >= analytics.initialBalance ? '#22c55e' : '#ef4444'}
              strokeWidth="2"
              points={svgPoints}
            />
          </svg>
        </div>

        {/* Session Analysis */}
        <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5">
          <div className="font-semibold text-slate-200 text-[11px] mb-1.5">
            Trading Session Breakdown (UTC)
          </div>
          {analytics.sessionBreakdown.length === 0 ? (
            <div className="text-slate-500 text-[11px]">No closed trades yet.</div>
          ) : (
            <div className="space-y-1 font-mono text-[11px]">
              {analytics.sessionBreakdown.map((s) => (
                <div key={s.sessionName} className="flex items-center justify-between">
                  <span className="text-slate-300">
                    {s.sessionName} ({s.tradesCount})
                  </span>
                  <span className="text-slate-400">{s.winRatePct.toFixed(0)}% WR</span>
                  <span className={s.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {s.netPnl >= 0 ? '+' : ''}${s.netPnl.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Calendar Performance */}
        <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5">
          <div className="font-semibold text-slate-200 text-[11px] mb-1.5">
            UTC Daily Calendar P&L
          </div>
          {analytics.calendarDays.length === 0 ? (
            <div className="text-slate-500 text-[11px]">No calendar trade days recorded.</div>
          ) : (
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              {analytics.calendarDays.map((d) => (
                <div
                  key={d.dateUtc}
                  className={`rounded border px-2 py-1 ${
                    d.netPnl >= 0
                      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                  }`}
                >
                  <div>{d.dateUtc}</div>
                  <div>
                    {d.tradesCount}t · {d.netPnl >= 0 ? '+' : ''}${d.netPnl.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
