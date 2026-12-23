import {
  AlignJustify,
  ArrowDownFromLine,
  ArrowUpFromLine,
  Crosshair,
  Minus,
  Share2,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  ZoomIn,
} from 'lucide-react';
import type { DrawingToolType } from '../../utils/drawings';

interface DrawingToolbarProps {
  activeTool: DrawingToolType;
  drawingCount: number;
  selectedDrawingId?: string | null;
  hasPendingAnchor: boolean;
  panZoomEnabled?: boolean;
  onSelectTool: (tool: DrawingToolType) => void;
  onTogglePanZoom?: () => void;
  onUndoLast: () => void;
  onDeleteSelectedOrClear: () => void;
}

const TOOLS: Array<{
  id: DrawingToolType;
  label: string;
  Icon: typeof Crosshair;
  accent?: string;
}> = [
  { id: 'cursor', label: 'Crosshair / Select & Drag Handles', Icon: Crosshair },
  {
    id: 'long_position',
    label: 'Long Position / Buy Area Maker (1 click, drag handles)',
    Icon: ArrowUpFromLine,
    accent: 'text-[#089981]',
  },
  {
    id: 'short_position',
    label: 'Short Position / Sell Area Maker (1 click, drag handles)',
    Icon: ArrowDownFromLine,
    accent: 'text-[#f23645]',
  },
  { id: 'trendline', label: 'Trend Line (Click-drag or 2 clicks)', Icon: TrendingUp },
  { id: 'fib', label: 'Fib Retracement / Levels (Click-drag or 2 clicks)', Icon: AlignJustify },
  { id: 'polyline', label: '5-Point XABCD / Polyline (Click 5 nodes)', Icon: Share2 },
  { id: 'range', label: 'Text / Callout / Measurement Range (Drag or 2 clicks)', Icon: Type },
  { id: 'hline', label: 'Horizontal Level (1 click)', Icon: Minus },
];

export function DrawingToolbar({
  activeTool,
  drawingCount,
  selectedDrawingId = null,
  hasPendingAnchor,
  panZoomEnabled = true,
  onSelectTool,
  onTogglePanZoom,
  onUndoLast,
  onDeleteSelectedOrClear,
}: DrawingToolbarProps) {
  return (
    <div className="w-11 shrink-0 border-r border-[var(--tv-border)] bg-[var(--tv-bg-panel)] py-2 flex flex-col items-center gap-1.5 select-none">
      {TOOLS.map(({ id, label, Icon, accent }) => {
        const active = activeTool === id;
        const isCursorActive = id === 'cursor' && active;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={() => onSelectTool(id)}
            className={`w-8 h-8 flex items-center justify-center border transition ${
              isCursorActive
                ? 'rounded-lg bg-[var(--tv-bg-hover)] border-[var(--tv-border)] text-[var(--tv-text-primary)] shadow-sm'
                : active
                  ? 'rounded-md bg-[#2962ff]/15 border-[#2962ff]/70 text-[#2962ff]'
                  : `rounded-md bg-transparent border-transparent ${accent ?? 'text-[var(--tv-text-muted)]'} hover:text-[var(--tv-text-primary)] hover:bg-[var(--tv-bg-elevated)] hover:border-[var(--tv-border)]`
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="w-5 h-px bg-[var(--tv-border)] my-0.5" />

      {onTogglePanZoom && (
        <button
          type="button"
          onClick={onTogglePanZoom}
          aria-pressed={panZoomEnabled}
          title={panZoomEnabled ? 'Zoom & Pan Enabled (click to lock chart pan/zoom)' : 'Chart Pan/Zoom Locked (click to enable)'}
          className={`w-8 h-8 rounded-md flex items-center justify-center border transition ${
            panZoomEnabled
              ? 'bg-[var(--tv-bg-elevated)] border-[var(--tv-border)] text-[#2962ff]'
              : 'bg-amber-500/15 border-amber-500/50 text-amber-500'
          }`}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      )}

      <button
        type="button"
        onClick={onUndoLast}
        disabled={drawingCount === 0}
        title="Undo last drawing"
        aria-label="Undo last drawing"
        className="w-8 h-8 rounded-md flex items-center justify-center bg-transparent text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] hover:bg-[var(--tv-bg-elevated)] disabled:opacity-30 transition"
      >
        <Undo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onDeleteSelectedOrClear}
        disabled={drawingCount === 0}
        title={
          selectedDrawingId
            ? 'Delete selected drawing (Delete key)'
            : `Clear all drawings (${drawingCount})`
        }
        aria-label={selectedDrawingId ? 'Delete selected drawing' : 'Clear all drawings'}
        className={`w-8 h-8 rounded-md flex items-center justify-center transition disabled:opacity-30 ${
          selectedDrawingId
            ? 'bg-rose-500/15 border border-rose-500/50 text-rose-500 hover:bg-rose-500/25'
            : 'bg-transparent text-rose-500 hover:text-rose-400 hover:bg-[var(--tv-bg-elevated)]'
        }`}
      >
        <Trash2 className="w-4 h-4" />
      </button>

      {drawingCount > 0 && (
        <span
          className="mt-0.5 px-1.5 py-0.5 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[10px] font-mono text-[var(--tv-text-muted)]"
          title={`${drawingCount} saved drawings`}
        >
          {drawingCount}
        </span>
      )}

      {hasPendingAnchor && (
        <span
          className="w-2 h-2 rounded-full bg-amber-400 animate-pulse mt-0.5"
          title="Click next anchor on chart or press Esc to cancel"
        />
      )}
    </div>
  );
}
