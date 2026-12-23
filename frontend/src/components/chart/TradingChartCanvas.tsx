import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  computeBaselinePrice,
  computeMaxVolume,
  formatSingleBarPoint,
  mapBarsToSeriesData,
  toHeikinAshiBars,
  type ChartSeriesStyle,
  type ChartTheme,
} from '../../utils/chartSeries';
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
  updateDrawingHandle,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingToolType,
} from '../../utils/drawings';
import {
  formatCurrency,
  formatIstChartTooltip,
  formatIstTickMark,
  formatIstTimestamp,
  formatPct,
  formatPrice,
} from '../../utils/formatters';
import { DrawingsPrimitive } from './drawingPrimitive';
import { FvgBoxesPrimitive, KillzoneBandsPrimitive } from './ictPrimitives';
import {
  buildPositionZones,
  PositionZonesPrimitive,
  type OrderPreviewZone,
  type PositionZoneItem,
} from './positionZonePrimitive';

interface TradingChartCanvasProps {
  bars: CandleBar[];
  indicators: IndicatorSeries[];
  fvgZones?: FvgZone[];
  sessions?: SessionSpan[];
  showVolume?: boolean;
  chartStyle?: ChartSeriesStyle;
  chartTheme?: ChartTheme;
  symbolLabel?: string;
  timeframeLabel?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  drawings?: ChartDrawing[];
  activeTool?: DrawingToolType;
  selectedDrawingId?: string | null;
  panZoomEnabled?: boolean;
  activePaperPosition?: PaperPosition | null;
  orderPreview?: OrderPreviewZone | null;
  trades: TradeRecord[];
  skippedSignals: SkippedSignal[];
  comments: ChartComment[];
  selectedTradeId: string | null;
  commentMode: boolean;
  showSkipped: boolean;
  onSelectTrade: (tradeId: string) => void;
  onRequestComment: (target: { time: number; price?: number; tradeId?: string }) => void;
  onSelectDrawing?: (drawingId: string | null) => void;
  onAddDrawing?: (drawing: ChartDrawing) => void;
  onUpdateDrawing?: (drawing: ChartDrawing) => void;
  onDeleteDrawing?: (drawingId: string) => void;
  onPendingAnchorChange?: (hasPending: boolean) => void;
  onLoadMoreHistory?: () => void;
}

type MainPriceSeries = ISeriesApi<
  'Candlestick' | 'Bar' | 'Line' | 'Area' | 'Baseline' | 'Histogram'
>;

function createMainPriceSeries(chart: IChartApi, style: ChartSeriesStyle): MainPriceSeries {
  switch (style) {
    case 'bars':
      return chart.addSeries(BarSeries, {
        upColor: '#089981',
        downColor: '#f23645',
        openVisible: true,
        thinBars: false,
      });
    case 'hollow_candles':
      return chart.addSeries(CandlestickSeries, {
        upColor: 'transparent',
        downColor: '#f23645',
        borderUpColor: '#089981',
        borderDownColor: '#f23645',
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
      });
    case 'high_low':
      return chart.addSeries(CandlestickSeries, {
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
        wickVisible: false,
      });
    case 'line':
      return chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.Simple,
        pointMarkersVisible: false,
      });
    case 'line_markers':
      return chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.Simple,
        pointMarkersVisible: true,
        pointMarkersRadius: 3,
      });
    case 'step_line':
      return chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.WithSteps,
        pointMarkersVisible: false,
      });
    case 'area':
      return chart.addSeries(AreaSeries, {
        lineColor: '#2962ff',
        topColor: 'rgba(41, 98, 255, 0.34)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
      });
    case 'hlc_area':
      return chart.addSeries(AreaSeries, {
        lineColor: '#089981',
        topColor: 'rgba(8, 153, 129, 0.28)',
        bottomColor: 'rgba(8, 153, 129, 0.03)',
        lineWidth: 2,
      });
    case 'baseline':
      return chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: 0 },
        topLineColor: '#089981',
        topFillColor1: 'rgba(8, 153, 129, 0.30)',
        topFillColor2: 'rgba(8, 153, 129, 0.03)',
        bottomLineColor: '#f23645',
        bottomFillColor1: 'rgba(242, 54, 69, 0.03)',
        bottomFillColor2: 'rgba(242, 54, 69, 0.30)',
        lineWidth: 2,
      });
    case 'columns':
      return chart.addSeries(HistogramSeries, {
        color: '#089981',
        priceLineVisible: true,
        lastValueVisible: true,
      });
    case 'volume_candles':
    case 'heikin_ashi':
    case 'candles':
    default:
      return chart.addSeries(CandlestickSeries, {
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
      });
  }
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
  chartStyle = 'candles',
  chartTheme = 'dark',
  symbolLabel,
  timeframeLabel,
  isLoading = false,
  errorMessage = null,
  onRetry,
  isFullscreen = false,
  onToggleFullscreen,
  drawings = [],
  activeTool = 'cursor',
  selectedDrawingId = null,
  panZoomEnabled = true,
  activePaperPosition = null,
  orderPreview = null,
  trades,
  skippedSignals,
  comments,
  selectedTradeId,
  commentMode,
  showSkipped,
  onSelectTrade,
  onRequestComment,
  onSelectDrawing,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onPendingAnchorChange,
  onLoadMoreHistory,
}: TradingChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<MainPriceSeries | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorSeriesRef = useRef<Map<string, ISeriesApi<'Line' | 'Histogram'>>>(new Map());
  const connectorSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const fvgPrimitiveRef = useRef<FvgBoxesPrimitive | null>(null);
  const kzPrimitiveRef = useRef<KillzoneBandsPrimitive | null>(null);
  const drawingsPrimitiveRef = useRef<DrawingsPrimitive | null>(null);
  const positionZonesPrimitiveRef = useRef<PositionZonesPrimitive | null>(null);
  const pendingAnchorRef = useRef<DrawingAnchor | null>(null);
  const pendingPolylineRef = useRef<DrawingAnchor[]>([]);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [hovered, setHovered] = useState<HoveredSnapshot | null>(null);
  const [hoveredZone, setHoveredZone] = useState<PositionZoneItem | null>(null);
  const [inspectedZoneId, setInspectedZoneId] = useState<string | null>(null);
  const [hasPendingAnchor, setHasPendingAnchor] = useState(false);
  const [pendingPointCount, setPendingPointCount] = useState(0);
  const [editingRangeId, setEditingRangeId] = useState<string | null>(null);
  const [editingRangeText, setEditingRangeText] = useState('');
  const [subPaneCollapsed, setSubPaneCollapsed] = useState(false);
  const [subPaneStretch, setSubPaneStretch] = useState(0.24);
  const hasSubPane = useMemo(
    () => indicators.some((ind) => ind.pane === 'sub'),
    [indicators],
  );
  const selectedRange = useMemo(
    () =>
      drawings.find(
        (d): d is Extract<ChartDrawing, { type: 'range' }> =>
          d.id === selectedDrawingId && d.type === 'range',
      ) ?? null,
    [drawings, selectedDrawingId],
  );

  const barByTime = useMemo(() => {
    const map = new Map<number, CandleBar>();
    for (const bar of bars) {
      map.set(bar.time, bar);
    }
    return map;
  }, [bars]);

  const latestRef = useRef({
    bars,
    barByTime,
    trades,
    drawings,
    indicators,
    commentMode,
    activeTool,
    selectedDrawingId,
    panZoomEnabled,
    onSelectTrade,
    onRequestComment,
    onSelectDrawing,
    onAddDrawing,
    onUpdateDrawing,
    onDeleteDrawing,
    onPendingAnchorChange,
    onLoadMoreHistory,
  });
  latestRef.current = {
    bars,
    barByTime,
    trades,
    drawings,
    indicators,
    commentMode,
    activeTool,
    selectedDrawingId,
    panZoomEnabled,
    onSelectTrade,
    onRequestComment,
    onSelectDrawing,
    onAddDrawing,
    onUpdateDrawing,
    onDeleteDrawing,
    onPendingAnchorChange,
    onLoadMoreHistory,
  };

  // Rebuild the chart canvas only when structural indicator schema or price-series bar style changes.
  const schemaKey = useMemo(
    () =>
      `${chartStyle}::` +
      indicators
        .map((ind) => `${ind.id}:${ind.pane}:${ind.paneId ?? 'default'}:${ind.kind ?? 'line'}:${ind.color}`)
        .join('|'),
    [indicators, chartStyle],
  );

  // 1. Initialize chart instance & series structure.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const isLight = chartTheme === 'light';
    const chart = createChart(el, {
      layout: {
        attributionLogo: false,
        background: { type: ColorType.Solid, color: isLight ? '#ffffff' : '#131722' },
        textColor: isLight ? '#131722' : '#9598a1',
        fontSize: 11,
        panes: {
          enableResize: true,
          separatorColor: isLight ? '#d8dee9' : '#2a2e39',
          separatorHoverColor: 'rgba(41, 98, 255, 0.45)',
        },
      },
      grid: {
        vertLines: {
          color: isLight ? '#eef1f6' : '#1b202e',
          style: isLight ? LineStyle.Dotted : LineStyle.Solid,
        },
        horzLines: {
          color: isLight ? '#eef1f6' : '#1b202e',
          style: isLight ? LineStyle.Dotted : LineStyle.Solid,
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isLight ? '#9598a1' : '#4c525e',
          width: 1,
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: isLight ? '#9598a1' : '#4c525e',
          width: 1,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderColor: isLight ? '#e0e3eb' : '#2a2e39',
        autoScale: true,
        scaleMargins: { top: 0.08, bottom: 0.14 },
      },
      localization: {
        timeFormatter: formatIstChartTooltip,
      },
      timeScale: {
        borderColor: isLight ? '#e0e3eb' : '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 9,
        minBarSpacing: 3,
        rightOffset: 4,
        tickMarkFormatter: (time: Time, tickMarkType: number) =>
          formatIstTickMark(time, tickMarkType),
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = createMainPriceSeries(chart, chartStyle);

    const kzPrimitive = new KillzoneBandsPrimitive();
    const fvgPrimitive = new FvgBoxesPrimitive();
    const positionZonesPrimitive = new PositionZonesPrimitive();
    const drawingsPrimitive = new DrawingsPrimitive();
    drawingsPrimitive.setTheme(chartTheme);
    drawingsPrimitive.setDrawings(latestRef.current.drawings);
    drawingsPrimitive.setSelectedDrawingId(latestRef.current.selectedDrawingId);
    candleSeries.attachPrimitive(kzPrimitive);
    candleSeries.attachPrimitive(fvgPrimitive);
    candleSeries.attachPrimitive(positionZonesPrimitive);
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
    positionZonesPrimitiveRef.current = positionZonesPrimitive;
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

    const resolveAnchorAtCoords = (x: number, y: number): DrawingAnchor | null => {
      const curBars = latestRef.current.bars;
      if (curBars.length === 0) return null;
      const convertedPrice = candleSeries.coordinateToPrice(y);
      if (convertedPrice === null || !Number.isFinite(convertedPrice)) return null;
      const tsDirect = chart.timeScale().coordinateToTime(x);
      let ts = tsDirect !== null ? Number(tsDirect) : Number.NaN;
      if (!Number.isFinite(ts)) {
        const logical = chart.timeScale().coordinateToLogical(x);
        if (logical !== null && Number.isFinite(logical)) {
          const idx = Math.max(0, Math.min(curBars.length - 1, Math.round(Number(logical))));
          ts = curBars[idx].time;
        } else {
          ts = curBars[curBars.length - 1].time;
        }
      }
      return { time: ts, price: Number(convertedPrice) };
    };

    const emitNewDrawing = (tool: DrawingToolType, start: DrawingAnchor, end: DrawingAnchor) => {
      const addDrawing = latestRef.current.onAddDrawing;
      if (!addDrawing) return;
      if (tool === 'trendline') {
        addDrawing({
          id: createDrawingId('trend'),
          type: 'trendline',
          start,
          end,
          color: '#f59e0b',
        });
      } else if (tool === 'fib') {
        addDrawing({
          id: createDrawingId('fib'),
          type: 'fib',
          start,
          end,
          color: '#94a3b8',
          levels: DEFAULT_FIB_LEVELS,
        });
      } else if (tool === 'range') {
        const rangeId = createDrawingId('range');
        addDrawing({
          id: rangeId,
          type: 'range',
          start,
          end,
          color: '#089981',
          text: 'Callout',
        });
        setEditingRangeId(rangeId);
        setEditingRangeText('Callout');
      }
    };

    let activeDrag:
      | { kind: 'handle'; drawingId: string; handleIndex: number }
      | { kind: 'place'; tool: 'trendline' | 'fib' | 'range'; start: DrawingAnchor; downX: number; downY: number; moved: boolean }
      | null = null;
    let suppressNextClick = false;

    const getCanvasCoords = (ev: MouseEvent | PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    };

    const restoreChartInteraction = () => {
      const enabled = latestRef.current.panZoomEnabled;
      chart.applyOptions({ handleScroll: enabled, handleScale: enabled });
    };

    const onPointerDownCapture = (ev: PointerEvent) => {
      if (ev.button !== 0 || latestRef.current.commentMode) return;
      const { x, y } = getCanvasCoords(ev);
      const { activeTool: curTool, drawings: curDrawings, onSelectDrawing: selectDrawing } = latestRef.current;

      if (curTool === 'cursor') {
        const hitHandle = drawingsPrimitive.hitTestHandle(x, y);
        if (hitHandle) {
          ev.stopPropagation();
          selectDrawing?.(hitHandle.drawingId);
          activeDrag = { kind: 'handle', drawingId: hitHandle.drawingId, handleIndex: hitHandle.handleIndex };
          chart.applyOptions({ handleScroll: false, handleScale: false });
          return;
        }
        const hitBody = drawingsPrimitive.hitTestDrawing(x, y);
        if (hitBody) {
          selectDrawing?.(hitBody);
          const found = curDrawings.find((d) => d.id === hitBody);
          if (found?.type === 'hline') {
            ev.stopPropagation();
            activeDrag = { kind: 'handle', drawingId: hitBody, handleIndex: 0 };
            chart.applyOptions({ handleScroll: false, handleScale: false });
          }
          return;
        }
        selectDrawing?.(null);
        return;
      }

      if ((curTool === 'trendline' || curTool === 'fib' || curTool === 'range') && !pendingAnchorRef.current) {
        const anchor = resolveAnchorAtCoords(x, y);
        if (!anchor) return;
        ev.stopPropagation();
        activeDrag = { kind: 'place', tool: curTool, start: anchor, downX: x, downY: y, moved: false };
        chart.applyOptions({ handleScroll: false, handleScale: false });
      }
    };

    const onWindowPointerMove = (ev: PointerEvent) => {
      if (!activeDrag) return;
      const { x, y } = getCanvasCoords(ev);
      const anchor = resolveAnchorAtCoords(x, y);
      if (!anchor) return;

      if (activeDrag.kind === 'handle') {
        const { drawingId, handleIndex } = activeDrag;
        const { drawings: curDrawings, onUpdateDrawing: updateDrawing } = latestRef.current;
        const target = curDrawings.find((d) => d.id === drawingId);
        if (target && updateDrawing) {
          updateDrawing(updateDrawingHandle(target, handleIndex, anchor));
        }
      } else if (activeDrag.kind === 'place') {
        if (!activeDrag.moved && Math.hypot(x - activeDrag.downX, y - activeDrag.downY) >= 8) {
          activeDrag.moved = true;
        }
        if (activeDrag.moved) {
          drawingsPrimitive.setDraft({
            type: activeDrag.tool,
            start: activeDrag.start,
            cursor: anchor,
          });
        }
      }
    };

    const onWindowPointerUp = (ev: PointerEvent) => {
      if (!activeDrag) return;
      const finished = activeDrag;
      activeDrag = null;
      restoreChartInteraction();

      if (finished.kind === 'place' && finished.moved) {
        const { x, y } = getCanvasCoords(ev);
        const endAnchor = resolveAnchorAtCoords(x, y) ?? finished.start;
        drawingsPrimitive.setDraft(null);
        pendingAnchorRef.current = null;
        setHasPendingAnchor(false);
        latestRef.current.onPendingAnchorChange?.(false);
        emitNewDrawing(finished.tool, finished.start, endAnchor);
        suppressNextClick = true;
      } else if (finished.kind === 'handle') {
        suppressNextClick = true;
      }
    };

    const onContextMenu = (ev: MouseEvent) => {
      const { x, y } = getCanvasCoords(ev);
      const hitHandle = drawingsPrimitive.hitTestHandle(x, y);
      const hitId = hitHandle?.drawingId ?? drawingsPrimitive.hitTestDrawing(x, y);
      if (hitId) {
        ev.preventDefault();
        latestRef.current.onDeleteDrawing?.(hitId);
        if (editingRangeId === hitId) {
          setEditingRangeId(null);
        }
      }
    };

    const onDoubleClick = (ev: MouseEvent) => {
      const { x, y } = getCanvasCoords(ev);
      const hitId = drawingsPrimitive.hitTestDrawing(x, y);
      if (!hitId) return;
      const found = latestRef.current.drawings.find((d) => d.id === hitId);
      if (found?.type === 'range') {
        latestRef.current.onSelectDrawing?.(found.id);
        setEditingRangeId(found.id);
        setEditingRangeText(found.text);
      }
    };

    el.addEventListener('pointerdown', onPointerDownCapture, true);
    el.addEventListener('contextmenu', onContextMenu);
    el.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);

    const handleCrosshairMove = (param: { time?: Time; point?: { x: number; y: number } }) => {
      if (!param.time) {
        setHovered(null);
        setHoveredZone(null);
        return;
      }
      const ts = Number(param.time);
      const found = latestRef.current.barByTime.get(ts);
      if (found) {
        setHovered(found);
      }

      if (param.point) {
        const hitZone = positionZonesPrimitive.hitTestPoint(param.point.x, param.point.y);
        setHoveredZone((prev) => (prev?.id === hitZone?.id ? prev : hitZone));
      } else {
        setHoveredZone(null);
      }

      if (activeDrag) return;
      const tool = latestRef.current.activeTool;
      const cursorPrice = resolvePrice(param.point?.y, found);
      if (cursorPrice === null) return;

      const polyPts = pendingPolylineRef.current;
      if (tool === 'polyline' && polyPts.length > 0) {
        drawingsPrimitive.setDraft({
          type: 'polyline',
          points: polyPts,
          cursor: { time: ts, price: cursorPrice },
        });
        return;
      }

      const pending = pendingAnchorRef.current;
      if (pending && (tool === 'trendline' || tool === 'fib' || tool === 'range')) {
        drawingsPrimitive.setDraft({
          type: tool,
          start: pending,
          cursor: { time: ts, price: cursorPrice },
        });
      }
    };

    const handleClick = (param: {
      time?: Time;
      point?: { x: number; y: number };
      sourceEvent?: { shiftKey?: boolean };
    }) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (!param.time) return;
      const ts = Number(param.time);
      const {
        barByTime: curBarMap,
        trades: curTrades,
        commentMode: isCommentMode,
        activeTool: curTool,
        onSelectTrade: selectTrade,
        onRequestComment: askComment,
        onAddDrawing: addDrawing,
        onPendingAnchorChange: notifyPending,
      } = latestRef.current;

      const bar = curBarMap.get(ts);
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

        if (curTool === 'long_position' || curTool === 'short_position') {
          const allBars = latestRef.current.bars;
          const clickedIdx = allBars.findIndex((b) => b.time === ts);
          const barStepSec =
            allBars.length >= 2
              ? Math.max(60, allBars[allBars.length - 1].time - allBars[allBars.length - 2].time)
              : 900;
          const lastBarTime = allBars.length > 0 ? allBars[allBars.length - 1].time : ts;
          const targetIdx = clickedIdx >= 0 ? Math.min(allBars.length - 1, clickedIdx + 18) : -1;
          const endTime =
            targetIdx >= 0 && allBars[targetIdx].time > ts
              ? allBars[targetIdx].time
              : Math.min(lastBarTime, ts + barStepSec * 12);
          const isLong = curTool === 'long_position';
          const sl = isLong ? clickedPrice * 0.99 : clickedPrice * 1.01;
          const tp = isLong ? clickedPrice * 1.02 : clickedPrice * 0.98;
          const newDrawing: ChartDrawing = {
            id: createDrawingId(isLong ? 'longpos' : 'shortpos'),
            type: curTool,
            entry: { time: ts, price: clickedPrice },
            endTime: endTime > ts ? endTime : ts,
            stopLoss: Number(sl.toFixed(4)),
            takeProfit: Number(tp.toFixed(4)),
            color: isLong ? '#089981' : '#f23645',
          };
          addDrawing(newDrawing);
          latestRef.current.onSelectDrawing?.(newDrawing.id);
          return;
        }

        if (curTool === 'polyline') {
          const nextPts = [...pendingPolylineRef.current, { time: ts, price: clickedPrice }];
          if (nextPts.length < 5) {
            pendingPolylineRef.current = nextPts;
            setPendingPointCount(nextPts.length);
            setHasPendingAnchor(true);
            notifyPending?.(true);
            drawingsPrimitive.setDraft({
              type: 'polyline',
              points: nextPts,
              cursor: { time: ts, price: clickedPrice },
            });
            return;
          }
          addDrawing({
            id: createDrawingId('poly'),
            type: 'polyline',
            points: nextPts,
            color: '#2962ff',
          });
          pendingPolylineRef.current = [];
          setPendingPointCount(0);
          setHasPendingAnchor(false);
          notifyPending?.(false);
          drawingsPrimitive.setDraft(null);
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

        emitNewDrawing(curTool, pending, { time: ts, price: clickedPrice });
        pendingAnchorRef.current = null;
        setHasPendingAnchor(false);
        notifyPending?.(false);
        drawingsPrimitive.setDraft(null);
        return;
      }

      if (matchingTrade) {
        setInspectedZoneId(matchingTrade.id);
        selectTrade(matchingTrade.id);
        return;
      }

      const hitZone = param.point
        ? positionZonesPrimitive.hitTestPoint(param.point.x, param.point.y)
        : null;
      if (hitZone) {
        setInspectedZoneId((prev) => (prev === hitZone.id ? null : hitZone.id));
        if (hitZone.kind === 'trade') {
          selectTrade(hitZone.id);
        }
        return;
      }

      const enclosingTrade = curTrades.find(
        (t) => ts >= t.entryTime && ts <= t.exitTime,
      );
      if (enclosingTrade) {
        setInspectedZoneId(enclosingTrade.id);
        selectTrade(enclosingTrade.id);
      } else {
        setInspectedZoneId(null);
      }
    };

    const handleVisibleRangeChange = (range: { from: number; to: number } | null) => {
      if (range && range.from < 20 && latestRef.current.bars.length > 0) {
        latestRef.current.onLoadMoreHistory?.();
      }
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.subscribeClick(handleClick);
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);

    let rafResize = 0;
    const syncChartDimensions = () => {
      if (rafResize) cancelAnimationFrame(rafResize);
      rafResize = requestAnimationFrame(() => {
        const w = Math.floor(el.clientWidth);
        const h = Math.floor(el.clientHeight);
        if (w <= 0 || h <= 0) return;
        chart.resize(w, h, true);
        chart.priceScale('right').applyOptions({ autoScale: true });
        const barCount = latestRef.current.bars.length;
        if (barCount > 0) {
          const range = chart.timeScale().getVisibleLogicalRange();
          if (range && (range.to < 0 || range.from > barCount - 1)) {
            chart.timeScale().fitContent();
          }
        }
      });
    };

    const observer = new ResizeObserver(() => {
      syncChartDimensions();
    });
    observer.observe(el);

    window.addEventListener('resize', syncChartDimensions);

    // Re-sync canvas backing store when browser zoom or display DPR changes.
    let dprCleanup: (() => void) | undefined;
    const attachDprListener = () => {
      dprCleanup?.();
      if (typeof window.matchMedia !== 'function') return;
      const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      const handleDprChange = () => {
        syncChartDimensions();
        attachDprListener();
      };
      mq.addEventListener('change', handleDprChange);
      dprCleanup = () => mq.removeEventListener('change', handleDprChange);
    };
    attachDprListener();

    return () => {
      if (rafResize) cancelAnimationFrame(rafResize);
      dprCleanup?.();
      window.removeEventListener('resize', syncChartDimensions);
      el.removeEventListener('pointerdown', onPointerDownCapture, true);
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      observer.disconnect();
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.unsubscribeClick(handleClick);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      candleSeries.detachPrimitive(fvgPrimitive);
      candleSeries.detachPrimitive(kzPrimitive);
      candleSeries.detachPrimitive(positionZonesPrimitive);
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
      positionZonesPrimitiveRef.current = null;
      drawingsPrimitiveRef.current = null;
      priceLinesRef.current = [];
    };
  }, [schemaKey]);

  // Update chart theme options reactively without tearing down the chart canvas or zoom position.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const isLight = chartTheme === 'light';
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isLight ? '#ffffff' : '#131722' },
        textColor: isLight ? '#131722' : '#9598a1',
        panes: {
          enableResize: true,
          separatorColor: isLight ? '#d8dee9' : '#2a2e39',
          separatorHoverColor: 'rgba(41, 98, 255, 0.45)',
        },
      },
      grid: {
        vertLines: {
          color: isLight ? '#eef1f6' : '#1b202e',
          style: isLight ? LineStyle.Dotted : LineStyle.Solid,
        },
        horzLines: {
          color: isLight ? '#eef1f6' : '#1b202e',
          style: isLight ? LineStyle.Dotted : LineStyle.Solid,
        },
      },
      crosshair: {
        vertLine: {
          color: isLight ? '#9598a1' : '#4c525e',
        },
        horzLine: {
          color: isLight ? '#9598a1' : '#4c525e',
        },
      },
      rightPriceScale: {
        borderColor: isLight ? '#e0e3eb' : '#2a2e39',
      },
      timeScale: {
        borderColor: isLight ? '#e0e3eb' : '#2a2e39',
      },
    });
    drawingsPrimitiveRef.current?.setTheme(chartTheme);
  }, [chartTheme]);

  // Synchronize indicator sub-pane collapse/expand and stretch ratio.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const subPanes = chart.panes().slice(1);
    if (subPanes.length === 0) return;

    for (const pane of subPanes) {
      for (const s of pane.getSeries()) {
        s.applyOptions({ visible: !subPaneCollapsed });
      }
      if (subPaneCollapsed) {
        pane.setHeight(24);
      } else {
        pane.setStretchFactor(subPaneStretch);
      }
    }
    chart.priceScale('right').applyOptions({ autoScale: true });
  }, [subPaneCollapsed, subPaneStretch, schemaKey]);

  // Keep drawing primitive synced with saved drawings, selection, pan/zoom, and keyboard shortcuts.
  useEffect(() => {
    drawingsPrimitiveRef.current?.setDrawings(drawings);
    drawingsPrimitiveRef.current?.setSelectedDrawingId(selectedDrawingId);
  }, [drawings, selectedDrawingId, schemaKey]);

  useEffect(() => {
    chartRef.current?.applyOptions({
      handleScroll: panZoomEnabled,
      handleScale: panZoomEnabled,
    });
  }, [panZoomEnabled, schemaKey]);

  useEffect(() => {
    if (activeTool === 'cursor' || activeTool === 'hline') {
      pendingAnchorRef.current = null;
      pendingPolylineRef.current = [];
      setPendingPointCount(0);
      setHasPendingAnchor(false);
      onPendingAnchorChange?.(false);
      drawingsPrimitiveRef.current?.setDraft(null);
    }
  }, [activeTool, onPendingAnchorChange]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        pendingAnchorRef.current = null;
        pendingPolylineRef.current = [];
        setPendingPointCount(0);
        setHasPendingAnchor(false);
        onPendingAnchorChange?.(false);
        drawingsPrimitiveRef.current?.setDraft(null);
        onSelectDrawing?.(null);
        setEditingRangeId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        e.preventDefault();
        onDeleteDrawing?.(selectedDrawingId);
        if (editingRangeId === selectedDrawingId) {
          setEditingRangeId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDrawingId, editingRangeId, onDeleteDrawing, onPendingAnchorChange, onSelectDrawing]);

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
      setHovered(null);
      return;
    }

    const renderBars = chartStyle === 'heikin_ashi' ? toHeikinAshiBars(bars) : bars;
    const maxTime = bars[bars.length - 1].time;

    if (chartStyle === 'baseline') {
      (candleSeries as ISeriesApi<'Baseline'>).applyOptions({
        baseValue: { type: 'price', price: computeBaselinePrice(bars) },
      });
    }

    if (sync.mode === 'incremental') {
      const tail = bars[bars.length - 1];
      const renderTail = renderBars[renderBars.length - 1];
      const maxVolume = chartStyle === 'volume_candles' ? computeMaxVolume(renderBars) : 0;
      candleSeries.update(formatSingleBarPoint(renderTail, chartStyle, maxVolume));
      if (showVolume) {
        volumeSeries.update({
          time: tail.time as Time,
          value: tail.volume ?? 0,
          color: tail.close >= tail.open ? 'rgba(8, 153, 129, 0.30)' : 'rgba(242, 54, 69, 0.30)',
        });
      }
    } else {
      const prevLogical =
        sync.mode === 'prepend' ? chartRef.current?.timeScale().getVisibleLogicalRange() : null;

      candleSeries.setData(mapBarsToSeriesData(bars, chartStyle));

      volumeSeries.setData(
        showVolume
          ? bars.map((b) => ({
              time: b.time as Time,
              value: b.volume ?? 0,
              color: b.close >= b.open ? 'rgba(8, 153, 129, 0.30)' : 'rgba(242, 54, 69, 0.30)',
            }))
          : [],
      );

      if (sync.mode === 'prepend' && prevLogical && sync.prependedCount) {
        chartRef.current?.timeScale().setVisibleLogicalRange({
          from: prevLogical.from + sync.prependedCount,
          to: prevLogical.to + sync.prependedCount,
        });
      } else {
        chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
        chartRef.current?.timeScale().fitContent();
      }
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

    if (showSkipped) {
      for (const skip of skippedSignals) {
        if (skip.time <= maxTime) {
          markers.push({
            time: skip.time as Time,
            position: 'aboveBar',
            color: '#64748b',
            shape: 'square',
            text: '',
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
          text: cmt.resolved ? '✓' : '💬',
        });
      }
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    markersPlugin.setMarkers(markers);
  }, [bars, indicators, fvgZones, sessions, showVolume, chartStyle, skippedSignals, comments, showSkipped]);

  const positionZones = useMemo(
    () =>
      buildPositionZones({
        bars,
        trades,
        activePaperPosition,
        orderPreview,
      }),
    [bars, trades, activePaperPosition, orderPreview],
  );

  // 3. Render TradingView-style Buy/Sell Position Zones cleanly; detailed price lines & info only on hover or click.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const connectorSeries = connectorSeriesRef.current;
    const zonePrimitive = positionZonesPrimitiveRef.current;
    if (!candleSeries || !connectorSeries) return;

    zonePrimitive?.setZones(positionZones);
    zonePrimitive?.setHighlightedIds(inspectedZoneId ?? selectedTradeId, hoveredZone?.id ?? null);

    connectorSeries.setData([]);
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

    const focusZone =
      hoveredZone ??
      positionZones.find((z) => z.id === inspectedZoneId) ??
      positionZones.find((z) => z.kind === 'preview') ??
      positionZones.find((z) => z.kind === 'paper');

    if (!focusZone) return;

    addPriceLine(
      focusZone.entryPrice,
      focusZone.side === 'long' ? '#089981' : '#f23645',
      focusZone.kind === 'preview' ? 'Entry Preview' : `${focusZone.side === 'long' ? 'BUY' : 'SELL'} Entry`,
      LineStyle.Dotted,
    );
    if (focusZone.stopLoss !== undefined && focusZone.stopLoss !== null) {
      addPriceLine(focusZone.stopLoss, '#f23645', 'SL', LineStyle.Dashed);
    }
    if (focusZone.takeProfit !== undefined && focusZone.takeProfit !== null) {
      addPriceLine(focusZone.takeProfit, '#089981', 'TP', LineStyle.Dashed);
    }
  }, [positionZones, hoveredZone, inspectedZoneId, schemaKey]);

  const activeInfoZone = useMemo(
    () => hoveredZone ?? positionZones.find((z) => z.id === inspectedZoneId) ?? null,
    [hoveredZone, inspectedZoneId, positionZones],
  );

  const activeBar = hovered ?? bars[bars.length - 1];
  const isBull = activeBar ? activeBar.close >= activeBar.open : true;
  const isLight = chartTheme === 'light';

  return (
    <div
      className={`relative flex-1 min-w-0 min-h-[280px] overflow-hidden select-none ${
        isLight ? 'bg-white' : 'bg-[#131722]'
      }`}
    >
      <div className="pointer-events-none absolute top-2.5 left-3 right-16 z-10 flex flex-wrap items-start justify-between gap-2">
        {activeBar ? (
          <div
            className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md backdrop-blur-sm px-2.5 py-1 text-[11px] border ${
              isLight
                ? 'bg-white/90 border-[#e0e3eb] text-[#131722]'
                : 'bg-[#131722]/85 border-[#2a2e39]/80 text-[#d1d4dc]'
            }`}
          >
          {(symbolLabel || timeframeLabel) && (
            <span className={`font-semibold tracking-tight ${isLight ? 'text-[#131722]' : 'text-white'}`}>
              {symbolLabel ?? 'CHART'}
              {timeframeLabel ? ` · ${timeframeLabel}` : ''}
            </span>
          )}
          {chartStyle === 'heikin_ashi' && (
            <span className="rounded bg-[#2962ff]/20 px-1 py-0.5 text-[10px] font-medium text-[#7aa2ff]">
              HA
            </span>
          )}
          <span className="text-[#787b86] font-mono hidden sm:inline">
            {formatIstTimestamp(activeBar.time)} IST
          </span>
          <span className="text-[#787b86] tabular-nums">
            O{' '}
            <strong className={`font-mono ${isBull ? 'text-[#089981]' : 'text-[#f23645]'}`}>
              {formatPrice(activeBar.open)}
            </strong>
          </span>
          <span className="text-[#787b86] tabular-nums">
            H{' '}
            <strong className={`font-mono ${isBull ? 'text-[#089981]' : 'text-[#f23645]'}`}>
              {formatPrice(activeBar.high)}
            </strong>
          </span>
          <span className="text-[#787b86] tabular-nums">
            L{' '}
            <strong className={`font-mono ${isBull ? 'text-[#089981]' : 'text-[#f23645]'}`}>
              {formatPrice(activeBar.low)}
            </strong>
          </span>
          <span className="text-[#787b86] tabular-nums">
            C{' '}
            <strong className={`font-mono ${isBull ? 'text-[#089981]' : 'text-[#f23645]'}`}>
              {formatPrice(activeBar.close)}
            </strong>
          </span>
          {activeBar.volume !== undefined && (
            <span className="text-[#787b86] tabular-nums hidden md:inline">
              V{' '}
              <strong className={`font-mono ${isLight ? 'text-[#131722]' : 'text-[#d1d4dc]'}`}>
                {activeBar.volume}
              </strong>
            </span>
            )}
          </div>
        ) : (
          <div />
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
        {commentMode && (
          <span className="flex items-center gap-1.5 rounded bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 text-xs font-medium text-amber-300">
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Click any candle to pin a comment
          </span>
        )}
        {!commentMode && activeTool !== 'cursor' && (
          <span
            className={`flex items-center gap-1.5 rounded bg-[#2962ff]/15 border border-[#2962ff]/50 px-2.5 py-1 text-xs font-medium ${
              isLight ? 'text-[#1e53e5]' : 'text-blue-200'
            }`}
          >
            {activeTool === 'hline'
              ? 'Click chart for Horizontal Level (Esc to cancel)'
              : activeTool === 'polyline'
                ? `Click node ${pendingPointCount + 1} of 5 for Polyline (Esc to cancel)`
                : hasPendingAnchor
                  ? 'Click 2nd point to finish drawing (Esc to cancel)'
                  : activeTool === 'long_position'
                    ? 'Click any candle to place a Buy / Long Area (drag Entry, TP, SL handles)'
                    : activeTool === 'short_position'
                      ? 'Click any candle to place a Sell / Short Area (drag Entry, TP, SL handles)'
                      : `Click & drag or 2-click for ${
                      activeTool === 'fib'
                        ? 'Fib Retracement'
                        : activeTool === 'range'
                          ? 'Callout / Range'
                          : 'Trend Line'
                    }`}
          </span>
        )}
        {selectedRange && !editingRangeId && (
          <button
            type="button"
            onClick={() => {
              setEditingRangeId(selectedRange.id);
              setEditingRangeText(selectedRange.text);
            }}
            className="px-2 py-1 rounded bg-[var(--tv-bg-elevated)] border border-[#2962ff]/60 text-[11px] font-medium text-[#2962ff] hover:bg-[#2962ff]/15 transition shadow"
          >
            Edit Callout Text
          </button>
        )}
        {editingRangeId && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = drawings.find((d) => d.id === editingRangeId);
              if (target && target.type === 'range' && onUpdateDrawing) {
                onUpdateDrawing({
                  ...target,
                  text: editingRangeText.trim() || 'Range',
                });
              }
              setEditingRangeId(null);
            }}
            className="flex items-center gap-1 rounded bg-[var(--tv-bg-elevated)] border border-[#2962ff] px-2 py-1 shadow-lg"
          >
            <input
              type="text"
              autoFocus
              value={editingRangeText}
              onChange={(e) => setEditingRangeText(e.target.value)}
              placeholder="Callout label..."
              className="w-32 bg-[var(--tv-bg-input)] border border-[var(--tv-border)] rounded px-1.5 py-0.5 text-[11px] text-[var(--tv-text-primary)] focus:outline-none focus:border-[#2962ff]"
            />
            <button
              type="submit"
              className="px-2 py-0.5 rounded bg-[#2962ff] text-white text-[10px] font-semibold"
            >
              Save
            </button>
          </form>
        )}
        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Full-Screen Chart' : 'Full-Screen Chart'}
            className="p-1.5 rounded-md bg-[var(--tv-bg-elevated)] hover:bg-[var(--tv-bg-hover)] border border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] transition shadow"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        )}
        </div>
      </div>

      <div
        ref={containerRef}
        className={`w-full h-full ${commentMode || activeTool !== 'cursor' ? 'cursor-crosshair' : ''}`}
      />

      {activeInfoZone && (
        <div
          className={`absolute top-12 right-20 z-20 w-72 rounded-lg border p-2.5 text-[11px] shadow-xl backdrop-blur-sm ${
            isLight
              ? 'bg-white/95 border-[#d0d7de] text-[#131722]'
              : 'bg-[#181c27]/95 border-[#2a2e39] text-[#d1d4dc]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span
              className={`font-semibold tracking-tight ${
                activeInfoZone.side === 'long' ? 'text-[#089981]' : 'text-[#f23645]'
              }`}
            >
              {activeInfoZone.title}
            </span>
            <div className="flex items-center gap-1.5">
              {activeInfoZone.rrRatio !== undefined && (
                <span className="px-1.5 py-0.5 rounded bg-[#2962ff]/15 text-[#2962ff] font-mono text-[10px] font-semibold">
                  1 : {activeInfoZone.rrRatio} R:R
                </span>
              )}
              {inspectedZoneId === activeInfoZone.id && (
                <button
                  type="button"
                  onClick={() => setInspectedZoneId(null)}
                  className="text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)] px-1 text-xs"
                  title="Close zone details"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px]">
            <div className="flex justify-between">
              <span className="text-[var(--tv-text-muted)]">Entry</span>
              <span>{formatPrice(activeInfoZone.entryPrice)}</span>
            </div>
            {activeInfoZone.exitPrice !== undefined && (
              <div className="flex justify-between">
                <span className="text-[var(--tv-text-muted)]">
                  {activeInfoZone.isOpen ? 'Mark' : 'Exit'}
                </span>
                <span>{formatPrice(activeInfoZone.exitPrice)}</span>
              </div>
            )}
            {activeInfoZone.takeProfit !== undefined && activeInfoZone.takeProfit !== null && (
              <div className="flex justify-between">
                <span className="text-[#089981]">Target</span>
                <span className="text-[#089981]">{formatPrice(activeInfoZone.takeProfit)}</span>
              </div>
            )}
            {activeInfoZone.stopLoss !== undefined && activeInfoZone.stopLoss !== null && (
              <div className="flex justify-between">
                <span className="text-[#f23645]">Stop</span>
                <span className="text-[#f23645]">{formatPrice(activeInfoZone.stopLoss)}</span>
              </div>
            )}
            {activeInfoZone.pnl !== undefined && (
              <div className="flex justify-between col-span-2 pt-1 border-t border-[var(--tv-border)]">
                <span className="text-[var(--tv-text-muted)]">Net P&amp;L</span>
                <span className={activeInfoZone.pnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#f23645] font-semibold'}>
                  {formatCurrency(activeInfoZone.pnl)}
                  {activeInfoZone.pnlPct !== undefined ? ` (${formatPct(activeInfoZone.pnlPct)})` : ''}
                </span>
              </div>
            )}
            {activeInfoZone.expectedProfitUsd !== undefined && activeInfoZone.expectedLossUsd !== undefined && (
              <div className="flex justify-between col-span-2 pt-1 border-t border-[var(--tv-border)]">
                <span className="text-[#089981]">
                  Win +{formatCurrency(activeInfoZone.expectedProfitUsd)}
                </span>
                <span className="text-[#f23645]">
                  Risk -{formatCurrency(activeInfoZone.expectedLossUsd)}
                </span>
              </div>
            )}
          </div>

          {activeInfoZone.entryReason && (
            <div className="mt-2 pt-1.5 border-t border-[var(--tv-border)] space-y-1 text-[10px] leading-snug text-[var(--tv-text-secondary)]">
              <div>
                <strong className="text-[var(--tv-text-primary)]">Reason:</strong>{' '}
                {activeInfoZone.entryReason}
              </div>
              {activeInfoZone.exitReason && (
                <div>
                  <strong className="text-[var(--tv-text-primary)]">Exit:</strong>{' '}
                  {activeInfoZone.exitReason}
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  onRequestComment({
                    time: activeInfoZone.entryTime,
                    price: activeInfoZone.entryPrice,
                    tradeId: activeInfoZone.kind === 'trade' ? activeInfoZone.id : undefined,
                  })
                }
                className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#2962ff] hover:underline"
              >
                <MessageSquarePlus className="w-3 h-3" />
                Ask engine about this trade
              </button>
            </div>
          )}
        </div>
      )}

      {hasSubPane && (
        <div className="absolute bottom-7 left-3 z-10 flex items-center gap-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg-panel)]/90 px-1.5 py-0.5 text-[10px] text-[var(--tv-text-muted)] shadow-sm backdrop-blur-[2px]">
          <button
            type="button"
            onClick={() => setSubPaneCollapsed((v) => !v)}
            title={subPaneCollapsed ? 'Expand bottom indicator pane (RSI/Oscillator)' : 'Collapse bottom indicator pane'}
            className="inline-flex items-center gap-1 font-medium hover:text-[var(--tv-text-primary)] transition"
          >
            {subPaneCollapsed ? (
              <ChevronUp className="w-3 h-3 text-[#2962ff]" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
            <span>{subPaneCollapsed ? 'Show Sub-Pane' : 'Sub-Pane'}</span>
          </button>
          {!subPaneCollapsed && (
            <>
              <span className="h-3 w-px bg-[var(--tv-border)] mx-0.5" />
              <button
                type="button"
                onClick={() => setSubPaneStretch((s) => Math.max(0.12, Number((s - 0.06).toFixed(2))))}
                title="Decrease sub-pane height"
                className="p-0.5 rounded hover:bg-[var(--tv-bg-elevated)] hover:text-[var(--tv-text-primary)]"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => setSubPaneStretch((s) => Math.min(0.48, Number((s + 0.06).toFixed(2))))}
                title="Increase sub-pane height"
                className="p-0.5 rounded hover:bg-[var(--tv-bg-elevated)] hover:text-[var(--tv-text-primary)]"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </>
          )}
        </div>
      )}

      {isLoading && bars.length === 0 && (
        <div
          className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 backdrop-blur-[1px] text-xs ${
            isLight ? 'bg-white/75 text-[#1e222d]' : 'bg-[#131722]/70 text-slate-300'
          }`}
        >
          <RefreshCw className="w-5 h-5 animate-spin text-[#2962ff]" />
          <span>
            Loading {symbolLabel ?? 'market'} {timeframeLabel ?? ''} history...
          </span>
        </div>
      )}

      {errorMessage && bars.length === 0 && !isLoading && (
        <div
          className={`absolute inset-0 z-20 flex items-center justify-center p-4 ${
            isLight ? 'bg-white/90' : 'bg-[#131722]/85'
          }`}
        >
          <div
            className={`max-w-sm rounded-lg border border-rose-500/40 p-4 text-center space-y-2.5 shadow-xl ${
              isLight ? 'bg-[#f8fafd]' : 'bg-[#1e222d]'
            }`}
          >
            <AlertTriangle className="w-5 h-5 text-rose-500 mx-auto" />
            <div className={`text-xs font-medium ${isLight ? 'text-rose-700' : 'text-rose-200'}`}>
              {errorMessage}
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-medium transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
