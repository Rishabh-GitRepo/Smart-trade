import { describe, expect, it } from 'vitest';
import type { CandleBar } from '../types/engine';
import {
  formatIstChartTooltip,
  formatIstTickMark,
  formatIstTimestamp,
  formatUtcTimestamp,
  toUnixMs,
} from './formatters';
import {
  decideSeriesSyncMode,
  normalizeAndSortBars,
  parseMarketWsMessage,
  upsertLiveBar,
} from './marketStream';

const SAMPLE_BARS: CandleBar[] = [
  { time: 1700000000, open: 50000, high: 50100, low: 49900, close: 50050, volume: 10 },
  { time: 1700000900, open: 50050, high: 50200, low: 50000, close: 50180, volume: 12 },
];

describe('marketStream utilities', () => {
  it('deduplicates and sorts bars ascending without duplicates', () => {
    const dirty: CandleBar[] = [
      { time: 1700000900, open: 50050, high: 50200, low: 50000, close: 50180, volume: 12 },
      { time: 1700000000, open: 50000, high: 50100, low: 49900, close: 50050, volume: 10 },
      { time: 1700000900, open: 50050, high: 50250, low: 50000, close: 50240, volume: 15 },
    ];
    const normalized = normalizeAndSortBars(dirty);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].time).toBe(1700000000);
    expect(normalized[1].close).toBe(50240);
  });

  it('upserts forming tail bar and monotonic new candle incrementally without duplicate timestamps', () => {
    const tickUpdate = upsertLiveBar(SAMPLE_BARS, {
      time: 1700000900,
      open: 50050,
      high: 50300,
      low: 50000,
      close: 50290,
      volume: 19,
    });
    expect(tickUpdate.updatedLastOnly).toBe(true);
    expect(tickUpdate.bars).toHaveLength(2);
    expect(tickUpdate.bars[1].close).toBe(50290);

    const newBar = upsertLiveBar(tickUpdate.bars, {
      time: 1700001800,
      open: 50290,
      high: 50400,
      low: 50250,
      close: 50380,
      volume: 8,
    });
    expect(newBar.updatedLastOnly).toBe(true);
    expect(newBar.bars).toHaveLength(3);
    expect(newBar.bars.map((b) => b.time)).toEqual([1700000000, 1700000900, 1700001800]);
  });

  it('validates /ws/market kline and markPrice payloads and drops malformed frames', () => {
    const kline = parseMarketWsMessage(
      JSON.stringify({
        type: 'kline',
        exchange: 'binance_perp',
        symbol: 'btcusdt',
        timeframe: '15m',
        time: 1700000900,
        open: 50050,
        high: 50100,
        low: 50010,
        close: 50080,
        volume: 22.5,
        closed: false,
      }),
    );
    expect(kline?.type).toBe('kline');
    if (kline?.type === 'kline') {
      expect(kline.symbol).toBe('BTCUSDT');
      expect(kline.close).toBe(50080);
    }

    const mark = parseMarketWsMessage(
      JSON.stringify({
        type: 'markPrice',
        symbol: 'ethusdt',
        markPrice: 3250.5,
        fundingRate: 0.0001,
      }),
    );
    expect(mark?.type).toBe('markPrice');
    expect(parseMarketWsMessage('not-json')).toBeNull();
    expect(parseMarketWsMessage(JSON.stringify({ type: 'kline', symbol: 'BTCUSDT', time: 'bad' }))).toBeNull();
  });

  it('normalizes second and millisecond timestamps consistently without future glitches', () => {
    expect(toUnixMs(1735689600)).toBe(1735689600000);
    expect(toUnixMs(1735689600000)).toBe(1735689600000);
    expect(formatUtcTimestamp(1735689600)).toBe('2025-01-01 00:00');
    expect(formatUtcTimestamp(1735689600000)).toBe('2025-01-01 00:00');
  });

  it('chooses incremental series.update only when monotonically extending or updating tail', () => {
    const initial = decideSeriesSyncMode(undefined, SAMPLE_BARS, true);
    expect(initial.mode).toBe('full');

    const updateLast = decideSeriesSyncMode(initial.nextMeta, SAMPLE_BARS, true);
    expect(updateLast.mode).toBe('incremental');

    const appendNext = decideSeriesSyncMode(
      updateLast.nextMeta,
      [...SAMPLE_BARS, { time: 1700001800, open: 50180, high: 50250, low: 50150, close: 50220, volume: 5 }],
      true,
    );
    expect(appendNext.mode).toBe('incremental');

    const prepended = decideSeriesSyncMode(
      appendNext.nextMeta,
      [
        { time: 1699999100, open: 49900, high: 50000, low: 49850, close: 49950, volume: 8 },
        ...SAMPLE_BARS,
        { time: 1700001800, open: 50180, high: 50250, low: 50150, close: 50220, volume: 5 },
      ],
      true,
    );
    expect(prepended.mode).toBe('prepend');
    expect(prepended.prependedCount).toBe(1);

    const toggledVolume = decideSeriesSyncMode(appendNext.nextMeta, SAMPLE_BARS, false);
    expect(toggledVolume.mode).toBe('full');

    const cleared = decideSeriesSyncMode(appendNext.nextMeta, [], true);
    expect(cleared.mode).toBe('clear');
  });

  it('formats timestamps and chart ticks in IST (+05:30) deterministically', () => {
    // 1735689600s = 2025-01-01 00:00:00 UTC -> 2025-01-01 05:30:00 IST
    expect(formatIstTimestamp(1735689600)).toBe('2025-01-01 05:30');
    expect(formatIstTimestamp(1735689600000)).toBe('2025-01-01 05:30');
    expect(formatIstChartTooltip(1735689600)).toBe('2025-01-01 05:30 IST');
    // 2025-01-01 19:15:00 UTC -> 2025-01-02 00:45:00 IST (date rollover)
    expect(formatIstTimestamp(1735758900)).toBe('2025-01-02 00:45');
    expect(formatIstTickMark(1735758900, 3)).toBe('00:45');
    expect(formatIstTickMark(1735758900, 2)).toBe('02 Jan');
    expect(formatIstTickMark(1735758900, 0)).toBe('2025');
  });
});
