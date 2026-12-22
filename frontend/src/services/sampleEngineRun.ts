import type {
  CandleBar,
  ChartComment,
  EngineRun,
  EquityPoint,
  IndicatorPoint,
  SkippedSignal,
  TradeRecord,
} from '../types/engine';

function computeEma(bars: CandleBar[], period: number): IndicatorPoint[] {
  const k = 2 / (period + 1);
  let ema = bars[0].close;
  return bars.map((bar, idx) => {
    ema = idx === 0 ? bar.close : bar.close * k + ema * (1 - k);
    return { time: bar.time, value: Number(ema.toFixed(2)) };
  });
}

function computeRsi(bars: CandleBar[], period = 14): IndicatorPoint[] {
  const out: IndicatorPoint[] = [];
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 0; i < bars.length; i += 1) {
    if (i === 0) {
      out.push({ time: bars[i].time, value: 50 });
      continue;
    }
    const diff = bars[i].close - bars[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }

    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs);
    out.push({ time: bars[i].time, value: Number(rsi.toFixed(2)) });
  }
  return out;
}

/**
 * Deterministic 180-bar 15m sample dataset representing a Step-1 Engine run
 * so the user can immediately test Bar Replay, Trade Reasons, and Chart Comments.
 */
export function createSampleEngineRun(): {
  run: EngineRun;
  starterComments: ChartComment[];
} {
  const stepSec = 15 * 60;
  const totalBars = 180;
  const startTime = Math.floor(Date.UTC(2025, 9, 1, 0, 0, 0) / 1000);
  const initialCapital = 100_000;

  // Deterministic seeded pseudo-market path with realistic bodies, pullbacks, wicks, and impulses.
  const bars: CandleBar[] = [];
  let price = 61_850;
  let seed = 42197;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < totalBars; i += 1) {
    let bias = 0;
    let vol = 185;
    if (i < 20) {
      bias = 12;
      vol = 120;
    } else if (i <= 76) {
      bias = 58;
      vol = 210;
    } else if (i <= 113) {
      bias = -95;
      vol = 260;
    } else if (i <= 165) {
      bias = 72;
      vol = 220;
    } else {
      bias = -140;
      vol = 310;
    }

    // Skewed mixed-sign returns so trends contain realistic pullbacks, dojis, and displacement bars.
    const u1 = nextRand();
    const u2 = nextRand();
    const normalApprox = (u1 + u2 - 1) * 1.45;
    const impulse = nextRand() > 0.88 ? (bias >= 0 ? 1.8 : -1.9) * vol : 0;
    const drift = bias + normalApprox * vol + impulse;

    const open = price;
    const close = Math.max(54_000, open + drift);
    const body = Math.abs(close - open);
    const upperWick = 18 + Math.pow(nextRand(), 1.6) * (vol * 0.9 + body * 0.35);
    const lowerWick = 18 + Math.pow(nextRand(), 1.6) * (vol * 0.9 + body * 0.35);
    const high = Math.max(open, close) + upperWick;
    const low = Math.min(open, close) - lowerWick;
    const volume = Math.round(750 + body * 9.5 + nextRand() * 980);

    bars.push({
      time: startTime + i * stepSec,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    });
    price = close;
  }

  const ema20 = computeEma(bars, 20);
  const ema50 = computeEma(bars, 50);
  const rsi14 = computeRsi(bars, 14);

  const b = (idx: number) => bars[idx];

  const trades: TradeRecord[] = [
    {
      id: 'T-001',
      side: 'long',
      entryTime: b(22).time,
      entryPrice: b(22).close,
      exitTime: b(33).time,
      exitPrice: b(33).close,
      qty: 0.4,
      fee: 19.8,
      slippage: 8.5,
      pnl: Number(((b(33).close - b(22).close) * 0.4 - 28.3).toFixed(2)),
      pnlPct: Number((((b(33).close - b(22).close) / b(22).close) * 100).toFixed(2)),
      mae: -145,
      mfe: 420,
      stopLoss: Number((b(22).close * 0.992).toFixed(2)),
      takeProfit: Number((b(22).close * 1.016).toFixed(2)),
      entryReason:
        'EMA(20) crossed above EMA(50) while RSI(14) held above 52 with 1.4x average bar volume.',
      exitReason:
        'Trailing stop triggered after 2 consecutive lower closes below EMA(20).',
      researchBasis: 'Step-1 Momentum Trend Cross (no higher-timeframe regime filter yet)',
      evidence: [
        { label: 'EMA(20) > EMA(50)', value: `${ema20[22].value} > ${ema50[22].value}`, passed: true },
        { label: 'RSI(14) Bull Zone', value: `${rsi14[22].value} (> 50)`, passed: true },
        { label: 'Volume > 1.2x SMA', value: `${b(22).volume} vol`, passed: true },
        { label: 'Higher-TF Trend Check', value: 'Not implemented in Step 1', passed: false },
      ],
      tags: ['step-1', 'trend-follow'],
    },
    {
      id: 'T-002',
      side: 'long',
      entryTime: b(42).time,
      entryPrice: b(42).close,
      exitTime: b(64).time,
      exitPrice: b(64).close,
      qty: 0.45,
      fee: 22.1,
      slippage: 11.2,
      pnl: Number(((b(64).close - b(42).close) * 0.45 - 33.3).toFixed(2)),
      pnlPct: Number((((b(64).close - b(42).close) / b(42).close) * 100).toFixed(2)),
      mae: -95,
      mfe: 910,
      stopLoss: Number((b(42).close * 0.99).toFixed(2)),
      takeProfit: Number((b(42).close * 1.022).toFixed(2)),
      entryReason:
        'Breakout close above 20-bar range high during steady expansion phase.',
      exitReason:
        'Take-profit target hit at +2.2% structural extension.',
      researchBasis: 'Volatility Expansion Breakout',
      evidence: [
        { label: '20-Bar High Breakout', value: `Close ${b(42).close}`, passed: true },
        { label: 'EMA(20) Slope', value: 'Positive (+0.31%)', passed: true },
        { label: 'RSI(14) < Overbought', value: `${rsi14[42].value} (< 75)`, passed: true },
      ],
      tags: ['step-1', 'winner'],
    },
    {
      id: 'T-003',
      side: 'long',
      entryTime: b(78).time,
      entryPrice: b(78).close,
      exitTime: b(89).time,
      exitPrice: b(89).close,
      qty: 0.5,
      fee: 24.4,
      slippage: 14.0,
      pnl: Number(((b(89).close - b(78).close) * 0.5 - 38.4).toFixed(2)),
      pnlPct: Number((((b(89).close - b(78).close) / b(78).close) * 100).toFixed(2)),
      mae: -540,
      mfe: 45,
      stopLoss: Number((b(78).close * 0.992).toFixed(2)),
      takeProfit: Number((b(78).close * 1.018).toFixed(2)),
      entryReason:
        'Bought pullback bounce near EMA(20) because Step-1 rule only checks EMA(20) > EMA(50).',
      exitReason:
        'Hard stop-loss hit (-0.8%) as downtrend impulse accelerated.',
      researchBasis: 'Step-1 Dip Buy (KNOWN WEAKNESS: ignores negative slope & distribution)',
      evidence: [
        { label: 'EMA(20) > EMA(50)', value: `${ema20[78].value} > ${ema50[78].value}`, passed: true },
        { label: 'RSI(14) > 45', value: `${rsi14[78].value}`, passed: true },
        { label: 'Regime / Exhaustion Filter', value: 'Missing in Step 1', passed: false },
      ],
      tags: ['step-1', 'failure-case', 'needs-regime-filter'],
    },
    {
      id: 'T-004',
      side: 'short',
      entryTime: b(94).time,
      entryPrice: b(94).close,
      exitTime: b(111).time,
      exitPrice: b(111).close,
      qty: 0.45,
      fee: 21.5,
      slippage: 9.8,
      pnl: Number(((b(94).close - b(111).close) * 0.45 - 31.3).toFixed(2)),
      pnlPct: Number((((b(94).close - b(111).close) / b(94).close) * 100).toFixed(2)),
      mae: -110,
      mfe: 640,
      stopLoss: Number((b(94).close * 1.008).toFixed(2)),
      takeProfit: Number((b(94).close * 0.982).toFixed(2)),
      entryReason:
        'EMA(20) crossed below EMA(50) with RSI(14) dropping under 44.',
      exitReason:
        'Exited on bullish reversal candle piercing EMA(20) to the upside.',
      researchBasis: 'Trend Breakdown Continuation',
      evidence: [
        { label: 'EMA(20) < EMA(50)', value: `${ema20[94].value} < ${ema50[94].value}`, passed: true },
        { label: 'RSI(14) Bear Zone', value: `${rsi14[94].value} (< 48)`, passed: true },
      ],
      tags: ['step-1', 'short'],
    },
    {
      id: 'T-005',
      side: 'short',
      entryTime: b(117).time,
      entryPrice: b(117).close,
      exitTime: b(125).time,
      exitPrice: b(125).close,
      qty: 0.45,
      fee: 20.9,
      slippage: 12.6,
      pnl: Number(((b(117).close - b(125).close) * 0.45 - 33.5).toFixed(2)),
      pnlPct: Number((((b(117).close - b(125).close) / b(117).close) * 100).toFixed(2)),
      mae: -460,
      mfe: 30,
      stopLoss: Number((b(117).close * 1.008).toFixed(2)),
      takeProfit: Number((b(117).close * 0.985).toFixed(2)),
      entryReason:
        'Lagged EMA(20) < EMA(50) stayed bearish while price had already formed a V-bottom.',
      exitReason:
        'Stop-loss hit as price reclaimed EMA(50) on heavy volume.',
      researchBasis: 'Lagging Moving-Average Short (no structure break confirmation)',
      evidence: [
        { label: 'EMA(20) < EMA(50)', value: `${ema20[117].value} < ${ema50[117].value}`, passed: true },
        { label: 'Price < EMA(20)', value: `Close ${b(117).close} > EMA20 ${ema20[117].value}`, passed: false },
      ],
      tags: ['step-1', 'failure-case', 'lagging-signal'],
    },
    {
      id: 'T-006',
      side: 'long',
      entryTime: b(132).time,
      entryPrice: b(132).close,
      exitTime: b(161).time,
      exitPrice: b(161).close,
      qty: 0.5,
      fee: 24.8,
      slippage: 10.2,
      pnl: Number(((b(161).close - b(132).close) * 0.5 - 35.0).toFixed(2)),
      pnlPct: Number((((b(161).close - b(132).close) / b(132).close) * 100).toFixed(2)),
      mae: -120,
      mfe: 880,
      stopLoss: Number((b(132).close * 0.992).toFixed(2)),
      takeProfit: Number((b(132).close * 1.022).toFixed(2)),
      entryReason:
        'EMA(20) > EMA(50) golden cross confirmed on bar close with rising RSI(14).',
      exitReason:
        'End-of-session momentum exit as RSI divergence appeared near upper band.',
      researchBasis: 'Step-1 Momentum Trend Cross',
      evidence: [
        { label: 'EMA(20) > EMA(50)', value: `${ema20[132].value} > ${ema50[132].value}`, passed: true },
        { label: 'RSI(14) > 52', value: `${rsi14[132].value}`, passed: true },
        { label: 'Bar Confirmed', value: 'barstate.isconfirmed = true', passed: true },
      ],
      tags: ['step-1', 'winner'],
    },
  ];

  const skippedSignals: SkippedSignal[] = [
    {
      id: 'SKIP-001',
      time: b(56).time,
      side: 'long',
      reason: 'Max concurrent open positions (1) reached while T-002 was still active.',
      ruleBlockedBy: 'RiskGuard.maxOpenPositions',
    },
    {
      id: 'SKIP-002',
      time: b(146).time,
      side: 'long',
      reason: 'Already holding T-006; pyramiding disabled in Step 1.',
      ruleBlockedBy: 'PositionSizer.noPyramiding',
    },
  ];

  const pnlByExit = new Map<number, number>();
  for (const t of trades) {
    pnlByExit.set(t.exitTime, (pnlByExit.get(t.exitTime) ?? 0) + t.pnl);
  }

  let equity = initialCapital;
  let peak = initialCapital;
  const equityCurve: EquityPoint[] = bars.map((bar) => {
    equity += pnlByExit.get(bar.time) ?? 0;
    if (equity > peak) peak = equity;
    const drawdownPct = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    return {
      time: bar.time,
      equity: Number(equity.toFixed(2)),
      drawdownPct: Number(drawdownPct.toFixed(2)),
    };
  });

  const run: EngineRun = {
    runId: 'step1-demo-btcusdt-15m',
    engineVersion: 'Step 1 / 7',
    strategyName: 'Momentum EMA Cross + RSI (Demo)',
    symbol: 'BTCUSDT',
    timeframe: '15m',
    initialCapital,
    bars,
    indicators: [
      { id: 'ema20', name: 'EMA 20', color: '#38bdf8', pane: 'price', points: ema20 },
      { id: 'ema50', name: 'EMA 50', color: '#f59e0b', pane: 'price', points: ema50 },
      { id: 'rsi14', name: 'RSI 14', color: '#a855f7', pane: 'sub', points: rsi14 },
    ],
    trades,
    skippedSignals,
    equityCurve,
  };

  const starterComments: ChartComment[] = [
    {
      id: 'cmt-seed-1',
      runId: run.runId,
      time: b(78).time,
      price: b(78).close,
      tradeId: 'T-003',
      category: 'bug',
      text: 'Why did the engine enter LONG right as momentum rolled over? Step 2 needs a slope/regime filter before taking dip buys.',
      engineReply:
        'Logged evidence shows EMA(20) > EMA(50) was still true from the prior rally, even though price momentum had inverted. Add an EMA(20) slope > 0 gate.',
      createdAt: '2026-12-14T08:00:00Z',
      resolved: false,
    },
    {
      id: 'cmt-seed-2',
      runId: run.runId,
      time: b(117).time,
      price: b(117).close,
      tradeId: 'T-005',
      category: 'question',
      text: 'Why did it short here when price had already closed above EMA(20)?',
      createdAt: '2026-12-14T08:15:00Z',
      resolved: false,
    },
  ];

  return { run, starterComments };
}

/**
 * Evaluates strictly causal EMA(20)/EMA(50) + RSI(14) signals over a full
 * historical candle series so Strategy Engine supports 1,000+ live Binance bars
 * and any timeframe (`1m`, `5m`, `15m`, `1h`, `4h`, `1d`) without look-ahead bias.
 */
export function buildCausalEngineRunFromBars(params: {
  symbol: string;
  timeframe: string;
  bars: CandleBar[];
  initialCapital?: number;
  strategyName?: string;
  engineVersion?: string;
  runId?: string;
}): EngineRun {
  const {
    symbol,
    timeframe,
    bars,
    initialCapital = 100_000,
    strategyName = 'Momentum EMA Cross + RSI',
    engineVersion = 'Causal Engine',
    runId = `live-${symbol.toLowerCase()}-${timeframe}`,
  } = params;

  if (bars.length === 0) {
    return {
      runId,
      engineVersion,
      strategyName,
      symbol,
      timeframe,
      initialCapital,
      bars: [],
      indicators: [],
      trades: [],
      skippedSignals: [],
      equityCurve: [],
    };
  }

  const ema20 = computeEma(bars, 20);
  const ema50 = computeEma(bars, 50);
  const rsi14 = computeRsi(bars, 14);

  const trades: TradeRecord[] = [];
  const skippedSignals: SkippedSignal[] = [];

  interface OpenPos {
    side: 'long' | 'short';
    entryIdx: number;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    qty: number;
    mae: number;
    mfe: number;
    entryReason: string;
    evidence: TradeRecord['evidence'];
  }

  let open: OpenPos | null = null;
  let tradeSeq = 1;
  let skipSeq = 1;

  for (let i = 51; i < bars.length; i += 1) {
    const bar = bars[i];
    const prevE20 = ema20[i - 1].value;
    const prevE50 = ema50[i - 1].value;
    const currE20 = ema20[i].value;
    const currE50 = ema50[i].value;
    const currRsi = rsi14[i].value;

    const crossedBull = prevE20 <= prevE50 && currE20 > currE50;
    const crossedBear = prevE20 >= prevE50 && currE20 < currE50;

    if (open) {
      const unrealMove = open.side === 'long' ? bar.low - open.entryPrice : open.entryPrice - bar.high;
      const favMove = open.side === 'long' ? bar.high - open.entryPrice : open.entryPrice - bar.low;
      open.mae = Math.min(open.mae, Number((unrealMove * open.qty).toFixed(2)));
      open.mfe = Math.max(open.mfe, Number((favMove * open.qty).toFixed(2)));

      if ((open.side === 'long' && crossedBull) || (open.side === 'short' && crossedBear)) {
        skippedSignals.push({
          id: `SKIP-${String(skipSeq++).padStart(3, '0')}`,
          time: bar.time,
          side: open.side,
          reason: `Already holding ${open.side.toUpperCase()} position; pyramiding disabled.`,
          ruleBlockedBy: 'PositionSizer.noPyramiding',
        });
      }

      let exitPrice: number | null = null;
      let exitReason = '';

      if (open.side === 'long') {
        if (bar.low <= open.stopLoss) {
          exitPrice = open.stopLoss;
          exitReason = 'Protective stop-loss (-1.2%) hit intrabar.';
        } else if (bar.high >= open.takeProfit) {
          exitPrice = open.takeProfit;
          exitReason = 'Take-profit target (+2.4%, 2.0R) achieved.';
        } else if (crossedBear) {
          exitPrice = bar.close;
          exitReason = 'EMA(20) crossed below EMA(50) trend exit.';
        }
      } else {
        if (bar.high >= open.stopLoss) {
          exitPrice = open.stopLoss;
          exitReason = 'Protective stop-loss (-1.2%) hit intrabar.';
        } else if (bar.low <= open.takeProfit) {
          exitPrice = open.takeProfit;
          exitReason = 'Take-profit target (+2.4%, 2.0R) achieved.';
        } else if (crossedBull) {
          exitPrice = bar.close;
          exitReason = 'EMA(20) crossed above EMA(50) trend exit.';
        }
      }

      if (exitPrice !== null) {
        const grossPnl =
          open.side === 'long'
            ? (exitPrice - open.entryPrice) * open.qty
            : (open.entryPrice - exitPrice) * open.qty;
        const notional = open.entryPrice * open.qty;
        const fee = Number((notional * 0.0008).toFixed(2));
        const slippage = Number((notional * 0.0003).toFixed(2));
        const pnl = Number((grossPnl - fee - slippage).toFixed(2));
        const pnlPct = Number(((pnl / Math.max(notional, 1)) * 100).toFixed(2));

        trades.push({
          id: `T-${String(tradeSeq++).padStart(3, '0')}`,
          side: open.side,
          entryTime: bars[open.entryIdx].time,
          entryPrice: Number(open.entryPrice.toFixed(4)),
          exitTime: bar.time,
          exitPrice: Number(exitPrice.toFixed(4)),
          qty: open.qty,
          fee,
          slippage,
          pnl,
          pnlPct,
          mae: open.mae,
          mfe: open.mfe,
          stopLoss: Number(open.stopLoss.toFixed(4)),
          takeProfit: Number(open.takeProfit.toFixed(4)),
          entryReason: open.entryReason,
          exitReason,
          researchBasis: `${strategyName} (${symbol} ${timeframe})`,
          evidence: open.evidence,
          tags: [timeframe, open.side, pnl >= 0 ? 'winner' : 'loser'],
        });
        open = null;
      }
      continue;
    }

    if (i >= bars.length - 2) continue;

    if (crossedBull && currRsi >= 46) {
      const entryPrice = bar.close;
      const qty = Number(((initialCapital * 0.25) / Math.max(entryPrice, 0.0001)).toFixed(4));
      open = {
        side: 'long',
        entryIdx: i,
        entryPrice,
        stopLoss: entryPrice * 0.988,
        takeProfit: entryPrice * 1.024,
        qty,
        mae: 0,
        mfe: 0,
        entryReason: `EMA(20) crossed above EMA(50) (${currE20} > ${currE50}) with RSI(14) at ${currRsi}.`,
        evidence: [
          { label: 'EMA(20) > EMA(50)', value: `${currE20} > ${currE50}`, passed: true },
          { label: 'RSI(14) >= 46', value: `${currRsi}`, passed: true },
          { label: 'Candle Close Confirmed', value: 'True', passed: true },
        ],
      };
    } else if (crossedBear && currRsi <= 54) {
      const entryPrice = bar.close;
      const qty = Number(((initialCapital * 0.25) / Math.max(entryPrice, 0.0001)).toFixed(4));
      open = {
        side: 'short',
        entryIdx: i,
        entryPrice,
        stopLoss: entryPrice * 1.012,
        takeProfit: entryPrice * 0.976,
        qty,
        mae: 0,
        mfe: 0,
        entryReason: `EMA(20) crossed below EMA(50) (${currE20} < ${currE50}) with RSI(14) at ${currRsi}.`,
        evidence: [
          { label: 'EMA(20) < EMA(50)', value: `${currE20} < ${currE50}`, passed: true },
          { label: 'RSI(14) <= 54', value: `${currRsi}`, passed: true },
          { label: 'Candle Close Confirmed', value: 'True', passed: true },
        ],
      };
    }
  }

  const pnlByExit = new Map<number, number>();
  for (const t of trades) {
    pnlByExit.set(t.exitTime, (pnlByExit.get(t.exitTime) ?? 0) + t.pnl);
  }

  let equity = initialCapital;
  let peak = initialCapital;
  const equityCurve: EquityPoint[] = bars.map((bar) => {
    equity += pnlByExit.get(bar.time) ?? 0;
    if (equity > peak) peak = equity;
    const drawdownPct = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    return {
      time: bar.time,
      equity: Number(equity.toFixed(2)),
      drawdownPct: Number(drawdownPct.toFixed(2)),
    };
  });

  return {
    runId,
    engineVersion,
    strategyName: `${strategyName} (${timeframe})`,
    symbol,
    timeframe,
    initialCapital,
    bars,
    indicators: [
      { id: 'ema20', name: 'EMA 20', color: '#38bdf8', pane: 'price', points: ema20 },
      { id: 'ema50', name: 'EMA 50', color: '#f59e0b', pane: 'price', points: ema50 },
      { id: 'rsi14', name: 'RSI 14', color: '#a855f7', pane: 'sub', points: rsi14 },
    ],
    trades,
    skippedSignals,
    equityCurve,
  };
}
