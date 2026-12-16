import { useMemo, useState } from 'react';
import { Activity, Plus, Radio, RefreshCw, Search, Wifi, WifiOff, X } from 'lucide-react';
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
  onAddSymbol?: (symbol: string) => void;
  onRemoveSymbol?: (symbol: string) => void;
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
  onAddSymbol,
  onRemoveSymbol,
  onRefreshCandles,
  onClose,
}: WatchlistSidebarProps) {
  const [query, setQuery] = useState('');

  const cleanedQuery = query.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  const filteredSymbols = useMemo(() => {
    if (!cleanedQuery) return symbols;
    return symbols.filter(
      (s) =>
        s.symbol.toUpperCase().includes(cleanedQuery) ||
        s.baseAsset.toUpperCase().includes(cleanedQuery) ||
        s.exchange.toUpperCase().includes(cleanedQuery),
    );
  }, [symbols, cleanedQuery]);

  const canAddCustom =
    Boolean(onAddSymbol) &&
    cleanedQuery.length >= 3 &&
    !symbols.some((s) => s.symbol === cleanedQuery);

  if (!open) return null;

  const wsBadge =
    wsStatus === 'CONNECTED'
      ? { label: 'Connected', cls: 'text-[#089981] border-[#089981]/35 bg-[#089981]/10', Icon: Wifi }
      : wsStatus === 'STALE'
        ? { label: 'Stale', cls: 'text-amber-300 border-amber-500/35 bg-amber-500/10', Icon: Radio }
        : wsStatus === 'CONNECTING' || wsStatus === 'RECONNECTING'
          ? { label: wsStatus === 'CONNECTING' ? 'Connecting' : 'Retry', cls: 'text-amber-300 border-amber-500/35 bg-amber-500/10', Icon: Radio }
          : { label: 'Disconnected', cls: 'text-[#9598a1] border-[#2a2e39] bg-[#1e222d]', Icon: WifiOff };
  const WsIcon = wsBadge.Icon;

  const handleAdd = () => {
    if (!canAddCustom || !onAddSymbol) return;
    onAddSymbol(cleanedQuery);
    setQuery('');
  };

  return (
    <aside className="w-full md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-[#2a2e39] bg-[#131722] flex flex-col max-h-56 md:max-h-none">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#2a2e39] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Activity className="w-3.5 h-3.5 text-[#2962ff]" />
          Watchlist
        </div>
        <div className="flex items-center gap-1.5">
          {feedMode === 'live' && (
            <button
              type="button"
              onClick={onRefreshCandles}
              disabled={loadingCandles}
              title="Refresh market candles"
              className="p-1 rounded bg-[#1e222d] border border-[#2a2e39] text-slate-300 hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`w-3 h-3 ${loadingCandles ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Hide watchlist"
            className="p-1 rounded text-[#9598a1] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Legacy Mode Switch */}
      {!hideModeSwitch && (
        <div className="p-2 border-b border-[#2a2e39] grid grid-cols-2 gap-1 bg-[#0c1018]">
          <button
            type="button"
            onClick={() => onSelectMode('replay')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition ${
              feedMode === 'replay'
                ? 'bg-[#2962ff]/20 border border-[#2962ff]/40 text-blue-200'
                : 'border border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            Engine Replay
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('live')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition ${
              feedMode === 'live'
                ? 'bg-[#089981]/20 border border-[#089981]/40 text-emerald-200'
                : 'border border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            Live Market
          </button>
        </div>
      )}

      {/* Search + Add Custom Symbol */}
      <div className="p-2 border-b border-[#2a2e39] space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#787b86] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canAddCustom) {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Search or add (e.g. LINKUSDT)"
            className="w-full rounded bg-[#0c1018] border border-[#2a2e39] pl-8 pr-2.5 py-1 text-xs text-slate-100 placeholder:text-[#787b86] focus:outline-none focus:border-[#2962ff]"
          />
        </div>
        {canAddCustom && (
          <button
            type="button"
            onClick={handleAdd}
            className="w-full inline-flex items-center justify-center gap-1 rounded bg-[#2962ff]/20 hover:bg-[#2962ff]/30 border border-[#2962ff]/50 py-1 text-[11px] font-medium text-blue-200 transition"
          >
            <Plus className="w-3 h-3" />
            Add &amp; Open {cleanedQuery}
          </button>
        )}
      </div>

      {/* Watchlist Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#1e222d]">
        {filteredSymbols.length === 0 ? (
          <div className="p-4 text-center text-xs text-[#787b86]">
            Press Enter or Add to load {cleanedQuery || 'symbol'}.
          </div>
        ) : (
          filteredSymbols.map((item) => {
            const active = feedMode === 'live' && item.symbol === selectedSymbol;
            const ticker = tickers[item.symbol];
            const chg = ticker?.changePct24h;
            return (
              <div
                key={`${item.exchange}:${item.symbol}`}
                className={`group flex items-center justify-between px-3 py-2 transition ${
                  active
                    ? 'bg-[#2962ff]/12 border-l-2 border-l-[#2962ff]'
                    : 'hover:bg-[#1e222d]/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSymbol(item.symbol)}
                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {item.symbol}
                    </div>
                    <div className="text-[10px] font-mono text-[#787b86]">
                      {item.baseAsset}/{item.quoteAsset}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-xs font-mono text-slate-100">
                      {ticker?.price !== undefined ? formatPrice(ticker.price) : '—'}
                    </div>
                    <div className="text-[10px] font-mono">
                      {chg !== undefined ? (
                        <span className={chg >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                          {chg >= 0 ? '+' : ''}
                          {chg.toFixed(2)}%
                        </span>
                      ) : ticker?.fundingRate !== undefined ? (
                        <span className="text-[#787b86]">
                          FR {(ticker.fundingRate * 100).toFixed(4)}%
                        </span>
                      ) : (
                        <span className="text-[#787b86]">live</span>
                      )}
                    </div>
                  </div>
                </button>
                {onRemoveSymbol && symbols.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveSymbol(item.symbol)}
                    title={`Remove ${item.symbol}`}
                    className="ml-1.5 opacity-0 group-hover:opacity-100 p-0.5 rounded text-[#787b86] hover:text-[#f23645] transition"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer WebSocket state */}
      <div className="px-3 py-1.5 border-t border-[#2a2e39] flex items-center justify-between text-[11px]">
        <span className="text-[#787b86] tabular-nums">{filteredSymbols.length} pairs</span>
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
