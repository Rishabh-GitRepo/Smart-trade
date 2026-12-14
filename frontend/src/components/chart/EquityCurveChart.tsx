import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import type { EquityPoint } from '../../types/engine';
import { formatCurrency } from '../../utils/formatters';

interface EquityCurveChartProps {
  points: EquityPoint[];
  initialCapital: number;
}

export function EquityCurveChart({ points, initialCapital }: EquityCurveChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0b0e14' },
        textColor: '#9ca3af',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#161b26' },
        horzLines: { color: '#161b26' },
      },
      rightPriceScale: { borderColor: '#1f2937' },
      timeScale: { borderColor: '#1f2937', timeVisible: true },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const area = chart.addSeries(AreaSeries, {
      lineColor: '#38bdf8',
      topColor: 'rgba(56, 189, 248, 0.28)',
      bottomColor: 'rgba(56, 189, 248, 0.02)',
      lineWidth: 2,
    });

    chartRef.current = chart;
    seriesRef.current = area;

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
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    series.setData(
      points.map((pt) => ({
        time: pt.time as Time,
        value: pt.equity,
      })),
    );
    chartRef.current?.timeScale().fitContent();
  }, [points]);

  const latest = points[points.length - 1];
  const latestEquity = latest?.equity ?? initialCapital;
  const delta = latestEquity - initialCapital;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-1.5 text-xs border-b border-[#1e2536] bg-[#0f131b]">
        <span className="text-slate-400">
          Equity Curve (up to current replay candle)
        </span>
        <div className="flex items-center gap-4 font-mono">
          <span>
            Current: <strong className="text-slate-100">{formatCurrency(latestEquity)}</strong>
          </span>
          <span className={delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {delta >= 0 ? '+' : ''}
            {formatCurrency(delta)}
          </span>
          <span className="text-amber-400">
            DD: {latest ? `${latest.drawdownPct.toFixed(2)}%` : '0.00%'}
          </span>
        </div>
      </div>
      <div ref={containerRef} className="flex-1 min-h-[140px]" />
    </div>
  );
}
