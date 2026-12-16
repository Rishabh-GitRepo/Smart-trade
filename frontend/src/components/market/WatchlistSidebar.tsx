import { useMemo, useState, type CSSProperties } from 'react';
import { Activity, Plus, Radio, RefreshCw, Search, Wifi, WifiOff, X } from 'lucide-react';
import type { MarketSymbol } from '../../services/apiClient';
import type { FeedMode, WatchlistTicker, WsConnectionStatus } from '../../hooks/useLiveMarketFeed';
import { formatPrice } from '../../utils/formatters';

interface WatchlistSidebarProps {
  open: boolean;
  width?: number;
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
  width = 224,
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
        ? { label: 'Stale', cls: 'text-amber-500 border-amber-500/35 bg-amber-500/10', Icon: Radio }
        : wsStatus === 'CONNECTING' || wsStatus === 'RECONNECTING'
          ? { label: wsStatus === 'CONNECTING' ? 'Connecting' : 'Retry', cls: 'text-amber-500 border-amber-500/35 bg-amber-500/10', Icon: Radio }
          : { label: 'Disconnected', cls: 'text-[var(--tv-text-muted)] border-[var(--tv-border)] bg-[var(--tv-bg-elevated)]', Icon: WifiOff };
  const WsIcon = wsBadge.Icon;

  const handleAdd = () => {
    if (!canAddCustom || !onAddSymbol) return;
    onAddSymbol(cleanedQuery);
    setQuery('');
  };

  return (
    <aside
      style={{ '--panel-w': `${width}px` } as CSSProperties}
      className="w-full md:w-[var(--panel-w)] shrink-0 border-b md:border-b-0 md:border-r border-[var(--tv-border)] bg-[var(--tv-bg-panel)] flex flex-col max-h-56 md:max-h-none"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--tv-border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--tv-text-primary)]">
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
              className="p-1 rounded bg-[var(--tv-bg-elevated)] border border-[var(--tv-border)] text-[var(--tv-text-secondary)] hover:text-[var(--tv-text-primary)] disabled:opacity-40"
            >
              <RefreshCw className={`w-3 h-3 ${loadingCandles ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Hide watchlist"
            className="p-1 rounded text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Legacy Mode Switch */}
      {!hideModeSwitch && (
        <div className="p-2 border-b border-[var(--tv-border)] grid grid-cols-2 gap-1 bg-[var(--tv-bg-app)]">
          <button
            type="button"
            onClick={() => onSelectMode('replay')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition ${
              feedMode === 'replay'
                ? 'bg-[#2962ff]/15 border border-[#2962ff]/50 text-[#2962ff]'
                : 'border border-transparent text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
            }`}
          >
            Engine Replay
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('live')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition ${
              feedMode === 'live'
                ? 'bg-[#089981]/15 border border-[#089981]/50 text-[#089981]'
                : 'border border-transparent text-[var(--tv-text-muted)] hover:text-[var(--tv-text-primary)]'
            }`}
          >
            Live Market
          </button>
        </div>
      )}

      {/* Search + Add Custom Symbol */}
      <div className="p-2 border-b border-[var(--tv-border)] space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--tv-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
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
            className="w-full rounded bg-[var(--tv-bg-input)] border border-[var(--tv-border)] pl-8 pr-2.5 py-1 text-xs text-[var(--tv-text-primary)] placeholder:text-[var(--tv-text-dim)] focus:outline-none focus:border-[#2962ff]"
          />
        </div>
        {canAddCustom && (
          <button
            type="button"
            onClick={handleAdd}
            className="w-full inline-flex items-center justify-center gap-1 rounded bg-[#2962ff]/15 hover:bg-[#2962ff]/25 border border-[#2962ff]/50 py-1 text-[11px] font-medium text-[#2962ff] transition"
          >
            <Plus className="w-3 h-3" />
            Add &amp; Open {cleanedQuery}
          </button>
        )}
      </div>

      {/* Watchlist Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border-subtle)]">
        {filteredSymbols.length === 0 ? (
          <div className="p-4 text-center text-xs text-[var(--tv-text-dim)]">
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
                    : 'hover:bg-[var(--tv-bg-elevated)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSymbol(item.symbol)}
                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--tv-text-primary)] truncate">
                      {item.symbol}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--tv-text-dim)]">
                      {item.baseAsset}/{item.quoteAsset}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-xs font-mono text-[var(--tv-text-primary)]">
                      {ticker?.price !== undefined ? formatPrice(ticker.price) : '—'}
                    </div>
                    <div className="text-[10px] font-mono">
                      {chg !== undefined ? (
                        <span className={chg >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                          {chg >= 0 ? '+' : ''}
                          {chg.toFixed(2)}%
                        </span>
                      ) : ticker?.fundingRate !== undefined ? (
                        <span className="text-[var(--tv-text-dim)]">
                          FR {(ticker.fundingRate * 100).toFixed(4)}%
                        </span>
                      ) : (
                        <span className="text-[var(--tv-text-dim)]">—</span>
                      )}
                    </div>
                  </div>
                </button>
                {onRemoveSymbol && symbols.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveSymbol(item.symbol)}
                    title={`Remove ${item.symbol}`}
                    className="ml-1.5 opacity-0 group-hover:opacity-100 p-0.5 rounded text-[var(--tv-text-dim)] hover:text-[#f23645] transition"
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
      <div className="px-3 py-1.5 border-t border-[var(--tv-border)] flex items-center justify-between text-[11px]">
        <span className="text-[var(--tv-text-dim)] tabular-nums">{filteredSymbols.length} pairs</span>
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
