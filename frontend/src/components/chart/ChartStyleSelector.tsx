import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AreaChart,
  BarChart2,
  BarChart3,
  CandlestickChart,
  ChevronDown,
  GitCommitHorizontal,
  Layers,
  RotateCcw,
  SlidersVertical,
  StepForward,
  TrendingUp,
} from 'lucide-react';
import {
  CHART_SERIES_STYLES,
  type ChartSeriesStyle,
  type ChartStyleGroup,
} from '../../utils/chartSeries';

interface ChartStyleSelectorProps {
  value: ChartSeriesStyle;
  onChange: (style: ChartSeriesStyle) => void;
}

const GROUPS: readonly ChartStyleGroup[] = [
  'candles_bars',
  'lines',
  'areas_baseline',
  'columns_range',
];

function StyleIcon({ style }: { style: ChartSeriesStyle }) {
  switch (style) {
    case 'bars':
      return <BarChart2 className="w-3.5 h-3.5" />;
    case 'volume_candles':
      return <BarChart3 className="w-3.5 h-3.5" />;
    case 'heikin_ashi':
      return <Activity className="w-3.5 h-3.5" />;
    case 'line':
      return <TrendingUp className="w-3.5 h-3.5" />;
    case 'line_markers':
      return <GitCommitHorizontal className="w-3.5 h-3.5" />;
    case 'step_line':
      return <StepForward className="w-3.5 h-3.5" />;
    case 'area':
      return <AreaChart className="w-3.5 h-3.5" />;
    case 'hlc_area':
      return <Layers className="w-3.5 h-3.5" />;
    case 'baseline':
      return <Activity className="w-3.5 h-3.5" />;
    case 'columns':
      return <BarChart3 className="w-3.5 h-3.5" />;
    case 'high_low':
      return <SlidersVertical className="w-3.5 h-3.5" />;
    case 'candles':
    case 'hollow_candles':
    default:
      return <CandlestickChart className="w-3.5 h-3.5" />;
  }
}

export function ChartStyleSelector({ value, onChange }: ChartStyleSelectorProps) {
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

  const current = CHART_SERIES_STYLES.find((s) => s.id === value) ?? CHART_SERIES_STYLES[1];

  return (
    <div ref={containerRef} className="relative flex items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Chart style: ${current.label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 h-7 px-2 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition"
      >
        <span className="text-[#2962ff]">
          <StyleIcon style={current.id} />
        </span>
        <span className="hidden sm:inline">{current.shortLabel}</span>
        <ChevronDown className="w-3 h-3 text-[var(--tv-text-dim)]" />
      </button>

      {value !== 'candles' && (
        <button
          type="button"
          onClick={() => {
            onChange('candles');
            setOpen(false);
          }}
          title="Reset to Standard Candles"
          className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[10px] font-medium text-[#089981] hover:text-[var(--tv-text-primary)] transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden xl:inline">Candles</span>
        </button>
      )}

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 w-52 max-h-[75vh] overflow-y-auto rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg-elevated)] shadow-2xl py-1 z-50"
        >
          {GROUPS.map((groupId, idx) => {
            const items = CHART_SERIES_STYLES.filter((s) => s.group === groupId);
            return (
              <div key={groupId}>
                {idx > 0 && <div className="h-px bg-[var(--tv-border)] my-1" />}
                {items.map((item) => {
                  const active = item.id === value;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(item.id);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs transition ${
                        active
                          ? 'bg-[#2962ff]/15 text-[#2962ff] font-semibold'
                          : 'text-[var(--tv-text-secondary)] hover:bg-[var(--tv-bg-hover)] hover:text-[var(--tv-text-primary)]'
                      }`}
                    >
                      <span className={active ? 'text-[#2962ff]' : 'text-[var(--tv-text-muted)]'}>
                        <StyleIcon style={item.id} />
                      </span>
                      <span className="flex-1">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
