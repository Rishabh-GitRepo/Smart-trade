import { describe, expect, it } from 'vitest';
import type { CandleBar, TradeRecord } from '../../types/engine';
import { buildPositionZones, computeRiskReward } from './positionZonePrimitive';

const SAMPLE_BARS: CandleBar[] = Array.from({ length: 30 }, (_, i) => ({
  time: 1700000000 + i * 900,
  open: 50000 + i * 20,
  high: 50050 + i * 20,
  low: 49950 + i * 20,
  close: 50010 + i * 20,
  volume: 100,
}));

const SAMPLE_TRADES: TradeRecord[] = [
  {
    id: 'T-001',
    side: 'long',
    entryTime: SAMPLE_BARS[4].time,
    entryPrice: 50100,
    exitTime: SAMPLE_BARS[12].time,
    exitPrice: 50600,
    qty: 0.5,
    fee: 10,
    slippage: 5,
    pnl: 235,
    pnlPct: 0.94,
    mae: -40,
    mfe: 260,
    stopLoss: 49800,
    takeProfit: 50700,
    entryReason: 'Bullish cross',
    exitReason: 'Target reached',
    researchBasis: 'EMA cross',
    evidence: [],
    tags: [],
  },
  {
    id: 'T-002',
    side: 'short',
    entryTime: SAMPLE_BARS[18].time,
    entryPrice: 50400,
    exitTime: SAMPLE_BARS[25].time,
    exitPrice: 50100,
    qty: 0.4,
    fee: 8,
    slippage: 4,
    pnl: 108,
    pnlPct: 0.54,
    mae: -20,
    mfe: 130,
    stopLoss: 50600,
    takeProfit: 50000,
    entryReason: 'Bearish cross',
    exitReason: 'Trail exit',
    researchBasis: 'EMA cross',
    evidence: [],
    tags: [],
  },
];

describe('positionZonePrimitive helpers', () => {
  it('computes accurate Risk:Reward ratio for long and short setups', () => {
    expect(computeRiskReward('long', 100, 95, 115)).toBe(3);
    expect(computeRiskReward('short', 100, 105, 90)).toBe(2);
    expect(computeRiskReward('long', 100, 105, 110)).toBeUndefined();
  });

  it('slices replay trades against current visible bars and marks open trades during replay', () => {
    const midReplay = buildPositionZones({
      bars: SAMPLE_BARS.slice(0, 8),
      trades: SAMPLE_TRADES,
    });
    expect(midReplay).toHaveLength(1);
    expect(midReplay[0].id).toBe('T-001');
    expect(midReplay[0].isOpen).toBe(true);
    expect(midReplay[0].endTime).toBe(SAMPLE_BARS[7].time);
    expect(midReplay[0].rrRatio).toBe(2);

    const fullReplay = buildPositionZones({
      bars: SAMPLE_BARS,
      trades: SAMPLE_TRADES,
    });
    expect(fullReplay).toHaveLength(2);
    expect(fullReplay[0].isOpen).toBe(false);
    expect(fullReplay[0].endTime).toBe(SAMPLE_BARS[12].time);
    expect(fullReplay[1].isOpen).toBe(false);
  });

  it('creates an order preview zone for Trading Terminal risk/reward sizing', () => {
    const zones = buildPositionZones({
      bars: SAMPLE_BARS,
      trades: [],
      orderPreview: {
        side: 'long',
        entryPrice: 50500,
        stopLoss: 50000,
        takeProfit: 51500,
        qty: 0.2,
        expectedProfitUsd: 200,
        expectedLossUsd: 100,
        rrRatio: 2,
      },
    });
    expect(zones).toHaveLength(1);
    expect(zones[0].kind).toBe('preview');
    expect(zones[0].expectedProfitUsd).toBe(200);
    expect(zones[0].expectedLossUsd).toBe(100);
    expect(zones[0].rrRatio).toBe(2);
  });
});
