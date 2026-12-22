import { describe, expect, it } from 'vitest';
import {
  calculateCapitalAllocationPlan,
  calculateRiskBasedSizing,
  computeUnrealizedPnlClient,
  estimateOrderCost,
} from './paperSizing';

describe('paperSizing utilities', () => {
  it('computes risk-based quantity, margin, and risk-reward ratio', () => {
    const est = calculateRiskBasedSizing({
      equity: 10000,
      riskPct: 1,
      entryPrice: 50000,
      stopLoss: 49000,
      takeProfit: 53000,
      leverage: 5,
    });
    expect(est).not.toBeNull();
    expect(est?.riskUsd).toBe(100);
    expect(est?.qty).toBe(0.1);
    expect(est?.notionalUsd).toBe(5000);
    expect(est?.marginRequiredUsd).toBe(1000);
    expect(est?.riskRewardRatio).toBe(3);

    expect(
      calculateRiskBasedSizing({
        equity: 10000,
        riskPct: 1,
        entryPrice: 50000,
        stopLoss: 50000,
      }),
    ).toBeNull();
  });

  it('estimates taker vs maker order fees and live unrealized P&L', () => {
    const marketCost = estimateOrderCost({
      qty: 0.2,
      price: 50000,
      leverage: 5,
      orderType: 'MARKET',
      takerFeeBps: 5,
      makerFeeBps: 2,
    });
    expect(marketCost.notional).toBe(10000);
    expect(marketCost.margin).toBe(2000);
    expect(marketCost.fee).toBe(5);

    const limitCost = estimateOrderCost({
      qty: 0.2,
      price: 50000,
      leverage: 5,
      orderType: 'LIMIT',
      takerFeeBps: 5,
      makerFeeBps: 2,
    });
    expect(limitCost.fee).toBe(2);

    expect(computeUnrealizedPnlClient('LONG', 0.5, 50000, 51200)).toBe(600);
    expect(computeUnrealizedPnlClient('SHORT', 0.5, 50000, 51200)).toBe(-600);
  });

  it('calculates Capital % + R:R auto position sizing, SL/TP, expected profit and max loss', () => {
    const plan = calculateCapitalAllocationPlan({
      equity: 10000,
      capitalPct: 20,
      leverage: 5,
      side: 'BUY',
      entryPrice: 50000,
      stopPct: 1,
      rrRatio: 2,
    });
    expect(plan).not.toBeNull();
    expect(plan?.marginUsedUsd).toBe(2000);
    expect(plan?.notionalUsd).toBe(10000);
    expect(plan?.qty).toBe(0.2);
    expect(plan?.stopLoss).toBe(49500);
    expect(plan?.takeProfit).toBe(51000);
    expect(plan?.expectedLossUsd).toBe(100);
    expect(plan?.expectedProfitUsd).toBe(200);
    expect(plan?.expectedProfitPctOnMargin).toBe(10);
    expect(plan?.expectedLossPctOnMargin).toBe(5);
  });
});
