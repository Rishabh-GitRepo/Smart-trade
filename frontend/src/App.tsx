import { useEffect, useMemo, useState } from 'react';
import { AuthStatusModal } from './components/auth/AuthStatusModal';
import { IndicatorConfigModal } from './components/chart/IndicatorConfigModal';
import { TradingChartCanvas } from './components/chart/TradingChartCanvas';
import { CommentComposerModal } from './components/inspector/CommentComposerModal';
import { TradeReasonDrawer } from './components/inspector/TradeReasonDrawer';
import { StrategyTesterPanel } from './components/layout/StrategyTesterPanel';
import { TopToolbar } from './components/layout/TopToolbar';
import { useEngineData } from './hooks/useEngineData';
import { useReplayController } from './hooks/useReplayController';
import {
  fetchBackendHealth,
  type AuthSession,
  type BackendHealth,
} from './services/apiClient';
import { exportCommentsAsMarkdown } from './services/commentStorage';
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

  const computedOverlays = useMemo(
    () => buildIndicatorBundle(visibleBars, indicatorConfig),
    [visibleBars, indicatorConfig],
  );

  const chartIndicators = useMemo(
    () => (run.indicators.length > 0 && run.runId !== 'step1-demo-btcusdt-15m'
      ? [...run.indicators, ...computedOverlays.series]
      : computedOverlays.series),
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
        onTogglePlay={togglePlay}
        onStepForward={stepForward}
        onStepBackward={stepBackward}
        onResetToStart={resetToStart}
        onJumpToEnd={jumpToEnd}
        onSetCursorIndex={setCursorIndex}
        onSetSpeed={setSpeed}
        onToggleCommentMode={() => setCommentMode((v) => !v)}
        onToggleShowSkipped={() => setShowSkipped((v) => !v)}
        onUploadFile={loadRunFromFile}
        onExportNotes={handleExportNotes}
        onResetDemo={resetToDemoRun}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenIndicators={() => setIndicatorsOpen(true)}
      />

      {loadError && (
        <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2 text-xs text-rose-300">
          Failed to load engine file: {loadError}
        </div>
      )}

      {/* Middle Workspace: Main Chart + Trade Reason Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <TradingChartCanvas
          bars={visibleBars}
          indicators={chartIndicators}
          fvgZones={computedOverlays.fvgZones}
          sessions={computedOverlays.sessions}
          showVolume={indicatorConfig.volume}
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
        />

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
      </div>

      {/* Bottom Strategy Tester / Trade Reasons / Notes */}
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
    </div>
  );
}

export default App;
