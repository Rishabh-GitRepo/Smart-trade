import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  Filter,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  applyScreenerFilter,
  DEFAULT_SCREENER_FILTER,
  enrichRowWithTechnicals,
  fetchPublicScreenerRows,
  getPresetDefaults,
  type ScreenerFilter,
  type ScreenerPreset,
  type ScreenerRow,
  type ScreenerSortKey,
} from '../../services/publicScreener';
import { formatPrice } from '../../utils/formatters';
import type { SupportedTimeframe } from '../../utils/marketStream';

interface ScreenerModalProps {
  selectedSymbol: string;
  timeframe: SupportedTimeframe;
  onSelectSymbol: (symbol: string) => void;
  onAddToWatchlist?: (symbol: string) => void;
  onClose: () => void;
}

const PRESETS: ReadonlyArray<{ id: ScreenerPreset; label: string }> = [
  { id: 'volume', label: 'Most Active' },
  { id: 'gainers', label: 'Top Gainers' },
  { id: 'losers', label: 'Top Losers' },
  { id: 'volatile', label: 'High Volatility' },
  { id: 'funding', label: 'Funding Rate' },
  { id: 'all', label: 'All Pairs' },
];

function formatCompactUsd(val: number): string {
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(val).toLocaleString()}`;
}

export function ScreenerModal({
  selectedSymbol,
  timeframe,
  onSelectSymbol,
  onAddToWatchlist,
  onClose,
}: ScreenerModalProps) {
  const [rows, setRows] = useState<ScreenerRow[]>([]);
  const [source, setSource] = useState<'binance_perp' | 'binance_spot' | null>(null);
  const [loading, setLoading] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ScreenerFilter>(DEFAULT_SCREENER_FILTER);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPublicScreenerRows();
      setRows(res.rows);
      setSource(res.source);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Check internet connection for live public market scan.`
          : 'Failed loading public screener data.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRows();
  }, []);

  const visibleRows = useMemo(() => applyScreenerFilter(rows, filter), [rows, filter]);

  const handleSort = (key: ScreenerSortKey) => {
    setFilter((prev) => ({
      ...prev,
      sortKey: key,
      sortDir: prev.sortKey === key && prev.sortDir === 'desc' ? 'asc' : 'desc',
    }));
  };

  const handleEnrichTopRows = async () => {
    const targets = visibleRows.slice(0, 15);
    if (targets.length === 0) return;
    setEnriching(true);
    try {
      const updated = await Promise.all(
        targets.map((r) => enrichRowWithTechnicals(r, timeframe)),
      );
      const bySym = new Map(updated.map((u) => [u.symbol, u]));
      setRows((prev) => prev.map((r) => bySym.get(r.symbol) ?? r));
    } finally {
      setEnriching(false);
    }
  };

  const ratingStyle = (rating: ScreenerRow['rating']) => {
    if (rating === 'Strong Buy') return 'bg-[#089981]/20 text-[#089981] border-[#089981]/40';
    if (rating === 'Buy') return 'bg-[#089981]/10 text-emerald-300 border-[#089981]/25';
    if (rating === 'Strong Sell') return 'bg-[#f23645]/20 text-[#f23645] border-[#f23645]/40';
    if (rating === 'Sell') return 'bg-[#f23645]/10 text-rose-300 border-[#f23645]/25';
    return 'bg-[#1e222d] text-[#9598a1] border-[#2a2e39]';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl rounded-xl border border-[#2a2e39] bg-[#131722] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#2a2e39] bg-[#1e222d]">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-white">
              Crypto Perpetuals &amp; Market Screener
            </h2>
            <span className="rounded bg-[#131722] border border-[#2a2e39] px-2 py-0.5 text-[10px] font-mono text-[#9598a1]">
              {visibleRows.length} / {rows.length} pairs
              {source ? ` · ${source === 'binance_perp' ? 'Binance Perps' : 'Binance Spot'}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleEnrichTopRows()}
              disabled={enriching || visibleRows.length === 0}
              title={`Compute live RSI(14) & EMA(20) on ${timeframe} for top 15 rows`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2962ff]/20 hover:bg-[#2962ff]/35 border border-[#2962ff]/50 text-xs font-medium text-blue-200 disabled:opacity-45"
            >
              <Sparkles className={`w-3.5 h-3.5 ${enriching ? 'animate-pulse' : ''}`} />
              {enriching ? 'Scanning TA...' : `Scan RSI/EMA (${timeframe})`}
            </button>
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] border border-[#2a2e39] text-xs text-[#d1d4dc]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-[#2a2e39] text-[#9598a1] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Presets & Filters */}
        <div className="px-4 py-2.5 border-b border-[#2a2e39] bg-[#0c1018] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setFilter((prev) => ({ ...prev, ...getPresetDefaults(p.id) }))
                }
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
                  filter.preset === p.id
                    ? 'bg-[#2962ff] text-white'
                    : 'bg-[#1e222d] text-[#9598a1] hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#787b86] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filter.query}
                onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="Filter symbol..."
                className="w-36 rounded border border-[#2a2e39] bg-[#131722] pl-8 pr-2 py-1 text-xs text-white focus:outline-none focus:border-[#2962ff]"
              />
            </div>

            <label className="inline-flex items-center gap-1 text-[11px] text-[#9598a1]">
              <Filter className="w-3 h-3" />
              Min Vol ($M)
              <input
                type="number"
                min={0}
                value={filter.minQuoteVolumeMillions}
                onChange={(e) =>
                  setFilter((prev) => ({
                    ...prev,
                    minQuoteVolumeMillions: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-16 rounded border border-[#2a2e39] bg-[#131722] px-1.5 py-1 font-mono text-right text-white"
              />
            </label>

            <select
              value={filter.direction}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  direction: e.target.value as ScreenerFilter['direction'],
                }))
              }
              className="rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 text-[11px] text-[#d1d4dc]"
            >
              <option value="all">All Trends</option>
              <option value="bullish">Bullish (24h +)</option>
              <option value="bearish">Bearish (24h -)</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {error && (
            <div className="m-4 rounded border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadRows()}
                className="px-2.5 py-1 rounded bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-white font-medium shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {loading && rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#9598a1] flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[#2962ff]" />
              <span>Scanning live Binance public markets...</span>
            </div>
          ) : null}

          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#1e222d] border-b border-[#2a2e39] text-[10px] uppercase tracking-wider text-[#9598a1]">
              <tr>
                {(
                  [
                    ['symbol', 'Symbol'],
                    ['price', 'Price'],
                    ['changePct24h', 'Chg 24h %'],
                    ['quoteVolume24h', '24h Volume'],
                    ['rangePct24h', '24h Range %'],
                    ['fundingRate', 'Funding %'],
                    ['rsi14', `RSI (${timeframe})`],
                  ] as const
                ).map(([key, label]) => (
                  <th key={key} className="px-3 py-2 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort(key)}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      {label}
                      <ArrowDownUp className="w-2.5 h-2.5 opacity-60" />
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2 font-semibold">Rating</th>
                <th className="px-3 py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e222d] font-mono tabular-nums">
              {visibleRows.slice(0, 100).map((row) => {
                const isSelected = row.symbol === selectedSymbol;
                return (
                  <tr
                    key={row.symbol}
                    onClick={() => {
                      onSelectSymbol(row.symbol);
                      onClose();
                    }}
                    className={`cursor-pointer transition ${
                      isSelected ? 'bg-[#2962ff]/15' : 'hover:bg-[#1e222d]/60'
                    }`}
                  >
                    <td className="px-3 py-2 font-sans">
                      <span className="font-semibold text-white">{row.symbol}</span>
                      <span className="ml-1.5 text-[10px] text-[#787b86]">
                        {row.baseAsset}/USDT
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-100">{formatPrice(row.price)}</td>
                    <td
                      className={`px-3 py-2 font-semibold ${
                        row.changePct24h >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                      }`}
                    >
                      {row.changePct24h >= 0 ? '+' : ''}
                      {row.changePct24h.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2 text-[#d1d4dc]">
                      {formatCompactUsd(row.quoteVolume24h)}
                    </td>
                    <td className="px-3 py-2 text-[#9598a1]">{row.rangePct24h.toFixed(2)}%</td>
                    <td className="px-3 py-2 text-[#9598a1]">
                      {row.fundingRate !== undefined
                        ? `${(row.fundingRate * 100).toFixed(4)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {row.rsi14 !== undefined ? (
                        <span
                          className={
                            row.rsi14 >= 65
                              ? 'text-[#089981]'
                              : row.rsi14 <= 35
                                ? 'text-[#f23645]'
                                : 'text-[#d1d4dc]'
                          }
                        >
                          {row.rsi14.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-[#787b86]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-sans">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[10px] font-medium ${ratingStyle(
                          row.rating,
                        )}`}
                      >
                        {row.rating}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-sans">
                      <div className="inline-flex items-center gap-1.5">
                        {onAddToWatchlist && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddToWatchlist(row.symbol);
                            }}
                            className="px-2 py-0.5 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[10px] text-[#d1d4dc]"
                          >
                            + Watch
                          </button>
                        )}
                        <span className="px-2 py-0.5 rounded bg-[#2962ff]/20 text-[10px] text-[#7aa2ff]">
                          Chart
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && visibleRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center font-sans text-[#787b86]">
                    No pairs match the current screener filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
