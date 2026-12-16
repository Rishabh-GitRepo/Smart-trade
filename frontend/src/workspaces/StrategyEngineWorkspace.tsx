import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  MessageSquarePlus,
  PanelRight,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { DrawingToolbar } from '../components/chart/DrawingToolbar';
import { TradingChartCanvas } from '../components/chart/TradingChartCanvas';
import { CommentComposerModal } from '../components/inspector/CommentComposerModal';
import { TradeReasonDrawer } from '../components/inspector/TradeReasonDrawer';
import { CollapsibleBottomDock } from '../components/layout/CollapsibleBottomDock';
import { SplitResizer } from '../components/layout/SplitResizer';
import { StrategyTesterPanel } from '../components/layout/StrategyTesterPanel';
import {
  WorkspaceHeader,
  type ActiveWorkspace,
} from '../components/layout/WorkspaceHeader';
import { FloatingReplayBar } from '../components/replay/FloatingReplayBar';
import { useDrawingTools } from '../hooks/useDrawingTools';
import { useEngineData } from '../hooks/useEngineData';
import { useReplayController } from '../hooks/useReplayController';
import type { AuthSession, BackendHealth } from '../services/apiClient';
import { exportCommentsAsMarkdown } from '../services/commentStorage';
import type { ChartSeriesStyle, ChartTheme } from '../utils/chartSeries';
import { drawingScopeKey } from '../utils/drawings';
import type { IndicatorConfig } from '../types/engine';
import { formatCurrency } from '../utils/formatters';
import {
  clampNumber,
  DEFAULT_PANEL_SIZES,
  loadPanelSizes,
  savePanelSizes,
  type PanelSizes,
} from '../utils/panelSizes';
import {
  buildCatalogIndicatorSeries,
  type ActiveIndicatorInstance,
} from '../utils/indicatorCatalog';
import { buildIndicatorBundle } from '../utils/indicators';
import { computeMetricsUpTo } from '../utils/metrics';

const QuantLabModal = lazy(() =>
  import('../components/quant/QuantLabModal').then((m) => ({ default: m.QuantLabModal })),
);

interface StrategyEngineWorkspaceProps {
  activeWorkspace: ActiveWorkspace;
  onSelectWorkspace: (workspace: ActiveWorkspace) => void;
  authSession: AuthSession | null;
  backendHealth: BackendHealth;
  indicatorConfig: IndicatorConfig;
  extraIndicators?: ActiveIndicatorInstance[];
  chartStyle: ChartSeriesStyle;
  onChangeChartStyle: (style: ChartSeriesStyle) => void;
  chartTheme: ChartTheme;
  onToggleChartTheme: () => void;
  onOpenIndicators: () => void;
  onOpenAuth: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function StrategyEngineWorkspace({
  activeWorkspace,
  onSelectWorkspace,
  authSession,
  backendHealth,
  indicatorConfig,
  extraIndicators = [],
  chartStyle,
  onChangeChartStyle,
  chartTheme,
  onToggleChartTheme,
  onOpenIndicators,
  onOpenAuth,
  isFullscreen,
  onToggleFullscreen,
}: StrategyEngineWorkspaceProps) {
  const {
    run,
    comments,
    loadError,
    selectedTradeId,
    setSelectedTradeId,
    commentTarget,
    setCommentTarget,
    loadRunFromFile,
    resetToDemoRun,
    addComment,
    toggleCommentResolved,
    deleteComment,
  } = useEngineData();

  const {
    replay,
    maxIndex,
    togglePlay,
    stepForward,
    stepBackward,
    resetToStart,
    jumpToEnd,
    setCursorIndex,
    jumpToTime,
    setSpeed,
  } = useReplayController(run.bars);

  const [commentMode, setCommentMode] = useState(false);
  const [showSkipped, setShowSkipped] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [panelSizes, setPanelSizes] = useState<PanelSizes>(() => loadPanelSizes());
  const [quantLabOpen, setQuantLabOpen] = useState(false);

  useEffect(() => {
    savePanelSizes(panelSizes);
  }, [panelSizes]);

  const drawingScope = useMemo(
    () =>
      drawingScopeKey({
        feedMode: 'replay',
        runId: run.runId,
        symbol: run.symbol,
        timeframe: run.timeframe,
      }),
    [run.runId, run.symbol, run.timeframe],
  );

  const {
    drawings,
    activeTool,
    setActiveTool,
    selectedDrawingId,
    setSelectedDrawingId,
    hasPendingAnchor,
    setHasPendingAnchor,
    panZoomEnabled,
    togglePanZoom,
    addDrawing,
    updateDrawing,
    deleteDrawing,
    undoLast,
    deleteSelectedOrClear,
  } = useDrawingTools(drawingScope);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTool('cursor');
        setCommentMode(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [setActiveTool]);

  const visibleBars = useMemo(
    () => run.bars.slice(0, replay.cursorIndex + 1),
    [run.bars, replay.cursorIndex],
  );

  const computedOverlays = useMemo(() => {
    const base = buildIndicatorBundle(visibleBars, indicatorConfig);
    const catalogSeries = buildCatalogIndicatorSeries(visibleBars, extraIndicators);
    return {
      ...base,
      series: [...base.series, ...catalogSeries],
    };
  }, [visibleBars, indicatorConfig, extraIndicators]);

  const chartIndicators = useMemo(
    () =>
      run.indicators.length > 0 && run.runId !== 'step1-demo-btcusdt-15m'
        ? [...run.indicators, ...computedOverlays.series]
        : computedOverlays.series,
    [run.indicators, run.runId, computedOverlays.series],
  );

  const maxVisibleTime =
    visibleBars.length > 0 ? visibleBars[visibleBars.length - 1].time : 0;

  const visibleTrades = useMemo(
    () => run.trades.filter((t) => t.entryTime <= maxVisibleTime),
    [run.trades, maxVisibleTime],
  );

  const visibleEquity = useMemo(
    () => run.equityCurve.filter((e) => e.time <= maxVisibleTime),
    [run.equityCurve, maxVisibleTime],
  );

  const visibleSkipped = useMemo(
    () => (run.skippedSignals ?? []).filter((s) => s.time <= maxVisibleTime),
    [run.skippedSignals, maxVisibleTime],
  );

  const metrics = useMemo(
    () => computeMetricsUpTo(run.trades, run.equityCurve, run.initialCapital, maxVisibleTime),
    [run.trades, run.equityCurve, run.initialCapital, maxVisibleTime],
  );

  const selectedTrade = useMemo(
    () => run.trades.find((t) => t.id === selectedTradeId) ?? null,
    [run.trades, selectedTradeId],
  );

  const handleExportNotes = () => {
    const md = exportCommentsAsMarkdown(run, comments);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${run.runId}-review-notes.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--tv-bg-app)] text-[var(--tv-text-primary)] overflow-hidden">
      <WorkspaceHeader
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={onSelectWorkspace}
        symbol={run.symbol}
        timeframe={run.timeframe}
        chartStyle={chartStyle}
        onChangeChartStyle={onChangeChartStyle}
        chartTheme={chartTheme}
        onToggleChartTheme={onToggleChartTheme}
        onOpenIndicators={onOpenIndicators}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        backendHealth={backendHealth}
        authSession={authSession}
        onOpenAuth={onOpenAuth}
        leftSlot={
          <span className="px-2 py-0.5 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[10px] font-mono text-[#2962ff]">
            {run.engineVersion}
          </span>
        }
        rightSlot={
          <>
            <button
              type="button"
              disabled={backendHealth.status === 'OFFLINE' && !authSession}
              onClick={() => setQuantLabOpen(true)}
              title={
                backendHealth.status === 'OFFLINE' && !authSession
                  ? 'Quant Lab (Requires Java/Python backend — Coming soon standalone)'
                  : 'Open Event-Driven Backtester, Walk-Forward, Purged CV & PBO Quant Lab'
              }
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[#089981]" />
              <span>Quant Lab</span>
            </button>

            <label
              title="Load Engine Output JSON / OHLCV CSV"
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] cursor-pointer transition"
            >
              <Upload className="w-3.5 h-3.5 text-[#2962ff]" />
              <span className="hidden lg:inline">Load File</span>
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadRunFromFile(file);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => setCommentMode((v) => !v)}
              title="Click any candle to pin a comment or bug"
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded border text-[11px] font-medium transition ${
                commentMode
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-500'
                  : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:bg-[var(--tv-bg-hover)]'
              }`}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{commentMode ? 'Pinning' : 'Pin Note'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSkipped((v) => !v)}
              title="Show or hide signals blocked by engine risk rules"
              className={`inline-flex items-center gap-1 h-7 px-2 rounded border text-[11px] transition ${
                showSkipped
                  ? 'bg-[#2962ff]/15 border-[#2962ff]/60 text-[#2962ff]'
                  : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
              }`}
            >
              {showSkipped ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleExportNotes}
              title="Export Pinned Notes & Bugs as Markdown"
              className="inline-flex items-center justify-center w-7 h-7 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[#089981] transition"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            {run.runId !== 'step1-demo-btcusdt-15m' && (
              <button
                type="button"
                onClick={resetToDemoRun}
                title="Reset to Built-in Step-1 Demo Run"
                className="inline-flex items-center justify-center w-7 h-7 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            {!isFullscreen && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                title="Toggle Engine Reason Inspector"
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded border text-[11px] font-medium transition ${
                  inspectorOpen
                    ? 'bg-[#2962ff]/15 border-[#2962ff]/60 text-[#2962ff]'
                    : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
                }`}
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Inspector</span>
              </button>
            )}
          </>
        }
      />

      {loadError && (
        <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-1.5 text-xs text-rose-300 shrink-0">
          Failed to load engine file: {loadError}
        </div>
      )}

      {/* Middle Area: Drawing Rail + Chart & Bottom Replay Bar + Collapsible Reason Inspector */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-h-[320px] md:min-h-0 min-w-0">
          <div className="flex-1 flex flex-row min-h-[260px] min-w-0">
            <DrawingToolbar
              activeTool={activeTool}
              drawingCount={drawings.length}
              selectedDrawingId={selectedDrawingId}
              hasPendingAnchor={hasPendingAnchor}
              panZoomEnabled={panZoomEnabled}
              onSelectTool={(tool) => {
                setActiveTool(tool);
                if (tool !== 'cursor') {
                  setCommentMode(false);
                }
              }}
              onTogglePanZoom={togglePanZoom}
              onUndoLast={undoLast}
              onDeleteSelectedOrClear={deleteSelectedOrClear}
            />

            <TradingChartCanvas
              bars={visibleBars}
              indicators={chartIndicators}
              fvgZones={computedOverlays.fvgZones}
              sessions={computedOverlays.sessions}
              showVolume={indicatorConfig.volume}
              chartStyle={chartStyle}
              chartTheme={chartTheme}
              symbolLabel={run.symbol}
              timeframeLabel={`${run.timeframe} · ${run.strategyName}`}
              isFullscreen={isFullscreen}
              onToggleFullscreen={onToggleFullscreen}
              drawings={drawings}
              activeTool={activeTool}
              selectedDrawingId={selectedDrawingId}
              panZoomEnabled={panZoomEnabled}
              trades={visibleTrades}
              skippedSignals={visibleSkipped}
              comments={comments}
              selectedTradeId={selectedTradeId}
              commentMode={commentMode}
              showSkipped={showSkipped}
              onSelectTrade={(id) => setSelectedTradeId(id)}
              onRequestComment={(target) => {
                setCommentTarget(target);
                setCommentMode(false);
              }}
              onSelectDrawing={setSelectedDrawingId}
              onAddDrawing={addDrawing}
              onUpdateDrawing={updateDrawing}
              onDeleteDrawing={deleteDrawing}
              onPendingAnchorChange={setHasPendingAnchor}
            />
          </div>

          <FloatingReplayBar
            replay={replay}
            bars={run.bars}
            maxIndex={maxIndex}
            onTogglePlay={togglePlay}
            onStepForward={stepForward}
            onStepBackward={stepBackward}
            onResetToStart={resetToStart}
            onJumpToEnd={jumpToEnd}
            onSetCursorIndex={setCursorIndex}
            onSetSpeed={setSpeed}
          />
        </div>

        {!isFullscreen && (
          inspectorOpen ? (
            <>
              <SplitResizer
                orientation="vertical"
                label="Resize Engine Inspector width"
                onDragDelta={(dx) =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    inspectorWidth: clampNumber(prev.inspectorWidth - dx, 240, 540),
                  }))
                }
                onReset={() =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    inspectorWidth: DEFAULT_PANEL_SIZES.inspectorWidth,
                  }))
                }
              />
              <TradeReasonDrawer
                width={panelSizes.inspectorWidth}
                run={run}
                trade={selectedTrade}
                comments={comments}
                onClose={() => setInspectorOpen(false)}
                onJumpToTrade={(time) => jumpToTime(time)}
                onAskAboutTrade={(trade) =>
                  setCommentTarget({
                    time: trade.entryTime,
                    price: trade.entryPrice,
                    tradeId: trade.id,
                  })
                }
                onToggleResolveComment={toggleCommentResolved}
              />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              title="Expand Trade Reason Inspector"
              className="hidden md:flex w-5 shrink-0 items-center justify-center border-l border-[var(--tv-border)] bg-[var(--tv-bg-panel)] text-[var(--tv-text-dim)] hover:text-[var(--tv-text-primary)] hover:bg-[var(--tv-bg-elevated)] transition"
            >
              <PanelRight className="w-3 h-3" />
            </button>
          )
        )}
      </div>

      {/* Collapsible Bottom Strategy Tester Panel */}
      {!isFullscreen && (
        <CollapsibleBottomDock
          title="Strategy Tester, Equity Curve & Engine Diagnostics"
          open={bottomOpen}
          height={panelSizes.bottomDockHeight}
          onToggle={() => setBottomOpen((v) => !v)}
          onResizeDelta={(dy) =>
            setPanelSizes((prev) => ({
              ...prev,
              bottomDockHeight: clampNumber(prev.bottomDockHeight + dy, 120, 460),
            }))
          }
          onResetHeight={() =>
            setPanelSizes((prev) => ({
              ...prev,
              bottomDockHeight: DEFAULT_PANEL_SIZES.bottomDockHeight,
            }))
          }
          summary={
            <>
              <span className="font-mono tabular-nums">
                Trades: <strong className="text-[#d1d4dc]">{visibleTrades.length}</strong>
              </span>
              <span className="font-mono tabular-nums">
                Net Profit:{' '}
                <strong
                  className={
                    metrics.netProfit >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                  }
                >
                  {formatCurrency(metrics.netProfit)}
                </strong>
              </span>
              <span className="font-mono tabular-nums hidden sm:inline">
                Skipped: <strong className="text-[#d1d4dc]">{visibleSkipped.length}</strong>
              </span>
            </>
          }
        >
          <StrategyTesterPanel
            metrics={metrics}
            initialCapital={run.initialCapital}
            visibleEquity={visibleEquity}
            visibleTrades={visibleTrades}
            visibleSkipped={visibleSkipped}
            comments={comments}
            selectedTradeId={selectedTradeId}
            onSelectTrade={(trade) => {
              setSelectedTradeId(trade.id);
              if (trade.exitTime > maxVisibleTime) {
                jumpToTime(trade.exitTime);
              }
            }}
            onJumpToTime={(time) => jumpToTime(time)}
            onToggleResolveComment={toggleCommentResolved}
            onDeleteComment={deleteComment}
          />
        </CollapsibleBottomDock>
      )}

      {commentTarget && (
        <CommentComposerModal
          run={run}
          target={commentTarget}
          onClose={() => setCommentTarget(null)}
          onSave={addComment}
        />
      )}

      {quantLabOpen && (
        <Suspense fallback={null}>
          <QuantLabModal
            authSession={authSession}
            defaultSymbol={run.symbol}
            defaultTimeframe={run.timeframe}
            onOpenAuth={onOpenAuth}
            onClose={() => setQuantLabOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
