import { useEffect, useState } from 'react';
import { FlaskConical, Play, ShieldCheck, X } from 'lucide-react';
import {
  fetchQuantExperiments,
  fetchQuantStrategies,
  runQuantBacktest,
  type AuthSession,
  type BacktestResponse,
  type QuantStrategyMeta,
  type SavedExperimentSummary,
} from '../../services/apiClient';

interface QuantLabModalProps {
  authSession: AuthSession | null;
  defaultSymbol: string;
  defaultTimeframe: string;
  onOpenAuth: () => void;
  onClose: () => void;
}

export function QuantLabModal({
  authSession,
  defaultSymbol,
  defaultTimeframe,
  onOpenAuth,
  onClose,
}: QuantLabModalProps) {
  const [strategies, setStrategies] = useState<QuantStrategyMeta[]>([]);
  const [experiments, setExperiments] = useState<SavedExperimentSummary[]>([]);
  const [strategyCode, setStrategyCode] = useState('EMA_CROSS');
  const [symbol, setSymbol] = useState(defaultSymbol || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState(defaultTimeframe || '15m');
  const [fastPeriod, setFastPeriod] = useState('8');
  const [slowPeriod, setSlowPeriod] = useState('21');
  const [feeBps, setFeeBps] = useState('5');
  const [slippageBps, setSlippageBps] = useState('2');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResponse | null>(null);

  useEffect(() => {
    const token = authSession?.accessToken;
    if (!token) return;
    let cancelled = false;
    Promise.all([fetchQuantStrategies(token), fetchQuantExperiments(token)])
      .then(([strats, exps]) => {
        if (cancelled) return;
        setStrategies(strats);
        setExperiments(exps);
      })
      .catch(() => {
        // Ignore background load error until explicit run.
      });
    return () => {
      cancelled = true;
    };
  }, [authSession?.accessToken]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = authSession?.accessToken;
    if (!token) {
      onOpenAuth();
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const params: Record<string, number> =
        strategyCode === 'EMA_CROSS'
          ? { fast_period: Number(fastPeriod), slow_period: Number(slowPeriod) }
          : { rsi_period: Number(fastPeriod) || 14, oversold: 30, overbought: 70 };
      const res = await runQuantBacktest(token, {
        strategyCode,
        symbol,
        timeframe,
        limit: 500,
        takerFeeBps: Number(feeBps),
        slippageBps: Number(slippageBps),
        params,
      });
      setResult(res);
      const refreshed = await fetchQuantExperiments(token).catch(() => experiments);
      setExperiments(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest execution failed');
    } finally {
      setRunning(false);
    }
  };

  const curvePts = result?.equityCurve ?? [];
  const eqVals = curvePts.map((p) => p.equity);
  const minEq = eqVals.length > 0 ? Math.min(...eqVals) : 10000;
  const maxEq = eqVals.length > 0 ? Math.max(...eqVals) : 10000;
  const span = Math.max(1, maxEq - minEq);
  const polyline =
    curvePts.length > 1
      ? curvePts
          .map(
            (pt, i) =>
              `${((i / (curvePts.length - 1)) * 400).toFixed(1)},${(70 - ((pt.equity - minEq) / span) * 60).toFixed(1)}`,
          )
          .join(' ')
      : '0,35 400,35';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl rounded-xl border border-[#263044] bg-[#0b0e14] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 py-3 border-b border-[#1e2536] flex items-center justify-between bg-[#0f131b]">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Quantitative Research Engine · Anti-Lookahead Backtester & PBO Lab
              </h2>
              <p className="text-[11px] text-slate-400">
                Causal execution · Walk-Forward · Purged K-Fold CV · Monte Carlo · CSCV Overfitting Check
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {!authSession ? (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between">
              <span className="text-amber-200">
                Sign in to run reproducible backtests against stored PostgreSQL historical bars.
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1.5 rounded bg-sky-600 text-white font-semibold"
              >
                Sign In
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleRun}
              className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 rounded border border-[#1e2536] bg-[#0f131b] p-3"
            >
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-slate-400">Strategy</span>
                <select
                  value={strategyCode}
                  onChange={(e) => setStrategyCode(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2 py-1.5 text-slate-100"
                >
                  {(strategies.length > 0
                    ? strategies
                    : [
                        { code: 'EMA_CROSS', name: 'Causal EMA Cross + RSI Filter' },
                        { code: 'RSI_MEAN_REVERSION', name: 'Causal RSI Mean Reversion' },
                      ]
                  ).map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Symbol</span>
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2 py-1.5 font-mono text-slate-100"
                >
                  {['BTCUSDT', 'ETHUSDT', 'SOLUSDT'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Timeframe</span>
                <select
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2 py-1.5 font-mono text-slate-100"
                >
                  {['1m', '5m', '15m', '1h', '4h', '1d'].map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-slate-400">
                  {strategyCode === 'EMA_CROSS' ? 'Fast / Slow EMA' : 'RSI Period'}
                </span>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min="2"
                    value={fastPeriod}
                    onChange={(e) => setFastPeriod(e.target.value)}
                    className="w-full rounded bg-[#141a26] border border-[#263044] px-2 py-1.5 font-mono text-slate-100"
                  />
                  {strategyCode === 'EMA_CROSS' && (
                    <input
                      type="number"
                      min="5"
                      value={slowPeriod}
                      onChange={(e) => setSlowPeriod(e.target.value)}
                      className="w-full rounded bg-[#141a26] border border-[#263044] px-2 py-1.5 font-mono text-slate-100"
                    />
                  )}
                </div>
              </label>

              <div className="flex flex-col justify-end gap-1">
                <span className="text-slate-400">Fee/Slip (bps): {feeBps}/{slippageBps}</span>
                <div className="flex gap-1">
                  <input
                    type="number"
                    value={feeBps}
                    onChange={(e) => setFeeBps(e.target.value)}
                    className="w-12 rounded bg-[#141a26] border border-[#263044] px-1.5 py-1.5 font-mono text-slate-100"
                  />
                  <input
                    type="number"
                    value={slippageBps}
                    onChange={(e) => setSlippageBps(e.target.value)}
                    className="w-12 rounded bg-[#141a26] border border-[#263044] px-1.5 py-1.5 font-mono text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={running}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-45"
                  >
                    <Play className="w-3 h-3" />
                    {running ? '...' : 'Run'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-rose-200">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-3">
              {/* Top Net-of-Cost Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono">
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Net Return</div>
                  <div
                    className={`text-sm font-semibold ${
                      result.metrics.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {result.metrics.totalReturnPct >= 0 ? '+' : ''}
                    {result.metrics.totalReturnPct}%
                  </div>
                  <div className="text-[10px] text-slate-400">
                    ${result.metrics.netProfitUsd.toFixed(2)}
                  </div>
                </div>
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Win Rate / PF</div>
                  <div className="text-sm font-semibold text-slate-100">
                    {result.metrics.winRatePct}% / {result.metrics.profitFactor}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {result.metrics.tradesCount} trades
                  </div>
                </div>
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Sharpe / Max DD</div>
                  <div className="text-sm font-semibold text-sky-300">
                    {result.metrics.sharpeRatio} / -{result.metrics.maxDrawdownPct}%
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Sortino {result.metrics.sortinoRatio}
                  </div>
                </div>
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Walk-Forward OOS</div>
                  <div className="text-sm font-semibold text-slate-100">
                    {result.walkForward.meanOosReturnPct}%
                  </div>
                  <div className="text-[10px] text-slate-400">
                    OOS Sharpe {result.walkForward.meanOosSharpe}
                  </div>
                </div>
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Purged CV / MC P5</div>
                  <div className="text-sm font-semibold text-slate-100">
                    {result.purgedCv.meanOosSharpe} / {result.monteCarlo.p5ReturnPct}%
                  </div>
                  <div className="text-[10px] text-slate-400">
                    MC DD95 -{result.monteCarlo.p95MaxDrawdownPct}%
                  </div>
                </div>
                <div className="rounded border border-[#1e2536] bg-[#0f131b] p-2">
                  <div className="text-[10px] text-slate-500 font-sans">Overfit Risk (PBO)</div>
                  <div
                    className={`text-sm font-semibold ${
                      result.pboScore <= 0.35
                        ? 'text-emerald-400'
                        : result.pboScore <= 0.6
                          ? 'text-amber-300'
                          : 'text-rose-400'
                    }`}
                  >
                    {(result.pboScore * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    {result.isOosValidated ? 'OOS Validated' : 'Unvalidated'}
                  </div>
                </div>
              </div>

              {/* Equity Curve + Cost Breakdown */}
              <div className="rounded border border-[#1e2536] bg-[#0f131b] p-3">
                <div className="flex flex-wrap justify-between text-[11px] font-mono text-slate-400 mb-2">
                  <span>
                    Hash: <strong className="text-slate-200">{result.configHash.slice(0, 12)}</strong>{' '}
                    ({result.metrics.totalBars} bars)
                  </span>
                  <span>
                    Fees ${result.metrics.totalFeesUsd.toFixed(2)} · Slippage $
                    {result.metrics.totalSlippageUsd.toFixed(2)} · Funding $
                    {result.metrics.totalFundingUsd.toFixed(2)}
                  </span>
                </div>
                <svg viewBox="0 0 400 76" className="w-full h-20">
                  <polyline
                    fill="none"
                    stroke={result.metrics.netProfitUsd >= 0 ? '#22c55e' : '#ef4444'}
                    strokeWidth="2"
                    points={polyline}
                  />
                </svg>
              </div>
            </div>
          )}

          {/* Reproducible Saved Experiments */}
          {experiments.length > 0 && (
            <div className="rounded border border-[#1e2536] bg-[#0f131b] overflow-hidden">
              <div className="px-3 py-1.5 border-b border-[#1e2536] font-semibold text-slate-200">
                Saved Experiments ({experiments.length})
              </div>
              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-left border-collapse font-mono text-[11px]">
                  <thead className="bg-[#0b0e14] text-slate-400 text-[10px]">
                    <tr>
                      <th className="px-3 py-1">Strategy</th>
                      <th className="px-3 py-1">Pair</th>
                      <th className="px-3 py-1">Hash</th>
                      <th className="px-3 py-1">Return</th>
                      <th className="px-3 py-1">Sharpe</th>
                      <th className="px-3 py-1">PBO</th>
                      <th className="px-3 py-1">OOS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#151b28]">
                    {experiments.map((exp) => (
                      <tr key={exp.id}>
                        <td className="px-3 py-1 text-slate-200">{exp.strategyCode}</td>
                        <td className="px-3 py-1">
                          {exp.symbol} {exp.timeframe}
                        </td>
                        <td className="px-3 py-1 text-slate-400">{exp.configHash.slice(0, 10)}</td>
                        <td
                          className={`px-3 py-1 ${
                            (exp.metrics?.totalReturnPct ?? 0) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {exp.metrics?.totalReturnPct ?? 0}%
                        </td>
                        <td className="px-3 py-1">{exp.metrics?.sharpeRatio ?? 0}</td>
                        <td className="px-3 py-1">{(exp.pboScore * 100).toFixed(0)}%</td>
                        <td className="px-3 py-1">
                          {exp.isOosValidated ? (
                            <span className="text-emerald-400">PASS</span>
                          ) : (
                            <span className="text-amber-300">WARN</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
