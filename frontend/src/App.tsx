import { useEffect, useMemo, useState } from 'react';
import { AuthStatusModal } from './components/auth/AuthStatusModal';
import { JournalEntryModal } from './components/journal/JournalEntryModal';
import { DrawingToolbar } from './components/chart/DrawingToolbar';
import { IndicatorConfigModal } from './components/chart/IndicatorConfigModal';
import { QuantLabModal } from './components/quant/QuantLabModal';
import { TradingChartCanvas } from './components/chart/TradingChartCanvas';
import { CommentComposerModal } from './components/inspector/CommentComposerModal';
import { TradeReasonDrawer } from './components/inspector/TradeReasonDrawer';
import { StrategyTesterPanel } from './components/layout/StrategyTesterPanel';
import { TopToolbar } from './components/layout/TopToolbar';
import { WatchlistSidebar } from './components/market/WatchlistSidebar';
import { PaperOrderTicket } from './components/paper/PaperOrderTicket';
import { PaperPortfolioPanel } from './components/paper/PaperPortfolioPanel';
import { PreTradeQuestionnaireModal } from './components/risk/PreTradeQuestionnaireModal';
import { RiskSettingsModal } from './components/risk/RiskSettingsModal';
import { useEngineData } from './hooks/useEngineData';
import { useLiveMarketFeed } from './hooks/useLiveMarketFeed';
import { usePaperTrading } from './hooks/usePaperTrading';
import { useReplayController } from './hooks/useReplayController';
import {
  fetchBackendHealth,
  type AuthSession,
  type BackendHealth,
  type JournalEntry,
} from './services/apiClient';
import { exportCommentsAsMarkdown } from './services/commentStorage';
import {
  drawingScopeKey,
  loadDrawings,
  saveDrawings,
  type ChartDrawing,
  type DrawingToolType,
} from './utils/drawings';
import {
  buildIndicatorBundle,
  loadIndicatorConfig,
  saveIndicatorConfig,
} from './utils/indicators';
import { computeMetricsUpTo } from './utils/metrics';

export function App() {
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
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({ status: 'OFFLINE' });
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [indicatorConfig, setIndicatorConfig] = useState(() => loadIndicatorConfig());
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(true);
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [quantLabOpen, setQuantLabOpen] = useState(false);
  const [editingJournalEntry, setEditingJournalEntry] = useState<JournalEntry | null>(null);
  const [questionnaireDraft, setQuestionnaireDraft] = useState<{
    side: 'BUY' | 'SELL';
    entry: number;
    sl?: number;
    tp?: number;
  } | null>(null);
  const liveFeed = useLiveMarketFeed(authSession);
  const paper = usePaperTrading(authSession, liveFeed.feedMode === 'live');

  const activeDrawingScope = useMemo(
    () =>
      drawingScopeKey({
        feedMode: liveFeed.feedMode,
        runId: run.runId,
        symbol: liveFeed.selectedSymbol,
        timeframe: liveFeed.selectedTimeframe,
      }),
    [liveFeed.feedMode, run.runId, liveFeed.selectedSymbol, liveFeed.selectedTimeframe],
  );

  const [drawings, setDrawings] = useState<ChartDrawing[]>(() =>
    loadDrawings(activeDrawingScope),
  );
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingToolType>('cursor');
  const [hasPendingDrawingAnchor, setHasPendingDrawingAnchor] = useState(false);

  useEffect(() => {
    setDrawings(loadDrawings(activeDrawingScope));
    setActiveDrawingTool('cursor');
    setHasPendingDrawingAnchor(false);
  }, [activeDrawingScope]);

  useEffect(() => {
    saveDrawings(activeDrawingScope, drawings);
  }, [activeDrawingScope, drawings]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDrawingTool('cursor');
        setCommentMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    saveIndicatorConfig(indicatorConfig);
  }, [indicatorConfig]);

  useEffect(() => {
    let active = true;
    const pollHealth = async () => {
      const next = await fetchBackendHealth();
      if (active) setBackendHealth(next);
    };
    void pollHealth();
    const timer = window.setInterval(pollHealth, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const visibleBars = useMemo(
    () => run.bars.slice(0, replay.cursorIndex + 1),
    [run.bars, replay.cursorIndex],
  );

  const activeBars = liveFeed.feedMode === 'live' ? liveFeed.liveBars : visibleBars;

  const computedOverlays = useMemo(
    () => buildIndicatorBundle(activeBars, indicatorConfig),
    [activeBars, indicatorConfig],
  );

  const chartIndicators = useMemo(() => {
    if (liveFeed.feedMode === 'live') {
      return computedOverlays.series;
    }
    return run.indicators.length > 0 && run.runId !== 'step1-demo-btcusdt-15m'
      ? [...run.indicators, ...computedOverlays.series]
      : computedOverlays.series;
  }, [liveFeed.feedMode, run.indicators, run.runId, computedOverlays.series]);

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
    () =>
      computeMetricsUpTo(
        run.trades,
        run.equityCurve,
        run.initialCapital,
        maxVisibleTime,
      ),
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
    <div className="h-screen w-screen flex flex-col bg-[#0b0e14] text-[#d1d4dc] overflow-hidden">
      <TopToolbar
        run={run}
        replay={replay}
        maxIndex={maxIndex}
        commentMode={commentMode}
        showSkipped={showSkipped}
        backendHealth={backendHealth}
        authSession={authSession}
        feedMode={liveFeed.feedMode}
        watchlistOpen={watchlistOpen}
        liveSymbol={liveFeed.selectedSymbol}
        liveTimeframe={liveFeed.selectedTimeframe}
        wsStatus={liveFeed.wsStatus}
        onToggleWatchlist={() => setWatchlistOpen((v) => !v)}
        onSelectTimeframe={(tf) => liveFeed.selectLiveInstrument(liveFeed.selectedSymbol, tf)}
        onSetFeedMode={liveFeed.setFeedMode}
        onTogglePlay={togglePlay}
        onStepForward={stepForward}
        onStepBackward={stepBackward}
        onResetToStart={resetToStart}
        onJumpToEnd={jumpToEnd}
        onSetCursorIndex={setCursorIndex}
        onSetSpeed={setSpeed}
        onToggleCommentMode={() => setCommentMode((v) => !v)}
        onToggleShowSkipped={() => setShowSkipped((v) => !v)}
        onUploadFile={(file) => {
          liveFeed.setFeedMode('replay');
          void loadRunFromFile(file);
        }}
        onExportNotes={handleExportNotes}
        onResetDemo={() => {
          liveFeed.setFeedMode('replay');
          resetToDemoRun();
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenIndicators={() => setIndicatorsOpen(true)}
        onOpenQuantLab={() => setQuantLabOpen(true)}
      />

      {loadError && (
        <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2 text-xs text-rose-300">
          Failed to load engine file: {loadError}
        </div>
      )}

      {liveFeed.feedMode === 'live' && liveFeed.marketError && (
        <div className="bg-amber-500/12 border-b border-amber-500/35 px-4 py-1.5 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>{liveFeed.marketError}</span>
          {!authSession && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-2.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-medium"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {/* Middle Workspace: Watchlist + Main Chart + Trade Reason Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <WatchlistSidebar
          open={watchlistOpen}
          feedMode={liveFeed.feedMode}
          symbols={liveFeed.symbols}
          selectedSymbol={liveFeed.selectedSymbol}
          wsStatus={liveFeed.wsStatus}
          tickers={liveFeed.tickers}
          loadingCandles={liveFeed.loadingCandles}
          onSelectMode={liveFeed.setFeedMode}
          onSelectSymbol={(sym) => liveFeed.selectLiveInstrument(sym)}
          onRefreshCandles={() => void liveFeed.reloadCandles()}
          onClose={() => setWatchlistOpen(false)}
        />

        <div className="flex-1 flex flex-row min-h-[320px] min-w-0">
          <DrawingToolbar
            activeTool={activeDrawingTool}
            drawingCount={drawings.length}
            hasPendingAnchor={hasPendingDrawingAnchor}
            onSelectTool={(tool) => {
              setActiveDrawingTool(tool);
              if (tool !== 'cursor') {
                setCommentMode(false);
              }
            }}
            onUndoLast={() => setDrawings((prev) => prev.slice(0, -1))}
            onClearAll={() => setDrawings([])}
          />

          <TradingChartCanvas
            bars={activeBars}
            indicators={chartIndicators}
            fvgZones={computedOverlays.fvgZones}
            sessions={computedOverlays.sessions}
            showVolume={indicatorConfig.volume}
            drawings={drawings}
            activeTool={activeDrawingTool}
            activePaperPosition={
              liveFeed.feedMode === 'live'
                ? paper.summary?.openPositions.find(
                    (p) => p.symbol === liveFeed.selectedSymbol,
                  ) ?? null
                : null
            }
            trades={liveFeed.feedMode === 'live' ? [] : visibleTrades}
            skippedSignals={liveFeed.feedMode === 'live' ? [] : visibleSkipped}
            comments={liveFeed.feedMode === 'live' ? [] : comments}
            selectedTradeId={liveFeed.feedMode === 'live' ? null : selectedTradeId}
            commentMode={commentMode}
            showSkipped={showSkipped}
            onSelectTrade={(id) => setSelectedTradeId(id)}
            onRequestComment={(target) => {
              setCommentTarget(target);
              setCommentMode(false);
            }}
            onAddDrawing={(next) => {
              setDrawings((prev) => [...prev, next]);
              setActiveDrawingTool('cursor');
            }}
            onPendingAnchorChange={setHasPendingDrawingAnchor}
          />
        </div>

        {liveFeed.feedMode === 'replay' ? (
          <TradeReasonDrawer
            run={run}
            trade={selectedTrade}
            comments={comments}
            onClose={() => setSelectedTradeId(null)}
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
        ) : (
          <PaperOrderTicket
            symbol={liveFeed.selectedSymbol}
            currentPrice={
              liveFeed.tickers[liveFeed.selectedSymbol]?.price ??
              activeBars[activeBars.length - 1]?.close
            }
            authenticated={Boolean(authSession)}
            summary={paper.summary}
            riskStatus={paper.riskStatus}
            activeQuestionnaire={paper.activeQuestionnaire}
            submitting={paper.submitting}
            error={paper.error}
            lastNotice={paper.lastNotice}
            onOpenAuth={() => setAuthModalOpen(true)}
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

      {/* Bottom Strategy Tester (Replay) or Paper Portfolio (Live) */}
      {liveFeed.feedMode === 'replay' ? (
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
      ) : (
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
      )}

      {commentTarget && (
        <CommentComposerModal
          run={run}
          target={commentTarget}
          onClose={() => setCommentTarget(null)}
          onSave={addComment}
        />
      )}

      {authModalOpen && (
        <AuthStatusModal
          session={authSession}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(next) => setAuthSession(next)}
          onSignedOut={() => setAuthSession(null)}
        />
      )}

      {indicatorsOpen && (
        <IndicatorConfigModal
          config={indicatorConfig}
          onChange={setIndicatorConfig}
          onClose={() => setIndicatorsOpen(false)}
        />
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

      {quantLabOpen && (
        <QuantLabModal
          authSession={authSession}
          defaultSymbol={liveFeed.selectedSymbol}
          defaultTimeframe={liveFeed.selectedTimeframe}
          onOpenAuth={() => setAuthModalOpen(true)}
          onClose={() => setQuantLabOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
