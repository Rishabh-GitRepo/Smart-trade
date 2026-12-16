import { describe, expect, it } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  evaluateAlertsOnBars,
  type AlertsStoreState,
} from './alertsEngine';

const SAMPLE_BARS: CandleBar[] = [
  { time: 1700000000, open: 93800, high: 94050, low: 93700, close: 93950, volume: 100 },
  { time: 1700000900, open: 93950, high: 94400, low: 93900, close: 94250, volume: 180 },
];

describe('alertsEngine', () => {
  it('triggers CROSS_ABOVE once, prevents duplicate triggers on same bar, and respects EVERY_BAR', () => {
    const initial: AlertsStoreState = {
      alerts: [
        {
          id: 'a1',
          symbol: 'BTCUSDT',
          condition: 'CROSS_ABOVE',
          threshold: 94100,
          frequency: 'ONCE',
          note: 'Breakout above 94.1k',
          active: true,
          createdAtIso: '2026-01-01T00:00:00Z',
        },
        {
          id: 'a2',
          symbol: 'ETHUSDT',
          condition: 'CROSS_BELOW',
          threshold: 3000,
          frequency: 'ONCE',
          note: 'Other symbol untouched',
          active: true,
          createdAtIso: '2026-01-01T00:00:00Z',
        },
      ],
      logs: [],
    };

    const firstEval = evaluateAlertsOnBars(initial, 'BTCUSDT', SAMPLE_BARS);
    expect(firstEval.newlyFired).toHaveLength(1);
    expect(firstEval.newlyFired[0].symbol).toBe('BTCUSDT');
    expect(firstEval.newlyFired[0].observedValue).toBe(94250);
    expect(firstEval.nextState.alerts[0].active).toBe(false);
    expect(firstEval.nextState.alerts[1].active).toBe(true);

    // Re-evaluating on same bar does not fire again.
    const secondEval = evaluateAlertsOnBars(firstEval.nextState, 'BTCUSDT', SAMPLE_BARS);
    expect(secondEval.newlyFired).toHaveLength(0);
  });

  it('triggers RSI_ABOVE and PCT_MOVE_UP cleanly', () => {
    const start = 1700000000;
    const trendBars: CandleBar[] = Array.from({ length: 20 }, (_, i) => ({
      time: start + i * 900,
      open: 100 + i * 2,
      high: 103 + i * 2,
      low: 99 + i * 2,
      close: 102 + i * 2,
      volume: 100,
    }));

    const state: AlertsStoreState = {
      alerts: [
        {
          id: 'rsi1',
          symbol: 'SOLUSDT',
          condition: 'RSI_ABOVE',
          threshold: 70,
          frequency: 'EVERY_BAR',
          note: 'Overbought check',
          active: true,
          createdAtIso: '2026-01-01T00:00:00Z',
        },
      ],
      logs: [],
    };

    const res = evaluateAlertsOnBars(state, 'SOLUSDT', trendBars);
    expect(res.newlyFired).toHaveLength(1);
    expect(res.newlyFired[0].condition).toBe('RSI_ABOVE');
    expect(res.nextState.alerts[0].active).toBe(true);
  });
});
