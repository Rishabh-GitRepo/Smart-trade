import { lazy, Suspense, useEffect, useState } from 'react';
import { AuthStatusModal } from './components/auth/AuthStatusModal';
import { IndicatorConfigModal } from './components/chart/IndicatorConfigModal';
import type { ActiveWorkspace } from './components/layout/WorkspaceHeader';
import {
  fetchBackendHealth,
  loadAuthSession,
  refreshAuthSession,
  saveAuthSession,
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
import type { ActiveIndicatorInstance } from './utils/indicatorCatalog';
import { loadIndicatorConfig, saveIndicatorConfig } from './utils/indicators';

const EXTRA_INDICATORS_KEY = 'tih_extra_indicators_v1';

function loadExtraIndicators(): ActiveIndicatorInstance[] {
  try {
    const raw = localStorage.getItem(EXTRA_INDICATORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ActiveIndicatorInstance[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadAuthSession());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [indicatorConfig, setIndicatorConfig] = useState(() => loadIndicatorConfig());
  const [extraIndicators, setExtraIndicators] = useState<ActiveIndicatorInstance[]>(() =>
    loadExtraIndicators(),
  );
  const [chartStyle, setChartStyle] = useState<ChartSeriesStyle>(() => loadChartStyle());
  const [chartTheme, setChartTheme] = useState<ChartTheme>(() => loadChartTheme());
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  useEffect(() => {
    void fetch('/local-api/data/preferences')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          saved: {
            chartStyle?: ChartSeriesStyle;
            chartTheme?: ChartTheme;
            extraIndicators?: ActiveIndicatorInstance[];
          } | null,
        ) => {
          if (saved?.chartStyle) setChartStyle(saved.chartStyle);
          if (saved?.chartTheme) setChartTheme(saved.chartTheme);
          if (Array.isArray(saved?.extraIndicators)) setExtraIndicators(saved.extraIndicators);
        },
      )
      .catch(() => undefined)
      .finally(() => setPrefsLoaded(true));
  }, []);

  useEffect(() => {
    saveIndicatorConfig(indicatorConfig);
  }, [indicatorConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(EXTRA_INDICATORS_KEY, JSON.stringify(extraIndicators));
    } catch {
      // Ignore storage failures.
    }
  }, [extraIndicators]);

  useEffect(() => {
    saveChartStyle(chartStyle);
  }, [chartStyle]);

  useEffect(() => {
    saveAuthSession(authSession);
  }, [authSession]);

  // Silently refresh persisted session on startup so refreshing keeps the user logged in.
  useEffect(() => {
    const saved = loadAuthSession();
    if (!saved?.refreshToken) return;
    let active = true;
    void refreshAuthSession(saved.refreshToken)
      .then((refreshed) => {
        if (active) setAuthSession(refreshed);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (active && /401|403|invalid|expired|revoked/i.test(msg)) {
          setAuthSession(null);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveChartTheme(chartTheme);
    document.documentElement.setAttribute('data-theme', chartTheme);
  }, [chartTheme]);

  useEffect(() => {
    if (!prefsLoaded) return;
    void fetch('/local-api/data/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chartStyle,
        chartTheme,
        indicatorConfig,
        extraIndicators,
      }),
    }).catch(() => undefined);
  }, [prefsLoaded, chartStyle, chartTheme, indicatorConfig, extraIndicators]);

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
    extraIndicators,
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
          extraIndicators={extraIndicators}
          onChangeExtraIndicators={setExtraIndicators}
          onClose={() => setIndicatorsOpen(false)}
        />
      )}
    </>
  );
}

export default App;
