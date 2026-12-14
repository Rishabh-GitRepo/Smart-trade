import { describe, expect, it } from 'vitest';
import { normalizeTimestamp, parseEngineJson, parseOhlcvCsv } from './engineAdapter';

describe('engineAdapter', () => {
  it('normalizes seconds, milliseconds, and ISO timestamps to UTC seconds', () => {
    expect(normalizeTimestamp(1735689600)).toBe(1735689600);
    expect(normalizeTimestamp(1735689600000)).toBe(1735689600);
    expect(normalizeTimestamp('2025-01-01T00:00:00Z')).toBe(1735689600);
  });

  it('parses snake_case Step-1 engine JSON and builds fallback equity curve', () => {
    const json = JSON.stringify({
      run_id: 'step1-test',
      engine_version: 'Step 1 / 7',
      strategy_name: 'EMA Cross',
      symbol: 'ETHUSDT',
      timeframe: '15m',
      initial_capital: 50000,
      bars: [
        { time: 1735689600, open: 3000, high: 3020, low: 2990, close: 3010, volume: 100 },
        { time: 1735690500, open: 3010, high: 3060, low: 3005, close: 3050, volume: 150 },
      ],
      trades: [
        {
          id: 'T1',
          side: 'long',
          entry_time: 1735689600,
          entry_price: 3010,
          exit_time: 1735690500,
          exit_price: 3050,
          qty: 2,
          fee: 5,
          slippage: 2,
          entry_reason: 'EMA 20 crossed above EMA 50',
          exit_reason: 'Hit TP',
          evidence: [{ label: 'EMA Cross', value: 'true', passed: true }],
        },
      ],
    });

    const run = parseEngineJson(json);
    expect(run.runId).toBe('step1-test');
    expect(run.symbol).toBe('ETHUSDT');
    expect(run.trades).toHaveLength(1);
    expect(run.trades[0].pnl).toBe(73); // (3050 - 3010) * 2 - 5 - 2
    expect(run.trades[0].entryReason).toBe('EMA 20 crossed above EMA 50');
    expect(run.equityCurve[1].equity).toBe(50073);
  });

  it('parses OHLCV CSV files cleanly', () => {
    const csv = [
      'time,open,high,low,close,volume',
      '2025-01-01T00:00:00Z,100,105,99,104,500',
      '2025-01-01T00:15:00Z,104,106,102,103,420',
    ].join('\n');

    const run = parseOhlcvCsv(csv, 'spy.csv');
    expect(run.symbol).toBe('SPY');
    expect(run.bars).toHaveLength(2);
    expect(run.bars[1].close).toBe(103);
  });
});
