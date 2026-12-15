import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface CollapsibleBottomDockProps {
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function CollapsibleBottomDock({
  title,
  summary,
  open,
  onToggle,
  children,
}: CollapsibleBottomDockProps) {
  return (
    <div className="shrink-0 border-t border-[#2a2e39] bg-[#131722] flex flex-col">
      <div className="h-7 px-3 flex items-center justify-between gap-3 bg-[#0c1018] border-b border-[#1e222d] text-[11px]">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1.5 font-semibold text-[#d1d4dc] hover:text-white transition"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#787b86]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#2962ff]" />
          )}
          <span>{title}</span>
        </button>
        <div className="flex items-center gap-3 text-[#9598a1] truncate">{summary}</div>
      </div>

      {open && <div className="max-h-56 overflow-y-auto">{children}</div>}
    </div>
  );
}
