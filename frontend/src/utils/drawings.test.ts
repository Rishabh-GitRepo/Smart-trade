import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeFibLevels,
  drawingScopeKey,
  loadDrawings,
  saveDrawings,
  type ChartDrawing,
} from './drawings';

describe('chart drawings & persistence', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
      },
      configurable: true,
    });
  });

  it('computes accurate Fibonacci retracement levels from start to end anchor', () => {
    const levels = computeFibLevels(100, 200, [0, 0.382, 0.5, 0.618, 1]);
    expect(levels.map((l) => l.price)).toEqual([200, 161.8, 150, 138.2, 100]);
    expect(levels[1].label).toBe('38.2%');
    expect(levels[2].label).toBe('50%');
  });

  it('isolates drawing persistence by scope key and filters corrupted items', () => {
    const liveKey = drawingScopeKey({
      feedMode: 'live',
      runId: 'demo',
      symbol: 'btcusdt',
      timeframe: '15m',
    });
    const replayKey = drawingScopeKey({
      feedMode: 'replay',
      runId: 'step1-demo-btcusdt-15m',
      symbol: 'BTCUSDT',
      timeframe: '15m',
    });

    expect(liveKey).toBe('live:BTCUSDT:15m');
    expect(replayKey).toBe('replay:step1-demo-btcusdt-15m');

    const drawings: ChartDrawing[] = [
      { id: 'h1', type: 'hline', price: 64250, color: '#38bdf8' },
      {
        id: 't1',
        type: 'trendline',
        start: { time: 1700000000, price: 64000 },
        end: { time: 1700003600, price: 65200 },
        color: '#f59e0b',
      },
    ];

    saveDrawings(liveKey, drawings);
    expect(loadDrawings(liveKey)).toHaveLength(2);
    expect(loadDrawings(replayKey)).toHaveLength(0);

    saveDrawings(liveKey, []);
    expect(loadDrawings(liveKey)).toHaveLength(0);
  });
});
