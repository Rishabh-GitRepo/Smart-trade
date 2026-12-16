import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Columns2,
  Grid2x2,
  LayoutPanelLeft,
  Rows2,
  Square,
} from 'lucide-react';
import {
  LAYOUT_OPTIONS,
  type ChartLayoutMode,
  type ChartSyncOptions,
} from '../../utils/chartLayouts';

interface ChartLayoutSelectorProps {
  layout: ChartLayoutMode;
  sync: ChartSyncOptions;
  onSelectLayout: (layout: ChartLayoutMode) => void;
  onToggleSync: (key: keyof ChartSyncOptions) => void;
}

function LayoutIcon({ mode }: { mode: ChartLayoutMode }) {
  switch (mode) {
    case '2h':
      return <Columns2 className="w-3.5 h-3.5" />;
    case '2v':
      return <Rows2 className="w-3.5 h-3.5" />;
    case '3':
      return <LayoutPanelLeft className="w-3.5 h-3.5" />;
    case '4':
      return <Grid2x2 className="w-3.5 h-3.5" />;
    case '1':
    default:
      return <Square className="w-3.5 h-3.5" />;
  }
}

export function ChartLayoutSelector({
  layout,
  sync,
  onSelectLayout,
  onToggleSync,
}: ChartLayoutSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const multiPane = layout !== '1';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Multi-Chart Layout Setup (up to 4 charts)"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 h-7 px-2 rounded border text-[11px] font-medium transition ${
          multiPane
            ? 'bg-[#2962ff]/15 border-[#2962ff]/60 text-[#2962ff]'
            : 'bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)]'
        }`}
      >
        <LayoutIcon mode={layout} />
        <span className="hidden xl:inline">
          {layout === '1' ? 'Layout' : `${layout.toUpperCase()} Grid`}
        </span>
        <ChevronDown className="w-3 h-3 text-[var(--tv-text-dim)]" />
      </button>

      {open && (
        <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 w-60 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg-elevated)] shadow-2xl p-2 z-50 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-dim)] px-1">
            Chart Grid (1 – 4 Charts)
          </div>
          <div className="grid grid-cols-5 gap-1">
            {LAYOUT_OPTIONS.map((opt) => {
              const active = opt.id === layout;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  onClick={() => {
                    onSelectLayout(opt.id);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded border text-[10px] font-mono transition ${
                    active
                      ? 'bg-[#2962ff] border-[#2962ff] text-white font-semibold'
                      : 'bg-[var(--tv-bg-panel)] border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:border-[var(--tv-text-dim)]'
                  }`}
                >
                  <LayoutIcon mode={opt.id} />
                  <span>{opt.id.toUpperCase()}</span>
                </button>
              );
            })}
          </div>

          <div className="h-px bg-[var(--tv-border)]" />

          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-dim)] px-1">
              Sync Across Charts
            </div>
            {(
              [
                ['syncSymbol', 'Symbol'],
                ['syncTimeframe', 'Interval'],
                ['syncCrosshair', 'Crosshair'],
                ['syncTime', 'Time'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className={`flex items-center justify-between px-1.5 py-1 rounded text-xs cursor-pointer ${
                  multiPane ? 'hover:bg-[var(--tv-bg-hover)] text-[var(--tv-text-secondary)]' : 'opacity-45'
                }`}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={sync[key]}
                  disabled={!multiPane}
                  onChange={() => onToggleSync(key)}
                  className="accent-[#2962ff] cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
