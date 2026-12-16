import type { CandleBar } from '../types/engine';
import { rsiArray } from './taMath';

export type AlertCondition =
  | 'CROSS_ABOVE'
  | 'CROSS_BELOW'
  | 'RSI_ABOVE'
  | 'RSI_BELOW'
  | 'PCT_MOVE_UP';

export type AlertFrequency = 'ONCE' | 'EVERY_BAR';

export interface PriceAlertRule {
  id: string;
  symbol: string;
  condition: AlertCondition;
  threshold: number;
  frequency: AlertFrequency;
  note: string;
  active: boolean;
  createdAtIso: string;
  lastTriggeredBarTime?: number;
}

export interface AlertTriggerLog {
  id: string;
  alertId: string;
  symbol: string;
  condition: AlertCondition;
  threshold: number;
  observedValue: number;
  note: string;
  triggeredAtIso: string;
}

export interface AlertsStoreState {
  alerts: PriceAlertRule[];
  logs: AlertTriggerLog[];
}

export const CONDITION_LABELS: Record<AlertCondition, string> = {
  CROSS_ABOVE: 'Price Crosses Above',
  CROSS_BELOW: 'Price Crosses Below',
  RSI_ABOVE: 'RSI(14) Above',
  RSI_BELOW: 'RSI(14) Below',
  PCT_MOVE_UP: 'Candle Gain ≥ %',
};

export function createAlertId(): string {
  return `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function evaluateAlertsOnBars(
  state: AlertsStoreState,
  symbol: string,
  bars: CandleBar[],
): {
  nextState: AlertsStoreState;
  newlyFired: AlertTriggerLog[];
} {
  if (bars.length < 2 || state.alerts.length === 0) {
    return { nextState: state, newlyFired: [] };
  }

  const cleanSym = symbol.trim().toUpperCase();
  const prevBar = bars[bars.length - 2];
  const lastBar = bars[bars.length - 1];
  const needRsi = state.alerts.some(
    (a) =>
      a.active &&
      a.symbol === cleanSym &&
      (a.condition === 'RSI_ABOVE' || a.condition === 'RSI_BELOW'),
  );
  const rsis = needRsi ? rsiArray(bars.map((b) => b.close), 14) : null;
  const lastRsi = rsis ? rsis[rsis.length - 1] ?? undefined : undefined;

  const newlyFired: AlertTriggerLog[] = [];
  const nextAlerts = state.alerts.map((alert) => {
    if (!alert.active || alert.symbol !== cleanSym) {
      return alert;
    }
    if (alert.lastTriggeredBarTime === lastBar.time) {
      return alert;
    }

    let matched = false;
    let observedValue = lastBar.close;

    switch (alert.condition) {
      case 'CROSS_ABOVE':
        matched =
          (prevBar.close <= alert.threshold && lastBar.close > alert.threshold) ||
          (lastBar.open <= alert.threshold && lastBar.high >= alert.threshold && lastBar.close >= alert.threshold);
        observedValue = lastBar.close;
        break;
      case 'CROSS_BELOW':
        matched =
          (prevBar.close >= alert.threshold && lastBar.close < alert.threshold) ||
          (lastBar.open >= alert.threshold && lastBar.low <= alert.threshold && lastBar.close <= alert.threshold);
        observedValue = lastBar.close;
        break;
      case 'RSI_ABOVE':
        if (lastRsi !== undefined) {
          matched = lastRsi >= alert.threshold;
          observedValue = Number(lastRsi.toFixed(2));
        }
        break;
      case 'RSI_BELOW':
        if (lastRsi !== undefined) {
          matched = lastRsi <= alert.threshold;
          observedValue = Number(lastRsi.toFixed(2));
        }
        break;
      case 'PCT_MOVE_UP': {
        const movePct = lastBar.open > 0 ? ((lastBar.close - lastBar.open) / lastBar.open) * 100 : 0;
        matched = movePct >= alert.threshold;
        observedValue = Number(movePct.toFixed(2));
        break;
      }
    }

    if (!matched) {
      return alert;
    }

    newlyFired.push({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      alertId: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      threshold: alert.threshold,
      observedValue,
      note: alert.note,
      triggeredAtIso: new Date().toISOString(),
    });

    return {
      ...alert,
      active: alert.frequency === 'ONCE' ? false : alert.active,
      lastTriggeredBarTime: lastBar.time,
    };
  });

  if (newlyFired.length === 0) {
    return { nextState: state, newlyFired: [] };
  }

  return {
    nextState: {
      alerts: nextAlerts,
      logs: [...newlyFired, ...state.logs].slice(0, 150),
    },
    newlyFired,
  };
}

const LOCAL_ALERTS_KEY = 'tih_local_alerts_v1';

export async function loadAlertsStore(): Promise<AlertsStoreState> {
  try {
    const res = await fetch('/local-api/data/alerts');
    if (res.ok) {
      const parsed = (await res.json()) as AlertsStoreState | null;
      if (parsed && Array.isArray(parsed.alerts) && Array.isArray(parsed.logs)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to browser localStorage.
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_ALERTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AlertsStoreState;
        if (parsed && Array.isArray(parsed.alerts) && Array.isArray(parsed.logs)) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore parse error.
  }

  return { alerts: [], logs: [] };
}

export async function saveAlertsStore(state: AlertsStoreState): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota.
  }

  try {
    await fetch('/local-api/data/alerts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
  } catch {
    // Non-fatal in static mode.
  }
}
