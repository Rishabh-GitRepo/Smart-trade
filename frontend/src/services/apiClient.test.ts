import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeMarketIntelligence,
  fetchBackendHealth,
  fetchIntelligenceHistory,
  fetchJournalEntries,
  fetchMarketCandles,
  fetchMarketSymbols,
  fetchPortfolioAnalytics,
  fetchQuantExperiments,
  fetchQuantStrategies,
  loginAccount,
  placePaperOrder,
  runQuantBacktest,
  submitPreTradeQuestionnaire,
  toggleKillSwitch,
  updateJournalEntry,
} from './apiClient';

describe('apiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns OFFLINE health when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));
    const health = await fetchBackendHealth();
    expect(health.status).toBe('OFFLINE');
  });

  it('parses UP health payload from backend', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ status: 'UP', service: 'tih-core-api', database: 'UP', redis: 'UP' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const health = await fetchBackendHealth();
    expect(health.status).toBe('UP');
    expect(health.database).toBe('UP');
    expect(health.redis).toBe('UP');
  });

  it('surfaces backend error messages on invalid login', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Invalid credentials' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      loginAccount({ email: 'a@b.com', password: 'wrongpassword' }),
    ).rejects.toThrow('Invalid credentials');
  });

  it('requests authenticated market symbols and candles with expected query parameters', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: 1,
              exchange: 'binance_perp',
              symbol: 'BTCUSDT',
              baseAsset: 'BTC',
              quoteAsset: 'USDT',
              tickSize: 0.1,
              stepSize: 0.001,
              contractSize: 1,
              pipSize: 0.1,
              active: true,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              time: 1700000000,
              open: 50000,
              high: 50100,
              low: 49900,
              close: 50050,
              volume: 100,
              quoteVolume: 5000000,
              closed: true,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const symbols = await fetchMarketSymbols('jwt-token');
    expect(symbols).toHaveLength(1);
    expect(symbols[0].symbol).toBe('BTCUSDT');
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/market/symbols?exchange=binance_perp&activeOnly=true');

    const candles = await fetchMarketCandles('jwt-token', {
      symbol: 'BTCUSDT',
      timeframe: '15m',
      limit: 250,
    });
    expect(candles).toHaveLength(1);
    expect(candles[0].close).toBe(50050);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/market/candles?exchange=binance_perp&symbol=BTCUSDT&timeframe=15m&limit=250');
  });

  it('sends Idempotency-Key and Bearer token when placing a paper order', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          order: { id: 'o1', symbol: 'BTCUSDT', orderType: 'MARKET', side: 'BUY', qtyRequested: 0.1, qtyFilled: 0.1, status: 'FILLED' },
          idempotentReplay: false,
          account: { id: 'a1', balance: 9997.5, equity: 9997.5 },
          fills: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await placePaperOrder(
      'jwt-token',
      {
        accountId: 'a1',
        symbol: 'BTCUSDT',
        orderType: 'MARKET',
        side: 'BUY',
        qty: 0.1,
      },
      'ui-test-key-123',
    );
    expect(res.order.status).toBe('FILLED');
    const [, reqInit] = fetchSpy.mock.calls[0];
    const headers = (reqInit?.headers ?? {}) as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('ui-test-key-123');
    expect(headers.Authorization).toBe('Bearer jwt-token');
  });

  it('submits pre-trade questionnaire and toggles backend kill switch', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'q1',
            accountId: 'a1',
            symbol: 'BTCUSDT',
            side: 'BUY',
            calculatedRr: 2.5,
            checklistPassed: true,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            killSwitchActive: true,
            cooldownActive: false,
            tradesTodayCount: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const q = await submitPreTradeQuestionnaire('jwt-token', {
      accountId: 'a1',
      symbol: 'BTCUSDT',
      side: 'BUY',
      setupThesis: 'Liquidity sweep and FVG confirmation',
      invalidationReason: 'Break below swing low',
      plannedEntry: 50000,
      plannedSl: 49000,
      plannedTp: 52500,
      emotionalState: 'CALM',
    });
    expect(q.id).toBe('q1');
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/risk/questionnaires');

    const status = await toggleKillSwitch('jwt-token', 'a1', true, 'Volatile news');
    expect(status.killSwitchActive).toBe(true);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/risk/accounts/a1/kill-switch');
  });

  it('fetches portfolio analytics, journal entries, and patches journal entry notes', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: 'j1',
              symbol: 'BTCUSDT',
              side: 'LONG',
              strategyTag: 'FVG_SWEEP',
              netPnl: 145.5,
              disciplineScore: 100,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'j1',
            symbol: 'BTCUSDT',
            strategyTag: 'EMA_CROSS',
            notes: 'Reviewed cleanly',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: 'a1',
            winRatePct: 60.0,
            profitFactor: 1.85,
            avgDisciplineScore: 95.0,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const entries = await fetchJournalEntries('jwt-token', 'a1');
    expect(entries).toHaveLength(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/journal/accounts/a1/entries');

    const updated = await updateJournalEntry('jwt-token', 'j1', {
      strategyTag: 'EMA_CROSS',
      notes: 'Reviewed cleanly',
    });
    expect(updated.strategyTag).toBe('EMA_CROSS');
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/journal/entries/j1');

    const analytics = await fetchPortfolioAnalytics('jwt-token', 'a1');
    expect(analytics.winRatePct).toBe(60.0);
    expect(String(fetchSpy.mock.calls[2][0])).toContain('/api/journal/accounts/a1/analytics');
  });

  it('calls quant strategies, experiments, and backtest endpoints with JWT auth', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: 's1', code: 'EMA_CROSS', name: 'Causal EMA Cross' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            experimentId: 'e1',
            configHash: 'abc123',
            pboScore: 0.1667,
            isOosValidated: true,
            metrics: { totalReturnPct: 4.5, sharpeRatio: 1.4 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: 'e1', configHash: 'abc123' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const strategies = await fetchQuantStrategies('jwt-token');
    expect(strategies[0].code).toBe('EMA_CROSS');

    const backtest = await runQuantBacktest('jwt-token', {
      strategyCode: 'EMA_CROSS',
      symbol: 'BTCUSDT',
      timeframe: '15m',
    });
    expect(backtest.isOosValidated).toBe(true);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/quant/backtest');

    const exps = await fetchQuantExperiments('jwt-token');
    expect(exps).toHaveLength(1);
  });

  it('calls market intelligence analyze and history endpoints with JWT auth', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'r1',
            symbol: 'BTCUSDT',
            timeframe: '15m',
            regimeLabel: 'TREND_UP',
            volatilityRegime: 'NORMAL',
            trendClassification: 'BULLISH',
            structureLabel: 'HH_HL',
            recommendedStrategy: 'EMA_CROSS',
            calibratedWinProb: 0.612,
            confidenceLow: 0.45,
            confidenceHigh: 0.75,
            brierScore: 0.21,
            insufficientEvidence: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: 'r1', symbol: 'BTCUSDT', regimeLabel: 'TREND_UP' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const report = await analyzeMarketIntelligence('jwt-token', {
      symbol: 'BTCUSDT',
      timeframe: '15m',
    });
    expect(report.regimeLabel).toBe('TREND_UP');
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/intelligence/analyze');

    const history = await fetchIntelligenceHistory('jwt-token', 'BTCUSDT', '15m');
    expect(history).toHaveLength(1);
    expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/intelligence/history');
  });
});
