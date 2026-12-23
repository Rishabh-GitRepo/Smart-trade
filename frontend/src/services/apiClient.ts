export interface BackendHealth {
  status: 'UP' | 'DEGRADED' | 'OFFLINE';
  service?: string;
  database?: string;
  redis?: string;
  timestampUtc?: string;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  aiExternalConsent: boolean;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUserProfile;
}

export interface MarketSymbol {
  id: number;
  exchange: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  tickSize: number;
  stepSize: number;
  contractSize: number;
  pipSize: number;
  active: boolean;
}

export interface MarketCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  closed: boolean;
}

export interface FundingRateEntry {
  fundingTimeUtc: string;
  fundingRate: number;
  markPrice: number;
}

export interface PaperAccount {
  id: string;
  userId: string;
  name: string;
  accountMode: string;
  broker: string;
  currency: string;
  initialBalance: number;
  balance: number;
  equity: number;
  peakEquity: number;
  leverage: number;
  takerFeeBps: number;
  makerFeeBps: number;
  slippageBps: number;
  readOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaperPosition {
  id: string;
  accountId: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  status: 'OPEN' | 'CLOSED';
  qty: number;
  avgEntryPrice: number;
  avgExitPrice: number | null;
  sl: number | null;
  tp: number | null;
  realizedPnl: number;
  unrealizedPnl: number;
  feesTotal: number;
  fundingTotal: number;
  openedAt: string;
  closedAt: string | null;
}

export interface PaperOrder {
  id: string;
  accountId: string;
  idempotencyKey: string;
  symbol: string;
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  side: 'BUY' | 'SELL';
  qtyRequested: number;
  qtyFilled: number;
  priceRequested: number | null;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  reduceOnly: boolean;
  status: 'PENDING' | 'FILLED' | 'CANCELLED' | 'REJECTED';
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaperFill {
  id: string;
  accountId: string;
  orderId: string;
  positionId: string | null;
  symbol: string;
  side: 'BUY' | 'SELL';
  qty: number;
  price: number;
  fee: number;
  fundingCost: number;
  slippage: number;
  realizedPnl: number;
  executedAt: string;
}

export interface PaperEquitySnapshot {
  tsUtc: string;
  balance: number;
  equity: number;
  drawdownPct: number;
  marginUsed: number;
}

export interface PaperAccountSummary {
  account: PaperAccount;
  openPositions: PaperPosition[];
  closedPositions: PaperPosition[];
  orders: PaperOrder[];
  recentFills: PaperFill[];
  equitySnapshots: PaperEquitySnapshot[];
}

export interface PlacePaperOrderPayload {
  accountId: string;
  symbol: string;
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  side: 'BUY' | 'SELL';
  qty: number;
  limitPrice?: number;
  triggerPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  reduceOnly?: boolean;
  idempotencyKey?: string;
  questionnaireId?: string;
}

export interface PlacePaperOrderResult {
  order: PaperOrder;
  idempotentReplay: boolean;
  account: PaperAccount;
  fills: PaperFill[];
}

export interface RiskProfile {
  id: string;
  accountId: string;
  maxRiskPerTradePct: number;
  minRiskRewardRatio: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  maxExposurePct: number;
  consecutiveLossCooldownLimit: number;
  cooldownMinutes: number;
  maxTradesPerDay: number;
  allowedSessions: string[];
  killSwitchActive: boolean;
  updatedAt: string;
}

export interface UpdateRiskProfilePayload {
  maxRiskPerTradePct: number;
  minRiskRewardRatio: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  maxExposurePct: number;
  consecutiveLossCooldownLimit: number;
  cooldownMinutes: number;
  maxTradesPerDay: number;
  allowedSessions: string[];
}

export interface PreTradeQuestionnaire {
  id: string;
  accountId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  setupThesis: string;
  invalidationReason: string;
  plannedEntry: number;
  plannedSl: number;
  plannedTp: number;
  calculatedRr: number;
  emotionalState: string;
  sessionName: string;
  checklistPassed: boolean;
  consumedByOrderId: string | null;
  createdAt: string;
}

export interface SubmitQuestionnairePayload {
  accountId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  setupThesis: string;
  invalidationReason: string;
  plannedEntry: number;
  plannedSl: number;
  plannedTp: number;
  emotionalState: string;
}

export interface RiskStatusSnapshot {
  profile: RiskProfile;
  tradesTodayCount: number;
  dailyRealizedPnlUsd: number;
  dailyLossPct: number;
  currentDrawdownPct: number;
  consecutiveLosses: number;
  cooldownActive: boolean;
  cooldownRemainingSeconds: number;
  killSwitchActive: boolean;
  currentUtcSession: string;
  recentQuestionnaires: PreTradeQuestionnaire[];
}

export interface JournalEntry {
  id: string;
  accountId: string;
  positionId: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  qty: number;
  avgEntryPrice: number;
  avgExitPrice: number | null;
  realizedPnl: number;
  feesTotal: number;
  fundingTotal: number;
  netPnl: number;
  strategyTag: string;
  sessionName: string;
  entryRationale: string | null;
  exitRationale: string | null;
  disciplineScore: number;
  ruleViolations: string[];
  notes: string | null;
  screenshotPath: string | null;
  screenshotData: string | null;
  openedAt: string;
  closedAt: string | null;
  updatedAt: string;
}

export interface UpdateJournalEntryPayload {
  strategyTag?: string;
  entryRationale?: string;
  exitRationale?: string;
  notes?: string;
  screenshotPath?: string;
  screenshotData?: string;
}

export interface SessionBreakdown {
  sessionName: string;
  tradesCount: number;
  winsCount: number;
  winRatePct: number;
  netPnl: number;
  avgPnl: number;
}

export interface CalendarDay {
  dateUtc: string;
  tradesCount: number;
  winsCount: number;
  netPnl: number;
}

export interface PortfolioAnalytics {
  accountId: string;
  initialBalance: number;
  currentBalance: number;
  currentEquity: number;
  netClosedPnl: number;
  openUnrealizedPnl: number;
  totalFees: number;
  totalFunding: number;
  totalClosedTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number;
  expectancyUsd: number;
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdownPct: number;
  avgDisciplineScore: number;
  equityCurve: PaperEquitySnapshot[];
  sessionBreakdown: SessionBreakdown[];
  calendarDays: CalendarDay[];
}

export interface QuantStrategyMeta {
  id: string;
  code: string;
  name: string;
  version: string;
  description: string;
  parametersSchema: Record<string, { type: string; default: number }>;
}

export interface BacktestMetricsSummary {
  totalBars: number;
  tradesCount: number;
  wins: number;
  losses: number;
  winRatePct: number;
  profitFactor: number;
  expectancyUsd: number;
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdownPct: number;
  totalReturnPct: number;
  grossProfitUsd: number;
  netProfitUsd: number;
  totalFeesUsd: number;
  totalSlippageUsd: number;
  totalFundingUsd: number;
  endingEquity: number;
}

export interface BacktestTradeSummary {
  entry_idx: number;
  exit_idx: number;
  entry_time: string;
  exit_time: string;
  side: 'LONG' | 'SHORT';
  qty: number;
  entry_price: number;
  exit_price: number;
  gross_pnl: number;
  fee_cost: number;
  slippage_cost: number;
  funding_cost: number;
  net_pnl: number;
  entry_reason: string;
  exit_reason: string;
}

export interface BacktestResponse {
  experimentId: string;
  configHash: string;
  strategyCode: string;
  strategyName: string;
  symbol: string;
  timeframe: string;
  params: Record<string, number>;
  metrics: BacktestMetricsSummary;
  walkForward: {
    folds: Array<{
      fold: number;
      isReturnPct: number;
      oosReturnPct: number;
      oosSharpe: number;
      oosTrades: number;
    }>;
    meanOosReturnPct: number;
    meanOosSharpe: number;
    isOosValidated: boolean;
  };
  purgedCv: {
    nSplits: number;
    purgeBars: number;
    embargoBars: number;
    meanOosSharpe: number;
  };
  monteCarlo: {
    iterations: number;
    medianReturnPct: number;
    p5ReturnPct: number;
    p95ReturnPct: number;
    p95MaxDrawdownPct: number;
    probPositivePct: number;
  };
  sensitivity: Array<{
    params: Record<string, number>;
    isReturnPct: number;
    isSharpe: number;
    oosReturnPct: number;
    oosSharpe: number;
  }>;
  pboScore: number;
  isOosValidated: boolean;
  trades?: BacktestTradeSummary[];
  equityCurve: Array<{ time: number; equity: number; drawdown_pct: number }>;
}

export interface SavedExperimentSummary {
  id: string;
  strategyCode: string;
  strategyName: string;
  symbol: string;
  timeframe: string;
  configHash: string;
  metrics: BacktestMetricsSummary;
  pboScore: number;
  isOosValidated: boolean;
  createdAt: string;
}

export interface IntelligenceCandidateEval {
  strategyCode: string;
  strategyName: string;
  oosTrades: number;
  oosWinRatePct: number;
  oosProfitFactor: number;
  oosReturnPct: number;
  calibratedWinProb: number;
  confidenceLow: number;
  confidenceHigh: number;
  brierScore: number;
  insufficientEvidence: boolean;
  evidenceNote: string;
}

export interface MarketIntelligenceReport {
  id: string;
  symbol: string;
  timeframe: string;
  tsUtc: string;
  regimeLabel: string;
  volatilityState: string;
  trendState: string;
  structureBias: string;
  atrPct?: number;
  realizedVolPct?: number;
  slopeTStat?: number;
  rsi14?: number;
  recommendedStrategy: string;
  selectionReason?: string;
  calibratedWinProb: number;
  confidenceLow: number;
  confidenceHigh: number;
  brierScore: number;
  oosSampleCount: number;
  insufficientEvidence: boolean;
  evidenceSummary: string;
  candidates?: IntelligenceCandidateEval[];
}

const API_BASE = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const msg =
      typeof data.message === 'string' && data.message
        ? data.message
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  try {
    return await requestJson<BackendHealth>('/api/health');
  } catch {
    return { status: 'OFFLINE' };
  }
}

export function registerAccount(payload: {
  email: string;
  password: string;
  displayName: string;
  timezone?: string;
}): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(accessToken: string): Promise<AuthUserProfile> {
  return requestJson<AuthUserProfile>('/api/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function logoutAccount(accessToken: string, refreshToken: string): Promise<void> {
  return requestJson<void>('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ refreshToken }),
  });
}

export function refreshAuthSession(refreshToken: string): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
}

const AUTH_SESSION_STORAGE_KEY = 'tih_auth_session_v1';

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (
      parsed &&
      typeof parsed.accessToken === 'string' &&
      typeof parsed.refreshToken === 'string' &&
      parsed.user &&
      typeof parsed.user.email === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota / privacy errors.
  }
}

export function fetchMarketSymbols(
  accessToken: string,
  exchange = 'binance_perp',
): Promise<MarketSymbol[]> {
  const qs = new URLSearchParams({ exchange, activeOnly: 'true' });
  return requestJson<MarketSymbol[]>(`/api/market/symbols?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchMarketCandles(
  accessToken: string,
  params: {
    exchange?: string;
    symbol: string;
    timeframe: string;
    limit?: number;
  },
): Promise<MarketCandle[]> {
  const qs = new URLSearchParams({
    exchange: params.exchange ?? 'binance_perp',
    symbol: params.symbol,
    timeframe: params.timeframe,
    limit: String(params.limit ?? 500),
  });
  return requestJson<MarketCandle[]>(`/api/market/candles?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchFundingRates(
  accessToken: string,
  symbol: string,
  exchange = 'binance_perp',
  limit = 20,
): Promise<FundingRateEntry[]> {
  const qs = new URLSearchParams({
    exchange,
    symbol,
    limit: String(limit),
  });
  return requestJson<FundingRateEntry[]>(`/api/market/funding-rates?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchPaperAccounts(accessToken: string): Promise<PaperAccount[]> {
  return requestJson<PaperAccount[]>('/api/paper/accounts', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchPaperAccountSummary(
  accessToken: string,
  accountId: string,
): Promise<PaperAccountSummary> {
  return requestJson<PaperAccountSummary>(`/api/paper/accounts/${accountId}/summary`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function placePaperOrder(
  accessToken: string,
  payload: PlacePaperOrderPayload,
  idempotencyKey: string,
): Promise<PlacePaperOrderResult> {
  return requestJson<PlacePaperOrderResult>('/api/paper/orders', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ ...payload, idempotencyKey }),
  });
}

export function cancelPaperOrder(accessToken: string, orderId: string): Promise<PaperOrder> {
  return requestJson<PaperOrder>(`/api/paper/orders/${orderId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function closePaperPosition(
  accessToken: string,
  positionId: string,
): Promise<PlacePaperOrderResult> {
  return requestJson<PlacePaperOrderResult>(`/api/paper/positions/${positionId}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function evaluatePaperMarkPrice(
  accessToken: string,
  accountId: string,
  symbol: string,
  markPrice: number,
): Promise<PaperAccountSummary> {
  return requestJson<PaperAccountSummary>(`/api/paper/accounts/${accountId}/evaluate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ symbol, markPrice }),
  });
}

export function fetchRiskStatus(
  accessToken: string,
  accountId: string,
): Promise<RiskStatusSnapshot> {
  return requestJson<RiskStatusSnapshot>(`/api/risk/accounts/${accountId}/status`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function updateRiskProfile(
  accessToken: string,
  accountId: string,
  payload: UpdateRiskProfilePayload,
): Promise<RiskStatusSnapshot> {
  return requestJson<RiskStatusSnapshot>(`/api/risk/accounts/${accountId}/profile`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function toggleKillSwitch(
  accessToken: string,
  accountId: string,
  active: boolean,
  reason?: string,
): Promise<RiskStatusSnapshot> {
  return requestJson<RiskStatusSnapshot>(`/api/risk/accounts/${accountId}/kill-switch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ active, reason }),
  });
}

export function clearRiskCooldown(
  accessToken: string,
  accountId: string,
): Promise<RiskStatusSnapshot> {
  return requestJson<RiskStatusSnapshot>(`/api/risk/accounts/${accountId}/cooldown`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function submitPreTradeQuestionnaire(
  accessToken: string,
  payload: SubmitQuestionnairePayload,
): Promise<PreTradeQuestionnaire> {
  return requestJson<PreTradeQuestionnaire>('/api/risk/questionnaires', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function fetchJournalEntries(
  accessToken: string,
  accountId: string,
): Promise<JournalEntry[]> {
  return requestJson<JournalEntry[]>(`/api/journal/accounts/${accountId}/entries`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function updateJournalEntry(
  accessToken: string,
  entryId: string,
  payload: UpdateJournalEntryPayload,
): Promise<JournalEntry> {
  return requestJson<JournalEntry>(`/api/journal/entries/${entryId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function fetchPortfolioAnalytics(
  accessToken: string,
  accountId: string,
): Promise<PortfolioAnalytics> {
  return requestJson<PortfolioAnalytics>(`/api/journal/accounts/${accountId}/analytics`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchQuantStrategies(accessToken: string): Promise<QuantStrategyMeta[]> {
  return requestJson<QuantStrategyMeta[]>('/api/quant/strategies', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function fetchQuantExperiments(accessToken: string): Promise<SavedExperimentSummary[]> {
  return requestJson<SavedExperimentSummary[]>('/api/quant/experiments', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function runQuantBacktest(
  accessToken: string,
  payload: {
    strategyCode: string;
    symbol: string;
    timeframe: string;
    limit?: number;
    initialCapital?: number;
    takerFeeBps?: number;
    slippageBps?: number;
    fundingRatePer8h?: number;
    params?: Record<string, number>;
    bars?: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume?: number;
      fundingRate?: number;
    }>;
  },
): Promise<BacktestResponse> {
  return requestJson<BacktestResponse>('/api/quant/backtest', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function analyzeMarketIntelligence(
  accessToken: string,
  payload: { symbol: string; timeframe: string; limit?: number },
): Promise<MarketIntelligenceReport> {
  return requestJson<MarketIntelligenceReport>('/api/intelligence/analyze', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  });
}

export function fetchIntelligenceHistory(
  accessToken: string,
  symbol?: string,
  timeframe?: string,
): Promise<MarketIntelligenceReport[]> {
  const qs = new URLSearchParams();
  if (symbol) qs.set('symbol', symbol);
  if (timeframe) qs.set('timeframe', timeframe);
  const query = qs.toString();
  return requestJson<MarketIntelligenceReport[]>(
    `/api/intelligence/history${query ? `?${query}` : ''}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
}
