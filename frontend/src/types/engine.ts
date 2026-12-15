export type TradeSide = 'long' | 'short';

export interface CandleBar {
  /** Unix timestamp in seconds (UTC). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface IndicatorPoint {
  time: number;
  value: number;
  color?: string;
}

export interface IndicatorSeries {
  id: string;
  name: string;
  color: string;
  /** 'price' overlays on main candles; 'sub' renders in an oscillator sub-pane. */
  pane: 'price' | 'sub';
  /** Optional grouping key so RSI, MACD, and ATR each render in separate sub-panes. */
  paneId?: string;
  /** Defaults to 'line'; 'histogram' renders bars (e.g., MACD histogram). */
  kind?: 'line' | 'histogram';
  points: IndicatorPoint[];
}

export interface FvgZone {
  id: string;
  direction: 'bullish' | 'bearish';
  startTime: number;
  endTime: number;
  top: number;
  bottom: number;
  mitigated: boolean;
}

export type KillzoneName = 'Asia' | 'London' | 'NY_AM' | 'NY_PM';

export interface SessionSpan {
  id: string;
  name: KillzoneName;
  startTime: number;
  endTime: number;
  color: string;
}

export interface IndicatorConfig {
  volume: boolean;
  emaFast: { enabled: boolean; period: number; color: string };
  emaSlow: { enabled: boolean; period: number; color: string };
  sma: { enabled: boolean; period: number; color: string };
  rsi: { enabled: boolean; period: number; color: string };
  macd: { enabled: boolean; fast: number; slow: number; signal: number };
  atr: { enabled: boolean; period: number; color: string };
  fvg: { enabled: boolean; showMitigated: boolean };
  killzones: { enabled: boolean };
}

export interface DecisionEvidence {
  label: string;
  value: string;
  passed: boolean;
}

export interface TradeRecord {
  id: string;
  side: TradeSide;
  entryTime: number;
  entryPrice: number;
  exitTime: number;
  exitPrice: number;
  qty: number;
  fee: number;
  slippage: number;
  pnl: number;
  pnlPct: number;
  mae?: number;
  mfe?: number;
  stopLoss?: number;
  takeProfit?: number;
  /** Plain-English explanation of why the engine opened this trade. */
  entryReason: string;
  /** Plain-English explanation of why the engine closed this trade. */
  exitReason: string;
  /** Underlying research thesis or signal family that produced this trade. */
  researchBasis?: string;
  /** Structured rule/indicator checks captured at decision time. */
  evidence?: DecisionEvidence[];
  tags?: string[];
}

export interface SkippedSignal {
  id: string;
  time: number;
  side: TradeSide;
  reason: string;
  ruleBlockedBy?: string;
}

export interface EquityPoint {
  time: number;
  equity: number;
  drawdownPct: number;
}

export interface EngineRun {
  runId: string;
  engineVersion: string;
  strategyName: string;
  symbol: string;
  timeframe: string;
  initialCapital: number;
  bars: CandleBar[];
  indicators: IndicatorSeries[];
  trades: TradeRecord[];
  skippedSignals?: SkippedSignal[];
  equityCurve: EquityPoint[];
}

export type CommentCategory = 'question' | 'bug' | 'hypothesis' | 'upgrade-idea';

export interface ChartComment {
  id: string;
  runId: string;
  time: number;
  price?: number;
  tradeId?: string;
  category: CommentCategory;
  text: string;
  /** Optional diagnostic answer or prompt output attached to this pin. */
  engineReply?: string;
  createdAt: string;
  resolved: boolean;
}

export interface BacktestMetrics {
  netProfit: number;
  netProfitPct: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalFees: number;
  totalSlippage: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
}

export interface ReplayState {
  /** Index of the last visible candle in EngineRun.bars (inclusive). */
  cursorIndex: number;
  isPlaying: boolean;
  /** Replay ticks per second (e.g., 1, 2, 5, 10, 20). */
  speed: number;
}
