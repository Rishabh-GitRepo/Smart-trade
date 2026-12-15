import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AreaChart,
  BarChart2,
  CandlestickChart,
  ChevronDown,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import {
  CHART_SERIES_STYLES,
  type ChartSeriesStyle,
} from '../../utils/chartSeries';

interface ChartStyleSelectorProps {
  value: ChartSeriesStyle;
  onChange: (style: ChartSeriesStyle) => void;
}

function StyleIcon({ style }: { style: ChartSeriesStyle }) {
  switch (style) {
    case 'bars':
      return <BarChart2 className="w-3.5 h-3.5" />;
    case 'line':
      return <TrendingUp className="w-3.5 h-3.5" />;
    case 'area':
      return <AreaChart className="w-3.5 h-3.5" />;
    case 'heikin_ashi':
      return <Activity className="w-3.5 h-3.5" />;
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

  const current = CHART_SERIES_STYLES.find((s) => s.id === value) ?? CHART_SERIES_STYLES[0];
  const standardStyles = CHART_SERIES_STYLES.filter((s) => s.group === 'standard');
  const otherStyles = CHART_SERIES_STYLES.filter((s) => s.group === 'other');

  const renderOption = (item: (typeof CHART_SERIES_STYLES)[number]) => {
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
        className={`w-full flex items-start gap-2.5 px-2.5 py-1.5 rounded text-left transition ${
          active
            ? 'bg-[#2962ff]/20 border border-[#2962ff]/40 text-white'
            : item.group === 'standard'
              ? 'bg-[#131722]/60 border border-transparent text-[#d1d4dc] hover:bg-[#2a2e39]/80'
              : 'border border-transparent text-[#d1d4dc] hover:bg-[#2a2e39]/70'
        }`}
      >
        <span className={`mt-0.5 ${active ? 'text-[#5b8cff]' : item.group === 'standard' ? 'text-[#089981]' : 'text-[#787b86]'}`}>
          <StyleIcon style={item.id} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-medium leading-tight">
            <span>{item.label}</span>
            {item.id === 'candles' && (
              <span className="rounded bg-[#089981]/20 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#089981]">
                Default
              </span>
            )}
          </span>
          <span className="block text-[10px] text-[#787b86] leading-snug">
            {item.description}
          </span>
        </span>
      </button>
    );
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Chart style: ${current.label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 h-7 px-2 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc] transition"
      >
        <span className="text-[#2962ff]">
          <StyleIcon style={current.id} />
        </span>
        <span className="hidden sm:inline">{current.shortLabel}</span>
        <ChevronDown className="w-3 h-3 text-[#787b86]" />
      </button>

      {value !== 'candles' && (
        <button
          type="button"
          onClick={() => {
            onChange('candles');
            setOpen(false);
          }}
          title="Reset to Standard Candle"
          className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[10px] font-medium text-[#089981] hover:text-white transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden lg:inline">Standard Candle</span>
        </button>
      )}

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 w-64 rounded-lg border border-[#2a2e39] bg-[#1e222d] shadow-2xl p-1.5 z-50 space-y-1"
        >
          <div className="flex items-center justify-between px-2 py-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#089981]">
              Standard
            </span>
            {value !== 'candles' && (
              <button
                type="button"
                onClick={() => {
                  onChange('candles');
                  setOpen(false);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-[#7aa2ff] hover:text-white"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset
              </button>
            )}
          </div>
          <div className="space-y-1">{standardStyles.map(renderOption)}</div>

          <div className="h-px bg-[#2a2e39] my-1" />
          <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
            Other Chart Types
          </div>
          <div className="space-y-0.5">{otherStyles.map(renderOption)}</div>
        </div>
      )}
    </div>
  );
}
