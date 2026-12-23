import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, PanelLeft, PanelRight, Search, X } from 'lucide-react';
import { DrawingToolbar } from '../components/chart/DrawingToolbar';
import { ChartLayoutSelector } from '../components/chart/ChartLayoutSelector';
import { MultiChartGrid } from '../components/chart/MultiChartGrid';
import type { OrderPreviewZone } from '../components/chart/positionZonePrimitive';
import { JournalEntryModal } from '../components/journal/JournalEntryModal';
import { CollapsibleBottomDock } from '../components/layout/CollapsibleBottomDock';
import { SplitResizer } from '../components/layout/SplitResizer';
import {
  WorkspaceHeader,
  type ActiveWorkspace,
} from '../components/layout/WorkspaceHeader';
import { WatchlistSidebar } from '../components/market/WatchlistSidebar';
import { PaperOrderTicket } from '../components/paper/PaperOrderTicket';
import { PaperPortfolioPanel } from '../components/paper/PaperPortfolioPanel';
import { PreTradeQuestionnaireModal } from '../components/risk/PreTradeQuestionnaireModal';
import { RiskSettingsModal } from '../components/risk/RiskSettingsModal';
import { useDrawingTools } from '../hooks/useDrawingTools';
import { useLiveMarketFeed } from '../hooks/useLiveMarketFeed';
import { usePaperTrading } from '../hooks/usePaperTrading';
import type { AuthSession, BackendHealth, JournalEntry, PlacePaperOrderPayload } from '../services/apiClient';
import {
  applyPanePatch,
  DEFAULT_MULTI_CHART_STATE,
  loadMultiChartState,
  saveMultiChartState,
  type MultiChartWorkspaceState,
} from '../utils/chartLayouts';
import type { ChartSeriesStyle, ChartTheme } from '../utils/chartSeries';
import {
  buildCatalogIndicatorSeries,
  type ActiveIndicatorInstance,
} from '../utils/indicatorCatalog';
import {
  evaluateAlertsOnBars,
  loadAlertsStore,
  saveAlertsStore,
  type AlertsStoreState,
  type AlertTriggerLog,
} from '../utils/alertsEngine';
import { drawingScopeKey } from '../utils/drawings';
import { formatCurrency } from '../utils/formatters';
import {
  clampNumber,
  DEFAULT_PANEL_SIZES,
  loadPanelSizes,
  savePanelSizes,
  type PanelSizes,
} from '../utils/panelSizes';
import type { IndicatorConfig } from '../types/engine';
import { buildIndicatorBundle } from '../utils/indicators';

const ScreenerModal = lazy(() =>
  import('../components/market/ScreenerModal').then((m) => ({
    default: m.ScreenerModal,
  })),
);

const AlertsModal = lazy(() =>
  import('../components/market/AlertsModal').then((m) => ({
    default: m.AlertsModal,
  })),
);

interface TradingTerminalWorkspaceProps {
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

export function TradingTerminalWorkspace({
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
}: TradingTerminalWorkspaceProps) {
  const backendAvailable = backendHealth.status !== 'OFFLINE' || Boolean(authSession);
  const liveFeed = useLiveMarketFeed(authSession, 'live');
  const paper = usePaperTrading(authSession, backendAvailable);
  const [multiChart, setMultiChart] = useState<MultiChartWorkspaceState>(
    DEFAULT_MULTI_CHART_STATE,
  );
  const [chartsLoaded, setChartsLoaded] = useState(false);
  const [screenerOpen, setScreenerOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [alertsStore, setAlertsStore] = useState<AlertsStoreState>({ alerts: [], logs: [] });
  const [alertToast, setAlertToast] = useState<AlertTriggerLog | null>(null);
  const chartBars = liveFeed.liveBars;

  useEffect(() => {
    void loadAlertsStore().then((loaded) => {
      setAlertsStore(loaded);
      setAlertsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (alertsLoaded) {
      void saveAlertsStore(alertsStore);
    }
  }, [alertsStore, alertsLoaded]);

  useEffect(() => {
    if (!alertsLoaded || chartBars.length < 2) return;
    const { nextState, newlyFired } = evaluateAlertsOnBars(
      alertsStore,
      liveFeed.selectedSymbol,
      chartBars,
    );
    if (newlyFired.length > 0) {
      setAlertsStore(nextState);
      setAlertToast(newlyFired[0]);
    }
  }, [chartBars, liveFeed.selectedSymbol, alertsLoaded]);

  useEffect(() => {
    void loadMultiChartState().then((loaded) => {
      // Keep Pane 0 booting immediately on BTCUSDT 15m on app mount while restoring layout/sync & extra panes.
      setMultiChart({
        ...loaded,
        activePaneIndex: 0,
        panes: [
          DEFAULT_MULTI_CHART_STATE.panes[0],
          ...loaded.panes.slice(1),
        ],
      });
      setChartsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (chartsLoaded) {
      void saveMultiChartState(multiChart);
    }
  }, [multiChart, chartsLoaded]);

  const [watchlistOpen, setWatchlistOpen] = useState(true);
  const [orderTicketOpen, setOrderTicketOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [panelSizes, setPanelSizes] = useState<PanelSizes>(() => loadPanelSizes());
  const [riskModalOpen, setRiskModalOpen] = useState(false);

  useEffect(() => {
    savePanelSizes(panelSizes);
  }, [panelSizes]);
  const [editingJournalEntry, setEditingJournalEntry] = useState<JournalEntry | null>(null);
  const [orderPreview, setOrderPreview] = useState<OrderPreviewZone | null>(null);
  const [questionnaireDraft, setQuestionnaireDraft] = useState<{
    side: 'BUY' | 'SELL';
    entry: number;
    sl?: number;
    tp?: number;
    pendingOrder?: Omit<PlacePaperOrderPayload, 'accountId' | 'questionnaireId' | 'symbol' | 'side'>;
  } | null>(null);

  const drawingScope = useMemo(
    () =>
      drawingScopeKey({
        feedMode: 'live',
        runId: 'live',
        symbol: liveFeed.selectedSymbol,
        timeframe: liveFeed.selectedTimeframe,
      }),
    [liveFeed.selectedSymbol, liveFeed.selectedTimeframe],
  );

  const {
    drawings,
    activeTool,
    setActiveTool,
    selectedDrawingId,
    setSelectedDrawingId,
    setHasPendingAnchor,
    hasPendingAnchor,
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
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [setActiveTool]);

  const computedOverlays = useMemo(() => {
    const base = buildIndicatorBundle(chartBars, indicatorConfig);
    const catalogSeries = buildCatalogIndicatorSeries(chartBars, extraIndicators);
    return {
      ...base,
      series: [...base.series, ...catalogSeries],
    };
  }, [chartBars, indicatorConfig, extraIndicators]);

  const activePane = multiChart.panes[multiChart.activePaneIndex] ?? multiChart.panes[0];

  const handlePaneInstrumentChange = (
    patch: { symbol?: string; timeframe?: typeof liveFeed.selectedTimeframe; chartStyle?: ChartSeriesStyle },
  ) => {
    const next = applyPanePatch(multiChart, multiChart.activePaneIndex, patch);
    setMultiChart(next);
    if (multiChart.activePaneIndex === 0 || multiChart.sync.syncSymbol || multiChart.sync.syncTimeframe) {
      liveFeed.selectLiveInstrument(
        next.panes[0].symbol,
        next.panes[0].timeframe,
      );
    }
    if (patch.chartStyle && multiChart.activePaneIndex === 0) {
      onChangeChartStyle(patch.chartStyle);
    }
  };

  const activePaperPosition = useMemo(
    () =>
      paper.summary?.openPositions.find((p) => p.symbol === liveFeed.selectedSymbol) ?? null,
    [paper.summary?.openPositions, liveFeed.selectedSymbol],
  );

  const openPositionsCount = paper.summary?.openPositions.length ?? 0;
  const openOrdersCount =
    paper.summary?.orders.filter((o) => o.status === 'PENDING').length ?? 0;

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--tv-bg-app)] text-[var(--tv-text-primary)] overflow-hidden">
      <WorkspaceHeader
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={onSelectWorkspace}
        symbol={activePane.symbol}
        timeframe={activePane.timeframe}
        onSelectTimeframe={(tf) => handlePaneInstrumentChange({ timeframe: tf })}
        chartStyle={activePane.chartStyle}
        onChangeChartStyle={(st) => handlePaneInstrumentChange({ chartStyle: st })}
        chartTheme={chartTheme}
        onToggleChartTheme={onToggleChartTheme}
        onOpenIndicators={onOpenIndicators}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        backendHealth={backendHealth}
        authSession={authSession}
        onOpenAuth={onOpenAuth}
        leftSlot={
          !isFullscreen && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setWatchlistOpen((v) => !v)}
                title="Toggle Watchlist"
                className={`inline-flex items-center justify-center w-7 h-7 rounded border transition ${
                  watchlistOpen
                    ? 'bg-[#2962ff]/15 border-[#2962ff]/60 text-[#2962ff]'
                    : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
                }`}
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
              <ChartLayoutSelector
                layout={multiChart.layout}
                sync={multiChart.sync}
                onSelectLayout={(layout) =>
                  setMultiChart((prev) => ({
                    ...prev,
                    layout,
                    activePaneIndex: 0,
                  }))
                }
                onToggleSync={(key) =>
                  setMultiChart((prev) => ({
                    ...prev,
                    sync: { ...prev.sync, [key]: !prev.sync[key] },
                  }))
                }
              />
            </div>
          )
        }
        rightSlot={
          <>
            <button
              type="button"
              onClick={() => setScreenerOpen(true)}
              title="Open Public Crypto Perpetuals & Market Screener"
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition"
            >
              <Search className="w-3.5 h-3.5 text-[#089981]" />
              <span className="hidden sm:inline">Screener</span>
            </button>

            <button
              type="button"
              onClick={() => setAlertsOpen(true)}
              title="Local Price & RSI Alerts"
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition"
            >
              <Bell className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Alerts</span>
              {alertsStore.alerts.filter((a) => a.active).length > 0 && (
                <span className="rounded-full bg-[#2962ff] px-1.5 text-[10px] font-mono text-white">
                  {alertsStore.alerts.filter((a) => a.active).length}
                </span>
              )}
            </button>

            <span
              title={
                liveFeed.dataSource === 'backend'
                  ? `Backend stream (${liveFeed.wsStatus})`
                  : liveFeed.dataSource === 'public_binance'
                    ? `Public Binance stream (${liveFeed.wsStatus})`
                    : `Feed offline (${liveFeed.wsStatus})`
              }
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)]"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveFeed.wsStatus === 'CONNECTED'
                    ? 'bg-[#089981]'
                    : liveFeed.wsStatus === 'STALE'
                      ? 'bg-amber-400'
                      : liveFeed.wsStatus === 'CONNECTING' || liveFeed.wsStatus === 'RECONNECTING'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-[#787b86]'
                }`}
              />
              {liveFeed.wsStatus === 'STALE'
                ? 'Stale'
                : liveFeed.wsStatus === 'CONNECTED'
                  ? 'Live'
                  : liveFeed.wsStatus === 'CONNECTING' || liveFeed.wsStatus === 'RECONNECTING'
                    ? 'Reconnecting'
                    : 'Disconnected'}
            </span>

            {!isFullscreen && (
              <button
                type="button"
                onClick={() => setOrderTicketOpen((v) => !v)}
                title="Toggle Order Ticket"
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded border text-[11px] font-medium transition ${
                  orderTicketOpen
                    ? 'bg-[#2962ff]/15 border-[#2962ff]/60 text-[#2962ff]'
                    : 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
                }`}
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Order Ticket</span>
              </button>
            )}
          </>
        }
      />

      {liveFeed.marketError && (
        <div className="bg-amber-500/12 border-b border-amber-500/35 px-4 py-1 text-xs text-amber-600 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <span>{liveFeed.marketError}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void liveFeed.reloadCandles()}
              className="px-2.5 py-0.5 rounded bg-amber-500/25 hover:bg-amber-500/40 border border-amber-500/50 text-amber-700 font-medium"
            >
              Retry
            </button>
            {!authSession && backendAvailable && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-700 font-medium"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      )}

      {/* Middle Area: Collapsible Watchlist + Drawing Rail + Chart + Collapsible Order Ticket */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {!isFullscreen && (
          watchlistOpen ? (
            <>
              <WatchlistSidebar
                open={watchlistOpen}
                width={panelSizes.watchlistWidth}
                feedMode="live"
                hideModeSwitch
                symbols={liveFeed.symbols}
                selectedSymbol={activePane.symbol}
                wsStatus={liveFeed.wsStatus}
                tickers={liveFeed.tickers}
                loadingCandles={liveFeed.loadingCandles}
                onSelectMode={liveFeed.setFeedMode}
                onSelectSymbol={(sym) => handlePaneInstrumentChange({ symbol: sym })}
                onAddSymbol={(sym) => {
                  liveFeed.addWatchlistSymbol(sym);
                  handlePaneInstrumentChange({ symbol: sym });
                }}
                onRemoveSymbol={liveFeed.removeWatchlistSymbol}
                onRefreshCandles={() => void liveFeed.reloadCandles()}
                onClose={() => setWatchlistOpen(false)}
              />
              <SplitResizer
                orientation="vertical"
                label="Resize left Watchlist width"
                onDragDelta={(dx) =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    watchlistWidth: clampNumber(prev.watchlistWidth + dx, 176, 440),
                  }))
                }
                onReset={() =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    watchlistWidth: DEFAULT_PANEL_SIZES.watchlistWidth,
                  }))
                }
              />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setWatchlistOpen(true)}
              title="Expand Watchlist"
              className="hidden md:flex w-5 shrink-0 items-center justify-center border-r border-[var(--tv-border)] bg-[var(--tv-bg-panel)] text-[var(--tv-text-dim)] hover:text-[var(--tv-text-primary)] hover:bg-[var(--tv-bg-elevated)] transition"
            >
              <PanelLeft className="w-3 h-3" />
            </button>
          )
        )}

        <div className="flex-1 flex flex-row min-h-[300px] md:min-h-0 min-w-0">
          <DrawingToolbar
            activeTool={activeTool}
            drawingCount={drawings.length}
            selectedDrawingId={selectedDrawingId}
            hasPendingAnchor={hasPendingAnchor}
            panZoomEnabled={panZoomEnabled}
            onSelectTool={(tool) => setActiveTool(tool)}
            onTogglePanZoom={togglePanZoom}
            onUndoLast={undoLast}
            onDeleteSelectedOrClear={deleteSelectedOrClear}
          />

          <MultiChartGrid
            layout={multiChart.layout}
            panes={multiChart.panes.map((p, idx) =>
              idx === 0
                ? {
                    ...p,
                    symbol: liveFeed.selectedSymbol,
                    timeframe: liveFeed.selectedTimeframe,
                    chartStyle,
                  }
                : p,
            )}
            activePaneIndex={multiChart.activePaneIndex}
            onSelectPane={(idx) => setMultiChart((prev) => ({ ...prev, activePaneIndex: idx }))}
            primaryBars={chartBars}
            primaryLoading={liveFeed.loadingCandles}
            primaryError={liveFeed.marketError}
            onRetryPrimary={() => void liveFeed.reloadCandles()}
            fallbackPreviewBars={[]}
            primaryOverlays={computedOverlays}
            indicatorConfig={indicatorConfig}
            extraIndicators={extraIndicators}
            chartTheme={chartTheme}
            isFullscreen={isFullscreen}
            onToggleFullscreen={onToggleFullscreen}
            drawings={drawings}
            activeTool={activeTool}
            selectedDrawingId={selectedDrawingId}
            panZoomEnabled={panZoomEnabled}
            activePaperPosition={activePaperPosition}
            orderPreview={orderTicketOpen ? orderPreview : null}
            onSelectDrawing={setSelectedDrawingId}
            onAddDrawing={addDrawing}
            onUpdateDrawing={updateDrawing}
            onDeleteDrawing={deleteDrawing}
            onPendingAnchorChange={setHasPendingAnchor}
            onLoadMoreHistory={() => void liveFeed.loadMoreHistory()}
          />
        </div>

        {!isFullscreen && (
          orderTicketOpen ? (
            <>
              <SplitResizer
                orientation="vertical"
                label="Resize Order Ticket width"
                onDragDelta={(dx) =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    orderTicketWidth: clampNumber(prev.orderTicketWidth - dx, 230, 480),
                  }))
                }
                onReset={() =>
                  setPanelSizes((prev) => ({
                    ...prev,
                    orderTicketWidth: DEFAULT_PANEL_SIZES.orderTicketWidth,
                  }))
                }
              />
              <PaperOrderTicket
                width={panelSizes.orderTicketWidth}
                symbol={liveFeed.selectedSymbol}
                currentPrice={
                  liveFeed.tickers[liveFeed.selectedSymbol]?.price ??
                  liveFeed.liveBars[liveFeed.liveBars.length - 1]?.close
                }
                authenticated={Boolean(authSession)}
                backendAvailable={backendAvailable}
                summary={paper.summary}
                riskStatus={paper.riskStatus}
                activeQuestionnaire={paper.activeQuestionnaire}
                submitting={paper.submitting}
                error={paper.error}
                lastNotice={paper.lastNotice}
                onOpenAuth={onOpenAuth}
                onClose={() => setOrderTicketOpen(false)}
                onOpenQuestionnaire={(draft) => setQuestionnaireDraft(draft)}
                onQuickApproveQuestionnaire={paper.submitQuestionnaire}
                onOpenRiskSettings={() => setRiskModalOpen(true)}
                onToggleKillSwitch={(active) =>
                  void paper.setKillSwitchState(
                    active,
                    active ? 'Triggered from Order Ticket' : 'Cleared by trader',
                  )
                }
                onSubmitOrder={async (payload) => {
                  const ok = await paper.submitOrder(payload);
                  if (ok) {
                    setBottomOpen(true);
                  }
                  return ok;
                }}
                onSyncMarkPrice={(sym, price) => paper.evaluateMarkPrice(sym, price)}
                onChangeOrderPreview={setOrderPreview}
              />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setOrderTicketOpen(true)}
              title="Expand Order Ticket"
              className="hidden md:flex w-5 shrink-0 items-center justify-center border-l border-[var(--tv-border)] bg-[var(--tv-bg-panel)] text-[var(--tv-text-dim)] hover:text-[var(--tv-text-primary)] hover:bg-[var(--tv-bg-elevated)] transition"
            >
              <PanelRight className="w-3 h-3" />
            </button>
          )
        )}
      </div>

      {/* Collapsible Bottom Order, Position, Journal, Analytics & Intelligence Dock (Backend-dependent) */}
      {!isFullscreen && backendAvailable && (
        <CollapsibleBottomDock
          title="Trading Account, Orders & Market Intelligence"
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
                Positions: <strong className="text-[#d1d4dc]">{openPositionsCount}</strong>
              </span>
              <span className="font-mono tabular-nums">
                Orders: <strong className="text-[#d1d4dc]">{openOrdersCount}</strong>
              </span>
              {paper.summary && (
                <span className="font-mono tabular-nums hidden sm:inline">
                  Equity:{' '}
                  <strong className="text-[#089981]">
                    {formatCurrency(paper.summary.account.equity)}
                  </strong>
                </span>
              )}
            </>
          }
        >
          <PaperPortfolioPanel
            summary={paper.summary}
            journalEntries={paper.journalEntries}
            analytics={paper.analytics}
            livePrices={liveFeed.tickers}
            accessToken={authSession?.accessToken}
            selectedSymbol={liveFeed.selectedSymbol}
            selectedTimeframe={liveFeed.selectedTimeframe}
            onCancelOrder={(orderId) => void paper.cancelOrder(orderId)}
            onClosePosition={(posId) => void paper.closePosition(posId)}
            onEditJournalEntry={(entry) => setEditingJournalEntry(entry)}
          />
        </CollapsibleBottomDock>
      )}

      {questionnaireDraft && paper.summary && (
        <PreTradeQuestionnaireModal
          accountId={paper.summary.account.id}
          symbol={liveFeed.selectedSymbol}
          side={questionnaireDraft.side}
          initialEntry={questionnaireDraft.entry}
          initialSl={questionnaireDraft.sl}
          initialTp={questionnaireDraft.tp}
          minRr={paper.riskStatus?.profile.minRiskRewardRatio ?? 1.5}
          currentSession={paper.riskStatus?.currentUtcSession ?? 'UTC'}
          onSubmit={async (payload) => {
            const saved = await paper.submitQuestionnaire(payload);
            if (saved && questionnaireDraft.pendingOrder) {
              const ord = questionnaireDraft.pendingOrder;
              if (ord.orderType === 'MARKET' && questionnaireDraft.entry > 0) {
                await paper.evaluateMarkPrice(liveFeed.selectedSymbol, questionnaireDraft.entry);
              }
              const ok = await paper.submitOrder({
                symbol: liveFeed.selectedSymbol,
                side: questionnaireDraft.side,
                orderType: ord.orderType,
                qty: ord.qty,
                limitPrice: ord.limitPrice,
                triggerPrice: ord.triggerPrice,
                stopLoss: ord.stopLoss,
                takeProfit: ord.takeProfit,
                reduceOnly: ord.reduceOnly,
                questionnaireId: saved.id,
              });
              if (ok) {
                setBottomOpen(true);
              }
            }
            return saved;
          }}
          onClose={() => setQuestionnaireDraft(null)}
        />
      )}

      {riskModalOpen && paper.riskStatus && (
        <RiskSettingsModal
          status={paper.riskStatus}
          onSaveProfile={paper.saveRiskProfile}
          onClearCooldown={paper.resetCooldown}
          onClose={() => setRiskModalOpen(false)}
        />
      )}

      {editingJournalEntry && (
        <JournalEntryModal
          entry={editingJournalEntry}
          onSave={paper.saveJournalEntry}
          onClose={() => setEditingJournalEntry(null)}
        />
      )}

      {screenerOpen && (
        <Suspense fallback={null}>
          <ScreenerModal
            selectedSymbol={activePane.symbol}
            timeframe={activePane.timeframe}
            onSelectSymbol={(sym) => handlePaneInstrumentChange({ symbol: sym })}
            onAddToWatchlist={(sym) => liveFeed.addWatchlistSymbol(sym)}
            onClose={() => setScreenerOpen(false)}
          />
        </Suspense>
      )}

      {alertsOpen && (
        <Suspense fallback={null}>
          <AlertsModal
            symbol={activePane.symbol}
            currentPrice={
              liveFeed.tickers[activePane.symbol]?.price ??
              chartBars[chartBars.length - 1]?.close
            }
            store={alertsStore}
            onChangeStore={setAlertsStore}
            onSelectSymbol={(sym) => handlePaneInstrumentChange({ symbol: sym })}
            onClose={() => setAlertsOpen(false)}
          />
        </Suspense>
      )}

      {alertToast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-lg border border-amber-400/50 bg-[#1e222d] px-3.5 py-2.5 text-xs shadow-2xl">
          <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <div className="font-semibold text-white">
              Alert Triggered: {alertToast.symbol}
            </div>
            <div className="text-[11px] text-amber-200">{alertToast.note}</div>
          </div>
          <button
            type="button"
            onClick={() => setAlertToast(null)}
            className="p-1 text-[#9598a1] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
