import { describe, expect, it } from 'vitest';
import type { EquityPoint, TradeRecord } from '../types/engine';
import { computeMetricsUpTo } from './metrics';

describe('computeMetricsUpTo', () => {
  const trades: TradeRecord[] = [
    {
      id: 'T1',
      side: 'long',
      entryTime: 100,
      entryPrice: 100,
      exitTime: 200,
      exitPrice: 110,
      qty: 10,
      fee: 2,
      slippage: 1,
      pnl: 97,
      pnlPct: 9.7,
      entryReason: 'Breakout',
      exitReason: 'TP',
    },
    {
      id: 'T2',
      side: 'long',
      entryTime: 300,
      entryPrice: 110,
      exitTime: 400,
      exitPrice: 105,
      qty: 10,
      fee: 2,
      slippage: 1,
      pnl: -53,
      pnlPct: -4.8,
      entryReason: 'Pullback',
      exitReason: 'SL',
    },
  ];

  const equity: EquityPoint[] = [
    { time: 100, equity: 10000, drawdownPct: 0 },
    { time: 200, equity: 10097, drawdownPct: 0 },
    { time: 300, equity: 10097, drawdownPct: 0 },
    { time: 400, equity: 10044, drawdownPct: -0.52 },
  ];

  it('excludes future trades beyond replay cursor timestamp', () => {
    const at250 = computeMetricsUpTo(trades, equity, 10000, 250);
    expect(at250.totalTrades).toBe(1);
    expect(at250.netProfit).toBe(97);
    expect(at250.winRatePct).toBe(100);
    expect(at250.maxDrawdownPct).toBe(0);

    const at400 = computeMetricsUpTo(trades, equity, 10000, 400);
    expect(at400.totalTrades).toBe(2);
    expect(at400.netProfit).toBe(44);
    expect(at400.winRatePct).toBe(50);
    expect(at400.maxDrawdownPct).toBe(-0.52);
  });
});
