import { useEffect, useMemo, useState } from 'react';
import { PanelLeft, PanelRight } from 'lucide-react';
import { DrawingToolbar } from '../components/chart/DrawingToolbar';
import { TradingChartCanvas } from '../components/chart/TradingChartCanvas';
import { JournalEntryModal } from '../components/journal/JournalEntryModal';
import { CollapsibleBottomDock } from '../components/layout/CollapsibleBottomDock';
import {
  WorkspaceHeader,
  type ActiveWorkspace,
} from '../components/layout/WorkspaceHeader';
import { WatchlistSidebar } from '../components/market/WatchlistSidebar';
import { PaperOrderTicket } from '../components/paper/PaperOrderTicket';
import { PaperPortfolioPanel } from '../components/paper/PaperPortfolioPanel';
import { PreTradeQuestionnaireModal } from '../components/risk/PreTradeQuestionnaireModal';
import { RiskSettingsModal } from '../components/risk/RiskSettingsModal';
import { useLiveMarketFeed } from '../hooks/useLiveMarketFeed';
import { usePaperTrading } from '../hooks/usePaperTrading';
import type { AuthSession, BackendHealth, JournalEntry } from '../services/apiClient';
import { createSampleEngineRun } from '../services/sampleEngineRun';
import type { ChartSeriesStyle, ChartTheme } from '../utils/chartSeries';
import {
  drawingScopeKey,
  loadDrawings,
  saveDrawings,
  type ChartDrawing,
  type DrawingToolType,
} from '../utils/drawings';
import { formatCurrency } from '../utils/formatters';
import type { IndicatorConfig } from '../types/engine';
import { buildIndicatorBundle } from '../utils/indicators';

interface TradingTerminalWorkspaceProps {
  activeWorkspace: ActiveWorkspace;
  onSelectWorkspace: (workspace: ActiveWorkspace) => void;
  authSession: AuthSession | null;
  backendHealth: BackendHealth;
  indicatorConfig: IndicatorConfig;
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
  chartStyle,
  onChangeChartStyle,
  chartTheme,
  onToggleChartTheme,
  onOpenIndicators,
  onOpenAuth,
  isFullscreen,
  onToggleFullscreen,
}: TradingTerminalWorkspaceProps) {
  const liveFeed = useLiveMarketFeed(authSession, 'live');
  const paper = usePaperTrading(authSession, true);
  const [offlinePreviewBars] = useState(() => createSampleEngineRun().run.bars);
  const isPreviewMode = liveFeed.liveBars.length === 0;
  const chartBars = isPreviewMode ? offlinePreviewBars : liveFeed.liveBars;

  const [watchlistOpen, setWatchlistOpen] = useState(true);
  const [orderTicketOpen, setOrderTicketOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [editingJournalEntry, setEditingJournalEntry] = useState<JournalEntry | null>(null);
  const [questionnaireDraft, setQuestionnaireDraft] = useState<{
    side: 'BUY' | 'SELL';
    entry: number;
    sl?: number;
    tp?: number;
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

  const [drawings, setDrawings] = useState<ChartDrawing[]>(() => loadDrawings(drawingScope));
  const [activeTool, setActiveTool] = useState<DrawingToolType>('cursor');
  const [hasPendingAnchor, setHasPendingAnchor] = useState(false);

  useEffect(() => {
    setDrawings(loadDrawings(drawingScope));
    setActiveTool('cursor');
    setHasPendingAnchor(false);
  }, [drawingScope]);

  useEffect(() => {
    saveDrawings(drawingScope, drawings);
  }, [drawingScope, drawings]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTool('cursor');
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const computedOverlays = useMemo(
    () => buildIndicatorBundle(chartBars, indicatorConfig),
    [chartBars, indicatorConfig],
  );

  const activePaperPosition = useMemo(
    () =>
      paper.summary?.openPositions.find((p) => p.symbol === liveFeed.selectedSymbol) ?? null,
    [paper.summary?.openPositions, liveFeed.selectedSymbol],
  );

  const openPositionsCount = paper.summary?.openPositions.length ?? 0;
  const openOrdersCount =
    paper.summary?.orders.filter((o) => o.status === 'PENDING').length ?? 0;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0c1018] text-[#d1d4dc] overflow-hidden">
      <WorkspaceHeader
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={onSelectWorkspace}
        symbol={liveFeed.selectedSymbol}
        timeframe={liveFeed.selectedTimeframe}
        onSelectTimeframe={(tf) => liveFeed.selectLiveInstrument(liveFeed.selectedSymbol, tf)}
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
          !isFullscreen && (
            <button
              type="button"
              onClick={() => setWatchlistOpen((v) => !v)}
              title="Toggle Watchlist"
              className={`inline-flex items-center justify-center w-7 h-7 rounded border transition ${
                watchlistOpen
                  ? 'bg-[#2962ff]/20 border-[#2962ff]/50 text-[#7aa2ff]'
                  : 'bg-[#1e222d] border-[#2a2e39] text-[#9598a1] hover:text-white'
              }`}
            >
              <PanelLeft className="w-3.5 h-3.5" />
            </button>
          )
        }
        rightSlot={
          <>
            <span
              title={
                liveFeed.dataSource === 'backend'
                  ? 'Authenticated Spring Boot + PostgreSQL stream'
                  : liveFeed.dataSource === 'public_binance'
                    ? 'Keyless Binance Futures public feed'
                    : 'Offline preview data'
              }
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[#1e222d] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc]"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveFeed.wsStatus === 'CONNECTED'
                    ? 'bg-[#089981]'
                    : liveFeed.wsStatus === 'CONNECTING' || liveFeed.wsStatus === 'RECONNECTING'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-[#787b86]'
                }`}
              />
              {liveFeed.dataSource === 'backend'
                ? 'Backend Live'
                : liveFeed.dataSource === 'public_binance'
                  ? 'Public Binance'
                  : 'Preview'}
            </span>

            {!isFullscreen && (
              <button
                type="button"
                onClick={() => setOrderTicketOpen((v) => !v)}
                title="Toggle Order Ticket"
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded border text-[11px] font-medium transition ${
                  orderTicketOpen
                    ? 'bg-[#2962ff]/20 border-[#2962ff]/50 text-[#7aa2ff]'
                    : 'bg-[#1e222d] border-[#2a2e39] text-[#9598a1] hover:text-white'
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
        <div className="bg-amber-500/12 border-b border-amber-500/35 px-4 py-1 text-xs text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <span>{liveFeed.marketError}</span>
          {!authSession && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-2.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-medium"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {/* Middle Area: Collapsible Watchlist + Drawing Rail + Chart + Collapsible Order Ticket */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {!isFullscreen && (
          <WatchlistSidebar
            open={watchlistOpen}
            feedMode="live"
            hideModeSwitch
            symbols={liveFeed.symbols}
            selectedSymbol={liveFeed.selectedSymbol}
            wsStatus={liveFeed.wsStatus}
            tickers={liveFeed.tickers}
            loadingCandles={liveFeed.loadingCandles}
            onSelectMode={liveFeed.setFeedMode}
            onSelectSymbol={(sym) => liveFeed.selectLiveInstrument(sym)}
            onAddSymbol={liveFeed.addWatchlistSymbol}
            onRemoveSymbol={liveFeed.removeWatchlistSymbol}
            onRefreshCandles={() => void liveFeed.reloadCandles()}
            onClose={() => setWatchlistOpen(false)}
          />
        )}

        <div className="flex-1 flex flex-row min-h-[300px] md:min-h-0 min-w-0">
          <DrawingToolbar
            activeTool={activeTool}
            drawingCount={drawings.length}
            hasPendingAnchor={hasPendingAnchor}
            onSelectTool={(tool) => setActiveTool(tool)}
            onUndoLast={() => setDrawings((prev) => prev.slice(0, -1))}
            onClearAll={() => setDrawings([])}
          />

          <TradingChartCanvas
            bars={chartBars}
            indicators={computedOverlays.series}
            fvgZones={computedOverlays.fvgZones}
            sessions={computedOverlays.sessions}
            showVolume={indicatorConfig.volume}
            chartStyle={chartStyle}
            chartTheme={chartTheme}
            symbolLabel={liveFeed.selectedSymbol}
            timeframeLabel={
              isPreviewMode
                ? `${liveFeed.selectedTimeframe} · Offline Preview`
                : liveFeed.selectedTimeframe
            }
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
            onAddDrawing={(next) => {
              setDrawings((prev) => [...prev, next]);
              setActiveTool('cursor');
            }}
            onPendingAnchorChange={setHasPendingAnchor}
          />
        </div>

        {!isFullscreen && orderTicketOpen && (
          <PaperOrderTicket
            symbol={liveFeed.selectedSymbol}
            currentPrice={
              liveFeed.tickers[liveFeed.selectedSymbol]?.price ??
              liveFeed.liveBars[liveFeed.liveBars.length - 1]?.close
            }
            authenticated={Boolean(authSession)}
            summary={paper.summary}
            riskStatus={paper.riskStatus}
            activeQuestionnaire={paper.activeQuestionnaire}
            submitting={paper.submitting}
            error={paper.error}
            lastNotice={paper.lastNotice}
            onOpenAuth={onOpenAuth}
            onOpenQuestionnaire={(draft) => setQuestionnaireDraft(draft)}
            onOpenRiskSettings={() => setRiskModalOpen(true)}
            onToggleKillSwitch={(active) =>
              void paper.setKillSwitchState(
                active,
                active ? 'Triggered from Order Ticket' : 'Cleared by trader',
              )
            }
            onSubmitOrder={paper.submitOrder}
            onSyncMarkPrice={(sym, price) => void paper.evaluateMarkPrice(sym, price)}
          />
        )}
      </div>

      {/* Collapsible Bottom Order, Position, Journal, Analytics & Intelligence Dock */}
      {!isFullscreen && (
        <CollapsibleBottomDock
          title="Trading Account, Orders & Market Intelligence"
          open={bottomOpen}
          onToggle={() => setBottomOpen((v) => !v)}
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
          onSubmit={paper.submitQuestionnaire}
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
    </div>
  );
}
