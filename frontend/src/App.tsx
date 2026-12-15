import { lazy, Suspense, useEffect, useState } from 'react';
import { AuthStatusModal } from './components/auth/AuthStatusModal';
import { IndicatorConfigModal } from './components/chart/IndicatorConfigModal';
import type { ActiveWorkspace } from './components/layout/WorkspaceHeader';
import {
  fetchBackendHealth,
  type AuthSession,
  type BackendHealth,
} from './services/apiClient';
import {
  loadChartStyle,
  loadChartTheme,
  saveChartStyle,
  saveChartTheme,
  type ChartSeriesStyle,
  type ChartTheme,
} from './utils/chartSeries';
import { loadIndicatorConfig, saveIndicatorConfig } from './utils/indicators';

const TradingTerminalWorkspace = lazy(() =>
  import('./workspaces/TradingTerminalWorkspace').then((m) => ({
    default: m.TradingTerminalWorkspace,
  })),
);

const StrategyEngineWorkspace = lazy(() =>
  import('./workspaces/StrategyEngineWorkspace').then((m) => ({
    default: m.StrategyEngineWorkspace,
  })),
);

export function App() {
  const [activeWorkspace, setActiveWorkspace] = useState<ActiveWorkspace>('trading');
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({ status: 'OFFLINE' });
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [indicatorConfig, setIndicatorConfig] = useState(() => loadIndicatorConfig());
  const [chartStyle, setChartStyle] = useState<ChartSeriesStyle>(() => loadChartStyle());
  const [chartTheme, setChartTheme] = useState<ChartTheme>(() => loadChartTheme());

  useEffect(() => {
    saveIndicatorConfig(indicatorConfig);
  }, [indicatorConfig]);

  useEffect(() => {
    saveChartStyle(chartStyle);
  }, [chartStyle]);

  useEffect(() => {
    saveChartTheme(chartTheme);
  }, [chartTheme]);

  useEffect(() => {
    let active = true;
    const pollHealth = async () => {
      const next = await fetchBackendHealth();
      if (active) setBackendHealth(next);
    };
    void pollHealth();
    const timer = window.setInterval(pollHealth, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullscreen]);

  const sharedProps = {
    activeWorkspace,
    onSelectWorkspace: setActiveWorkspace,
    authSession,
    backendHealth,
    indicatorConfig,
    chartStyle,
    onChangeChartStyle: setChartStyle,
    chartTheme,
    onToggleChartTheme: () => setChartTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    onOpenIndicators: () => setIndicatorsOpen(true),
    onOpenAuth: () => setAuthModalOpen(true),
    isFullscreen,
    onToggleFullscreen: () => setIsFullscreen((v) => !v),
  };

  return (
    <>
      <Suspense
        fallback={
          <div className="h-screen w-screen flex items-center justify-center bg-[#0c1018] text-xs text-[#787b86]">
            Loading workspace...
          </div>
        }
      >
        {activeWorkspace === 'trading' ? (
          <TradingTerminalWorkspace {...sharedProps} />
        ) : (
          <StrategyEngineWorkspace {...sharedProps} />
        )}
      </Suspense>

      {authModalOpen && (
        <AuthStatusModal
          session={authSession}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(next) => setAuthSession(next)}
          onSignedOut={() => setAuthSession(null)}
        />
      )}

      {indicatorsOpen && (
        <IndicatorConfigModal
          config={indicatorConfig}
          onChange={setIndicatorConfig}
          onClose={() => setIndicatorsOpen(false)}
        />
      )}
    </>
  );
}

export default App;
