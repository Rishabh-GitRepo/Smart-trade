import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import type { PaperPosition } from '../../services/apiClient';
import type { CandleBar, TradeRecord } from '../../types/engine';

export interface OrderPreviewZone {
  side: 'long' | 'short';
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  qty: number;
  expectedProfitUsd?: number;
  expectedLossUsd?: number;
  rrRatio?: number;
  capitalPct?: number;
}

export interface PositionZoneItem {
  id: string;
  kind: 'trade' | 'paper' | 'preview';
  side: 'long' | 'short';
  entryTime: number;
  /** Realized exitTime, or current bar time for active/preview zones. */
  endTime: number;
  /** Extra bars to project visually past endTime (used for preview/active positions). */
  projectBars: number;
  entryPrice: number;
  exitPrice?: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  qty?: number;
  pnl?: number;
  pnlPct?: number;
  expectedProfitUsd?: number;
  expectedLossUsd?: number;
  rrRatio?: number;
  title: string;
  entryReason?: string;
  exitReason?: string;
  isOpen?: boolean;
}

export interface RenderedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderedPositionZone {
  zone: PositionZoneItem;
  x1: number;
  x2: number;
  yEntry: number;
  yExit: number | null;
  profitRect: RenderedRect | null;
  stopRect: RenderedRect | null;
  boundTop: number;
  boundBottom: number;
  highlighted: boolean;
}

function defaultLevels(side: 'long' | 'short', entry: number): { sl: number; tp: number } {
  if (side === 'long') {
    return { sl: entry * 0.992, tp: entry * 1.016 };
  }
  return { sl: entry * 1.008, tp: entry * 0.984 };
}

export function computeRiskReward(
  side: 'long' | 'short',
  entry: number,
  sl?: number | null,
  tp?: number | null,
): number | undefined {
  if (!sl || !tp || entry <= 0) return undefined;
  const risk = side === 'long' ? entry - sl : sl - entry;
  const reward = side === 'long' ? tp - entry : entry - tp;
  if (risk <= 0 || reward <= 0) return undefined;
  return Number((reward / risk).toFixed(2));
}

export function buildPositionZones(params: {
  bars: CandleBar[];
  trades: TradeRecord[];
  activePaperPosition?: PaperPosition | null;
  orderPreview?: OrderPreviewZone | null;
}): PositionZoneItem[] {
  const { bars, trades, activePaperPosition, orderPreview } = params;
  if (bars.length === 0) return [];

  const maxTime = bars[bars.length - 1].time;
  const items: PositionZoneItem[] = [];

  for (const t of trades) {
    if (t.entryTime > maxTime) continue;
    const isClosed = t.exitTime <= maxTime;
    const fallback = defaultLevels(t.side, t.entryPrice);
    const sl = t.stopLoss ?? fallback.sl;
    const tp = t.takeProfit ?? fallback.tp;
    items.push({
      id: t.id,
      kind: 'trade',
      side: t.side,
      entryTime: t.entryTime,
      endTime: isClosed ? t.exitTime : maxTime,
      projectBars: isClosed ? 0 : 4,
      entryPrice: t.entryPrice,
      exitPrice: isClosed ? t.exitPrice : undefined,
      stopLoss: sl,
      takeProfit: tp,
      qty: t.qty,
      pnl: isClosed ? t.pnl : undefined,
      pnlPct: isClosed ? t.pnlPct : undefined,
      rrRatio: computeRiskReward(t.side, t.entryPrice, sl, tp),
      title: `${t.id} · ${t.side === 'long' ? 'BUY / LONG' : 'SELL / SHORT'}`,
      entryReason: t.entryReason,
      exitReason: isClosed ? t.exitReason : 'Position currently open in replay',
      isOpen: !isClosed,
    });
  }

  if (activePaperPosition && activePaperPosition.qty > 0) {
    const side = activePaperPosition.side === 'LONG' ? 'long' : 'short';
    const anchorIdx = Math.max(0, bars.length - 18);
    const fallback = defaultLevels(side, activePaperPosition.avgEntryPrice);
    const sl = activePaperPosition.sl ?? fallback.sl;
    const tp = activePaperPosition.tp ?? fallback.tp;
    items.push({
      id: `paper-${activePaperPosition.symbol}`,
      kind: 'paper',
      side,
      entryTime: bars[anchorIdx].time,
      endTime: maxTime,
      projectBars: 6,
      entryPrice: activePaperPosition.avgEntryPrice,
      exitPrice: bars[bars.length - 1].close,
      stopLoss: sl,
      takeProfit: tp,
      qty: activePaperPosition.qty,
      pnl: activePaperPosition.unrealizedPnl,
      rrRatio: computeRiskReward(side, activePaperPosition.avgEntryPrice, sl, tp),
      title: `LIVE ${activePaperPosition.side} · ${activePaperPosition.qty}`,
      isOpen: true,
    });
  }

  if (orderPreview && orderPreview.entryPrice > 0) {
    const anchorIdx = Math.max(0, bars.length - 14);
    const fallback = defaultLevels(orderPreview.side, orderPreview.entryPrice);
    const sl = orderPreview.stopLoss ?? fallback.sl;
    const tp = orderPreview.takeProfit ?? fallback.tp;
    items.push({
      id: 'order-preview',
      kind: 'preview',
      side: orderPreview.side,
      entryTime: bars[anchorIdx].time,
      endTime: maxTime,
      projectBars: 10,
      entryPrice: orderPreview.entryPrice,
      stopLoss: sl,
      takeProfit: tp,
      qty: orderPreview.qty,
      expectedProfitUsd: orderPreview.expectedProfitUsd,
      expectedLossUsd: orderPreview.expectedLossUsd,
      rrRatio:
        orderPreview.rrRatio ??
        computeRiskReward(orderPreview.side, orderPreview.entryPrice, sl, tp),
      title: `ORDER PREVIEW · ${orderPreview.side === 'long' ? 'BUY / LONG' : 'SELL / SHORT'}`,
      isOpen: true,
    });
  }

  return items;
}

class PositionZonesRenderer implements IPrimitivePaneRenderer {
  private readonly zones: RenderedPositionZone[];

  constructor(zones: RenderedPositionZone[]) {
    this.zones = zones;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    if (this.zones.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      ctx.save();

      for (const rz of this.zones) {
        const { profitRect, stopRect, highlighted, x1, x2, yEntry, yExit, zone } = rz;
        const isPreview = zone.kind === 'preview';
        const profitFill = highlighted
          ? 'rgba(8, 153, 129, 0.28)'
          : isPreview
            ? 'rgba(8, 153, 129, 0.20)'
            : 'rgba(8, 153, 129, 0.16)';
        const stopFill = highlighted
          ? 'rgba(242, 54, 69, 0.28)'
          : isPreview
            ? 'rgba(242, 54, 69, 0.20)'
            : 'rgba(242, 54, 69, 0.16)';

        if (profitRect && profitRect.h > 0) {
          ctx.fillStyle = profitFill;
          ctx.fillRect(profitRect.x, profitRect.y, profitRect.w, profitRect.h);
          ctx.strokeStyle = highlighted ? '#089981' : 'rgba(8, 153, 129, 0.65)';
          ctx.lineWidth = highlighted ? 1.4 : 1;
          if (isPreview) ctx.setLineDash([4, 3]);
          else ctx.setLineDash([]);
          ctx.strokeRect(profitRect.x, profitRect.y, profitRect.w, profitRect.h);
        }

        if (stopRect && stopRect.h > 0) {
          ctx.fillStyle = stopFill;
          ctx.fillRect(stopRect.x, stopRect.y, stopRect.w, stopRect.h);
          ctx.strokeStyle = highlighted ? '#f23645' : 'rgba(242, 54, 69, 0.65)';
          ctx.lineWidth = highlighted ? 1.4 : 1;
          if (isPreview) ctx.setLineDash([4, 3]);
          else ctx.setLineDash([]);
          ctx.strokeRect(stopRect.x, stopRect.y, stopRect.w, stopRect.h);
        }

        // Entry anchor baseline
        ctx.setLineDash(isPreview ? [5, 3] : []);
        ctx.strokeStyle = highlighted ? '#9598a1' : 'rgba(149, 152, 161, 0.75)';
        ctx.lineWidth = highlighted ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x1, yEntry);
        ctx.lineTo(x2, yEntry);
        ctx.stroke();

        // Diagonal entry -> exit trajectory for realized trades
        if (yExit !== null && zone.kind === 'trade') {
          const isWin = (zone.pnl ?? 0) >= 0;
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = isWin ? '#089981' : '#f23645';
          ctx.lineWidth = highlighted ? 2 : 1.3;
          ctx.beginPath();
          ctx.moveTo(x1, yEntry);
          ctx.lineTo(x2, yExit);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.fillStyle = zone.side === 'long' ? '#089981' : '#f97316';
          ctx.beginPath();
          ctx.arc(x1, yEntry, highlighted ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isWin ? '#089981' : '#f23645';
          ctx.beginPath();
          ctx.arc(x2, yExit, highlighted ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    });
  }
}

class PositionZonesPaneView implements IPrimitivePaneView {
  private readonly primitive: PositionZonesPrimitive;

  constructor(primitive: PositionZonesPrimitive) {
    this.primitive = primitive;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return new PositionZonesRenderer(this.primitive.computeRendered());
  }
}

export class PositionZonesPrimitive implements ISeriesPrimitive<Time> {
  private zones: PositionZoneItem[] = [];
  private activeZoneId: string | null = null;
  private hoveredZoneId: string | null = null;
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private readonly view = new PositionZonesPaneView(this);

  setZones(zones: PositionZoneItem[]): void {
    this.zones = zones;
    this.attachedParam?.requestUpdate();
  }

  setHighlightedIds(activeZoneId: string | null, hoveredZoneId: string | null): void {
    if (this.activeZoneId === activeZoneId && this.hoveredZoneId === hoveredZoneId) return;
    this.activeZoneId = activeZoneId;
    this.hoveredZoneId = hoveredZoneId;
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

  hitTestPoint(x: number, y: number): PositionZoneItem | null {
    const rendered = this.computeRendered();
    // Reverse so topmost / most recent zone wins if two overlap
    for (let i = rendered.length - 1; i >= 0; i -= 1) {
      const rz = rendered[i];
      if (x >= rz.x1 - 4 && x <= rz.x2 + 4 && y >= rz.boundTop - 4 && y <= rz.boundBottom + 4) {
        return rz.zone;
      }
    }
    return null;
  }

  computeRendered(): RenderedPositionZone[] {
    if (!this.attachedParam || this.zones.length === 0) return [];
    const { chart, series } = this.attachedParam;
    const timeScale = chart.timeScale();
    const barSpacing = Number(timeScale.options().barSpacing ?? 9);
    const out: RenderedPositionZone[] = [];

    for (const z of this.zones) {
      const rawX1 = timeScale.timeToCoordinate(z.entryTime as Time);
      const rawX2 = timeScale.timeToCoordinate(z.endTime as Time);
      const yEntry = series.priceToCoordinate(z.entryPrice);
      if (rawX1 === null || rawX2 === null || yEntry === null) continue;

      const x1 = Math.min(rawX1, rawX2);
      const baseX2 = Math.max(rawX1, rawX2);
      const x2 = Math.max(x1 + 14, baseX2 + z.projectBars * Math.max(4, barSpacing));
      const w = Math.max(14, x2 - x1);

      const yExit =
        z.exitPrice !== undefined ? series.priceToCoordinate(z.exitPrice) : null;
      const yTp =
        z.takeProfit !== undefined && z.takeProfit !== null
          ? series.priceToCoordinate(z.takeProfit)
          : null;
      const ySl =
        z.stopLoss !== undefined && z.stopLoss !== null
          ? series.priceToCoordinate(z.stopLoss)
          : null;

      const profitRect: RenderedRect | null =
        yTp !== null
          ? {
              x: x1,
              y: Math.min(yEntry, yTp),
              w,
              h: Math.max(2, Math.abs(yTp - yEntry)),
            }
          : null;

      const stopRect: RenderedRect | null =
        ySl !== null
          ? {
              x: x1,
              y: Math.min(yEntry, ySl),
              w,
              h: Math.max(2, Math.abs(ySl - yEntry)),
            }
          : null;

      const ys = [yEntry];
      if (yTp !== null) ys.push(yTp);
      if (ySl !== null) ys.push(ySl);
      if (yExit !== null) ys.push(yExit);

      out.push({
        zone: z,
        x1,
        x2,
        yEntry,
        yExit,
        profitRect,
        stopRect,
        boundTop: Math.min(...ys),
        boundBottom: Math.max(...ys),
        highlighted: this.activeZoneId === z.id || this.hoveredZoneId === z.id,
      });
    }

    return out;
  }
}
