import { useRef } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FastForward,
  FlaskConical,
  MessageSquarePlus,
  PanelLeft,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  StepBack,
  StepForward,
  Upload,
} from 'lucide-react';
import type { FeedMode, WsConnectionStatus } from '../../hooks/useLiveMarketFeed';
import type { AuthSession, BackendHealth } from '../../services/apiClient';
import type { EngineRun, ReplayState } from '../../types/engine';
import { formatIstTimestamp } from '../../utils/formatters';
import { SUPPORTED_TIMEFRAMES, type SupportedTimeframe } from '../../utils/marketStream';

interface TopToolbarProps {
  run: EngineRun;
  replay: ReplayState;
  maxIndex: number;
  commentMode: boolean;
  showSkipped: boolean;
  backendHealth: BackendHealth;
  authSession: AuthSession | null;
  feedMode: FeedMode;
  watchlistOpen: boolean;
  liveSymbol: string;
  liveTimeframe: SupportedTimeframe;
  wsStatus: WsConnectionStatus;
  onToggleWatchlist: () => void;
  onSelectTimeframe: (tf: SupportedTimeframe) => void;
  onSetFeedMode: (mode: FeedMode) => void;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onStepBackward: () => void;
  onResetToStart: () => void;
  onJumpToEnd: () => void;
  onSetCursorIndex: (idx: number) => void;
  onSetSpeed: (speed: number) => void;
  onToggleCommentMode: () => void;
  onToggleShowSkipped: () => void;
  onUploadFile: (file: File) => void;
  onExportNotes: () => void;
  onResetDemo: () => void;
  onOpenAuth: () => void;
  onOpenIndicators: () => void;
  onOpenQuantLab: () => void;
}

const SPEEDS = [1, 2, 4, 10, 20];

export function TopToolbar({
  run,
  replay,
  maxIndex,
  commentMode,
  showSkipped,
  backendHealth,
  authSession,
  feedMode,
  watchlistOpen,
  liveSymbol,
  liveTimeframe,
  wsStatus,
  onToggleWatchlist,
  onSelectTimeframe,
  onSetFeedMode,
  onTogglePlay,
  onStepForward,
  onStepBackward,
  onResetToStart,
  onJumpToEnd,
  onSetCursorIndex,
  onSetSpeed,
  onToggleCommentMode,
  onToggleShowSkipped,
  onUploadFile,
  onExportNotes,
  onResetDemo,
  onOpenAuth,
  onOpenIndicators,
  onOpenQuantLab,
}: TopToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentBar = run.bars[replay.cursorIndex];

  return (
    <header className="border-b border-[#1e2536] bg-[#0b0e14] px-3 py-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Engine / Live Symbol Info & Multi-Timeframe Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleWatchlist}
            title="Toggle Watchlist & Symbol Search"
            className={`p-1.5 rounded border transition ${
              watchlistOpen
                ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                : 'bg-[#161c28] border-[#263044] text-slate-300 hover:text-white'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-tight text-slate-100">
              {feedMode === 'live' ? liveSymbol : run.symbol}
            </span>
            <div className="flex items-center rounded bg-[#111622] border border-[#242e42] p-0.5">
              {SUPPORTED_TIMEFRAMES.map((tf) => {
                const isSelected =
                  feedMode === 'live' ? liveTimeframe === tf : run.timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onSelectTimeframe(tf)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition ${
                      isSelected
                        ? feedMode === 'live'
                          ? 'bg-emerald-500/25 text-emerald-200 font-semibold'
                          : 'bg-sky-500/25 text-sky-200 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>

          {feedMode === 'live' ? (
            <button
              type="button"
              onClick={() => onSetFeedMode('replay')}
              title="Live Terminal active (click to switch back to Engine Replay)"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsStatus === 'CONNECTED'
                    ? 'bg-emerald-400'
                    : wsStatus === 'CONNECTING' || wsStatus === 'RECONNECTING'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-400'
                }`}
              />
              Live · {wsStatus === 'CONNECTED' ? 'Streaming' : wsStatus}
            </button>
          ) : (
            <>
              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-[11px] font-medium text-sky-300">
                {run.engineVersion}
              </span>
              <span className="text-xs text-slate-400 hidden sm:inline">
                {run.strategyName}
              </span>
            </>
          )}
        </div>

        {/* Center: Bar Replay Controls */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1e2536] bg-[#0f131b] px-2 py-1">
          <button
            type="button"
            onClick={onResetToStart}
            className="p-1.5 rounded hover:bg-[#1e2536] text-slate-300"
            title="Restart Bar Replay from beginning"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onStepBackward}
            className="p-1.5 rounded hover:bg-[#1e2536] text-slate-300"
            title="Step Back 1 Candle"
          >
            <StepBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition ${
              replay.isPlaying
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                : 'bg-sky-600 hover:bg-sky-500 text-white'
            }`}
            title="Play / Pause Bar Replay"
          >
            {replay.isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Replay
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onStepForward}
            className="p-1.5 rounded hover:bg-[#1e2536] text-slate-300"
            title="Step Forward 1 Candle"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onJumpToEnd}
            className="p-1.5 rounded hover:bg-[#1e2536] text-slate-300"
            title="Jump to End of Backtest"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[#1e2536] mx-1" />

          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <FastForward className="w-3 h-3 text-slate-500" />
            <select
              value={replay.speed}
              onChange={(e) => onSetSpeed(Number(e.target.value))}
              className="bg-transparent text-slate-200 font-mono focus:outline-none cursor-pointer"
              title="Replay Speed"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s} className="bg-[#0f131b]">
                  {s}x
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Indicators, Comment Pinning, File Load, Export */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={onOpenIndicators}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-200 transition"
            title="Configure EMA, SMA, RSI, MACD, ATR, FVG, and Killzone overlays"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            Indicators
          </button>
          <button
            type="button"
            onClick={onOpenQuantLab}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-200 transition"
            title="Open Event-Driven Backtester, Walk-Forward, Purged CV & PBO Quant Lab"
          >
            <FlaskConical className="w-3.5 h-3.5 text-emerald-400" />
            Quant Lab
          </button>
          <button
            type="button"
            onClick={onToggleCommentMode}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border transition ${
              commentMode
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-300 font-medium'
                : 'bg-[#161c28] border-[#263044] text-slate-200 hover:bg-[#1e2636]'
            }`}
            title="Toggle click-to-comment mode on chart candles"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            {commentMode ? 'Pin Mode: ON' : 'Pin Comment'}
          </button>

          <button
            type="button"
            onClick={onToggleShowSkipped}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border transition ${
              showSkipped
                ? 'bg-[#1f293d] border-sky-500/40 text-sky-300'
                : 'bg-[#161c28] border-[#263044] text-slate-400 hover:text-slate-200'
            }`}
            title="Show or hide signals blocked by engine risk rules"
          >
            {showSkipped ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Skipped
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-200 transition"
            title="Load your Step-1 engine JSON or OHLCV CSV output"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            Load Engine File
          </button>

          <button
            type="button"
            onClick={onExportNotes}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-200 transition"
            title="Export pinned comments & bugs as Markdown"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Export Notes
          </button>

          {run.runId !== 'step1-demo-btcusdt-15m' && (
            <button
              type="button"
              onClick={onResetDemo}
              className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-400 hover:text-slate-200"
              title="Return to built-in Step-1 Demo Run"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161c28] hover:bg-[#1e2636] border border-[#263044] text-slate-200 transition"
            title={`Backend: ${backendHealth.status} (DB: ${backendHealth.database ?? 'N/A'}, Redis: ${backendHealth.redis ?? 'N/A'})`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendHealth.status === 'UP'
                  ? 'bg-emerald-400'
                  : backendHealth.status === 'DEGRADED'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
              }`}
            />
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>{authSession ? authSession.user.displayName : 'Sign In'}</span>
          </button>
        </div>
      </div>

      {/* Replay Timeline Scrubber (Engine Replay mode only) */}
      {feedMode === 'replay' && (
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="font-mono text-slate-300 whitespace-nowrap">
            Bar {replay.cursorIndex + 1} / {run.bars.length}
          </span>
          <input
            type="range"
            min={0}
            max={maxIndex}
            value={replay.cursorIndex}
            onChange={(e) => onSetCursorIndex(Number(e.target.value))}
            className="flex-1 accent-sky-500 cursor-pointer h-1.5 bg-[#1e2536] rounded-lg"
          />
          {currentBar && (
            <span className="font-mono text-slate-300 whitespace-nowrap">
              {formatIstTimestamp(currentBar.time)} IST
            </span>
          )}
        </div>
      )}
    </header>
  );
}
