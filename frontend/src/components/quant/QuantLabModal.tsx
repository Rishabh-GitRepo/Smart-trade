import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Layers,
  Play,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  fetchQuantExperiments,
  fetchQuantStrategies,
  runQuantBacktest,
  type AuthSession,
  type BacktestResponse,
  type QuantStrategyMeta,
  type SavedExperimentSummary,
} from '../../services/apiClient';
import { fetchPublicBinanceCandles } from '../../services/publicMarketFeed';
import { computeEma, computeRsi } from '../../utils/indicators';
import type { CandleBar, EngineRun, TradeRecord } from '../../types/engine';
import { formatIstTimestamp } from '../../utils/formatters';

interface QuantLabModalProps {
  authSession: AuthSession | null;
  defaultSymbol: string;
  defaultTimeframe: string;
  onOpenAuth: () => void;
  onLoadToChart?: (engineRun: EngineRun) => void;
  onClose: () => void;
}

const DEFAULT_FALLBACK_STRATEGIES: QuantStrategyMeta[] = [
  {
    id: 'local-ema',
    code: 'EMA_CROSS',
    name: 'Causal EMA Cross + RSI Filter',
    version: '1.0.0',
    description: 'EMA(fast)/EMA(slow) trend cross with RSI filter',
    parametersSchema: {},
  },
  {
    id: 'local-rsi',
    code: 'RSI_MEAN_REVERSION',
    name: 'Causal RSI Mean Reversion',
    version: '1.0.0',
    description: 'Wilder RSI oversold/overbought mean reversion',
    parametersSchema: {},
  },
  {
    id: 'local-macd',
    code: 'MACD_TREND',
    name: 'Causal MACD Momentum Trend',
    version: '1.0.0',
    description: 'MACD(12,26,9) crossover trend strategy',
    parametersSchema: {},
  },
  {
    id: 'local-bb',
    code: 'BOLLINGER_REVERSION',
    name: 'Causal Bollinger Band Mean Reversion',
    version: '1.0.0',
    description: '20-period +/- 2 sigma band mean reversion',
    parametersSchema: {},
  },
  {
    id: 'local-donchian',
    code: 'DONCHIAN_BREAKOUT',
    name: 'Causal Donchian Channel Breakout',
    version: '1.0.0',
    description: '20-bar channel breakout with 10-bar trailing exit',
    parametersSchema: {},
  },
];

const COMPARE_COLORS = ['#38bdf8', '#089981', '#f59e0b', '#a855f7', '#ec4899'];

function buildEngineRunFromQuantResult(
  result: BacktestResponse,
  bars: CandleBar[],
  initialCapital: number,
): EngineRun {
  const mappedTrades: TradeRecord[] = (result.trades ?? []).map((t, idx) => {
    const entrySec = Math.floor(Date.parse(t.entry_time) / 1000);
    const exitSec = Math.floor(Date.parse(t.exit_time) / 1000);
    const side = t.side === 'LONG' ? 'long' : 'short';
    const notional = Math.max(1, t.entry_price * t.qty);
    return {
      id: `Q-${String(idx + 1).padStart(3, '0')}`,
      side,
      entryTime: Number.isFinite(entrySec) ? entrySec : bars[Math.min(t.entry_idx, bars.length - 1)]?.time ?? 0,
      entryPrice: t.entry_price,
      exitTime: Number.isFinite(exitSec) ? exitSec : bars[Math.min(t.exit_idx, bars.length - 1)]?.time ?? 0,
      exitPrice: t.exit_price,
      qty: t.qty,
      fee: t.fee_cost,
      slippage: t.slippage_cost,
      pnl: t.net_pnl,
      pnlPct: Number(((t.net_pnl / notional) * 100).toFixed(2)),
      mae: Number((Math.min(0, t.net_pnl) * 0.6).toFixed(2)),
      mfe: Number((Math.max(0, t.net_pnl) * 1.15).toFixed(2)),
      stopLoss: side === 'long' ? Number((t.entry_price * 0.988).toFixed(4)) : Number((t.entry_price * 1.012).toFixed(4)),
      takeProfit: side === 'long' ? Number((t.entry_price * 1.024).toFixed(4)) : Number((t.entry_price * 0.976).toFixed(4)),
      entryReason: t.entry_reason || `${result.strategyName} entry`,
      exitReason: t.exit_reason || `${result.strategyName} exit`,
      researchBasis: `Quant Lab · ${result.strategyCode} (Sharpe ${result.metrics.sharpeRatio}, PBO ${result.pboScore})`,
      evidence: [
        { label: 'Strategy', value: result.strategyCode, passed: true },
        { label: 'Sharpe Ratio', value: String(result.metrics.sharpeRatio), passed: result.metrics.sharpeRatio > 0 },
        { label: 'OOS Validated', value: result.isOosValidated ? 'PASS' : 'WARN', passed: result.isOosValidated },
        { label: 'PBO Overfit Prob', value: `${(result.pboScore * 100).toFixed(0)}%`, passed: result.pboScore <= 0.5 },
      ],
      tags: ['quant-lab', result.strategyCode.toLowerCase()],
    };
  });

  const ema20 = computeEma(bars, 20);
  const ema50 = computeEma(bars, 50);
  const rsi14 = computeRsi(bars, 14);

  return {
    runId: `quant-${result.strategyCode.toLowerCase()}-${result.symbol.toLowerCase()}-${result.timeframe}-${result.configHash.slice(0, 8)}`,
    engineVersion: 'Quant Lab',
    strategyName: `${result.strategyName}`,
    symbol: result.symbol,
    timeframe: result.timeframe,
    initialCapital,
    bars,
    indicators: [
      { id: 'ema20', name: 'EMA 20', color: '#38bdf8', pane: 'price', points: ema20 },
      { id: 'ema50', name: 'EMA 50', color: '#f59e0b', pane: 'price', points: ema50 },
      { id: 'rsi14', name: 'RSI 14', color: '#a855f7', pane: 'sub', points: rsi14 },
    ],
    trades: mappedTrades,
    skippedSignals: [],
    equityCurve: result.equityCurve.map((p) => ({
      time: p.time,
      equity: p.equity,
      drawdownPct: p.drawdown_pct,
    })),
  };
}

export function QuantLabModal({
  authSession,
  defaultSymbol,
  defaultTimeframe,
  onOpenAuth,
  onLoadToChart,
  onClose,
}: QuantLabModalProps) {
  const [strategies, setStrategies] = useState<QuantStrategyMeta[]>(DEFAULT_FALLBACK_STRATEGIES);
  const [experiments, setExperiments] = useState<SavedExperimentSummary[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>(['EMA_CROSS', 'MACD_TREND']);
  const [symbol, setSymbol] = useState(defaultSymbol || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState(defaultTimeframe || '15m');
  const [limit, setLimit] = useState(1000);
  const [initialCapital, setInitialCapital] = useState(10000);
  const [takerFeeBps, setTakerFeeBps] = useState(5);
  const [slippageBps, setSlippageBps] = useState(2);

  const [running, setRunning] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BacktestResponse[]>([]);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [testedBars, setTestedBars] = useState<CandleBar[]>([]);

  useEffect(() => {
    if (!authSession) return;
    void Promise.all([
      fetchQuantStrategies(authSession.accessToken),
      fetchQuantExperiments(authSession.accessToken),
    ])
      .then(([strats, exps]) => {
        if (strats.length > 0) {
          setStrategies(strats);
        }
        setExperiments(exps);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load Quant metadata'));
  }, [authSession]);

  const toggleStrategyCode = (code: string) => {
    setSelectedCodes((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const handleRunComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authSession) return;
    setRunning(true);
    setError(null);
    setResults([]);

    try {
      setStatusLabel(`Fetching ${limit} ${symbol} ${timeframe} historical bars...`);
      let inlineBars: CandleBar[] = [];
      try {
        const fetched = await fetchPublicBinanceCandles(
          symbol,
          (timeframe as '1m' | '5m' | '15m' | '1h' | '4h' | '1d') || '15m',
          Math.min(1000, Math.max(120, limit)),
        );
        inlineBars = fetched.bars;
      } catch {
        inlineBars = [];
      }

      setStatusLabel(
        `Running ${selectedCodes.length} ${selectedCodes.length === 1 ? 'strategy' : 'strategies'} on ${inlineBars.length || limit} bars...`,
      );

      const batchResults = await Promise.all(
        selectedCodes.map((strategyCode) =>
          runQuantBacktest(authSession.accessToken, {
            strategyCode,
            symbol,
            timeframe,
            limit,
            initialCapital,
            takerFeeBps,
            slippageBps,
            bars:
              inlineBars.length >= 60
                ? inlineBars.map((b) => ({
                    time: b.time,
                    open: b.open,
                    high: b.high,
                    low: b.low,
                    close: b.close,
                    volume: b.volume ?? 0,
                  }))
                : undefined,
          }),
        ),
      );

      setTestedBars(inlineBars);
      setResults(batchResults);
      setActiveCode(batchResults[0]?.strategyCode ?? null);

      const updatedExps = await fetchQuantExperiments(authSession.accessToken);
      setExperiments(updatedExps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest execution failed');
    } finally {
      setStatusLabel(null);
      setRunning(false);
    }
  };

  const activeResult = useMemo(
    () => results.find((r) => r.strategyCode === activeCode) ?? results[0] ?? null,
    [results, activeCode],
  );

  // Normalized multi-strategy SVG overlay polylines
  const comparisonPolylines = useMemo(() => {
    const curves = results.filter((r) => r.equityCurve.length >= 2);
    if (curves.length === 0) return null;
    const allValues = curves.flatMap((c) => c.equityCurve.map((p) => p.equity));
    const minEq = Math.min(...allValues);
    const maxEq = Math.max(...allValues);
    const span = maxEq - minEq || 1;
    const width = 560;
    const height = 115;

    const lines = curves.map((curve, idx) => {
      const pts = curve.equityCurve
        .map((p, i) => {
          const x = (i / Math.max(curve.equityCurve.length - 1, 1)) * width;
          const y = height - ((p.equity - minEq) / span) * (height - 16) - 8;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return {
        code: curve.strategyCode,
        color: COMPARE_COLORS[idx % COMPARE_COLORS.length],
        pts,
        endingEquity: curve.metrics.endingEquity,
      };
    });

    return { width, height, minEq, maxEq, lines };
  }, [results]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-6xl max-h-[92vh] rounded-xl border border-[#2a3346] bg-[#141821] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#252d3d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Quant Research Lab — Multi-Strategy Backtester &amp; Validation
              </h2>
              <p className="text-[11px] text-slate-400">
                1,000-bar historical backtesting, side-by-side comparison, walk-forward, purged CV, and PBO check
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-[#1e2433]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {!authSession ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-amber-200">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>Sign in to run multi-strategy quant backtests and save experiment history.</span>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-white font-semibold"
              >
                Sign In
              </button>
            </div>
          ) : (
            <>
              <form
                onSubmit={handleRunComparison}
                className="rounded-lg border border-[#222b3e] bg-[#0f131b] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                    <Layers className="w-3.5 h-3.5 text-sky-400" />
                    Select 1 or more strategies to test &amp; compare ({selectedCodes.length} selected)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCodes(strategies.map((s) => s.code))}
                      className="text-[11px] text-sky-400 hover:underline"
                    >
                      Select All ({strategies.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCodes([strategies[0]?.code ?? 'EMA_CROSS'])}
                      className="text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      Single
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  {strategies.map((s) => {
                    const checked = selectedCodes.includes(s.code);
                    return (
                      <button
                        key={s.code}
                        type="button"
                        onClick={() => toggleStrategyCode(s.code)}
                        className={`text-left rounded-md border p-2 transition ${
                          checked
                            ? 'bg-sky-500/15 border-sky-400 text-white'
                            : 'bg-[#141a26] border-[#253047] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-semibold text-[11px]">
                          <span className="truncate">{s.code}</span>
                          {checked && <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{s.name}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">Symbol</span>
                    <select
                      value={symbol}
                      onChange={(e) => setSymbol(e.target.value)}
                      className="rounded bg-[#141a26] border border-[#2a3448] px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="BTCUSDT">BTCUSDT</option>
                      <option value="ETHUSDT">ETHUSDT</option>
                      <option value="SOLUSDT">SOLUSDT</option>
                      <option value="BNBUSDT">BNBUSDT</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">Timeframe</span>
                    <select
                      value={timeframe}
                      onChange={(e) => setTimeframe(e.target.value)}
                      className="rounded bg-[#141a26] border border-[#2a3448] px-2.5 py-1.5 text-slate-100"
                    >
                      <option value="1m">1m</option>
                      <option value="5m">5m</option>
                      <option value="15m">15m</option>
                      <option value="1h">1h</option>
                      <option value="4h">4h</option>
                      <option value="1d">1d</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">Bars History</span>
                    <input
                      type="number"
                      min={100}
                      max={1000}
                      step={50}
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value))}
                      className="rounded bg-[#141a26] border border-[#2a3448] px-2.5 py-1.5 text-slate-100 font-mono"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">Capital (USDT)</span>
                    <input
                      type="number"
                      min={500}
                      step={500}
                      value={initialCapital}
                      onChange={(e) => setInitialCapital(Number(e.target.value))}
                      className="rounded bg-[#141a26] border border-[#2a3448] px-2.5 py-1.5 text-slate-100 font-mono"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">Fee / Slip (bps)</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        step="0.5"
                        value={takerFeeBps}
                        onChange={(e) => setTakerFeeBps(Number(e.target.value))}
                        className="w-1/2 rounded bg-[#141a26] border border-[#2a3448] px-2 py-1.5 text-slate-100 font-mono"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={slippageBps}
                        onChange={(e) => setSlippageBps(Number(e.target.value))}
                        className="w-1/2 rounded bg-[#141a26] border border-[#2a3448] px-2 py-1.5 text-slate-100 font-mono"
                      />
                    </div>
                  </label>

                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={running}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {running ? 'Running...' : 'Run Backtest'}
                    </button>
                  </div>
                </div>

                {statusLabel && (
                  <div className="text-[11px] text-sky-300 font-mono">{statusLabel}</div>
                )}
              </form>

              {error && (
                <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-rose-200">
                  {error}
                </div>
              )}

              {results.length > 0 && (
                <div className="space-y-4">
                  {/* Side-by-Side Comparison Matrix */}
                  <div className="rounded-lg border border-[#252d3d] bg-[#0f131b] overflow-hidden">
                    <div className="px-3 py-2 border-b border-[#1e2536] flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Strategy Comparison ({symbol} · {timeframe} · {activeResult?.metrics.totalBars ?? limit} bars)
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Click a row to inspect validation metrics or load trades onto main chart
                      </span>
                    </div>
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="bg-[#141a26] text-slate-400">
                        <tr>
                          <th className="py-1.5 px-3">Strategy</th>
                          <th className="py-1.5 px-2 text-right">Trades</th>
                          <th className="py-1.5 px-2 text-right">Win %</th>
                          <th className="py-1.5 px-2 text-right">Profit Factor</th>
                          <th className="py-1.5 px-2 text-right">Sharpe</th>
                          <th className="py-1.5 px-2 text-right">Max DD</th>
                          <th className="py-1.5 px-2 text-right">Net P&amp;L</th>
                          <th className="py-1.5 px-2 text-right">PBO</th>
                          <th className="py-1.5 px-2 text-right">OOS</th>
                          {onLoadToChart && testedBars.length > 0 && <th className="py-1.5 px-2 text-right">Chart</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {results.map((r, idx) => {
                          const isSelected = r.strategyCode === activeResult?.strategyCode;
                          return (
                            <tr
                              key={r.experimentId}
                              onClick={() => setActiveCode(r.strategyCode)}
                              className={`border-t border-[#1c2333] cursor-pointer transition ${
                                isSelected ? 'bg-sky-500/12' : 'hover:bg-[#141a26]'
                              }`}
                            >
                              <td className="py-1.5 px-3 font-sans font-semibold text-slate-100 flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                                />
                                {r.strategyCode}
                              </td>
                              <td className="py-1.5 px-2 text-right">{r.metrics.tradesCount}</td>
                              <td className="py-1.5 px-2 text-right">{r.metrics.winRatePct}%</td>
                              <td className="py-1.5 px-2 text-right">{r.metrics.profitFactor}</td>
                              <td className="py-1.5 px-2 text-right">{r.metrics.sharpeRatio}</td>
                              <td className="py-1.5 px-2 text-right text-amber-300">
                                {r.metrics.maxDrawdownPct}%
                              </td>
                              <td
                                className={`py-1.5 px-2 text-right font-semibold ${
                                  r.metrics.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                ${r.metrics.netProfitUsd.toFixed(2)} ({r.metrics.totalReturnPct}%)
                              </td>
                              <td className="py-1.5 px-2 text-right">{r.pboScore}</td>
                              <td className="py-1.5 px-2 text-right">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                                    r.isOosValidated
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {r.isOosValidated ? 'PASS' : 'WARN'}
                                </span>
                              </td>
                              {onLoadToChart && testedBars.length > 0 && (
                                <td className="py-1.5 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      onLoadToChart(
                                        buildEngineRunFromQuantResult(r, testedBars, initialCapital),
                                      );
                                      onClose();
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-[10px] font-sans font-semibold"
                                  >
                                    Load Chart
                                    <ArrowRight className="w-2.5 h-2.5" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Multi-Strategy Equity Curve Overlay */}
                  {comparisonPolylines && (
                    <div className="rounded border border-[#1e2536] bg-[#0f131b] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                          <TrendingUp className="w-3.5 h-3.5 text-sky-400" />
                          Normalized Net Equity Comparison
                        </span>
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
                          {comparisonPolylines.lines.map((l) => (
                            <span key={l.code} className="inline-flex items-center gap-1">
                              <span className="w-2 h-0.5 inline-block" style={{ backgroundColor: l.color }} />
                              {l.code}: ${l.endingEquity.toFixed(0)}
                            </span>
                          ))}
                          {testedBars.length > 0 && (
                            <span className="text-slate-500">
                              {formatIstTimestamp(testedBars[0].time)} → {formatIstTimestamp(testedBars[testedBars.length - 1].time)} IST
                            </span>
                          )}
                        </div>
                      </div>
                      <svg
                        viewBox={`0 0 ${comparisonPolylines.width} ${comparisonPolylines.height}`}
                        className="w-full h-28 overflow-visible"
                      >
                        {comparisonPolylines.lines.map((line) => (
                          <polyline
                            key={line.code}
                            fill="none"
                            stroke={line.color}
                            strokeWidth={line.code === activeResult?.strategyCode ? 2.4 : 1.5}
                            strokeOpacity={line.code === activeResult?.strategyCode ? 1 : 0.7}
                            points={line.pts}
                          />
                        ))}
                      </svg>
                    </div>
                  )}

                  {/* Active Strategy Walk-Forward & Validation Details */}
                  {activeResult && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded border border-[#1e2536] bg-[#0f131b] p-3">
                        <div className="text-[11px] font-semibold text-slate-300 mb-2">
                          Walk-Forward OOS Folds — {activeResult.strategyCode}
                        </div>
                        <table className="w-full text-left font-mono text-[11px]">
                          <thead className="text-slate-500 border-b border-[#1e2536]">
                            <tr>
                              <th className="py-1">Fold</th>
                              <th className="py-1">IS Ret</th>
                              <th className="py-1">OOS Ret</th>
                              <th className="py-1">OOS Sharpe</th>
                              <th className="py-1 text-right">Trades</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeResult.walkForward.folds.map((f) => (
                              <tr key={f.fold} className="border-b border-[#171d2b]">
                                <td className="py-1">#{f.fold}</td>
                                <td className="py-1">{f.isReturnPct}%</td>
                                <td className={f.oosReturnPct >= 0 ? 'py-1 text-emerald-400' : 'py-1 text-rose-400'}>
                                  {f.oosReturnPct}%
                                </td>
                                <td className="py-1">{f.oosSharpe}</td>
                                <td className="py-1 text-right">{f.oosTrades}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded border border-[#1e2536] bg-[#0f131b] p-3 space-y-2 text-[11px]">
                        <div className="font-semibold text-slate-300">
                          Purged CV, Monte Carlo &amp; PBO ({activeResult.configHash.slice(0, 12)})
                        </div>
                        <div className="grid grid-cols-2 gap-2 font-mono">
                          <div>Purged CV Mean Sharpe: {activeResult.purgedCv.meanOosSharpe}</div>
                          <div>Monte Carlo Prob &gt;0%: {activeResult.monteCarlo.probPositivePct}%</div>
                          <div>MC P5 / Median / P95: {activeResult.monteCarlo.p5ReturnPct}% / {activeResult.monteCarlo.medianReturnPct}% / {activeResult.monteCarlo.p95ReturnPct}%</div>
                          <div>MC P95 Max DD: {activeResult.monteCarlo.p95MaxDrawdownPct}%</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Saved Experiments Registry */}
              <div className="rounded-lg border border-[#222b3e] bg-[#0f131b] p-3">
                <div className="text-[11px] font-semibold text-slate-300 mb-2">
                  Saved Reproducible Experiments ({experiments.length})
                </div>
                {experiments.length === 0 ? (
                  <div className="text-slate-500 text-[11px]">No experiments persisted yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="text-slate-500 border-b border-[#1e2536]">
                        <tr>
                          <th className="py-1 pr-2">Strategy</th>
                          <th className="py-1 pr-2">Market</th>
                          <th className="py-1 pr-2">Return</th>
                          <th className="py-1 pr-2">Sharpe</th>
                          <th className="py-1 pr-2">PBO</th>
                          <th className="py-1 text-right">Hash</th>
                        </tr>
                      </thead>
                      <tbody>
                        {experiments.slice(0, 10).map((exp) => (
                          <tr key={exp.id} className="border-b border-[#171d2b]">
                            <td className="py-1 pr-2 text-slate-200">{exp.strategyCode}</td>
                            <td className="py-1 pr-2">{exp.symbol} {exp.timeframe}</td>
                            <td className="py-1 pr-2">{exp.metrics.totalReturnPct}%</td>
                            <td className="py-1 pr-2">{exp.metrics.sharpeRatio}</td>
                            <td className="py-1 pr-2">{exp.pboScore}</td>
                            <td className="py-1 text-right text-slate-400">{exp.configHash.slice(0, 10)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
