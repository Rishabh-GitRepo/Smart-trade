import type { ReactNode } from 'react';
import {
  CandlestickChart,
  Cpu,
  HardDriveDownload,
  Maximize2,
  Minimize2,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { AuthSession, BackendHealth } from '../../services/apiClient';
import type { ChartSeriesStyle, ChartTheme } from '../../utils/chartSeries';
import { SUPPORTED_TIMEFRAMES, type SupportedTimeframe } from '../../utils/marketStream';
import { ChartStyleSelector } from '../chart/ChartStyleSelector';

export type ActiveWorkspace = 'trading' | 'engine';

interface WorkspaceHeaderProps {
  activeWorkspace: ActiveWorkspace;
  onSelectWorkspace: (workspace: ActiveWorkspace) => void;
  symbol: string;
  timeframe: string;
  onSelectTimeframe?: (tf: SupportedTimeframe) => void;
  chartStyle: ChartSeriesStyle;
  onChangeChartStyle: (style: ChartSeriesStyle) => void;
  chartTheme: ChartTheme;
  onToggleChartTheme: () => void;
  onOpenIndicators: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  backendHealth: BackendHealth;
  authSession: AuthSession | null;
  onOpenAuth: () => void;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
}

export function WorkspaceHeader({
  activeWorkspace,
  onSelectWorkspace,
  symbol,
  timeframe,
  onSelectTimeframe,
  chartStyle,
  onChangeChartStyle,
  chartTheme,
  onToggleChartTheme,
  onOpenIndicators,
  isFullscreen,
  onToggleFullscreen,
  backendHealth,
  authSession,
  onOpenAuth,
  leftSlot,
  rightSlot,
}: WorkspaceHeaderProps) {
  const handleBackupExport = async () => {
    let payload: unknown = null;
    try {
      const res = await fetch('/local-api/backup');
      if (res.ok) payload = await res.json();
    } catch {
      // Static build fallback from browser storage.
    }
    if (!payload && typeof localStorage !== 'undefined') {
      const storageDump: Record<string, string | null> = {};
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('tih')) storageDump[k] = localStorage.getItem(k);
      }
      payload = { exportedAtIso: new Date().toISOString(), localStorage: storageDump };
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tih-data-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <header className="min-h-11 shrink-0 border-b border-[#2a2e39] bg-[#131722] px-2.5 py-1 flex flex-wrap items-center justify-between gap-1.5 select-none relative z-30">
      {/* Left: Workspace Switcher + Instrument + Timeframe + Chart Style + Indicators */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="Workspace Switcher"
          className="inline-flex items-center rounded-md bg-[#0c1018] border border-[#2a2e39] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === 'trading'}
            onClick={() => onSelectWorkspace('trading')}
            className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded text-[11px] font-semibold transition ${
              activeWorkspace === 'trading'
                ? 'bg-[#2962ff] text-white shadow-sm'
                : 'text-[#9598a1] hover:text-white'
            }`}
          >
            <CandlestickChart className="w-3.5 h-3.5" />
            Trading Terminal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === 'engine'}
            onClick={() => onSelectWorkspace('engine')}
            className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded text-[11px] font-semibold transition ${
              activeWorkspace === 'engine'
                ? 'bg-[#2962ff] text-white shadow-sm'
                : 'text-[#9598a1] hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Strategy Engine
          </button>
        </div>

        <div className="h-5 w-px bg-[#2a2e39]" />

        {leftSlot}

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold tracking-tight text-white px-1">
            {symbol}
          </span>
          {onSelectTimeframe ? (
            <div className="flex items-center rounded bg-[#0c1018] border border-[#2a2e39] p-0.5">
              {SUPPORTED_TIMEFRAMES.map((tf) => {
                const selected = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onSelectTimeframe(tf)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition ${
                      selected
                        ? 'bg-[#2962ff]/25 text-[#7aa2ff] font-semibold'
                        : 'text-[#9598a1] hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-[#1e222d] border border-[#2a2e39] text-[11px] font-mono text-[#d1d4dc]">
              {timeframe}
            </span>
          )}
        </div>

        <div className="h-5 w-px bg-[#2a2e39]" />

        <ChartStyleSelector value={chartStyle} onChange={onChangeChartStyle} />

        <button
          type="button"
          onClick={onOpenIndicators}
          title="Configure Indicators, FVG & Killzones"
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc] transition"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#2962ff]" />
          <span className="hidden md:inline">Indicators</span>
        </button>
      </div>

      {/* Right: Workspace-Specific Tools + Backup + Theme + Fullscreen + Auth */}
      <div className="flex items-center gap-1.5 shrink-0">
        {rightSlot}

        <button
          type="button"
          onClick={() => void handleBackupExport()}
          title="Export local data/ backup JSON"
          className="inline-flex items-center justify-center w-7 h-7 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[#9598a1] hover:text-white transition"
        >
          <HardDriveDownload className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleChartTheme}
          title={`Switch chart canvas to ${chartTheme === 'dark' ? 'Light' : 'Dark'} mode`}
          className="inline-flex items-center justify-center w-7 h-7 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[#9598a1] hover:text-white transition"
        >
          {chartTheme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit Full-Screen Chart (Esc)' : 'Full-Screen Chart'}
          className={`inline-flex items-center justify-center w-7 h-7 rounded border transition ${
            isFullscreen
              ? 'bg-[#2962ff]/25 border-[#2962ff]/60 text-white'
              : 'bg-[#1e222d] hover:bg-[#2a2e39] border-[#2a2e39] text-[#9598a1] hover:text-white'
          }`}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>

        {(backendHealth.status !== 'OFFLINE' || authSession) && (
          <button
            type="button"
            onClick={onOpenAuth}
            title={`Backend: ${backendHealth.status} (DB: ${backendHealth.database ?? 'N/A'}, Redis: ${backendHealth.redis ?? 'N/A'})`}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[11px] font-medium text-[#d1d4dc] transition"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendHealth.status === 'UP'
                  ? 'bg-[#089981]'
                  : backendHealth.status === 'DEGRADED'
                    ? 'bg-amber-400'
                    : 'bg-[#787b86]'
              }`}
            />
            <ShieldCheck className="w-3.5 h-3.5 text-[#2962ff]" />
            <span>{authSession ? authSession.user.displayName : 'Sign In'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
