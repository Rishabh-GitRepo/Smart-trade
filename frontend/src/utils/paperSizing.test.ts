import { describe, expect, it } from 'vitest';
import {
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
});
