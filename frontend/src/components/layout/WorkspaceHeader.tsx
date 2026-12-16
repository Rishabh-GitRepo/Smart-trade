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
    <header className="min-h-11 shrink-0 border-b border-[var(--tv-border)] bg-[var(--tv-bg-panel)] px-2.5 py-1 flex flex-wrap items-center justify-between gap-1.5 select-none relative z-30">
      {/* Left: Workspace Switcher + Instrument + Timeframe + Chart Style + Indicators */}
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <div
          role="tablist"
          aria-label="Workspace Switcher"
          className="inline-flex items-center rounded-md bg-[var(--tv-bg-app)] border border-[var(--tv-border)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === 'trading'}
            onClick={() => onSelectWorkspace('trading')}
            className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded text-[11px] font-semibold transition ${
              activeWorkspace === 'trading'
                ? 'bg-[#2962ff] text-white shadow-sm'
                : 'text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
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
                : 'text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Strategy Engine
          </button>
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)]" />

        {leftSlot}

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold tracking-tight text-[var(--tv-text-primary)] px-1">
            {symbol}
          </span>
          {onSelectTimeframe ? (
            <div className="flex items-center rounded bg-[var(--tv-bg-app)] border border-[var(--tv-border)] p-0.5">
              {SUPPORTED_TIMEFRAMES.map((tf) => {
                const selected = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onSelectTimeframe(tf)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition ${
                      selected
                        ? 'bg-[#2962ff]/20 text-[#2962ff] font-semibold'
                        : 'text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[11px] font-mono text-[var(--tv-text-secondary)]">
              {timeframe}
            </span>
          )}
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)]" />

        <ChartStyleSelector value={chartStyle} onChange={onChangeChartStyle} />

        <button
          type="button"
          onClick={onOpenIndicators}
          title="Configure Indicators, FVG & Killzones"
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#2962ff]" />
          <span className="hidden md:inline">Indicators</span>
        </button>
      </div>

      {/* Right: Workspace-Specific Tools + Backup + Theme + Fullscreen + Auth */}
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {rightSlot}

        <button
          type="button"
          onClick={() => void handleBackupExport()}
          title="Export local data/ backup JSON"
          className="inline-flex items-center justify-center w-7 h-7 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] transition"
        >
          <HardDriveDownload className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleChartTheme}
          aria-label={chartTheme === 'dark' ? 'Switch to Day theme' : 'Switch to Night theme'}
          title={`Switch entire app to ${chartTheme === 'dark' ? 'Day (Light)' : 'Night (Dark)'} theme`}
          className="inline-flex items-center justify-center w-7 h-7 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] transition"
        >
          {chartTheme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-[#2962ff]" />}
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit Full-Screen Chart (Esc)' : 'Full-Screen Chart'}
          className={`inline-flex items-center justify-center w-7 h-7 rounded border transition ${
            isFullscreen
              ? 'bg-[#2962ff]/20 border-[#2962ff]/60 text-[#2962ff]'
              : 'bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
          }`}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>

        {(backendHealth.status !== 'OFFLINE' || authSession) && (
          <button
            type="button"
            onClick={onOpenAuth}
            title={`Backend: ${backendHealth.status} (DB: ${backendHealth.database ?? 'N/A'}, Redis: ${backendHealth.redis ?? 'N/A'})`}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[11px] font-medium text-[var(--tv-text-secondary)] transition"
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
