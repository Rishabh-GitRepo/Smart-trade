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
    <div className="w-10 shrink-0 border-r border-[#1e2536] bg-[#0b0e14] py-2 flex flex-col items-center gap-1.5 select-none">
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
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                : 'bg-[#121722] border-transparent text-slate-400 hover:text-slate-100 hover:border-[#263044]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}

      <div className="w-5 h-px bg-[#1e2536] my-1" />

      <button
        type="button"
        onClick={onUndoLast}
        disabled={drawingCount === 0}
        title="Undo last drawing"
        className="w-7 h-7 rounded flex items-center justify-center bg-[#121722] text-slate-400 hover:text-slate-100 disabled:opacity-30 transition"
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onClearAll}
        disabled={drawingCount === 0}
        title={`Clear all drawings (${drawingCount})`}
        className="w-7 h-7 rounded flex items-center justify-center bg-[#121722] text-rose-400 hover:text-rose-200 disabled:opacity-30 transition"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>

      {drawingCount > 0 && (
        <span
          className="mt-1 px-1 rounded bg-[#161c28] border border-[#263044] text-[10px] font-mono text-slate-400"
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
