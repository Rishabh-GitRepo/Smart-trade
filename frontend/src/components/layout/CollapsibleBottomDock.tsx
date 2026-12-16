import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SplitResizer } from './SplitResizer';

interface CollapsibleBottomDockProps {
  title: string;
  summary?: ReactNode;
  open: boolean;
  height?: number;
  onToggle: () => void;
  onResizeDelta?: (deltaY: number) => void;
  onResetHeight?: () => void;
  children: ReactNode;
}

export function CollapsibleBottomDock({
  title,
  summary,
  open,
  height = 210,
  onToggle,
  onResizeDelta,
  onResetHeight,
  children,
}: CollapsibleBottomDockProps) {
  return (
    <div className="shrink-0 border-t border-[var(--tv-border)] bg-[var(--tv-bg-panel)] flex flex-col">
      {open && onResizeDelta && (
        <SplitResizer
          orientation="horizontal"
          label="Resize bottom panel height"
          onDragDelta={(deltaY) => onResizeDelta(-deltaY)}
          onReset={onResetHeight}
        />
      )}

      <div className="h-7 px-3 flex items-center justify-between gap-3 bg-[var(--tv-bg-app)] border-b border-[var(--tv-border)] text-[11px]">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--tv-text-dim)]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#2962ff]" />
          )}
          <span>{title}</span>
        </button>
        <div className="flex items-center gap-3 text-[var(--tv-text-muted)] truncate">{summary}</div>
      </div>

      {open && (
        <div style={{ height }} className="overflow-y-auto">
          {children}
        </div>
      )}
    </div>
  );
}
