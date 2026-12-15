import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { MessageSquarePlus } from 'lucide-react';
import {
  decideSeriesSyncMode,
  getCandleSyncMeta,
  setCandleSyncMeta,
} from '../../utils/marketStream';
import type {
  CandleBar,
  ChartComment,
  FvgZone,
  IndicatorSeries,
  SessionSpan,
  SkippedSignal,
  TradeRecord,
} from '../../types/engine';
import type { PaperPosition } from '../../services/apiClient';
import {
  DEFAULT_FIB_LEVELS,
  createDrawingId,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingToolType,
} from '../../utils/drawings';
import { formatPrice, formatUtcTimestamp } from '../../utils/formatters';
import { DrawingsPrimitive } from './drawingPrimitive';
import { FvgBoxesPrimitive, KillzoneBandsPrimitive } from './ictPrimitives';

interface TradingChartCanvasProps {
  bars: CandleBar[];
  indicators: IndicatorSeries[];
  fvgZones?: FvgZone[];
  sessions?: SessionSpan[];
  showVolume?: boolean;
  drawings?: ChartDrawing[];
  activeTool?: DrawingToolType;
  activePaperPosition?: PaperPosition | null;
  trades: TradeRecord[];
  skippedSignals: SkippedSignal[];
  comments: ChartComment[];
  selectedTradeId: string | null;
  commentMode: boolean;
  showSkipped: boolean;
  onSelectTrade: (tradeId: string) => void;
  onRequestComment: (target: { time: number; price?: number; tradeId?: string }) => void;
  onAddDrawing?: (drawing: ChartDrawing) => void;
  onPendingAnchorChange?: (hasPending: boolean) => void;
}

interface HoveredSnapshot {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export function TradingChartCanvas({
  bars,
  indicators,
  fvgZones = [],
  sessions = [],
  showVolume = true,
  drawings = [],
  activeTool = 'cursor',
  activePaperPosition = null,
  trades,
  skippedSignals,
  comments,
  selectedTradeId,
  commentMode,
  showSkipped,
  onSelectTrade,
  onRequestComment,
  onAddDrawing,
  onPendingAnchorChange,
}: TradingChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorSeriesRef = useRef<Map<string, ISeriesApi<'Line' | 'Histogram'>>>(new Map());
  const connectorSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const fvgPrimitiveRef = useRef<FvgBoxesPrimitive | null>(null);
  const kzPrimitiveRef = useRef<KillzoneBandsPrimitive | null>(null);
  const drawingsPrimitiveRef = useRef<DrawingsPrimitive | null>(null);
  const pendingAnchorRef = useRef<DrawingAnchor | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [hovered, setHovered] = useState<HoveredSnapshot | null>(null);
  const [hasPendingAnchor, setHasPendingAnchor] = useState(false);

  const latestRef = useRef({
    bars,
    trades,
    indicators,
    commentMode,
    activeTool,
    onSelectTrade,
    onRequestComment,
    onAddDrawing,
    onPendingAnchorChange,
  });
  latestRef.current = {
    bars,
    trades,
    indicators,
    commentMode,
    activeTool,
    onSelectTrade,
    onRequestComment,
    onAddDrawing,
    onPendingAnchorChange,
  };

  // Only rebuild the chart canvas if the structural schema (enabled indicators/panes/colors) changes.
  const schemaKey = useMemo(
    () =>
      indicators
        .map((ind) => `${ind.id}:${ind.pane}:${ind.paneId ?? 'default'}:${ind.kind ?? 'line'}:${ind.color}`)
        .join('|'),
    [indicators],
  );

  // 1. Initialize chart instance & series structure.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f131b' },
        textColor: '#9ca3af',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1b2130' },
        horzLines: { color: '#1b2130' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#475569', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#475569', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#1f2937',
      },
      timeScale: {
        borderColor: '#1f2937',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
    });

    const kzPrimitive = new KillzoneBandsPrimitive();
    const fvgPrimitive = new FvgBoxesPrimitive();
    const drawingsPrimitive = new DrawingsPrimitive();
    candleSeries.attachPrimitive(kzPrimitive);
    candleSeries.attachPrimitive(fvgPrimitive);
    candleSeries.attachPrimitive(drawingsPrimitive);

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    // Assign distinct pane indices for sub-pane indicator groups (e.g. rsi, macd, atr).
    const subPaneIndexById = new Map<string, number>();
    let nextPaneIdx = 1;
    for (const ind of latestRef.current.indicators) {
      if (ind.pane === 'sub') {
        const key = ind.paneId ?? 'sub-default';
        if (!subPaneIndexById.has(key)) {
          const pane = chart.addPane();
          pane.setStretchFactor(0.22);
          subPaneIndexById.set(key, nextPaneIdx);
          nextPaneIdx += 1;
        }
      }
    }

    const indMap = new Map<string, ISeriesApi<'Line' | 'Histogram'>>();
    for (const ind of latestRef.current.indicators) {
      const paneIndex =
        ind.pane === 'sub' ? (subPaneIndexById.get(ind.paneId ?? 'sub-default') ?? 1) : 0;

      if (ind.kind === 'histogram') {
        const hist = chart.addSeries(
          HistogramSeries,
          {
            color: ind.color,
            priceLineVisible: false,
            lastValueVisible: false,
          },
          paneIndex,
        );
        indMap.set(ind.id, hist);
      } else {
        const line = chart.addSeries(
          LineSeries,
          {
            color: ind.color,
            lineWidth: 2,
            title: ind.name,
            priceLineVisible: false,
            lastValueVisible: true,
          },
          paneIndex,
        );
        indMap.set(ind.id, line);
      }
    }

    const connectorSeries = chart.addSeries(LineSeries, {
      color: '#38bdf8',
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const markersPlugin = createSeriesMarkers(candleSeries, []);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    indicatorSeriesRef.current = indMap;
    connectorSeriesRef.current = connectorSeries;
    markersPluginRef.current = markersPlugin;
    fvgPrimitiveRef.current = fvgPrimitive;
    kzPrimitiveRef.current = kzPrimitive;
    drawingsPrimitiveRef.current = drawingsPrimitive;

    const resolvePrice = (pointY?: number, fallbackBar?: CandleBar) => {
      if (pointY !== undefined) {
        const converted = candleSeries.coordinateToPrice(pointY);
        if (converted !== null && Number.isFinite(converted)) {
          return Number(converted);
        }
      }
      return fallbackBar?.close ?? null;
    };

    const handleCrosshairMove = (param: { time?: Time; point?: { x: number; y: number } }) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const ts = Number(param.time);
      const found = latestRef.current.bars.find((b) => b.time === ts);
      if (found) {
        setHovered(found);
      }

      const pending = pendingAnchorRef.current;
      const tool = latestRef.current.activeTool;
      if (pending && (tool === 'trendline' || tool === 'fib')) {
        const cursorPrice = resolvePrice(param.point?.y, found);
        if (cursorPrice !== null) {
          drawingsPrimitive.setDraft({
            type: tool,
            start: pending,
            cursor: { time: ts, price: cursorPrice },
          });
        }
      }
    };

    const handleClick = (param: {
      time?: Time;
      point?: { x: number; y: number };
      sourceEvent?: { shiftKey?: boolean };
    }) => {
      if (!param.time) return;
      const ts = Number(param.time);
      const {
        bars: curBars,
        trades: curTrades,
        commentMode: isCommentMode,
        activeTool: curTool,
        onSelectTrade: selectTrade,
        onRequestComment: askComment,
        onAddDrawing: addDrawing,
        onPendingAnchorChange: notifyPending,
      } = latestRef.current;

      const bar = curBars.find((b) => b.time === ts);
      const matchingTrade = curTrades.find(
        (t) => t.entryTime === ts || t.exitTime === ts,
      );

      if (isCommentMode || param.sourceEvent?.shiftKey) {
        askComment({
          time: ts,
          price: bar?.close,
          tradeId: matchingTrade?.id,
        });
        return;
      }

      if (curTool !== 'cursor' && addDrawing) {
        const clickedPrice = resolvePrice(param.point?.y, bar);
        if (clickedPrice === null) return;

        if (curTool === 'hline') {
          addDrawing({
            id: createDrawingId('hline'),
            type: 'hline',
            price: clickedPrice,
            color: '#38bdf8',
          });
          return;
        }

        const pending = pendingAnchorRef.current;
        if (!pending) {
          const anchor = { time: ts, price: clickedPrice };
          pendingAnchorRef.current = anchor;
          setHasPendingAnchor(true);
          notifyPending?.(true);
          drawingsPrimitive.setDraft({
            type: curTool,
            start: anchor,
            cursor: anchor,
          });
          return;
        }

        if (curTool === 'trendline') {
          addDrawing({
            id: createDrawingId('trend'),
            type: 'trendline',
            start: pending,
            end: { time: ts, price: clickedPrice },
            color: '#f59e0b',
          });
        } else {
          addDrawing({
            id: createDrawingId('fib'),
            type: 'fib',
            start: pending,
            end: { time: ts, price: clickedPrice },
            color: '#94a3b8',
            levels: DEFAULT_FIB_LEVELS,
          });
        }
        pendingAnchorRef.current = null;
        setHasPendingAnchor(false);
        notifyPending?.(false);
        drawingsPrimitive.setDraft(null);
        return;
      }

      if (matchingTrade) {
        selectTrade(matchingTrade.id);
        return;
      }

      const enclosingTrade = curTrades.find(
        (t) => ts >= t.entryTime && ts <= t.exitTime,
      );
      if (enclosingTrade) {
        selectTrade(enclosingTrade.id);
      }
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.subscribeClick(handleClick);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.unsubscribeClick(handleClick);
      candleSeries.detachPrimitive(fvgPrimitive);
      candleSeries.detachPrimitive(kzPrimitive);
      candleSeries.detachPrimitive(drawingsPrimitive);
      setCandleSyncMeta(candleSeries, undefined);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      indicatorSeriesRef.current.clear();
      connectorSeriesRef.current = null;
      markersPluginRef.current = null;
      fvgPrimitiveRef.current = null;
      kzPrimitiveRef.current = null;
      drawingsPrimitiveRef.current = null;
      priceLinesRef.current = [];
    };
  }, [schemaKey]);

  // Keep drawing primitive synced with saved drawings and clear stale drafts on tool change.
  useEffect(() => {
    drawingsPrimitiveRef.current?.setDrawings(drawings);
  }, [drawings, schemaKey]);

  useEffect(() => {
    if (activeTool === 'cursor' || activeTool === 'hline') {
      pendingAnchorRef.current = null;
      setHasPendingAnchor(false);
      onPendingAnchorChange?.(false);
      drawingsPrimitiveRef.current?.setDraft(null);
    }
  }, [activeTool, onPendingAnchorChange]);

  // 2. Push replay-sliced OHLCV, indicators, ICT overlays, trade markers, and comment pins.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const markersPlugin = markersPluginRef.current;
    if (!candleSeries || !volumeSeries || !markersPlugin) return;

    const sync = decideSeriesSyncMode(
      getCandleSyncMeta(candleSeries),
      bars,
      showVolume,
    );

    if (sync.mode === 'clear') {
      candleSeries.setData([]);
      volumeSeries.setData([]);
      for (const ind of indicators) {
        indicatorSeriesRef.current.get(ind.id)?.setData([]);
      }
      fvgPrimitiveRef.current?.setZones([]);
      kzPrimitiveRef.current?.setSpans([]);
      markersPlugin.setMarkers([]);
      setCandleSyncMeta(candleSeries, undefined);
      return;
    }

    const maxTime = bars[bars.length - 1].time;

    if (sync.mode === 'incremental') {
      const tail = bars[bars.length - 1];
      candleSeries.update({
        time: tail.time as Time,
        open: tail.open,
        high: tail.high,
        low: tail.low,
        close: tail.close,
      });
      if (showVolume) {
        volumeSeries.update({
          time: tail.time as Time,
          value: tail.volume ?? 0,
          color: tail.close >= tail.open ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.28)',
        });
      }
    } else {
      candleSeries.setData(
        bars.map((b) => ({
          time: b.time as Time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        })),
      );

      volumeSeries.setData(
        showVolume
          ? bars.map((b) => ({
              time: b.time as Time,
              value: b.volume ?? 0,
              color: b.close >= b.open ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.28)',
            }))
          : [],
      );
    }

    setCandleSyncMeta(candleSeries, sync.nextMeta);

    for (const ind of indicators) {
      const series = indicatorSeriesRef.current.get(ind.id);
      if (!series) continue;
      const validPoints = ind.points.filter((p) => p.time <= maxTime);
      const tailPoint = validPoints[validPoints.length - 1];
      if (sync.mode === 'incremental' && validPoints.length > 1 && tailPoint && tailPoint.time === maxTime) {
        series.update({
          time: tailPoint.time as Time,
          value: tailPoint.value,
          ...(tailPoint.color ? { color: tailPoint.color } : {}),
        });
      } else {
        series.setData(
          validPoints.map((p) => ({
            time: p.time as Time,
            value: p.value,
            ...(p.color ? { color: p.color } : {}),
          })),
        );
      }
    }

    fvgPrimitiveRef.current?.setZones(fvgZones);
    kzPrimitiveRef.current?.setSpans(sessions);

    const markers: SeriesMarker<Time>[] = [];

    for (const trade of trades) {
      if (trade.entryTime <= maxTime) {
        const isLong = trade.side === 'long';
        markers.push({
          time: trade.entryTime as Time,
          position: isLong ? 'belowBar' : 'aboveBar',
          color: isLong ? '#22c55e' : '#f97316',
          shape: isLong ? 'arrowUp' : 'arrowDown',
          text: `${isLong ? 'BUY' : 'SHORT'} ${trade.id}`,
        });
      }
      if (trade.exitTime <= maxTime) {
        const win = trade.pnl >= 0;
        markers.push({
          time: trade.exitTime as Time,
          position: trade.side === 'long' ? 'aboveBar' : 'belowBar',
          color: win ? '#38bdf8' : '#ef4444',
          shape: trade.side === 'long' ? 'arrowDown' : 'arrowUp',
          text: `EXIT ${trade.pnl >= 0 ? '+' : ''}${trade.pnlPct.toFixed(1)}%`,
        });
      }
    }

    if (showSkipped) {
      for (const skip of skippedSignals) {
        if (skip.time <= maxTime) {
          markers.push({
            time: skip.time as Time,
            position: 'aboveBar',
            color: '#64748b',
            shape: 'square',
            text: 'SKIP',
          });
        }
      }
    }

    for (const cmt of comments) {
      if (cmt.time <= maxTime) {
        markers.push({
          time: cmt.time as Time,
          position: 'aboveBar',
          color: cmt.resolved ? '#10b981' : '#facc15',
          shape: 'circle',
          text: cmt.resolved ? '✓ Note' : '💬 Why?',
        });
      }
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    markersPlugin.setMarkers(markers);
  }, [bars, indicators, fvgZones, sessions, showVolume, trades, skippedSignals, comments, showSkipped]);

  // 3. Draw Buy -> Sell connector line and SL/TP price lines for selected replay trade or live paper position.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const connectorSeries = connectorSeriesRef.current;
    if (!candleSeries || !connectorSeries) return;

    for (const line of priceLinesRef.current) {
      candleSeries.removePriceLine(line);
    }
    priceLinesRef.current = [];

    const addPriceLine = (price: number, color: string, title: string, style: LineStyle) => {
      priceLinesRef.current.push(
        candleSeries.createPriceLine({
          price,
          color,
          lineWidth: 1,
          lineStyle: style,
          axisLabelVisible: true,
          title,
        }),
      );
    };

    if (activePaperPosition) {
      connectorSeries.setData([]);
      addPriceLine(
        activePaperPosition.avgEntryPrice,
        activePaperPosition.side === 'LONG' ? '#22c55e' : '#f97316',
        `${activePaperPosition.side} ${activePaperPosition.qty}`,
        LineStyle.Dotted,
      );
      if (activePaperPosition.sl !== null) {
        addPriceLine(activePaperPosition.sl, '#ef4444', 'Paper SL', LineStyle.Dashed);
      }
      if (activePaperPosition.tp !== null) {
        addPriceLine(activePaperPosition.tp, '#22c55e', 'Paper TP', LineStyle.Dashed);
      }
      return;
    }

    const maxTime = bars.length > 0 ? bars[bars.length - 1].time : 0;
    const selected = trades.find((t) => t.id === selectedTradeId);

    if (!selected || selected.entryTime > maxTime) {
      connectorSeries.setData([]);
      return;
    }

    const win = selected.pnl >= 0;
    connectorSeries.applyOptions({
      color: win ? '#22c55e' : '#ef4444',
    });

    if (selected.exitTime <= maxTime && selected.entryTime !== selected.exitTime) {
      connectorSeries.setData([
        { time: selected.entryTime as Time, value: selected.entryPrice },
        { time: selected.exitTime as Time, value: selected.exitPrice },
      ]);
    } else {
      connectorSeries.setData([]);
    }

    addPriceLine(selected.entryPrice, '#38bdf8', `${selected.id} Entry`, LineStyle.Dotted);
    if (selected.stopLoss !== undefined) {
      addPriceLine(selected.stopLoss, '#ef4444', 'SL', LineStyle.Dashed);
    }
    if (selected.takeProfit !== undefined) {
      addPriceLine(selected.takeProfit, '#22c55e', 'TP', LineStyle.Dashed);
    }
  }, [selectedTradeId, trades, bars, activePaperPosition]);

  const activeBar = hovered ?? bars[bars.length - 1];

  return (
    <div className="relative flex-1 min-h-[320px] bg-[#0f131b] select-none">
      {activeBar && (
        <div className="pointer-events-none absolute top-2 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-[#0b0e14]/85 px-2.5 py-1 text-xs border border-[#1e2536]">
          <span className="text-slate-400 font-mono">
            {formatUtcTimestamp(activeBar.time)}
          </span>
          <span>
            O <strong className="text-slate-200 font-mono">{formatPrice(activeBar.open)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-400 font-mono">{formatPrice(activeBar.high)}</strong>
          </span>
          <span>
            L <strong className="text-rose-400 font-mono">{formatPrice(activeBar.low)}</strong>
          </span>
          <span>
            C <strong className="text-slate-100 font-mono">{formatPrice(activeBar.close)}</strong>
          </span>
          {activeBar.volume !== undefined && (
            <span className="text-slate-400">
              V <strong className="text-slate-200 font-mono">{activeBar.volume}</strong>
            </span>
          )}
        </div>
      )}

      <div className="absolute top-2 right-16 z-10 flex items-center gap-2">
        {commentMode ? (
          <span className="flex items-center gap-1.5 rounded bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 text-xs font-medium text-amber-300">
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Click any candle to pin a comment / question
          </span>
        ) : activeTool !== 'cursor' ? (
          <span className="flex items-center gap-1.5 rounded bg-sky-500/20 border border-sky-400/50 px-2.5 py-1 text-xs font-medium text-sky-200">
            {activeTool === 'hline'
              ? 'Click chart to place Horizontal Level (Esc to cancel)'
              : hasPendingAnchor
                ? 'Click 2nd point to complete drawing (Esc to cancel)'
                : `Click 1st anchor for ${activeTool === 'fib' ? 'Fib Retracement' : 'Trend Line'}`}
          </span>
        ) : (
          <span className="hidden md:inline-block rounded bg-[#0b0e14]/80 border border-[#1e2536] px-2 py-1 text-[11px] text-slate-400">
            Click trade arrow for reason · Shift+Click any candle to comment
          </span>
        )}
      </div>

      <div
        ref={containerRef}
        className={`w-full h-full ${commentMode || activeTool !== 'cursor' ? 'cursor-crosshair' : ''}`}
      />
    </div>
  );
}
