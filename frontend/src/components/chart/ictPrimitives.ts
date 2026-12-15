import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import type { FvgZone, SessionSpan } from '../../types/engine';

interface RenderedBox {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  fill: string;
  stroke: string;
  label: string;
}

class FvgPaneRenderer implements IPrimitivePaneRenderer {
  private readonly boxes: RenderedBox[];

  constructor(boxes: RenderedBox[]) {
    this.boxes = boxes;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    if (this.boxes.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      ctx.save();
      ctx.font = '10px monospace';
      for (const box of this.boxes) {
        const w = Math.max(4, box.x2 - box.x1);
        const h = Math.max(2, box.y2 - box.y1);
        ctx.fillStyle = box.fill;
        ctx.fillRect(box.x1, box.y1, w, h);
        ctx.strokeStyle = box.stroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(box.x1, box.y1, w, h);
        if (h >= 12) {
          ctx.fillStyle = box.stroke;
          ctx.fillText(box.label, box.x1 + 4, box.y1 + 10);
        }
      }
      ctx.restore();
    });
  }
}

class FvgPaneView implements IPrimitivePaneView {
  private readonly primitive: FvgBoxesPrimitive;

  constructor(primitive: FvgBoxesPrimitive) {
    this.primitive = primitive;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return new FvgPaneRenderer(this.primitive.computeBoxes());
  }
}

export class FvgBoxesPrimitive implements ISeriesPrimitive<Time> {
  private zones: FvgZone[] = [];
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private readonly view = new FvgPaneView(this);

  setZones(zones: FvgZone[]): void {
    this.zones = zones;
    this.attachedParam?.requestUpdate();
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedParam = param;
  }

  detached(): void {
    this.attachedParam = null;
  }

  updateAllViews(): void {
    // Recomputed lazily on render.
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  computeBoxes(): RenderedBox[] {
    if (!this.attachedParam || this.zones.length === 0) return [];
    const { chart, series } = this.attachedParam;
    const timeScale = chart.timeScale();
    const boxes: RenderedBox[] = [];

    for (const z of this.zones) {
      const x1 = timeScale.timeToCoordinate(z.startTime as Time);
      const x2 = timeScale.timeToCoordinate(z.endTime as Time);
      const yTop = series.priceToCoordinate(z.top);
      const yBottom = series.priceToCoordinate(z.bottom);
      if (x1 === null || x2 === null || yTop === null || yBottom === null) continue;

      const isBull = z.direction === 'bullish';
      boxes.push({
        x1: Math.min(x1, x2),
        x2: Math.max(x1, x2) + 8,
        y1: Math.min(yTop, yBottom),
        y2: Math.max(yTop, yBottom),
        fill: isBull
          ? z.mitigated
            ? 'rgba(34, 197, 94, 0.06)'
            : 'rgba(34, 197, 94, 0.16)'
          : z.mitigated
            ? 'rgba(239, 68, 68, 0.06)'
            : 'rgba(239, 68, 68, 0.16)',
        stroke: isBull ? 'rgba(34, 197, 94, 0.55)' : 'rgba(239, 68, 68, 0.55)',
        label: isBull ? 'FVG+' : 'FVG-',
      });
    }
    return boxes;
  }
}

interface RenderedBand {
  x1: number;
  x2: number;
  color: string;
  label: string;
}

class KillzonePaneRenderer implements IPrimitivePaneRenderer {
  private readonly bands: RenderedBand[];

  constructor(bands: RenderedBand[]) {
    this.bands = bands;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    if (this.bands.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const height = scope.mediaSize.height;
      ctx.save();
      ctx.font = '10px sans-serif';
      for (const band of this.bands) {
        const w = Math.max(6, band.x2 - band.x1);
        ctx.fillStyle = band.color;
        ctx.fillRect(band.x1, 0, w, height);
        if (w >= 28) {
          ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
          ctx.fillText(band.label, band.x1 + 4, height - 10);
        }
      }
      ctx.restore();
    });
  }
}

class KillzonePaneView implements IPrimitivePaneView {
  private readonly primitive: KillzoneBandsPrimitive;

  constructor(primitive: KillzoneBandsPrimitive) {
    this.primitive = primitive;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return new KillzonePaneRenderer(this.primitive.computeBands());
  }
}

export class KillzoneBandsPrimitive implements ISeriesPrimitive<Time> {
  private spans: SessionSpan[] = [];
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private readonly view = new KillzonePaneView(this);

  setSpans(spans: SessionSpan[]): void {
    this.spans = spans;
    this.attachedParam?.requestUpdate();
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedParam = param;
  }

  detached(): void {
    this.attachedParam = null;
  }

  updateAllViews(): void {}

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  computeBands(): RenderedBand[] {
    if (!this.attachedParam || this.spans.length === 0) return [];
    const timeScale = this.attachedParam.chart.timeScale();
    const bands: RenderedBand[] = [];
    for (const s of this.spans) {
      const x1 = timeScale.timeToCoordinate(s.startTime as Time);
      const x2 = timeScale.timeToCoordinate(s.endTime as Time);
      if (x1 === null || x2 === null) continue;
      bands.push({
        x1: Math.min(x1, x2) - 3,
        x2: Math.max(x1, x2) + 3,
        color: s.color,
        label: s.name.replace('_', ' '),
      });
    }
    return bands;
  }
}
