export type DrawingToolType =
  | 'cursor'
  | 'long_position'
  | 'short_position'
  | 'trendline'
  | 'fib'
  | 'polyline'
  | 'range'
  | 'hline';

export interface DrawingAnchor {
  time: number;
  price: number;
}

export interface HorizontalDrawing {
  id: string;
  type: 'hline';
  price: number;
  color: string;
  label?: string;
}

export interface TrendlineDrawing {
  id: string;
  type: 'trendline';
  start: DrawingAnchor;
  end: DrawingAnchor;
  color: string;
}

export interface FibDrawing {
  id: string;
  type: 'fib';
  start: DrawingAnchor;
  end: DrawingAnchor;
  color: string;
  levels: number[];
}

export interface PolylineDrawing {
  id: string;
  type: 'polyline';
  points: DrawingAnchor[];
  color: string;
}

export interface RangeDrawing {
  id: string;
  type: 'range';
  start: DrawingAnchor;
  end: DrawingAnchor;
  color: string;
  text: string;
}

export interface PositionBoxDrawing {
  id: string;
  type: 'long_position' | 'short_position';
  entry: DrawingAnchor;
  endTime: number;
  stopLoss: number;
  takeProfit: number;
  color: string;
}

export type ChartDrawing =
  | HorizontalDrawing
  | TrendlineDrawing
  | FibDrawing
  | PolylineDrawing
  | RangeDrawing
  | PositionBoxDrawing;

export interface FibLevelLine {
  ratio: number;
  price: number;
  label: string;
}

export const DEFAULT_FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function drawingScopeKey(params: {
  feedMode: 'replay' | 'live';
  runId: string;
  symbol: string;
  timeframe: string;
}): string {
  if (params.feedMode === 'live') {
    return `live:${params.symbol.toUpperCase()}:${params.timeframe}`;
  }
  return `replay:${params.runId}`;
}

export function drawingStorageKey(scopeKey: string): string {
  return `tih:drawings:v1:${scopeKey}`;
}

export function computeFibLevels(
  startPrice: number,
  endPrice: number,
  levels: number[] = DEFAULT_FIB_LEVELS,
): FibLevelLine[] {
  const diff = startPrice - endPrice;
  return levels.map((ratio) => {
    const price = endPrice + diff * ratio;
    return {
      ratio,
      price,
      label: `${(ratio * 100).toFixed(1).replace(/\.0$/, '')}%`,
    };
  });
}

export function createDrawingId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function isFiniteAnchor(val: unknown): val is DrawingAnchor {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return Number.isFinite(obj.time) && Number.isFinite(obj.price);
}

function isValidDrawing(val: unknown): val is ChartDrawing {
  if (!val || typeof val !== 'object') return false;
  const d = val as Record<string, unknown>;
  if (typeof d.id !== 'string' || typeof d.color !== 'string') return false;

  if (d.type === 'hline') {
    return Number.isFinite(d.price);
  }
  if (d.type === 'trendline') {
    return isFiniteAnchor(d.start) && isFiniteAnchor(d.end);
  }
  if (d.type === 'fib') {
    return (
      isFiniteAnchor(d.start) &&
      isFiniteAnchor(d.end) &&
      Array.isArray(d.levels) &&
      d.levels.every((lvl) => typeof lvl === 'number' && Number.isFinite(lvl))
    );
  }
  if (d.type === 'polyline') {
    return (
      Array.isArray(d.points) &&
      d.points.length >= 2 &&
      d.points.every((pt) => isFiniteAnchor(pt))
    );
  }
  if (d.type === 'range') {
    return (
      isFiniteAnchor(d.start) &&
      isFiniteAnchor(d.end) &&
      typeof d.text === 'string'
    );
  }
  if (d.type === 'long_position' || d.type === 'short_position') {
    return (
      isFiniteAnchor(d.entry) &&
      Number.isFinite(d.endTime) &&
      Number.isFinite(d.stopLoss) &&
      Number.isFinite(d.takeProfit)
    );
  }
  return false;
}

export function updateDrawingHandle(
  drawing: ChartDrawing,
  handleIndex: number,
  nextAnchor: DrawingAnchor,
): ChartDrawing {
  if (drawing.type === 'hline') {
    return { ...drawing, price: nextAnchor.price };
  }
  if (drawing.type === 'trendline' || drawing.type === 'fib' || drawing.type === 'range') {
    return handleIndex === 0
      ? { ...drawing, start: nextAnchor }
      : { ...drawing, end: nextAnchor };
  }
  if (drawing.type === 'long_position' || drawing.type === 'short_position') {
    if (handleIndex === 0) {
      return { ...drawing, entry: nextAnchor };
    }
    if (handleIndex === 1) {
      return {
        ...drawing,
        endTime: Math.max(drawing.entry.time, nextAnchor.time),
        takeProfit: nextAnchor.price,
      };
    }
    return {
      ...drawing,
      endTime: Math.max(drawing.entry.time, nextAnchor.time),
      stopLoss: nextAnchor.price,
    };
  }
  if (drawing.type === 'polyline') {
    const points = drawing.points.map((pt, idx) => (idx === handleIndex ? nextAnchor : pt));
    return { ...drawing, points };
  }
  return drawing;
}

export function loadDrawings(scopeKey: string): ChartDrawing[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(drawingStorageKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidDrawing);
  } catch {
    return [];
  }
}

export function saveDrawings(scopeKey: string, drawings: ChartDrawing[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const key = drawingStorageKey(scopeKey);
    if (drawings.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(drawings));
    }
    syncAllDrawingsToLocalDataFile();
  } catch {
    // Ignore storage quota issues safely.
  }
}

export function collectScopedDrawings(): Record<string, ChartDrawing[]> {
  const result: Record<string, ChartDrawing[]> = {};
  if (typeof window === 'undefined' || !window.localStorage) return result;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('tih:drawings:v1:')) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          result[k.slice('tih:drawings:v1:'.length)] = parsed.filter(isValidDrawing);
        }
      }
    }
  } catch {
    // Ignore storage iteration issues.
  }
  return result;
}

function syncAllDrawingsToLocalDataFile(): void {
  if (typeof fetch !== 'function') return;
  const payload = collectScopedDrawings();
  void fetch('/local-api/data/drawings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}
