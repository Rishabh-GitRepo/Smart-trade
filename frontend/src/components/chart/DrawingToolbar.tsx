import {
  Minus,
  MousePointer2,
  Percent,
  Trash2,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import type { DrawingToolType } from '../../utils/drawings';

interface DrawingToolbarProps {
  activeTool: DrawingToolType;
  drawingCount: number;
  hasPendingAnchor: boolean;
  onSelectTool: (tool: DrawingToolType) => void;
  onUndoLast: () => void;
  onClearAll: () => void;
}

const TOOLS: Array<{
  id: DrawingToolType;
  label: string;
  Icon: typeof MousePointer2;
}> = [
  { id: 'cursor', label: 'Cursor / Select', Icon: MousePointer2 },
  { id: 'hline', label: 'Horizontal Level (1 click)', Icon: Minus },
  { id: 'trendline', label: 'Trend Line (2 clicks)', Icon: TrendingUp },
  { id: 'fib', label: 'Fib Retracement (2 clicks)', Icon: Percent },
];

export function DrawingToolbar({
  activeTool,
  drawingCount,
  hasPendingAnchor,
  onSelectTool,
  onUndoLast,
  onClearAll,
}: DrawingToolbarProps) {
  return (
    <div className="w-10 shrink-0 border-r border-[var(--tv-border)] bg-[var(--tv-bg-panel)] py-2 flex flex-col items-center gap-1.5 select-none">
      {TOOLS.map(({ id, label, Icon }) => {
        const active = activeTool === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            onClick={() => onSelectTool(id)}
            className={`w-7 h-7 rounded flex items-center justify-center border transition ${
              active
                ? 'bg-[#2962ff]/15 border-[#2962ff]/70 text-[#2962ff]'
                : 'bg-[var(--tv-bg-elevated)] border-transparent text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] hover:border-[var(--tv-border)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}

      <div className="w-5 h-px bg-[var(--tv-border)] my-1" />

      <button
        type="button"
        onClick={onUndoLast}
        disabled={drawingCount === 0}
        title="Undo last drawing"
        className="w-7 h-7 rounded flex items-center justify-center bg-[var(--tv-bg-elevated)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] disabled:opacity-30 transition"
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onClearAll}
        disabled={drawingCount === 0}
        title={`Clear all drawings (${drawingCount})`}
        className="w-7 h-7 rounded flex items-center justify-center bg-[var(--tv-bg-elevated)] text-rose-500 hover:text-rose-400 disabled:opacity-30 transition"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>

      {drawingCount > 0 && (
        <span
          className="mt-1 px-1 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[10px] font-mono text-[var(--tv-text-muted)]"
          title={`${drawingCount} saved drawings`}
        >
          {drawingCount}
        </span>
      )}

      {hasPendingAnchor && (
        <span
          className="w-2 h-2 rounded-full bg-amber-400 animate-pulse mt-1"
          title="Click 2nd anchor on chart or press Esc to cancel"
        />
      )}
    </div>
  );
}
