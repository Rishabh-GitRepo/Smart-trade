import { useEffect, useMemo, useState } from 'react';
import {
  buildBinancePublicWsUrl,
  fetchPublicBinanceCandles,
  parseBinanceCombinedWsFrame,
} from '../../services/publicMarketFeed';
import type { PaperPosition } from '../../services/apiClient';
import type {
  CandleBar,
  FvgZone,
  IndicatorConfig,
  IndicatorSeries,
  SessionSpan,
} from '../../types/engine';
import type { ChartLayoutMode, ChartPaneConfig } from '../../utils/chartLayouts';
import type { ChartSeriesStyle, ChartTheme } from '../../utils/chartSeries';
import type { ChartDrawing, DrawingToolType } from '../../utils/drawings';
import type { ActiveIndicatorInstance } from '../../utils/indicatorCatalog';
import { buildCatalogIndicatorSeries } from '../../utils/indicatorCatalog';
import { buildIndicatorBundle } from '../../utils/indicators';
import { normalizeAndSortBars, upsertLiveBar } from '../../utils/marketStream';
import { TradingChartCanvas } from './TradingChartCanvas';

interface MultiChartGridProps {
  layout: ChartLayoutMode;
  panes: ChartPaneConfig[];
  activePaneIndex: number;
  onSelectPane: (index: number) => void;
  primaryBars: CandleBar[];
  primaryLoading?: boolean;
  primaryError?: string | null;
  onRetryPrimary?: () => void;
  fallbackPreviewBars: CandleBar[];
  primaryOverlays: {
    series: IndicatorSeries[];
    fvgZones: FvgZone[];
    sessions: SessionSpan[];
  };
  indicatorConfig: IndicatorConfig;
  extraIndicators: ActiveIndicatorInstance[];
  chartTheme: ChartTheme;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  drawings: ChartDrawing[];
  activeTool: DrawingToolType;
  activePaperPosition: PaperPosition | null;
  onAddDrawing: (drawing: ChartDrawing) => void;
  onPendingAnchorChange: (hasPending: boolean) => void;
}

interface SecondaryPaneCellProps {
  pane: ChartPaneConfig;
  paneIndex: number;
  isActive: boolean;
  onFocus: () => void;
  fallbackPreviewBars: CandleBar[];
  indicatorConfig: IndicatorConfig;
  extraIndicators: ActiveIndicatorInstance[];
  chartTheme: ChartTheme;
  chartStyleOverride?: ChartSeriesStyle;
}

function SecondaryPaneCell({
  pane,
  paneIndex,
  isActive,
  onFocus,
  fallbackPreviewBars,
  indicatorConfig,
  extraIndicators,
  chartTheme,
}: SecondaryPaneCellProps) {
  const [bars, setBars] = useState<CandleBar[]>(fallbackPreviewBars);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    setLoading(true);
    setError(null);

    const init = async () => {
      try {
        const res = await fetchPublicBinanceCandles(pane.symbol, pane.timeframe, 300);
        if (!disposed && res.bars.length > 0) {
          setBars(normalizeAndSortBars(res.bars));
          setIsLive(true);
          setError(null);
        }
      } catch (err) {
        if (!disposed) {
          setBars(fallbackPreviewBars);
          setIsLive(false);
          setError(err instanceof Error ? err.message : 'Stream offline');
        }
      } finally {
        if (!disposed) {
          setLoading(false);
        }
      }

      if (disposed) return;
      socket = new WebSocket(buildBinancePublicWsUrl(pane.symbol, pane.timeframe));
      socket.onmessage = (evt) => {
        if (disposed || typeof evt.data !== 'string') return;
        const parsed = parseBinanceCombinedWsFrame(evt.data);
        if (parsed?.type === 'kline') {
          setBars((prev) =>
            upsertLiveBar(prev, {
              time: parsed.time,
              open: parsed.open,
              high: parsed.high,
              low: parsed.low,
              close: parsed.close,
              volume: parsed.volume,
            }).bars,
          );
        }
      };
    };

    void init();
    return () => {
      disposed = true;
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close(1000, 'Secondary pane cleanup');
      }
    };
  }, [pane.symbol, pane.timeframe, fallbackPreviewBars, retryToken]);

  const bundle = useMemo(() => buildIndicatorBundle(bars, indicatorConfig), [bars, indicatorConfig]);
  const extra = useMemo(
    () => buildCatalogIndicatorSeries(bars, extraIndicators),
    [bars, extraIndicators],
  );
  const combinedSeries = useMemo(() => [...bundle.series, ...extra], [bundle.series, extra]);

  return (
    <div
      onMouseDown={onFocus}
      className={`relative flex flex-col min-h-[180px] min-w-0 overflow-hidden rounded-sm border transition ${
        isActive ? 'border-[#2962ff]' : 'border-[var(--tv-border)]'
      }`}
    >
      <div className="absolute top-2 right-3 z-20 flex items-center gap-1.5 rounded bg-[var(--tv-bg-panel)]/95 border border-[var(--tv-border)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--tv-text-muted)]">
        <span>
          Pane {paneIndex + 1} · {loading ? 'Loading...' : isLive ? 'Binance Live' : 'Offline'}
        </span>
        {error && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryToken((n) => n + 1);
            }}
            className="text-[#2962ff] hover:underline font-sans"
          >
            Retry
          </button>
        )}
      </div>
      <TradingChartCanvas
        bars={bars}
        indicators={combinedSeries}
        fvgZones={bundle.fvgZones}
        sessions={bundle.sessions}
        showVolume={indicatorConfig.volume}
        chartStyle={pane.chartStyle}
        chartTheme={chartTheme}
        symbolLabel={pane.symbol}
        timeframeLabel={pane.timeframe}
        trades={[]}
        skippedSignals={[]}
        comments={[]}
        selectedTradeId={null}
        commentMode={false}
        showSkipped={false}
        onSelectTrade={() => undefined}
        onRequestComment={() => undefined}
      />
    </div>
  );
}

export function MultiChartGrid({
  layout,
  panes,
  activePaneIndex,
  onSelectPane,
  primaryBars,
  primaryLoading = false,
  primaryError = null,
  onRetryPrimary,
  fallbackPreviewBars,
  primaryOverlays,
  indicatorConfig,
  extraIndicators,
  chartTheme,
  isFullscreen,
  onToggleFullscreen,
  drawings,
  activeTool,
  activePaperPosition,
  onAddDrawing,
  onPendingAnchorChange,
}: MultiChartGridProps) {
  const primaryPane = panes[0];

  const primaryCanvas = (
    <div
      onMouseDown={() => onSelectPane(0)}
      className={`relative flex-1 flex flex-col min-h-[180px] min-w-0 overflow-hidden ${
        layout !== '1'
          ? `rounded-sm border ${activePaneIndex === 0 ? 'border-[#2962ff]' : 'border-[var(--tv-border)]'}`
          : ''
      }`}
    >
      <TradingChartCanvas
        bars={primaryBars}
        indicators={primaryOverlays.series}
        fvgZones={primaryOverlays.fvgZones}
        sessions={primaryOverlays.sessions}
        showVolume={indicatorConfig.volume}
        chartStyle={primaryPane.chartStyle}
        chartTheme={chartTheme}
        symbolLabel={primaryPane.symbol}
        timeframeLabel={primaryPane.timeframe}
        isLoading={primaryLoading}
        errorMessage={primaryError}
        onRetry={onRetryPrimary}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        drawings={drawings}
        activeTool={activeTool}
        activePaperPosition={activePaperPosition}
        trades={[]}
        skippedSignals={[]}
        comments={[]}
        selectedTradeId={null}
        commentMode={false}
        showSkipped={false}
        onSelectTrade={() => undefined}
        onRequestComment={() => undefined}
        onAddDrawing={onAddDrawing}
        onPendingAnchorChange={onPendingAnchorChange}
      />
    </div>
  );

  if (layout === '1') {
    return <div className="flex-1 flex flex-col min-h-0 min-w-0">{primaryCanvas}</div>;
  }

  if (layout === '2h') {
    return (
      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-1 p-1 bg-[#0c1018] min-h-0 min-w-0">
        {primaryCanvas}
        <SecondaryPaneCell
          pane={panes[1]}
          paneIndex={1}
          isActive={activePaneIndex === 1}
          onFocus={() => onSelectPane(1)}
          fallbackPreviewBars={fallbackPreviewBars}
          indicatorConfig={indicatorConfig}
          extraIndicators={extraIndicators}
          chartTheme={chartTheme}
        />
      </div>
    );
  }

  if (layout === '2v') {
    return (
      <div className="flex-1 grid grid-rows-2 gap-1 p-1 bg-[#0c1018] min-h-0 min-w-0">
        {primaryCanvas}
        <SecondaryPaneCell
          pane={panes[1]}
          paneIndex={1}
          isActive={activePaneIndex === 1}
          onFocus={() => onSelectPane(1)}
          fallbackPreviewBars={fallbackPreviewBars}
          indicatorConfig={indicatorConfig}
          extraIndicators={extraIndicators}
          chartTheme={chartTheme}
        />
      </div>
    );
  }

  if (layout === '3') {
    return (
      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-1 p-1 bg-[#0c1018] min-h-0 min-w-0">
        {primaryCanvas}
        <div className="grid grid-rows-2 gap-1 min-h-0 min-w-0">
          {[1, 2].map((idx) => (
            <SecondaryPaneCell
              key={panes[idx].id}
              pane={panes[idx]}
              paneIndex={idx}
              isActive={activePaneIndex === idx}
              onFocus={() => onSelectPane(idx)}
              fallbackPreviewBars={fallbackPreviewBars}
              indicatorConfig={indicatorConfig}
              extraIndicators={extraIndicators}
              chartTheme={chartTheme}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 grid grid-cols-1 md:grid-cols-2 grid-rows-2 gap-1 p-1 bg-[#0c1018] min-h-0 min-w-0">
      {primaryCanvas}
      {[1, 2, 3].map((idx) => (
        <SecondaryPaneCell
          key={panes[idx].id}
          pane={panes[idx]}
          paneIndex={idx}
          isActive={activePaneIndex === idx}
          onFocus={() => onSelectPane(idx)}
          fallbackPreviewBars={fallbackPreviewBars}
          indicatorConfig={indicatorConfig}
          extraIndicators={extraIndicators}
          chartTheme={chartTheme}
        />
      ))}
    </div>
  );
}
