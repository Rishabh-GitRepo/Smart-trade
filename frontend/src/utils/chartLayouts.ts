import type { ChartSeriesStyle } from './chartSeries';
import type { SupportedTimeframe } from './marketStream';

export type ChartLayoutMode = '1' | '2h' | '2v' | '3' | '4';

export interface ChartSyncOptions {
  syncSymbol: boolean;
  syncTimeframe: boolean;
  syncCrosshair: boolean;
  syncTime: boolean;
}

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  timeframe: SupportedTimeframe;
  chartStyle: ChartSeriesStyle;
}

export interface MultiChartWorkspaceState {
  layout: ChartLayoutMode;
  activePaneIndex: number;
  sync: ChartSyncOptions;
  panes: ChartPaneConfig[];
}

export const LAYOUT_OPTIONS: ReadonlyArray<{
  id: ChartLayoutMode;
  label: string;
  paneCount: number;
}> = [
  { id: '1', label: 'Single Chart', paneCount: 1 },
  { id: '2h', label: '2 Charts (Side by Side)', paneCount: 2 },
  { id: '2v', label: '2 Charts (Stacked)', paneCount: 2 },
  { id: '3', label: '3 Charts (Main + 2)', paneCount: 3 },
  { id: '4', label: '4 Charts (2×2 Grid)', paneCount: 4 },
];

export const DEFAULT_MULTI_CHART_STATE: MultiChartWorkspaceState = {
  layout: '1',
  activePaneIndex: 0,
  sync: {
    syncSymbol: false,
    syncTimeframe: false,
    syncCrosshair: true,
    syncTime: false,
  },
  panes: [
    { id: 'pane-1', symbol: 'BTCUSDT', timeframe: '15m', chartStyle: 'candles' },
    { id: 'pane-2', symbol: 'ETHUSDT', timeframe: '1h', chartStyle: 'candles' },
    { id: 'pane-3', symbol: 'SOLUSDT', timeframe: '15m', chartStyle: 'candles' },
    { id: 'pane-4', symbol: 'BNBUSDT', timeframe: '4h', chartStyle: 'candles' },
  ],
};

export function getVisiblePaneCount(layout: ChartLayoutMode): number {
  switch (layout) {
    case '2h':
    case '2v':
      return 2;
    case '3':
      return 3;
    case '4':
      return 4;
    case '1':
    default:
      return 1;
  }
}

export function applyPanePatch(
  state: MultiChartWorkspaceState,
  paneIndex: number,
  patch: Partial<Pick<ChartPaneConfig, 'symbol' | 'timeframe' | 'chartStyle'>>,
): MultiChartWorkspaceState {
  const nextPanes = state.panes.map((pane, idx) => {
    const isTarget = idx === paneIndex;
    const shouldSyncSym = Boolean(patch.symbol) && (isTarget || state.sync.syncSymbol);
    const shouldSyncTf = Boolean(patch.timeframe) && (isTarget || state.sync.syncTimeframe);
    const shouldSyncStyle = Boolean(patch.chartStyle) && isTarget;

    if (!shouldSyncSym && !shouldSyncTf && !shouldSyncStyle) {
      return pane;
    }

    return {
      ...pane,
      symbol: shouldSyncSym && patch.symbol ? patch.symbol.toUpperCase() : pane.symbol,
      timeframe: shouldSyncTf && patch.timeframe ? patch.timeframe : pane.timeframe,
      chartStyle: shouldSyncStyle && patch.chartStyle ? patch.chartStyle : pane.chartStyle,
    };
  });

  return {
    ...state,
    panes: nextPanes,
  };
}

const LOCAL_CHARTS_KEY = 'tih_multi_chart_state_v1';

export async function loadMultiChartState(): Promise<MultiChartWorkspaceState> {
  try {
    const res = await fetch('/local-api/data/charts');
    if (res.ok) {
      const parsed = (await res.json()) as MultiChartWorkspaceState | null;
      if (parsed && Array.isArray(parsed.panes) && parsed.panes.length >= 4) {
        return parsed;
      }
    }
  } catch {
    // Fallback to localStorage.
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_CHARTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MultiChartWorkspaceState;
        if (parsed && Array.isArray(parsed.panes) && parsed.panes.length >= 4) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage error.
  }

  return DEFAULT_MULTI_CHART_STATE;
}

export async function saveMultiChartState(state: MultiChartWorkspaceState): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_CHARTS_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore quota failures.
  }

  try {
    await fetch('/local-api/data/charts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
  } catch {
    // Non-fatal in static mode.
  }
}
