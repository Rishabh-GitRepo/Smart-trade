import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildBinancePublicWsUrl,
  fetchPublicBinanceCandles,
  parseBinanceCombinedWsFrame,
} from '../../services/publicMarketFeed';
import { SplitResizer } from '../layout/SplitResizer';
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
import type { OrderPreviewZone } from './positionZonePrimitive';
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
  selectedDrawingId: string | null;
  panZoomEnabled: boolean;
  activePaperPosition: PaperPosition | null;
  orderPreview?: OrderPreviewZone | null;
  onSelectDrawing: (id: string | null) => void;
  onAddDrawing: (drawing: ChartDrawing) => void;
  onUpdateDrawing: (drawing: ChartDrawing) => void;
  onDeleteDrawing: (id: string) => void;
  onPendingAnchorChange: (hasPending: boolean) => void;
  onLoadMoreHistory?: () => void;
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
        if (
          parsed?.type === 'kline' &&
          parsed.symbol === pane.symbol &&
          parsed.timeframe === pane.timeframe
        ) {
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
      className={`relative flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden rounded-sm border transition ${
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
  selectedDrawingId,
  panZoomEnabled,
  activePaperPosition,
  orderPreview = null,
  onSelectDrawing,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onPendingAnchorChange,
  onLoadMoreHistory,
}: MultiChartGridProps) {
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const [colPct, setColPct] = useState(50);
  const [rowPct, setRowPct] = useState(50);
  const [rightRowPct, setRightRowPct] = useState(50);

  const adjustPct = (
    setter: React.Dispatch<React.SetStateAction<number>>,
    deltaPx: number,
    axis: 'x' | 'y',
  ) => {
    const rect = gridContainerRef.current?.getBoundingClientRect();
    const total = axis === 'x' ? rect?.width : rect?.height;
    if (!total || total <= 0) return;
    setter((prev) => Math.min(80, Math.max(20, prev + (deltaPx / total) * 100)));
  };

  const primaryPane = panes[0];

  const primaryCanvas = (
    <div
      onMouseDown={() => onSelectPane(0)}
      className={`relative flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden ${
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
        selectedDrawingId={selectedDrawingId}
        panZoomEnabled={panZoomEnabled}
        activePaperPosition={activePaperPosition}
        orderPreview={orderPreview}
        trades={[]}
        skippedSignals={[]}
        comments={[]}
        selectedTradeId={null}
        commentMode={false}
        showSkipped={false}
        onSelectTrade={() => undefined}
        onRequestComment={() => undefined}
        onSelectDrawing={onSelectDrawing}
        onAddDrawing={onAddDrawing}
        onUpdateDrawing={onUpdateDrawing}
        onDeleteDrawing={onDeleteDrawing}
        onPendingAnchorChange={onPendingAnchorChange}
        onLoadMoreHistory={onLoadMoreHistory}
      />
    </div>
  );

  if (layout === '1') {
    return <div className="flex-1 flex flex-col min-h-0 min-w-0">{primaryCanvas}</div>;
  }

  if (layout === '2h') {
    return (
      <div
        ref={gridContainerRef}
        className="flex-1 flex flex-col md:flex-row gap-1 p-1 bg-[var(--tv-bg-app)] min-h-0 min-w-0"
      >
        <div
          style={{ width: undefined, flexBasis: `${colPct}%` }}
          className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
        >
          {primaryCanvas}
        </div>
        <SplitResizer
          orientation="vertical"
          label="Resize horizontal chart split"
          onDragDelta={(dx) => adjustPct(setColPct, dx, 'x')}
          onReset={() => setColPct(50)}
        />
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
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
      </div>
    );
  }

  if (layout === '2v') {
    return (
      <div
        ref={gridContainerRef}
        className="flex-1 flex flex-col gap-1 p-1 bg-[var(--tv-bg-app)] min-h-0 min-w-0"
      >
        <div
          style={{ flexBasis: `${rowPct}%` }}
          className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
        >
          {primaryCanvas}
        </div>
        <SplitResizer
          orientation="horizontal"
          label="Resize vertical chart split"
          onDragDelta={(dy) => adjustPct(setRowPct, dy, 'y')}
          onReset={() => setRowPct(50)}
        />
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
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
      </div>
    );
  }

  if (layout === '3') {
    return (
      <div
        ref={gridContainerRef}
        className="flex-1 flex flex-col md:flex-row gap-1 p-1 bg-[var(--tv-bg-app)] min-h-0 min-w-0"
      >
        <div
          style={{ flexBasis: `${colPct}%` }}
          className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
        >
          {primaryCanvas}
        </div>
        <SplitResizer
          orientation="vertical"
          label="Resize 3-chart column split"
          onDragDelta={(dx) => adjustPct(setColPct, dx, 'x')}
          onReset={() => setColPct(50)}
        />
        <div className="flex-1 flex flex-col gap-1 min-h-0 min-w-0">
          <div
            style={{ flexBasis: `${rightRowPct}%` }}
            className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
          >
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
          <SplitResizer
            orientation="horizontal"
            label="Resize right column row split"
            onDragDelta={(dy) => adjustPct(setRightRowPct, dy, 'y')}
            onReset={() => setRightRowPct(50)}
          />
          <div className="flex-1 flex flex-col min-h-0 min-w-0">
            <SecondaryPaneCell
              pane={panes[2]}
              paneIndex={2}
              isActive={activePaneIndex === 2}
              onFocus={() => onSelectPane(2)}
              fallbackPreviewBars={fallbackPreviewBars}
              indicatorConfig={indicatorConfig}
              extraIndicators={extraIndicators}
              chartTheme={chartTheme}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={gridContainerRef}
      className="flex-1 flex flex-col gap-1 p-1 bg-[var(--tv-bg-app)] min-h-0 min-w-0"
    >
      {/* Top row */}
      <div
        style={{ flexBasis: `${rowPct}%` }}
        className="flex flex-col md:flex-row gap-1 min-h-0 min-w-0 shrink-0 grow-0"
      >
        <div
          style={{ flexBasis: `${colPct}%` }}
          className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
        >
          {primaryCanvas}
        </div>
        <SplitResizer
          orientation="vertical"
          label="Resize 4-chart column split"
          onDragDelta={(dx) => adjustPct(setColPct, dx, 'x')}
          onReset={() => setColPct(50)}
        />
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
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
      </div>

      <SplitResizer
        orientation="horizontal"
        label="Resize 4-chart row split"
        onDragDelta={(dy) => adjustPct(setRowPct, dy, 'y')}
        onReset={() => setRowPct(50)}
      />

      {/* Bottom row */}
      <div className="flex-1 flex flex-col md:flex-row gap-1 min-h-0 min-w-0">
        <div
          style={{ flexBasis: `${colPct}%` }}
          className="flex flex-col min-h-0 min-w-0 shrink-0 grow-0"
        >
          <SecondaryPaneCell
            pane={panes[2]}
            paneIndex={2}
            isActive={activePaneIndex === 2}
            onFocus={() => onSelectPane(2)}
            fallbackPreviewBars={fallbackPreviewBars}
            indicatorConfig={indicatorConfig}
            extraIndicators={extraIndicators}
            chartTheme={chartTheme}
          />
        </div>
        <SplitResizer
          orientation="vertical"
          label="Resize 4-chart column split"
          onDragDelta={(dx) => adjustPct(setColPct, dx, 'x')}
          onReset={() => setColPct(50)}
        />
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          <SecondaryPaneCell
            pane={panes[3]}
            paneIndex={3}
            isActive={activePaneIndex === 3}
            onFocus={() => onSelectPane(3)}
            fallbackPreviewBars={fallbackPreviewBars}
            indicatorConfig={indicatorConfig}
            extraIndicators={extraIndicators}
            chartTheme={chartTheme}
          />
        </div>
      </div>
    </div>
  );
}
