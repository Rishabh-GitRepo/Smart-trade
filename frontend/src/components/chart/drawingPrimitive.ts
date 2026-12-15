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

export interface DraftDrawing {
  type: 'trendline' | 'fib';
  start: DrawingAnchor;
  cursor: DrawingAnchor;
}

interface RenderedHLine {
  kind: 'hline';
  y: number;
  color: string;
  label: string;
}

interface RenderedTrendline {
  kind: 'trendline';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed?: boolean;
}

interface RenderedFib {
  kind: 'fib';
  x1: number;
  x2: number;
  color: string;
  dashed?: boolean;
  lines: Array<{
    y: number;
    ratio: number;
    label: string;
  }>;
}

type RenderedShape = RenderedHLine | RenderedTrendline | RenderedFib;

class DrawingsPaneRenderer implements IPrimitivePaneRenderer {
  private readonly shapes: RenderedShape[];

  constructor(shapes: RenderedShape[]) {
    this.shapes = shapes;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    if (this.shapes.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const width = scope.mediaSize.width;
      ctx.save();
      ctx.font = '10px monospace';

      for (const shape of this.shapes) {
        if (shape.kind === 'hline') {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(0, shape.y);
          ctx.lineTo(width, shape.y);
          ctx.stroke();
          ctx.setLineDash([]);

          const textW = ctx.measureText(shape.label).width + 10;
          const badgeX = Math.max(8, width - textW - 8);
          ctx.fillStyle = '#0b0e14';
          ctx.fillRect(badgeX, shape.y - 16, textW, 14);
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(badgeX, shape.y - 16, textW, 14);
          ctx.fillStyle = shape.color;
          ctx.fillText(shape.label, badgeX + 5, shape.y - 6);
        } else if (shape.kind === 'trendline') {
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 2;
          ctx.setLineDash(shape.dashed ? [5, 4] : []);
          ctx.beginPath();
          ctx.moveTo(shape.x1, shape.y1);
          ctx.lineTo(shape.x2, shape.y2);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = shape.color;
          for (const [px, py] of [
            [shape.x1, shape.y1],
            [shape.x2, shape.y2],
          ]) {
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (shape.kind === 'fib') {
          const left = Math.min(shape.x1, shape.x2);
          const right = Math.max(left + 120, Math.max(shape.x1, shape.x2));

          const lvl382 = shape.lines.find((l) => Math.abs(l.ratio - 0.382) < 0.001);
          const lvl618 = shape.lines.find((l) => Math.abs(l.ratio - 0.618) < 0.001);
          if (lvl382 && lvl618) {
            const topY = Math.min(lvl382.y, lvl618.y);
            const bandH = Math.abs(lvl618.y - lvl382.y);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
            ctx.fillRect(left, topY, right - left, bandH);
          }

          for (const lvl of shape.lines) {
            const isMid = Math.abs(lvl.ratio - 0.5) < 0.001 || Math.abs(lvl.ratio - 0.618) < 0.001;
            ctx.strokeStyle = isMid ? '#fbbf24' : shape.color;
            ctx.lineWidth = isMid ? 1.5 : 1;
            ctx.setLineDash(shape.dashed ? [4, 4] : [6, 3]);
            ctx.beginPath();
            ctx.moveTo(left, lvl.y);
            ctx.lineTo(right, lvl.y);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = isMid ? '#fcd34d' : '#cbd5e1';
            ctx.fillText(lvl.label, left + 4, lvl.y - 3);
          }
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
    return new DrawingsPaneRenderer(this.primitive.computeShapes());
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private drawings: ChartDrawing[] = [];
  private draft: DraftDrawing | null = null;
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

  computeShapes(): RenderedShape[] {
    if (!this.attachedParam) return [];
    const { chart, series } = this.attachedParam;
    const timeScale = chart.timeScale();
    const out: RenderedShape[] = [];

    const resolveX = (time: number) => timeScale.timeToCoordinate(time as Time);
    const resolveY = (price: number) => series.priceToCoordinate(price);

    for (const d of this.drawings) {
      if (d.type === 'hline') {
        const y = resolveY(d.price);
        if (y === null) continue;
        out.push({
          kind: 'hline',
          y,
          color: d.color,
          label: d.label ? `${d.label} ${formatPrice(d.price)}` : formatPrice(d.price),
        });
      } else if (d.type === 'trendline') {
        const x1 = resolveX(d.start.time);
        const y1 = resolveY(d.start.price);
        const x2 = resolveX(d.end.time);
        const y2 = resolveY(d.end.price);
        if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
        out.push({
          kind: 'trendline',
          x1,
          y1,
          x2,
          y2,
          color: d.color,
        });
      } else if (d.type === 'fib') {
        const x1 = resolveX(d.start.time);
        const x2 = resolveX(d.end.time);
        if (x1 === null || x2 === null) continue;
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
            x1,
            x2,
            color: d.color,
            lines,
          });
        }
      }
    }

    if (this.draft) {
      const x1 = resolveX(this.draft.start.time);
      const y1 = resolveY(this.draft.start.price);
      const x2 = resolveX(this.draft.cursor.time);
      const y2 = resolveY(this.draft.cursor.price);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        if (this.draft.type === 'trendline') {
          out.push({
            kind: 'trendline',
            x1,
            y1,
            x2,
            y2,
            color: '#38bdf8',
            dashed: true,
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
              x1,
              x2,
              color: '#f59e0b',
              dashed: true,
              lines,
            });
          }
        }
      }
    }

    return out;
  }
}
