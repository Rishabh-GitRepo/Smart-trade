import { useMemo, useState } from 'react';
import { Activity, Radio, RefreshCw, Search, Wifi, WifiOff, X } from 'lucide-react';
import type { MarketSymbol } from '../../services/apiClient';
import type { FeedMode, WatchlistTicker, WsConnectionStatus } from '../../hooks/useLiveMarketFeed';
import { formatPrice } from '../../utils/formatters';

interface WatchlistSidebarProps {
  open: boolean;
  feedMode: FeedMode;
  hideModeSwitch?: boolean;
  symbols: MarketSymbol[];
  selectedSymbol: string;
  wsStatus: WsConnectionStatus;
  tickers: Record<string, WatchlistTicker>;
  loadingCandles: boolean;
  onSelectMode: (mode: FeedMode) => void;
  onSelectSymbol: (symbol: string) => void;
  onRefreshCandles: () => void;
  onClose: () => void;
}

export function WatchlistSidebar({
  open,
  feedMode,
  hideModeSwitch = false,
  symbols,
  selectedSymbol,
  wsStatus,
  tickers,
  loadingCandles,
  onSelectMode,
  onSelectSymbol,
  onRefreshCandles,
  onClose,
}: WatchlistSidebarProps) {
  const [query, setQuery] = useState('');

  const filteredSymbols = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return symbols;
    return symbols.filter(
      (s) =>
        s.symbol.toUpperCase().includes(q) ||
        s.baseAsset.toUpperCase().includes(q) ||
        s.exchange.toUpperCase().includes(q),
    );
  }, [symbols, query]);

  if (!open) return null;

  const wsBadge =
    wsStatus === 'CONNECTED'
      ? { label: 'WS Live', cls: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10', Icon: Wifi }
      : wsStatus === 'CONNECTING' || wsStatus === 'RECONNECTING'
        ? { label: wsStatus === 'CONNECTING' ? 'WS Connecting' : 'WS Retry', cls: 'text-amber-300 border-amber-500/35 bg-amber-500/10', Icon: Radio }
        : { label: 'WS Idle', cls: 'text-slate-400 border-[#263044] bg-[#141a26]', Icon: WifiOff };
  const WsIcon = wsBadge.Icon;

  return (
    <aside className="w-full md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-[#2a2e39] bg-[#131722] flex flex-col max-h-56 md:max-h-none">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#1e2536] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Activity className="w-3.5 h-3.5 text-sky-400" />
          Watchlist & Feed
        </div>
        <div className="flex items-center gap-1.5">
          {feedMode === 'live' && (
            <button
              type="button"
              onClick={onRefreshCandles}
              disabled={loadingCandles}
              title="Reload PostgreSQL candles"
              className="p-1 rounded bg-[#141a26] border border-[#263044] text-slate-300 hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`w-3 h-3 ${loadingCandles ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Hide watchlist"
            className="p-1 rounded text-slate-400 hover:text-slate-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Switch */}
      {!hideModeSwitch && (
        <div className="p-2 border-b border-[#1e2536] grid grid-cols-2 gap-1 bg-[#0f131b]">
        <button
          type="button"
          onClick={() => onSelectMode('replay')}
          className={`px-2 py-1 rounded text-[11px] font-medium transition ${
            feedMode === 'replay'
              ? 'bg-sky-500/20 border border-sky-500/40 text-sky-200'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Engine Replay
        </button>
        <button
          type="button"
          onClick={() => onSelectMode('live')}
          className={`px-2 py-1 rounded text-[11px] font-medium transition ${
            feedMode === 'live'
              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-200'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Live Market
        </button>
        </div>
      )}

      {/* Search */}
      <div className="p-2 border-b border-[#1e2536]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol (BTC, ETH, SOL)..."
            className="w-full rounded bg-[#141a26] border border-[#263044] pl-8 pr-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
          />
        </div>
      </div>

      {/* Watchlist Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#151b28]">
        {filteredSymbols.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500">
            No matching perpetual symbols.
          </div>
        ) : (
          filteredSymbols.map((item) => {
            const active = feedMode === 'live' && item.symbol === selectedSymbol;
            const ticker = tickers[item.symbol];
            return (
              <button
                key={`${item.exchange}:${item.symbol}`}
                type="button"
                onClick={() => onSelectSymbol(item.symbol)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition ${
                  active
                    ? 'bg-sky-500/12 border-l-2 border-l-sky-400'
                    : 'hover:bg-[#131926]'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-100">{item.symbol}</div>
                  <div className="text-[10px] font-mono text-slate-500">{item.exchange}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono text-slate-200">
                    {ticker?.price !== undefined ? formatPrice(ticker.price) : '—'}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {ticker?.fundingRate !== undefined
                      ? `FR ${(ticker.fundingRate * 100).toFixed(4)}%`
                      : item.baseAsset}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Footer WebSocket state */}
      <div className="px-3 py-1.5 border-t border-[#1e2536] flex items-center justify-between text-[11px]">
        <span className="text-slate-500">{filteredSymbols.length} pairs</span>
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[10px] ${wsBadge.cls}`}
        >
          <WsIcon className="w-3 h-3" />
          {wsBadge.label}
        </span>
      </div>
    </aside>
  );
}
