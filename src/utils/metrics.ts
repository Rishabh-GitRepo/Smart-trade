import type { BacktestMetrics, EquityPoint, TradeRecord } from '../types/engine';

/**
 * Computes backtest metrics strictly up to the current replay timestamp
 * so the Strategy Tester never leaks future performance during Bar Replay.
 */
export function computeMetricsUpTo(
  trades: TradeRecord[],
  equityCurve: EquityPoint[],
  initialCapital: number,
  maxVisibleTime: number,
): BacktestMetrics {
  const closedTrades = trades.filter((t) => t.exitTime <= maxVisibleTime);
  const visibleEquity = equityCurve.filter((e) => e.time <= maxVisibleTime);

  let grossProfit = 0;
  let grossLoss = 0;
  let winningTrades = 0;
  let losingTrades = 0;
  let totalFees = 0;
  let totalSlippage = 0;

  for (const t of closedTrades) {
    totalFees += t.fee;
    totalSlippage += t.slippage;
    if (t.pnl >= 0) {
      winningTrades += 1;
      grossProfit += t.pnl;
    } else {
      losingTrades += 1;
      grossLoss += Math.abs(t.pnl);
    }
  }

  const totalTrades = closedTrades.length;
  const netProfit = grossProfit - grossLoss;
  const netProfitPct = initialCapital > 0 ? (netProfit / initialCapital) * 100 : 0;
  const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

  let maxDrawdownPct = 0;
  for (const pt of visibleEquity) {
    if (pt.drawdownPct < maxDrawdownPct) {
      maxDrawdownPct = pt.drawdownPct;
    }
  }

  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? -(grossLoss / losingTrades) : 0;
  const expectancy = totalTrades > 0 ? netProfit / totalTrades : 0;

  return {
    netProfit,
    netProfitPct,
    totalTrades,
    winningTrades,
    losingTrades,
    winRatePct,
    profitFactor,
    maxDrawdownPct,
    totalFees,
    totalSlippage,
    avgWin,
    avgLoss,
    expectancy,
  };
}
