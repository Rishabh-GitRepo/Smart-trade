import type {
  CandleBar,
  DecisionEvidence,
  EngineRun,
  EquityPoint,
  IndicatorSeries,
  SkippedSignal,
  TradeRecord,
  TradeSide,
} from '../types/engine';

/**
 * Normalizes Unix seconds, Unix milliseconds, or ISO date strings to UTC Unix seconds.
 */
export function normalizeTimestamp(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Values > 1e11 are treated as milliseconds.
    return raw > 1e11 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      return num > 1e11 ? Math.floor(num / 1000) : Math.floor(num);
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return Math.floor(parsed / 1000);
    }
  }
  throw new Error(`Invalid timestamp value: ${String(raw)}`);
}

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asSide(raw: unknown): TradeSide {
  const s = String(raw ?? 'long').toLowerCase();
  return s === 'short' || s === 'sell' ? 'short' : 'long';
}

function normalizeEvidence(raw: unknown): DecisionEvidence[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((item) => {
    const obj = item as Record<string, unknown>;
    return {
      label: String(obj.label ?? obj.rule ?? 'Check'),
      value: String(obj.value ?? obj.detail ?? ''),
      passed: Boolean(obj.passed ?? true),
    };
  });
}

function normalizeTrade(raw: Record<string, unknown>, idx: number): TradeRecord {
  const entryTime = normalizeTimestamp(raw.entryTime ?? raw.entry_time ?? raw.openTime ?? raw.open_time);
  const exitTime = normalizeTimestamp(raw.exitTime ?? raw.exit_time ?? raw.closeTime ?? raw.close_time ?? entryTime);
  const entryPrice = asNumber(raw.entryPrice ?? raw.entry_price ?? raw.openPrice);
  const exitPrice = asNumber(raw.exitPrice ?? raw.exit_price ?? raw.closePrice);
  const qty = asNumber(raw.qty ?? raw.quantity ?? raw.size ?? 1, 1);
  const fee = asNumber(raw.fee ?? raw.commission ?? 0);
  const slippage = asNumber(raw.slippage ?? 0);
  const side = asSide(raw.side ?? raw.direction);

  const rawPnl = raw.pnl ?? raw.netPnl ?? raw.net_pnl;
  const computedPnl =
    side === 'long'
      ? (exitPrice - entryPrice) * qty - fee - slippage
      : (entryPrice - exitPrice) * qty - fee - slippage;
  const pnl = rawPnl !== undefined ? asNumber(rawPnl) : computedPnl;
  const notional = entryPrice * qty;
  const rawPnlPct = raw.pnlPct ?? raw.pnl_pct;
  const pnlPct =
    rawPnlPct !== undefined
      ? asNumber(rawPnlPct)
      : notional > 0
        ? (pnl / notional) * 100
        : 0;

  return {
    id: String(raw.id ?? `trade-${idx + 1}`),
    side,
    entryTime,
    entryPrice,
    exitTime,
    exitPrice,
    qty,
    fee,
    slippage,
    pnl,
    pnlPct,
    mae: raw.mae !== undefined ? asNumber(raw.mae) : undefined,
    mfe: raw.mfe !== undefined ? asNumber(raw.mfe) : undefined,
    stopLoss: raw.stopLoss !== undefined || raw.stop_loss !== undefined ? asNumber(raw.stopLoss ?? raw.stop_loss) : undefined,
    takeProfit: raw.takeProfit !== undefined || raw.take_profit !== undefined ? asNumber(raw.takeProfit ?? raw.take_profit) : undefined,
    entryReason: String(
      raw.entryReason ??
        raw.entry_reason ??
        raw.reason ??
        'No entry reason logged by engine.',
    ),
    exitReason: String(
      raw.exitReason ??
        raw.exit_reason ??
        'No exit reason logged by engine.',
    ),
    researchBasis:
      raw.researchBasis !== undefined || raw.research_basis !== undefined
        ? String(raw.researchBasis ?? raw.research_basis)
        : undefined,
    evidence: normalizeEvidence(raw.evidence ?? raw.checks),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : undefined,
  };
}

function buildFallbackEquityCurve(
  bars: CandleBar[],
  trades: TradeRecord[],
  initialCapital: number,
): EquityPoint[] {
  const pnlByExit = new Map<number, number>();
  for (const t of trades) {
    pnlByExit.set(t.exitTime, (pnlByExit.get(t.exitTime) ?? 0) + t.pnl);
  }

  let equity = initialCapital;
  let peak = initialCapital;
  return bars.map((bar) => {
    equity += pnlByExit.get(bar.time) ?? 0;
    if (equity > peak) peak = equity;
    const drawdownPct = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    return { time: bar.time, equity, drawdownPct };
  });
}

function normalizeIndicators(rawIndicators: unknown): IndicatorSeries[] {
  if (!rawIndicators) return [];

  if (Array.isArray(rawIndicators)) {
    return rawIndicators.map((item, idx) => {
      const obj = item as Record<string, unknown>;
      const pts = Array.isArray(obj.points) ? obj.points : Array.isArray(obj.data) ? obj.data : [];
      return {
        id: String(obj.id ?? `ind-${idx}`),
        name: String(obj.name ?? `Indicator ${idx + 1}`),
        color: String(obj.color ?? '#2962ff'),
        pane: obj.pane === 'sub' ? 'sub' : 'price',
        points: pts
          .map((p) => {
            const pt = p as Record<string, unknown>;
            return {
              time: normalizeTimestamp(pt.time),
              value: asNumber(pt.value),
            };
          })
          .sort((a, b) => a.time - b.time),
      };
    });
  }

  if (typeof rawIndicators === 'object') {
    const palette = ['#38bdf8', '#f59e0b', '#a855f7', '#ec4899'];
    return Object.entries(rawIndicators as Record<string, unknown>).map(([key, pts], idx) => ({
      id: key,
      name: key,
      color: palette[idx % palette.length],
      pane: key.toLowerCase().includes('rsi') || key.toLowerCase().includes('macd') ? 'sub' : 'price',
      points: Array.isArray(pts)
        ? pts
            .map((p) => {
              const pt = p as Record<string, unknown>;
              return {
                time: normalizeTimestamp(pt.time),
                value: asNumber(pt.value),
              };
            })
            .sort((a, b) => a.time - b.time)
        : [],
    }));
  }

  return [];
}

/**
 * Parses a Step-1..7 engine JSON export (accepting both camelCase and snake_case keys).
 */
export function parseEngineJson(jsonText: string, fileName = 'engine-run.json'): EngineRun {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  const rawBars = (parsed.bars ?? parsed.candles ?? parsed.ohlcv) as unknown;
  if (!Array.isArray(rawBars) || rawBars.length === 0) {
    throw new Error('JSON must contain a non-empty "bars" (or "candles"/"ohlcv") array.');
  }

  const barMap = new Map<number, CandleBar>();
  for (const item of rawBars) {
    const b = item as Record<string, unknown>;
    const time = normalizeTimestamp(b.time ?? b.timestamp ?? b.date);
    barMap.set(time, {
      time,
      open: asNumber(b.open),
      high: asNumber(b.high),
      low: asNumber(b.low),
      close: asNumber(b.close),
      volume: b.volume !== undefined ? asNumber(b.volume) : undefined,
    });
  }
  const bars = Array.from(barMap.values()).sort((a, b) => a.time - b.time);

  const rawTrades = Array.isArray(parsed.trades) ? parsed.trades : [];
  const trades = rawTrades
    .map((t, idx) => normalizeTrade(t as Record<string, unknown>, idx))
    .sort((a, b) => a.entryTime - b.entryTime);

  const initialCapital = asNumber(parsed.initialCapital ?? parsed.initial_capital ?? 100_000, 100_000);

  const rawEquity = parsed.equityCurve ?? parsed.equity_curve;
  const equityCurve: EquityPoint[] = Array.isArray(rawEquity) && rawEquity.length > 0
    ? rawEquity
        .map((pt) => {
          const e = pt as Record<string, unknown>;
          return {
            time: normalizeTimestamp(e.time ?? e.timestamp),
            equity: asNumber(e.equity),
            drawdownPct: asNumber(e.drawdownPct ?? e.drawdown_pct ?? 0),
          };
        })
        .sort((a, b) => a.time - b.time)
    : buildFallbackEquityCurve(bars, trades, initialCapital);

  const rawSkipped = Array.isArray(parsed.skippedSignals ?? parsed.skipped_signals)
    ? ((parsed.skippedSignals ?? parsed.skipped_signals) as Record<string, unknown>[])
    : [];
  const skippedSignals: SkippedSignal[] = rawSkipped.map((s, idx) => ({
    id: String(s.id ?? `skip-${idx + 1}`),
    time: normalizeTimestamp(s.time ?? s.timestamp),
    side: asSide(s.side),
    reason: String(s.reason ?? 'Filtered by engine rule'),
    ruleBlockedBy: s.ruleBlockedBy !== undefined || s.rule_blocked_by !== undefined
      ? String(s.ruleBlockedBy ?? s.rule_blocked_by)
      : undefined,
  }));

  return {
    runId: String(parsed.runId ?? parsed.run_id ?? fileName.replace(/\.[^.]+$/, '')),
    engineVersion: String(parsed.engineVersion ?? parsed.engine_version ?? 'Step 1 / 7'),
    strategyName: String(parsed.strategyName ?? parsed.strategy_name ?? 'Custom Strategy'),
    symbol: String(parsed.symbol ?? 'UNKNOWN'),
    timeframe: String(parsed.timeframe ?? '15m'),
    initialCapital,
    bars,
    indicators: normalizeIndicators(parsed.indicators),
    trades,
    skippedSignals,
    equityCurve,
  };
}

/**
 * Parses an OHLCV CSV (columns: time/date, open, high, low, close, volume?) into an EngineRun.
 */
export function parseOhlcvCsv(csvText: string, fileName = 'candles.csv'): EngineRun {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one candle row.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const timeIdx = col(['time', 'timestamp', 'date', 'datetime']);
  const openIdx = col(['open', 'o']);
  const highIdx = col(['high', 'h']);
  const lowIdx = col(['low', 'l']);
  const closeIdx = col(['close', 'c']);
  const volIdx = col(['volume', 'vol', 'v']);

  if (timeIdx === -1 || openIdx === -1 || highIdx === -1 || lowIdx === -1 || closeIdx === -1) {
    throw new Error('CSV header must contain time/date, open, high, low, and close columns.');
  }

  const barMap = new Map<number, CandleBar>();
  for (let i = 1; i < lines.length; i += 1) {
    const cells = lines[i].split(',').map((c) => c.trim());
    if (cells.length < 5) continue;
    const time = normalizeTimestamp(cells[timeIdx]);
    barMap.set(time, {
      time,
      open: asNumber(cells[openIdx]),
      high: asNumber(cells[highIdx]),
      low: asNumber(cells[lowIdx]),
      close: asNumber(cells[closeIdx]),
      volume: volIdx !== -1 ? asNumber(cells[volIdx]) : undefined,
    });
  }

  const bars = Array.from(barMap.values()).sort((a, b) => a.time - b.time);
  if (bars.length === 0) {
    throw new Error('No valid OHLCV rows were parsed from CSV.');
  }

  const initialCapital = 100_000;
  return {
    runId: fileName.replace(/\.[^.]+$/, ''),
    engineVersion: 'CSV Import',
    strategyName: 'Raw Candle Inspection',
    symbol: fileName.replace(/\.[^.]+$/, '').toUpperCase(),
    timeframe: '15m',
    initialCapital,
    bars,
    indicators: [],
    trades: [],
    skippedSignals: [],
    equityCurve: buildFallbackEquityCurve(bars, [], initialCapital),
  };
}
