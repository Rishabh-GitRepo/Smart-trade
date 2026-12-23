import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import {
  computeFibLevels,
  DEFAULT_FIB_LEVELS,
  type ChartDrawing,
  type DrawingAnchor,
} from '../../utils/drawings';
import { formatPrice } from '../../utils/formatters';

export type DraftDrawing =
  | {
      type: 'trendline' | 'fib' | 'range';
      start: DrawingAnchor;
      cursor: DrawingAnchor;
    }
  | {
      type: 'polyline';
      points: DrawingAnchor[];
      cursor: DrawingAnchor;
    };

export interface RenderedHandle {
  drawingId: string;
  handleIndex: number;
  x: number;
  y: number;
}

interface RenderedHLine {
  kind: 'hline';
  id: string;
  y: number;
  widthHint: number;
  color: string;
  label: string;
  selected: boolean;
}

interface RenderedTrendline {
  kind: 'trendline';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed?: boolean;
  selected: boolean;
}

interface RenderedFib {
  kind: 'fib';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed?: boolean;
  selected: boolean;
  lines: Array<{
    y: number;
    ratio: number;
    label: string;
  }>;
}

interface RenderedPolyline {
  kind: 'polyline';
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  dashed?: boolean;
  selected: boolean;
}

interface RenderedRange {
  kind: 'range';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  text: string;
  metricLabel: string;
  dashed?: boolean;
  selected: boolean;
}

interface RenderedPositionBox {
  kind: 'position_box';
  id: string;
  side: 'long' | 'short';
  x1: number;
  x2: number;
  yEntry: number;
  ySl: number;
  yTp: number;
  rrLabel: string;
  selected: boolean;
}

type RenderedShape =
  | RenderedHLine
  | RenderedTrendline
  | RenderedFib
  | RenderedPolyline
  | RenderedRange
  | RenderedPositionBox;

const XABCD_LABELS = ['X', 'A', 'B', 'C', 'D'];

function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeColor: string,
  selected: boolean,
  isLight: boolean,
): void {
  if (selected) {
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(41, 98, 255, 0.22)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, selected ? 5.2 : 4.2, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? '#ffffff' : '#131722';
  ctx.fill();
  ctx.lineWidth = selected ? 2.2 : 1.75;
  ctx.strokeStyle = selected ? '#2962ff' : strokeColor;
  ctx.stroke();
}

class DrawingsPaneRenderer implements IPrimitivePaneRenderer {
  private readonly shapes: RenderedShape[];
  private readonly isLight: boolean;

  constructor(shapes: RenderedShape[], isLight: boolean) {
    this.shapes = shapes;
    this.isLight = isLight;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    if (this.shapes.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const width = scope.mediaSize.width;
      ctx.save();
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';

      for (const shape of this.shapes) {
        if (shape.kind === 'hline') {
          ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
          ctx.lineWidth = shape.selected ? 2.2 : 1.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(0, shape.y);
          ctx.lineTo(width, shape.y);
          ctx.stroke();
          ctx.setLineDash([]);

          drawHandle(ctx, Math.max(40, width * 0.5), shape.y, shape.color, shape.selected, this.isLight);

          const textW = ctx.measureText(shape.label).width + 10;
          const badgeX = Math.max(8, width - textW - 8);
          ctx.fillStyle = this.isLight ? '#f8fafc' : '#0b0e14';
          ctx.fillRect(badgeX, shape.y - 16, textW, 14);
          ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(badgeX, shape.y - 16, textW, 14);
          ctx.fillStyle = this.isLight ? '#1e293b' : shape.color;
          ctx.fillText(shape.label, badgeX + 5, shape.y - 6);
        } else if (shape.kind === 'trendline') {
          ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
          ctx.lineWidth = shape.selected ? 2.6 : 2;
          ctx.setLineDash(shape.dashed ? [5, 4] : []);
          ctx.beginPath();
          ctx.moveTo(shape.x1, shape.y1);
          ctx.lineTo(shape.x2, shape.y2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (!shape.dashed) {
            drawHandle(ctx, shape.x1, shape.y1, shape.color, shape.selected, this.isLight);
            drawHandle(ctx, shape.x2, shape.y2, shape.color, shape.selected, this.isLight);
          }
        } else if (shape.kind === 'fib') {
          const left = Math.min(shape.x1, shape.x2);
          const right = Math.max(left + 130, Math.max(shape.x1, shape.x2));

          // Connector between the two draggable anchor handles
          ctx.strokeStyle = shape.selected ? '#2962ff' : 'rgba(148, 163, 184, 0.5)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(shape.x1, shape.y1);
          ctx.lineTo(shape.x2, shape.y2);
          ctx.stroke();
          ctx.setLineDash([]);

          const lvl382 = shape.lines.find((l) => Math.abs(l.ratio - 0.382) < 0.001);
          const lvl618 = shape.lines.find((l) => Math.abs(l.ratio - 0.618) < 0.001);
          if (lvl382 && lvl618) {
            const topY = Math.min(lvl382.y, lvl618.y);
            const bandH = Math.abs(lvl618.y - lvl382.y);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.11)';
            ctx.fillRect(left, topY, right - left, bandH);
          }

          for (const lvl of shape.lines) {
            const isMid = Math.abs(lvl.ratio - 0.5) < 0.001 || Math.abs(lvl.ratio - 0.618) < 0.001;
            ctx.strokeStyle = shape.selected
              ? '#2962ff'
              : isMid
                ? '#f59e0b'
                : shape.color;
            ctx.lineWidth = isMid || shape.selected ? 1.5 : 1;
            ctx.setLineDash(shape.dashed ? [4, 4] : [6, 3]);
            ctx.beginPath();
            ctx.moveTo(left, lvl.y);
            ctx.lineTo(right, lvl.y);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = isMid
              ? this.isLight
                ? '#b45309'
                : '#fbbf24'
              : this.isLight
                ? '#334155'
                : '#cbd5e1';
            ctx.fillText(lvl.label, left + 4, lvl.y - 3);
          }

          if (!shape.dashed) {
            drawHandle(ctx, shape.x1, shape.y1, '#f59e0b', shape.selected, this.isLight);
            drawHandle(ctx, shape.x2, shape.y2, '#f59e0b', shape.selected, this.isLight);
          }
        } else if (shape.kind === 'polyline') {
          if (shape.points.length >= 2) {
            ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
            ctx.lineWidth = shape.selected ? 2.6 : 2;
            ctx.setLineDash(shape.dashed ? [5, 4] : []);
            ctx.beginPath();
            ctx.moveTo(shape.points[0].x, shape.points[0].y);
            for (let i = 1; i < shape.points.length; i += 1) {
              ctx.lineTo(shape.points[i].x, shape.points[i].y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }

          for (let i = 0; i < shape.points.length; i += 1) {
            const pt = shape.points[i];
            drawHandle(ctx, pt.x, pt.y, shape.color, shape.selected, this.isLight);
            const tag = XABCD_LABELS[i] ?? String(i + 1);
            ctx.fillStyle = this.isLight ? '#0f172a' : '#e2e8f0';
            ctx.fillText(tag, pt.x + 7, pt.y - 6);
          }
        } else if (shape.kind === 'range') {
          const left = Math.min(shape.x1, shape.x2);
          const right = Math.max(left + 44, Math.max(shape.x1, shape.x2));
          const topY = Math.min(shape.y1, shape.y2);
          const bottomY = Math.max(shape.y1, shape.y2);
          const boxH = Math.max(2, bottomY - topY);

          ctx.fillStyle = shape.selected
            ? 'rgba(41, 98, 255, 0.14)'
            : 'rgba(8, 153, 129, 0.11)';
          ctx.fillRect(left, topY, right - left, boxH);

          // Two horizontal range boundary lines
          ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
          ctx.lineWidth = shape.selected ? 2 : 1.5;
          ctx.setLineDash(shape.dashed ? [4, 4] : []);
          for (const boundaryY of [shape.y1, shape.y2]) {
            ctx.beginPath();
            ctx.moveTo(left, boundaryY);
            ctx.lineTo(right, boundaryY);
            ctx.stroke();
          }
          // Vertical midpoint measurement stem
          const midX = (left + right) / 2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(midX, topY);
          ctx.lineTo(midX, bottomY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Callout & range label box
          const caption = shape.text ? `${shape.text} · ${shape.metricLabel}` : shape.metricLabel;
          const badgeW = Math.max(70, ctx.measureText(caption).width + 14);
          const badgeX = Math.max(4, Math.min(width - badgeW - 4, midX - badgeW / 2));
          const badgeY = Math.max(4, topY - 22);
          ctx.fillStyle = this.isLight ? '#ffffff' : '#131722';
          ctx.fillRect(badgeX, badgeY, badgeW, 17);
          ctx.strokeStyle = shape.selected ? '#2962ff' : shape.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(badgeX, badgeY, badgeW, 17);
          ctx.fillStyle = this.isLight ? '#131722' : '#e2e8f0';
          ctx.fillText(caption, badgeX + 7, badgeY + 12);

          if (!shape.dashed) {
            drawHandle(ctx, shape.x1, shape.y1, shape.color, shape.selected, this.isLight);
            drawHandle(ctx, shape.x2, shape.y2, shape.color, shape.selected, this.isLight);
          }
        } else if (shape.kind === 'position_box') {
          const left = Math.min(shape.x1, shape.x2);
          const right = Math.max(left + 48, Math.max(shape.x1, shape.x2));

          // Profit zone (green)
          const tpTop = Math.min(shape.yEntry, shape.yTp);
          const tpH = Math.max(2, Math.abs(shape.yTp - shape.yEntry));
          ctx.fillStyle = shape.selected ? 'rgba(8, 153, 129, 0.28)' : 'rgba(8, 153, 129, 0.18)';
          ctx.fillRect(left, tpTop, right - left, tpH);
          ctx.strokeStyle = shape.selected ? '#089981' : 'rgba(8, 153, 129, 0.72)';
          ctx.lineWidth = shape.selected ? 1.5 : 1;
          ctx.strokeRect(left, tpTop, right - left, tpH);

          // Stop zone (red)
          const slTop = Math.min(shape.yEntry, shape.ySl);
          const slH = Math.max(2, Math.abs(shape.ySl - shape.yEntry));
          ctx.fillStyle = shape.selected ? 'rgba(242, 54, 69, 0.28)' : 'rgba(242, 54, 69, 0.18)';
          ctx.fillRect(left, slTop, right - left, slH);
          ctx.strokeStyle = shape.selected ? '#f23645' : 'rgba(242, 54, 69, 0.72)';
          ctx.lineWidth = shape.selected ? 1.5 : 1;
          ctx.strokeRect(left, slTop, right - left, slH);

          // Entry baseline
          ctx.strokeStyle = this.isLight ? '#131722' : '#d1d4dc';
          ctx.lineWidth = shape.selected ? 1.6 : 1.1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(left, shape.yEntry);
          ctx.lineTo(right, shape.yEntry);
          ctx.stroke();
          ctx.setLineDash([]);

          // Compact R:R badge when selected
          if (shape.selected) {
            const label = `${shape.side === 'long' ? 'LONG' : 'SHORT'} · ${shape.rrLabel}`;
            const badgeW = Math.max(76, ctx.measureText(label).width + 12);
            const badgeX = Math.max(4, Math.min(width - badgeW - 4, (left + right) / 2 - badgeW / 2));
            const topEdge = Math.min(tpTop, slTop);
            const badgeY = Math.max(4, topEdge - 20);
            ctx.fillStyle = this.isLight ? '#ffffff' : '#131722';
            ctx.fillRect(badgeX, badgeY, badgeW, 16);
            ctx.strokeStyle = '#2962ff';
            ctx.lineWidth = 1;
            ctx.strokeRect(badgeX, badgeY, badgeW, 16);
            ctx.fillStyle = this.isLight ? '#131722' : '#e2e8f0';
            ctx.fillText(label, badgeX + 6, badgeY + 11.5);
          }

          drawHandle(ctx, left, shape.yEntry, '#2962ff', shape.selected, this.isLight);
          drawHandle(ctx, right, shape.yTp, '#089981', shape.selected, this.isLight);
          drawHandle(ctx, right, shape.ySl, '#f23645', shape.selected, this.isLight);
        }
      }

      ctx.restore();
    });
  }
}

class DrawingsPaneView implements IPrimitivePaneView {
  private readonly primitive: DrawingsPrimitive;

  constructor(primitive: DrawingsPrimitive) {
    this.primitive = primitive;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return new DrawingsPaneRenderer(this.primitive.computeShapes(), this.primitive.isLightTheme());
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private drawings: ChartDrawing[] = [];
  private draft: DraftDrawing | null = null;
  private selectedDrawingId: string | null = null;
  private lightTheme = false;
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private readonly view = new DrawingsPaneView(this);

  setDrawings(drawings: ChartDrawing[]): void {
    this.drawings = drawings;
    this.attachedParam?.requestUpdate();
  }

  setDraft(draft: DraftDrawing | null): void {
    this.draft = draft;
    this.attachedParam?.requestUpdate();
  }

  setSelectedDrawingId(id: string | null): void {
    this.selectedDrawingId = id;
    this.attachedParam?.requestUpdate();
  }

  setTheme(theme: 'dark' | 'light'): void {
    this.lightTheme = theme === 'light';
    this.attachedParam?.requestUpdate();
  }

  isLightTheme(): boolean {
    return this.lightTheme;
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedParam = param;
  }

  detached(): void {
    this.attachedParam = null;
  }

  updateAllViews(): void {
    // Recomputed lazily during render.
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  private computeHandles(): RenderedHandle[] {
    if (!this.attachedParam) return [];
    const { chart, series } = this.attachedParam;
    const timeScale = chart.timeScale();
    const paneWidth = Math.max(80, chart.paneSize().width || 300);
    const handles: RenderedHandle[] = [];

    for (const d of this.drawings) {
      if (d.type === 'hline') {
        const y = series.priceToCoordinate(d.price);
        if (y !== null) {
          handles.push({ drawingId: d.id, handleIndex: 0, x: paneWidth * 0.5, y });
        }
      } else if (d.type === 'trendline' || d.type === 'fib' || d.type === 'range') {
        const x1 = timeScale.timeToCoordinate(d.start.time as Time);
        const y1 = series.priceToCoordinate(d.start.price);
        const x2 = timeScale.timeToCoordinate(d.end.time as Time);
        const y2 = series.priceToCoordinate(d.end.price);
        if (x1 !== null && y1 !== null) {
          handles.push({ drawingId: d.id, handleIndex: 0, x: x1, y: y1 });
        }
        if (x2 !== null && y2 !== null) {
          handles.push({ drawingId: d.id, handleIndex: 1, x: x2, y: y2 });
        }
      } else if (d.type === 'polyline') {
        d.points.forEach((pt, idx) => {
          const x = timeScale.timeToCoordinate(pt.time as Time);
          const y = series.priceToCoordinate(pt.price);
          if (x !== null && y !== null) {
            handles.push({ drawingId: d.id, handleIndex: idx, x, y });
          }
        });
      } else if (d.type === 'long_position' || d.type === 'short_position') {
        const x1 = timeScale.timeToCoordinate(d.entry.time as Time);
        const rawX2 = timeScale.timeToCoordinate(d.endTime as Time);
        const yEntry = series.priceToCoordinate(d.entry.price);
        const yTp = series.priceToCoordinate(d.takeProfit);
        const ySl = series.priceToCoordinate(d.stopLoss);
        if (x1 !== null && yEntry !== null) {
          handles.push({ drawingId: d.id, handleIndex: 0, x: x1, y: yEntry });
        }
        const right = x1 !== null && rawX2 !== null ? Math.max(x1 + 48, Math.max(x1, rawX2)) : rawX2;
        if (right !== null && yTp !== null) {
          handles.push({ drawingId: d.id, handleIndex: 1, x: right, y: yTp });
        }
        if (right !== null && ySl !== null) {
          handles.push({ drawingId: d.id, handleIndex: 2, x: right, y: ySl });
        }
      }
    }
    return handles;
  }

  hitTestHandle(x: number, y: number, radius = 11): RenderedHandle | null {
    const handles = this.computeHandles();
    let best: RenderedHandle | null = null;
    let bestDist = radius;
    for (let i = handles.length - 1; i >= 0; i -= 1) {
      const h = handles[i];
      const dist = Math.hypot(x - h.x, y - h.y);
      if (dist <= bestDist) {
        bestDist = dist;
        best = h;
      }
    }
    return best;
  }

  hitTestDrawing(x: number, y: number, threshold = 8): string | null {
    const shapes = this.computeShapes();
    for (let i = shapes.length - 1; i >= 0; i -= 1) {
      const s = shapes[i];
      if (!s.id || s.id === '__draft__') continue;
      if (s.kind === 'hline') {
        if (Math.abs(y - s.y) <= threshold) return s.id;
      } else if (s.kind === 'trendline') {
        if (distanceToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= threshold) return s.id;
      } else if (s.kind === 'fib') {
        const left = Math.min(s.x1, s.x2);
        const right = Math.max(left + 130, Math.max(s.x1, s.x2));
        if (x >= left - threshold && x <= right + threshold) {
          if (s.lines.some((l) => Math.abs(y - l.y) <= threshold)) return s.id;
        }
        if (distanceToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= threshold) return s.id;
      } else if (s.kind === 'polyline') {
        for (let idx = 1; idx < s.points.length; idx += 1) {
          const p0 = s.points[idx - 1];
          const p1 = s.points[idx];
          if (distanceToSegment(x, y, p0.x, p0.y, p1.x, p1.y) <= threshold) return s.id;
        }
      } else if (s.kind === 'range') {
        const left = Math.min(s.x1, s.x2);
        const right = Math.max(left + 44, Math.max(s.x1, s.x2));
        const topY = Math.min(s.y1, s.y2);
        const bottomY = Math.max(s.y1, s.y2);
        if (
          x >= left - threshold &&
          x <= right + threshold &&
          y >= topY - 24 &&
          y <= bottomY + threshold
        ) {
          return s.id;
        }
      } else if (s.kind === 'position_box') {
        const left = Math.min(s.x1, s.x2);
        const right = Math.max(left + 48, Math.max(s.x1, s.x2));
        const topY = Math.min(s.yEntry, s.ySl, s.yTp);
        const bottomY = Math.max(s.yEntry, s.ySl, s.yTp);
        if (
          x >= left - threshold &&
          x <= right + threshold &&
          y >= topY - 20 &&
          y <= bottomY + threshold
        ) {
          return s.id;
        }
      }
    }
    return null;
  }

  computeShapes(): RenderedShape[] {
    if (!this.attachedParam) return [];
    const { chart, series } = this.attachedParam;
    const timeScale = chart.timeScale();
    const paneWidth = Math.max(80, chart.paneSize().width || 300);
    const out: RenderedShape[] = [];

    const resolveX = (time: number) => timeScale.timeToCoordinate(time as Time);
    const resolveY = (price: number) => series.priceToCoordinate(price);

    const buildRangeMetric = (start: DrawingAnchor, end: DrawingAnchor): string => {
      const diff = end.price - start.price;
      const pct = start.price !== 0 ? (diff / start.price) * 100 : 0;
      const sign = diff >= 0 ? '+' : '';
      return `${sign}${formatPrice(diff)} (${sign}${pct.toFixed(2)}%)`;
    };

    for (const d of this.drawings) {
      const selected = d.id === this.selectedDrawingId;
      if (d.type === 'hline') {
        const y = resolveY(d.price);
        if (y === null) continue;
        out.push({
          kind: 'hline',
          id: d.id,
          y,
          widthHint: paneWidth,
          color: d.color,
          label: d.label ? `${d.label} ${formatPrice(d.price)}` : formatPrice(d.price),
          selected,
        });
      } else if (d.type === 'trendline') {
        const x1 = resolveX(d.start.time);
        const y1 = resolveY(d.start.price);
        const x2 = resolveX(d.end.time);
        const y2 = resolveY(d.end.price);
        if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
        out.push({
          kind: 'trendline',
          id: d.id,
          x1,
          y1,
          x2,
          y2,
          color: d.color,
          selected,
        });
      } else if (d.type === 'fib') {
        const x1 = resolveX(d.start.time);
        const y1 = resolveY(d.start.price);
        const x2 = resolveX(d.end.time);
        const y2 = resolveY(d.end.price);
        if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
        const levels = computeFibLevels(d.start.price, d.end.price, d.levels);
        const lines: RenderedFib['lines'] = [];
        for (const lvl of levels) {
          const y = resolveY(lvl.price);
          if (y === null) continue;
          lines.push({
            y,
            ratio: lvl.ratio,
            label: `${lvl.label} (${formatPrice(lvl.price)})`,
          });
        }
        if (lines.length > 0) {
          out.push({
            kind: 'fib',
            id: d.id,
            x1,
            y1,
            x2,
            y2,
            color: d.color,
            lines,
            selected,
          });
        }
      } else if (d.type === 'polyline') {
        const coords: Array<{ x: number; y: number }> = [];
        for (const pt of d.points) {
          const px = resolveX(pt.time);
          const py = resolveY(pt.price);
          if (px !== null && py !== null) {
            coords.push({ x: px, y: py });
          }
        }
        if (coords.length >= 2) {
          out.push({
            kind: 'polyline',
            id: d.id,
            points: coords,
            color: d.color,
            selected,
          });
        }
      } else if (d.type === 'range') {
        const x1 = resolveX(d.start.time);
        const y1 = resolveY(d.start.price);
        const x2 = resolveX(d.end.time);
        const y2 = resolveY(d.end.price);
        if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
        out.push({
          kind: 'range',
          id: d.id,
          x1,
          y1,
          x2,
          y2,
          color: d.color,
          text: d.text,
          metricLabel: buildRangeMetric(d.start, d.end),
          selected,
        });
      } else if (d.type === 'long_position' || d.type === 'short_position') {
        const x1 = resolveX(d.entry.time);
        const rawX2 = resolveX(d.endTime);
        const yEntry = resolveY(d.entry.price);
        const ySl = resolveY(d.stopLoss);
        const yTp = resolveY(d.takeProfit);
        if (x1 === null || yEntry === null || ySl === null || yTp === null) continue;
        const x2 = rawX2 !== null ? Math.max(x1 + 48, rawX2) : x1 + 120;
        const risk = Math.abs(d.entry.price - d.stopLoss);
        const reward = Math.abs(d.takeProfit - d.entry.price);
        const rr = risk > 0 ? (reward / risk).toFixed(2) : '—';
        out.push({
          kind: 'position_box',
          id: d.id,
          side: d.type === 'long_position' ? 'long' : 'short',
          x1,
          x2,
          yEntry,
          ySl,
          yTp,
          rrLabel: `1:${rr} R:R`,
          selected,
        });
      }
    }

    if (this.draft) {
      if (this.draft.type === 'polyline') {
        const coords: Array<{ x: number; y: number }> = [];
        for (const pt of [...this.draft.points, this.draft.cursor]) {
          const px = resolveX(pt.time);
          const py = resolveY(pt.price);
          if (px !== null && py !== null) {
            coords.push({ x: px, y: py });
          }
        }
        if (coords.length >= 1) {
          out.push({
            kind: 'polyline',
            id: '__draft__',
            points: coords,
            color: '#2962ff',
            dashed: true,
            selected: false,
          });
        }
      } else {
        const x1 = resolveX(this.draft.start.time);
        const y1 = resolveY(this.draft.start.price);
        const x2 = resolveX(this.draft.cursor.time);
        const y2 = resolveY(this.draft.cursor.price);
        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
          if (this.draft.type === 'trendline') {
            out.push({
              kind: 'trendline',
              id: '__draft__',
              x1,
              y1,
              x2,
              y2,
              color: '#38bdf8',
              dashed: true,
              selected: false,
            });
          } else if (this.draft.type === 'range') {
            out.push({
              kind: 'range',
              id: '__draft__',
              x1,
              y1,
              x2,
              y2,
              color: '#089981',
              text: 'Range',
              metricLabel: buildRangeMetric(this.draft.start, this.draft.cursor),
              dashed: true,
              selected: false,
            });
          } else {
            const levels = computeFibLevels(
              this.draft.start.price,
              this.draft.cursor.price,
              DEFAULT_FIB_LEVELS,
            );
            const lines: RenderedFib['lines'] = [];
            for (const lvl of levels) {
              const y = resolveY(lvl.price);
              if (y === null) continue;
              lines.push({
                y,
                ratio: lvl.ratio,
                label: `${lvl.label} (${formatPrice(lvl.price)})`,
              });
            }
            if (lines.length > 0) {
              out.push({
                kind: 'fib',
                id: '__draft__',
                x1,
                y1,
                x2,
                y2,
                color: '#f59e0b',
                dashed: true,
                lines,
                selected: false,
              });
            }
          }
        }
      }
    }

    return out;
  }
}
