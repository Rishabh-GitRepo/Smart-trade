import type { CandleBar, IndicatorPoint } from '../types/engine';

export function toPoints(bars: CandleBar[], values: Array<number | null>): IndicatorPoint[] {
  const out: IndicatorPoint[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      out.push({ time: bars[i].time, value: Number(v.toFixed(6)) });
    }
  }
  return out;
}

export function smaArray(values: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= p) sum -= values[i - p];
    if (i >= p - 1) out[i] = sum / p;
  }
  return out;
}

export function emaArray(values: number[], period: number): Array<number | null> {
  if (values.length === 0) return [];
  const p = Math.max(1, Math.floor(period));
  const k = 2 / (p + 1);
  const out: Array<number | null> = new Array(values.length).fill(null);
  let prev = values[0];
  out[0] = prev;
  for (let i = 1; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rmaArray(values: number[], period: number): Array<number | null> {
  if (values.length === 0) return [];
  const p = Math.max(1, Math.floor(period));
  const alpha = 1 / p;
  const out: Array<number | null> = new Array(values.length).fill(null);
  let prev = values[0];
  out[0] = prev;
  for (let i = 1; i < values.length; i += 1) {
    prev = alpha * values[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

export function wmaArray(values: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  const denom = (p * (p + 1)) / 2;
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i += 1) {
    let weighted = 0;
    for (let j = 0; j < p; j += 1) {
      weighted += values[i - j] * (p - j);
    }
    out[i] = weighted / denom;
  }
  return out;
}

export function hmaArray(values: number[], period: number): Array<number | null> {
  const p = Math.max(2, Math.floor(period));
  const half = Math.max(1, Math.floor(p / 2));
  const sqrtP = Math.max(1, Math.round(Math.sqrt(p)));
  const wHalf = wmaArray(values, half);
  const wFull = wmaArray(values, p);
  const diff: number[] = [];
  const diffIdx: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    if (wHalf[i] !== null && wFull[i] !== null) {
      diff.push(2 * (wHalf[i] as number) - (wFull[i] as number));
      diffIdx.push(i);
    }
  }
  const smoothed = wmaArray(diff, sqrtP);
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let k = 0; k < smoothed.length; k += 1) {
    out[diffIdx[k]] = smoothed[k];
  }
  return out;
}

export function demaArray(values: number[], period: number): Array<number | null> {
  const e1 = emaArray(values, period).map((v) => v ?? 0);
  const e2 = emaArray(e1, period).map((v) => v ?? 0);
  return values.map((_, i) => 2 * e1[i] - e2[i]);
}

export function temaArray(values: number[], period: number): Array<number | null> {
  const e1 = emaArray(values, period).map((v) => v ?? 0);
  const e2 = emaArray(e1, period).map((v) => v ?? 0);
  const e3 = emaArray(e2, period).map((v) => v ?? 0);
  return values.map((_, i) => 3 * e1[i] - 3 * e2[i] + e3[i]);
}

export function stddevArray(values: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  const mean = smaArray(values, p);
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = p - 1; i < values.length; i += 1) {
    const m = mean[i] as number;
    let sq = 0;
    for (let j = 0; j < p; j += 1) {
      const d = values[i - j] - m;
      sq += d * d;
    }
    out[i] = Math.sqrt(sq / p);
  }
  return out;
}

export function linregArray(values: number[], period: number): Array<number | null> {
  const p = Math.max(2, Math.floor(period));
  const out: Array<number | null> = new Array(values.length).fill(null);
  const sumX = (p * (p - 1)) / 2;
  const sumX2 = ((p - 1) * p * (2 * p - 1)) / 6;
  const denom = p * sumX2 - sumX * sumX;
  for (let i = p - 1; i < values.length; i += 1) {
    let sumY = 0;
    let sumXY = 0;
    for (let j = 0; j < p; j += 1) {
      const y = values[i - p + 1 + j];
      sumY += y;
      sumXY += j * y;
    }
    const slope = denom !== 0 ? (p * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / p;
    out[i] = intercept + slope * (p - 1);
  }
  return out;
}

export function trueRangeArray(bars: CandleBar[]): number[] {
  return bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const pc = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
}

export function atrArray(bars: CandleBar[], period: number): Array<number | null> {
  return rmaArray(trueRangeArray(bars), period);
}

export function rsiArray(closes: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  const gains = closes.map((c, i) => (i === 0 ? 0 : Math.max(0, c - closes[i - 1])));
  const losses = closes.map((c, i) => (i === 0 ? 0 : Math.max(0, closes[i - 1] - c)));
  const avgG = rmaArray(gains, p);
  const avgL = rmaArray(losses, p);
  return closes.map((_, i) => {
    const g = avgG[i] ?? 0;
    const l = avgL[i] ?? 0;
    if (i === 0) return 50;
    if (l === 0) return 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  });
}

export function rollingHighest(values: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  return values.map((_, i) => {
    if (i < p - 1) return null;
    let m = -Infinity;
    for (let j = i - p + 1; j <= i; j += 1) {
      if (values[j] > m) m = values[j];
    }
    return m;
  });
}

export function rollingLowest(values: number[], period: number): Array<number | null> {
  const p = Math.max(1, Math.floor(period));
  return values.map((_, i) => {
    if (i < p - 1) return null;
    let m = Infinity;
    for (let j = i - p + 1; j <= i; j += 1) {
      if (values[j] < m) m = values[j];
    }
    return m;
  });
}
