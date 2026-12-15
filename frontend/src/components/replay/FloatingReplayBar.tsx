import {
  FastForward,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import type { CandleBar, ReplayState } from '../../types/engine';
import { formatUtcTimestamp } from '../../utils/formatters';

interface FloatingReplayBarProps {
  replay: ReplayState;
  bars: CandleBar[];
  maxIndex: number;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onStepBackward: () => void;
  onResetToStart: () => void;
  onJumpToEnd: () => void;
  onSetCursorIndex: (idx: number) => void;
  onSetSpeed: (speed: number) => void;
}

const SPEEDS = [1, 2, 4, 10, 20];

export function FloatingReplayBar({
  replay,
  bars,
  maxIndex,
  onTogglePlay,
  onStepForward,
  onStepBackward,
  onResetToStart,
  onJumpToEnd,
  onSetCursorIndex,
  onSetSpeed,
}: FloatingReplayBarProps) {
  const currentBar = bars[replay.cursorIndex];

  return (
    <div className="shrink-0 border-t border-[#2a2e39] bg-[#131722]/95 px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] select-none">
      <div className="flex items-center gap-1 rounded-md bg-[#0c1018] border border-[#2a2e39] px-1.5 py-0.5">
        <button
          type="button"
          onClick={onResetToStart}
          title="Restart Replay"
          className="p-1 rounded text-[#9598a1] hover:text-white hover:bg-[#1e222d]"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onStepBackward}
          title="Step Back 1 Candle"
          className="p-1 rounded text-[#9598a1] hover:text-white hover:bg-[#1e222d]"
        >
          <StepBack className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          title="Play / Pause Bar Replay"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-semibold transition ${
            replay.isPlaying
              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
              : 'bg-[#2962ff] hover:bg-[#1e53e5] text-white'
          }`}
        >
          {replay.isPlaying ? (
            <>
              <Pause className="w-3 h-3" />
              Pause
            </>
          ) : (
            <>
              <Play className="w-3 h-3" />
              Replay
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onStepForward}
          title="Step Forward 1 Candle"
          className="p-1 rounded text-[#9598a1] hover:text-white hover:bg-[#1e222d]"
        >
          <StepForward className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onJumpToEnd}
          title="Jump to End"
          className="p-1 rounded text-[#9598a1] hover:text-white hover:bg-[#1e222d]"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>
        <div className="h-3.5 w-px bg-[#2a2e39] mx-0.5" />
        <label className="inline-flex items-center gap-1 px-1 text-[#9598a1] cursor-pointer">
          <FastForward className="w-3 h-3" />
          <select
            value={replay.speed}
            onChange={(e) => onSetSpeed(Number(e.target.value))}
            aria-label="Replay Speed"
            className="bg-transparent text-[#d1d4dc] font-mono focus:outline-none cursor-pointer"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s} className="bg-[#131722]">
                {s}x
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex-1 min-w-[180px] flex items-center gap-2.5">
        <span className="font-mono text-[#9598a1] tabular-nums whitespace-nowrap">
          Bar <strong className="text-[#d1d4dc]">{replay.cursorIndex + 1}</strong> / {bars.length}
        </span>
        <input
          type="range"
          min={0}
          max={maxIndex}
          value={replay.cursorIndex}
          onChange={(e) => onSetCursorIndex(Number(e.target.value))}
          aria-label="Bar Replay Timeline"
          className="flex-1 accent-[#2962ff] cursor-pointer h-1.5 bg-[#2a2e39] rounded-lg"
        />
        {currentBar && (
          <span className="font-mono text-[#9598a1] tabular-nums whitespace-nowrap hidden sm:inline">
            {formatUtcTimestamp(currentBar.time)} UTC
          </span>
        )}
        <button
          type="button"
          onClick={onResetToStart}
          title="Reset Cursor to Start"
          className="p-1 rounded text-[#787b86] hover:text-white hover:bg-[#1e222d] hidden md:inline-flex"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
