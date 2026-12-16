import { describe, expect, it } from 'vitest';
import {
  applyPanePatch,
  DEFAULT_MULTI_CHART_STATE,
  getVisiblePaneCount,
} from './chartLayouts';

describe('chartLayouts', () => {
  it('returns accurate pane counts for 1, 2h, 2v, 3, and 4 layouts', () => {
    expect(getVisiblePaneCount('1')).toBe(1);
    expect(getVisiblePaneCount('2h')).toBe(2);
    expect(getVisiblePaneCount('2v')).toBe(2);
    expect(getVisiblePaneCount('3')).toBe(3);
    expect(getVisiblePaneCount('4')).toBe(4);
  });

  it('updates single pane when sync is off and mirrors across panes when sync is enabled', () => {
    const singleUpdate = applyPanePatch(DEFAULT_MULTI_CHART_STATE, 1, {
      symbol: 'solusdt',
      timeframe: '5m',
    });
    expect(singleUpdate.panes[1].symbol).toBe('SOLUSDT');
    expect(singleUpdate.panes[0].symbol).toBe('BTCUSDT');

    const syncedState = {
      ...DEFAULT_MULTI_CHART_STATE,
      sync: { ...DEFAULT_MULTI_CHART_STATE.sync, syncSymbol: true, syncTimeframe: true },
    };
    const syncedUpdate = applyPanePatch(syncedState, 0, {
      symbol: 'AVAXUSDT',
      timeframe: '1h',
    });
    expect(syncedUpdate.panes.every((p) => p.symbol === 'AVAXUSDT')).toBe(true);
    expect(syncedUpdate.panes.every((p) => p.timeframe === '1h')).toBe(true);
  });
});
