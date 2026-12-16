import { describe, expect, it } from 'vitest';
import {
  buildBinancePublicWsUrl,
  makeCustomMarketSymbol,
  parseBinanceCombinedWsFrame,
  parseBinanceRestKlines,
} from './publicMarketFeed';

describe('publicMarketFeed', () => {
  it('parses keyless Binance REST klines into UTC-second CandleBar items', () => {
    const bars = parseBinanceRestKlines([
      [1735689600000, '94000.5', '94500.0', '93800.0', '94250.25', '128.4', 1735690499999],
      ['bad', '1', '2', '3', '4', '5'],
    ]);
    expect(bars).toHaveLength(1);
    expect(bars[0]).toEqual({
      time: 1735689600,
      open: 94000.5,
      high: 94500,
      low: 93800,
      close: 94250.25,
      volume: 128.4,
    });
  });

  it('builds combined Binance WSS stream URL and parses kline + markPrice frames', () => {
    expect(buildBinancePublicWsUrl('BTCUSDT', '15m')).toBe(
      'wss://fstream.binance.com/stream?streams=btcusdt@kline_15m/btcusdt@markPrice@1s',
    );

    const klineEvt = parseBinanceCombinedWsFrame(
      JSON.stringify({
        stream: 'btcusdt@kline_15m',
        data: {
          e: 'kline',
          s: 'BTCUSDT',
          k: { t: 1735689600000, i: '15m', o: '94000', h: '94200', l: '93900', c: '94150', v: '42', x: false },
        },
      }),
    );
    expect(klineEvt).toMatchObject({
      type: 'kline',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      time: 1735689600,
      close: 94150,
    });

    const markEvt = parseBinanceCombinedWsFrame(
      JSON.stringify({
        stream: 'btcusdt@markPrice@1s',
        data: { e: 'markPriceUpdate', s: 'BTCUSDT', p: '94160.5', r: '0.0001' },
      }),
    );
    expect(markEvt).toMatchObject({
      type: 'markPrice',
      symbol: 'BTCUSDT',
      markPrice: 94160.5,
      fundingRate: 0.0001,
    });
  });

  it('normalizes custom symbol strings cleanly', () => {
    const sym = makeCustomMarketSymbol(' linkusdt ');
    expect(sym.symbol).toBe('LINKUSDT');
    expect(sym.baseAsset).toBe('LINK');
    expect(sym.quoteAsset).toBe('USDT');
  });
});
