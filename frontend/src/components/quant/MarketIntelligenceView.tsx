import { useState } from 'react';
import { AlertTriangle, BrainCircuit, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  analyzeMarketIntelligence,
  type MarketIntelligenceReport,
} from '../../services/apiClient';

interface MarketIntelligenceViewProps {
  accessToken?: string;
  symbol: string;
  timeframe: string;
}

export function MarketIntelligenceView({
  accessToken,
  symbol,
  timeframe,
}: MarketIntelligenceViewProps) {
  const [report, setReport] = useState<MarketIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!accessToken) {
      setError('Sign in to evaluate live statistical market intelligence.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await analyzeMarketIntelligence(accessToken, {
        symbol,
        timeframe,
        limit: 300,
      });
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Intelligence evaluation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-slate-200 font-semibold">
          <BrainCircuit className="w-4 h-4 text-sky-400" />
          <span>
            Statistical Regime & Calibrated Signal Intelligence ({symbol} · {timeframe})
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleAnalyze()}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium disabled:opacity-45"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : 'Analyze Regime'}
        </button>
      </div>

      {error && (
        <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-rose-200">
          {error}
        </div>
      )}

      {!report ? (
        <div className="rounded border border-[#1e2536] bg-[#0f131b] p-4 text-center text-slate-400">
          Click <strong>Analyze Regime</strong> to classify volatility, trend/momentum, market
          structure, recommended baseline strategy, and calibrated out-of-sample win probability.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-2.5">
          <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5 font-mono space-y-1">
            <div className="text-[10px] text-slate-500 font-sans">Detected Regime</div>
            <div className="text-xs font-semibold text-sky-300">{report.regimeLabel}</div>
            <div className="text-[11px] text-slate-300">
              Trend: {report.trendState} · Vol: {report.volatilityState}
            </div>
            <div className="text-[10px] text-slate-400">Structure: {report.structureBias}</div>
          </div>

          <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5 font-mono space-y-1">
            <div className="text-[10px] text-slate-500 font-sans">Selected Strategy</div>
            <div className="text-xs font-semibold text-emerald-300">
              {report.recommendedStrategy}
            </div>
            <div className="text-[10px] font-sans text-slate-400">
              {report.selectionReason || 'Regime-aligned baseline selector'}
            </div>
          </div>

          <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2.5 font-mono space-y-1">
            <div className="text-[10px] text-slate-500 font-sans">Calibrated OOS Win Prob</div>
            <div className="text-sm font-semibold text-slate-100">
              {(report.calibratedWinProb * 100).toFixed(1)}%
            </div>
            <div className="text-[10px] text-slate-400">
              95% CI [{(report.confidenceLow * 100).toFixed(1)}% –{' '}
              {(report.confidenceHigh * 100).toFixed(1)}%] · Brier {report.brierScore.toFixed(3)}
            </div>
          </div>

          <div
            className={`rounded border p-2.5 space-y-1 ${
              report.insufficientEvidence
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[11px]">
              {report.insufficientEvidence ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              {report.insufficientEvidence
                ? `Insufficient Evidence (n=${report.oosSampleCount})`
                : `OOS Validated (n=${report.oosSampleCount})`}
            </div>
            <div className="text-[11px] leading-snug">{report.evidenceSummary}</div>
          </div>
        </div>
      )}
    </div>
  );
}
