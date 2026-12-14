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
import type {
  CandleBar,
  ChartComment,
  IndicatorSeries,
  SkippedSignal,
  TradeRecord,
} from '../../types/engine';
import { formatPrice, formatUtcTimestamp } from '../../utils/formatters';

interface TradingChartCanvasProps {
  bars: CandleBar[];
  indicators: IndicatorSeries[];
  trades: TradeRecord[];
  skippedSignals: SkippedSignal[];
  comments: ChartComment[];
  selectedTradeId: string | null;
  commentMode: boolean;
  showSkipped: boolean;
  onSelectTrade: (tradeId: string) => void;
  onRequestComment: (target: { time: number; price?: number; tradeId?: string }) => void;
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
  trades,
  skippedSignals,
  comments,
  selectedTradeId,
  commentMode,
  showSkipped,
  onSelectTrade,
  onRequestComment,
}: TradingChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const indicatorSeriesRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const connectorSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [hovered, setHovered] = useState<HoveredSnapshot | null>(null);

  // Keep latest callbacks/data accessible to the chart click listener without recreating the chart.
  const latestRef = useRef({
    bars,
    trades,
    commentMode,
    onSelectTrade,
    onRequestComment,
  });
  latestRef.current = {
    bars,
    trades,
    commentMode,
    onSelectTrade,
    onRequestComment,
  };

  const hasSubPane = useMemo(
    () => indicators.some((ind) => ind.pane === 'sub'),
    [indicators],
  );

  // 1. Initialize chart instance once (rebuilds only if indicator schema changes).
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

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    if (hasSubPane) {
      const subPane = chart.addPane();
      subPane.setStretchFactor(0.28);
    }

    const indMap = new Map<string, ISeriesApi<'Line'>>();
    for (const ind of indicators) {
      const paneIndex = ind.pane === 'sub' ? 1 : 0;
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

    const handleCrosshairMove = (param: { time?: Time }) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const ts = Number(param.time);
      const found = latestRef.current.bars.find((b) => b.time === ts);
      if (found) {
        setHovered(found);
      }
    };

    const handleClick = (param: { time?: Time; sourceEvent?: { shiftKey?: boolean } }) => {
      if (!param.time) return;
      const ts = Number(param.time);
      const { bars: curBars, trades: curTrades, commentMode: isCommentMode, onSelectTrade: selectTrade, onRequestComment: askComment } =
        latestRef.current;

      const bar = curBars.find((b) => b.time === ts);
      const matchingTrade = curTrades.find(
        (t) => t.entryTime === ts || t.exitTime === ts,
      );

      // Shift+Click or explicit Comment Mode pins a question/note to this candle.
      if (isCommentMode || param.sourceEvent?.shiftKey) {
        askComment({
          time: ts,
          price: bar?.close,
          tradeId: matchingTrade?.id,
        });
        return;
      }

      if (matchingTrade) {
        selectTrade(matchingTrade.id);
        return;
      }

      // Clicking a non-trade candle when not in comment mode still lets user inspect or pin if inside a trade span.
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
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      indicatorSeriesRef.current.clear();
      connectorSeriesRef.current = null;
      markersPluginRef.current = null;
      priceLinesRef.current = [];
    };
  }, [hasSubPane, indicators]);

  // 2. Push replay-sliced OHLCV, indicators, trade markers, and comment pins.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const markersPlugin = markersPluginRef.current;
    if (!candleSeries || !volumeSeries || !markersPlugin || bars.length === 0) return;

    const maxTime = bars[bars.length - 1].time;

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
      bars.map((b) => ({
        time: b.time as Time,
        value: b.volume ?? 0,
        color: b.close >= b.open ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.28)',
      })),
    );

    for (const ind of indicators) {
      const series = indicatorSeriesRef.current.get(ind.id);
      if (!series) continue;
      series.setData(
        ind.points
          .filter((p) => p.time <= maxTime)
          .map((p) => ({ time: p.time as Time, value: p.value })),
      );
    }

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
            text: `SKIP`,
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
  }, [bars, indicators, trades, skippedSignals, comments, showSkipped]);

  // 3. Draw Buy -> Sell connector line and SL/TP price lines for the selected trade.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const connectorSeries = connectorSeriesRef.current;
    if (!candleSeries || !connectorSeries) return;

    for (const line of priceLinesRef.current) {
      candleSeries.removePriceLine(line);
    }
    priceLinesRef.current = [];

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

    if (selected.exitTime <= maxTime) {
      if (selected.entryTime === selected.exitTime) {
        connectorSeries.setData([]);
      } else {
        connectorSeries.setData([
          { time: selected.entryTime as Time, value: selected.entryPrice },
          { time: selected.exitTime as Time, value: selected.exitPrice },
        ]);
      }
    } else {
      connectorSeries.setData([]);
    }

    priceLinesRef.current.push(
      candleSeries.createPriceLine({
        price: selected.entryPrice,
        color: '#38bdf8',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: `${selected.id} Entry`,
      }),
    );

    if (selected.stopLoss !== undefined) {
      priceLinesRef.current.push(
        candleSeries.createPriceLine({
          price: selected.stopLoss,
          color: '#ef4444',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'SL',
        }),
      );
    }

    if (selected.takeProfit !== undefined) {
      priceLinesRef.current.push(
        candleSeries.createPriceLine({
          price: selected.takeProfit,
          color: '#22c55e',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'TP',
        }),
      );
    }
  }, [selectedTradeId, trades, bars]);

  const activeBar = hovered ?? bars[bars.length - 1];

  return (
    <div className="relative flex-1 min-h-[320px] bg-[#0f131b] select-none">
      {/* Top-left TradingView-style OHLCV + Indicator HUD */}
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

      {/* Quick hint / Comment mode indicator */}
      <div className="absolute top-2 right-16 z-10 flex items-center gap-2">
        {commentMode ? (
          <span className="flex items-center gap-1.5 rounded bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 text-xs font-medium text-amber-300">
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Click any candle to pin a comment / question
          </span>
        ) : (
          <span className="hidden md:inline-block rounded bg-[#0b0e14]/80 border border-[#1e2536] px-2 py-1 text-[11px] text-slate-400">
            Click trade arrow for reason · Shift+Click any candle to comment
          </span>
        )}
      </div>

      <div
        ref={containerRef}
        className={`w-full h-full ${commentMode ? 'cursor-crosshair' : ''}`}
      />
    </div>
  );
}
