import type {
  CandleBar,
  FvgZone,
  IndicatorConfig,
  IndicatorPoint,
  IndicatorSeries,
  KillzoneName,
  SessionSpan,
} from '../types/engine';

const INDICATOR_CONFIG_STORAGE_KEY = 'tih:indicator-config:v1';

export const DEFAULT_INDICATOR_CONFIG: IndicatorConfig = {
  volume: true,
  emaFast: { enabled: true, period: 20, color: '#38bdf8' },
  emaSlow: { enabled: true, period: 50, color: '#f59e0b' },
  sma: { enabled: false, period: 200, color: '#e2e8f0' },
  rsi: { enabled: true, period: 14, color: '#a855f7' },
  macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
  atr: { enabled: false, period: 14, color: '#14b8a6' },
  fvg: { enabled: true, showMitigated: false },
  killzones: { enabled: true },
};

export function loadIndicatorConfig(): IndicatorConfig {
  try {
    const raw = localStorage.getItem(INDICATOR_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_INDICATOR_CONFIG;
    const parsed = JSON.parse(raw) as Partial<IndicatorConfig>;
    return {
      ...DEFAULT_INDICATOR_CONFIG,
      ...parsed,
      emaFast: { ...DEFAULT_INDICATOR_CONFIG.emaFast, ...parsed.emaFast },
      emaSlow: { ...DEFAULT_INDICATOR_CONFIG.emaSlow, ...parsed.emaSlow },
      sma: { ...DEFAULT_INDICATOR_CONFIG.sma, ...parsed.sma },
      rsi: { ...DEFAULT_INDICATOR_CONFIG.rsi, ...parsed.rsi },
      macd: { ...DEFAULT_INDICATOR_CONFIG.macd, ...parsed.macd },
      atr: { ...DEFAULT_INDICATOR_CONFIG.atr, ...parsed.atr },
      fvg: { ...DEFAULT_INDICATOR_CONFIG.fvg, ...parsed.fvg },
      killzones: { ...DEFAULT_INDICATOR_CONFIG.killzones, ...parsed.killzones },
    };
  } catch {
    return DEFAULT_INDICATOR_CONFIG;
  }
}

export function saveIndicatorConfig(cfg: IndicatorConfig): void {
  try {
    localStorage.setItem(INDICATOR_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors in private contexts.
  }
}

export function computeSma(bars: CandleBar[], period: number): IndicatorPoint[] {
  if (bars.length === 0 || period < 1) return [];
  const p = Math.max(1, Math.floor(period));
  const out: IndicatorPoint[] = [];
  let sum = 0;

  for (let i = 0; i < bars.length; i += 1) {
    sum += bars[i].close;
    if (i >= p) {
      sum -= bars[i - p].close;
    }
    if (i >= p - 1) {
      out.push({ time: bars[i].time, value: Number((sum / p).toFixed(4)) });
    }
  }
  return out;
}

export function computeEma(bars: CandleBar[], period: number): IndicatorPoint[] {
  if (bars.length === 0 || period < 1) return [];
  const p = Math.max(1, Math.floor(period));
  const k = 2 / (p + 1);
  let ema = bars[0].close;

  return bars.map((bar, idx) => {
    ema = idx === 0 ? bar.close : bar.close * k + ema * (1 - k);
    return { time: bar.time, value: Number(ema.toFixed(4)) };
  });
}

export function computeRsi(bars: CandleBar[], period = 14): IndicatorPoint[] {
  if (bars.length === 0 || period < 1) return [];
  const p = Math.max(1, Math.floor(period));
  const out: IndicatorPoint[] = [];
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 0; i < bars.length; i += 1) {
    if (i === 0) {
      out.push({ time: bars[i].time, value: 50 });
      continue;
    }
    const diff = bars[i].close - bars[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    if (i <= p) {
      avgGain += gain / p;
      avgLoss += loss / p;
    } else {
      avgGain = (avgGain * (p - 1) + gain) / p;
      avgLoss = (avgLoss * (p - 1) + loss) / p;
    }

    const rsi = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
    out.push({ time: bars[i].time, value: Number(rsi.toFixed(2)) });
  }
  return out;
}

export function computeMacd(
  bars: CandleBar[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): {
  macdLine: IndicatorPoint[];
  signalLine: IndicatorPoint[];
  histogram: IndicatorPoint[];
} {
  if (bars.length === 0) {
    return { macdLine: [], signalLine: [], histogram: [] };
  }
  const fastEma = computeEma(bars, fast);
  const slowEma = computeEma(bars, slow);
  const macdLine: IndicatorPoint[] = bars.map((b, idx) => ({
    time: b.time,
    value: Number((fastEma[idx].value - slowEma[idx].value).toFixed(4)),
  }));

  const k = 2 / (Math.max(1, signalPeriod) + 1);
  let sig = macdLine[0].value;
  const signalLine: IndicatorPoint[] = [];
  const histogram: IndicatorPoint[] = [];

  for (let i = 0; i < macdLine.length; i += 1) {
    const val = macdLine[i].value;
    sig = i === 0 ? val : val * k + sig * (1 - k);
    const sigRounded = Number(sig.toFixed(4));
    const histVal = Number((val - sigRounded).toFixed(4));
    signalLine.push({ time: macdLine[i].time, value: sigRounded });
    histogram.push({
      time: macdLine[i].time,
      value: histVal,
      color: histVal >= 0 ? 'rgba(34, 197, 94, 0.55)' : 'rgba(239, 68, 68, 0.55)',
    });
  }

  return { macdLine, signalLine, histogram };
}

export function computeAtr(bars: CandleBar[], period = 14): IndicatorPoint[] {
  if (bars.length === 0 || period < 1) return [];
  const p = Math.max(1, Math.floor(period));
  const out: IndicatorPoint[] = [];
  let atr = 0;

  for (let i = 0; i < bars.length; i += 1) {
    const cur = bars[i];
    const tr =
      i === 0
        ? cur.high - cur.low
        : Math.max(
            cur.high - cur.low,
            Math.abs(cur.high - bars[i - 1].close),
            Math.abs(cur.low - bars[i - 1].close),
          );
    if (i < p) {
      atr += tr / p;
    } else {
      atr = (atr * (p - 1) + tr) / p;
    }
    out.push({ time: cur.time, value: Number(atr.toFixed(4)) });
  }
  return out;
}

/**
 * Strictly causal Fair Value Gap (FVG) detector:
 * - Bullish FVG at index i >= 2 when bar[i].low > bar[i - 2].high
 * - Bearish FVG at index i >= 2 when bar[i].high < bar[i - 2].low
 * Tracks mitigation strictly on bars k > i.
 */
export function detectFairValueGaps(
  bars: CandleBar[],
  includeMitigated = false,
  maxZones = 25,
): FvgZone[] {
  if (bars.length < 3) return [];
  const lastTime = bars[bars.length - 1].time;
  const zones: FvgZone[] = [];

  for (let i = 2; i < bars.length; i += 1) {
    const left = bars[i - 2];
    const right = bars[i];

    let direction: 'bullish' | 'bearish' | null = null;
    let bottom = 0;
    let top = 0;

    if (right.low > left.high) {
      direction = 'bullish';
      bottom = left.high;
      top = right.low;
    } else if (right.high < left.low) {
      direction = 'bearish';
      bottom = right.high;
      top = left.low;
    }

    if (!direction) continue;

    let mitigated = false;
    let endTime = lastTime;
    for (let k = i + 1; k < bars.length; k += 1) {
      const probe = bars[k];
      if (direction === 'bullish' && probe.low <= bottom) {
        mitigated = true;
        endTime = probe.time;
        break;
      }
      if (direction === 'bearish' && probe.high >= top) {
        mitigated = true;
        endTime = probe.time;
        break;
      }
    }

    if (mitigated && !includeMitigated) continue;

    zones.push({
      id: `fvg-${direction}-${right.time}`,
      direction,
      startTime: left.time,
      endTime,
      top,
      bottom,
      mitigated,
    });
  }

  return zones.slice(-maxZones);
}

function classifyKillzoneUtc(unixSeconds: number): { name: KillzoneName; color: string } | null {
  const hour = new Date(unixSeconds * 1000).getUTCHours();
  if (hour >= 0 && hour < 5) {
    return { name: 'Asia', color: 'rgba(56, 189, 248, 0.06)' };
  }
  if (hour >= 7 && hour < 10) {
    return { name: 'London', color: 'rgba(168, 85, 247, 0.08)' };
  }
  if (hour >= 12 && hour < 15) {
    return { name: 'NY_AM', color: 'rgba(34, 197, 94, 0.08)' };
  }
  if (hour >= 18 && hour < 20) {
    return { name: 'NY_PM', color: 'rgba(245, 158, 11, 0.07)' };
  }
  return null;
}

export function detectKillzoneSessions(bars: CandleBar[]): SessionSpan[] {
  if (bars.length === 0) return [];
  const spans: SessionSpan[] = [];
  let active: SessionSpan | null = null;

  for (const bar of bars) {
    const kz = classifyKillzoneUtc(bar.time);
    if (!kz) {
      if (active) {
        spans.push(active);
        active = null;
      }
      continue;
    }

    if (active && active.name === kz.name) {
      active.endTime = bar.time;
    } else {
      if (active) spans.push(active);
      active = {
        id: `kz-${kz.name}-${bar.time}`,
        name: kz.name,
        startTime: bar.time,
        endTime: bar.time,
        color: kz.color,
      };
    }
  }
  if (active) spans.push(active);
  return spans;
}

export function buildIndicatorBundle(
  bars: CandleBar[],
  config: IndicatorConfig,
): {
  series: IndicatorSeries[];
  fvgZones: FvgZone[];
  sessions: SessionSpan[];
} {
  const series: IndicatorSeries[] = [];

  if (config.emaFast.enabled) {
    series.push({
      id: `ema-${config.emaFast.period}-fast`,
      name: `EMA ${config.emaFast.period}`,
      color: config.emaFast.color,
      pane: 'price',
      kind: 'line',
      points: computeEma(bars, config.emaFast.period),
    });
  }

  if (config.emaSlow.enabled) {
    series.push({
      id: `ema-${config.emaSlow.period}-slow`,
      name: `EMA ${config.emaSlow.period}`,
      color: config.emaSlow.color,
      pane: 'price',
      kind: 'line',
      points: computeEma(bars, config.emaSlow.period),
    });
  }

  if (config.sma.enabled) {
    series.push({
      id: `sma-${config.sma.period}`,
      name: `SMA ${config.sma.period}`,
      color: config.sma.color,
      pane: 'price',
      kind: 'line',
      points: computeSma(bars, config.sma.period),
    });
  }

  if (config.rsi.enabled) {
    series.push({
      id: `rsi-${config.rsi.period}`,
      name: `RSI ${config.rsi.period}`,
      color: config.rsi.color,
      pane: 'sub',
      paneId: 'rsi',
      kind: 'line',
      points: computeRsi(bars, config.rsi.period),
    });
  }

  if (config.macd.enabled) {
    const macd = computeMacd(bars, config.macd.fast, config.macd.slow, config.macd.signal);
    series.push(
      {
        id: 'macd-hist',
        name: 'MACD Hist',
        color: '#22c55e',
        pane: 'sub',
        paneId: 'macd',
        kind: 'histogram',
        points: macd.histogram,
      },
      {
        id: 'macd-line',
        name: 'MACD',
        color: '#38bdf8',
        pane: 'sub',
        paneId: 'macd',
        kind: 'line',
        points: macd.macdLine,
      },
      {
        id: 'macd-signal',
        name: 'Signal',
        color: '#f97316',
        pane: 'sub',
        paneId: 'macd',
        kind: 'line',
        points: macd.signalLine,
      },
    );
  }

  if (config.atr.enabled) {
    series.push({
      id: `atr-${config.atr.period}`,
      name: `ATR ${config.atr.period}`,
      color: config.atr.color,
      pane: 'sub',
      paneId: 'atr',
      kind: 'line',
      points: computeAtr(bars, config.atr.period),
    });
  }

  const fvgZones = config.fvg.enabled
    ? detectFairValueGaps(bars, config.fvg.showMitigated)
    : [];
  const sessions = config.killzones.enabled ? detectKillzoneSessions(bars) : [];

  return { series, fvgZones, sessions };
}
