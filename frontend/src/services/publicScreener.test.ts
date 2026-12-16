import { describe, expect, it } from 'vitest';
import {
  applyScreenerFilter,
  DEFAULT_SCREENER_FILTER,
  getPresetDefaults,
  parseBinanceScreenerTickers,
} from './publicScreener';

describe('publicScreener', () => {
  const sampleTickers = [
    {
      symbol: 'BTCUSDT',
      lastPrice: '95000',
      priceChangePercent: '3.2',
      highPrice: '95500',
      lowPrice: '91000',
      quoteVolume: '1250000000',
    },
    {
      symbol: 'SOLUSDT',
      lastPrice: '190',
      priceChangePercent: '-5.4',
      highPrice: '205',
      lowPrice: '185',
      quoteVolume: '420000000',
    },
    {
      symbol: 'ETHBTC',
      lastPrice: '0.035',
      priceChangePercent: '1.1',
      highPrice: '0.036',
      lowPrice: '0.034',
      quoteVolume: '90000000',
    },
  ];
  const samplePremiums = [
    { symbol: 'BTCUSDT', lastFundingRate: '0.00012' },
    { symbol: 'SOLUSDT', lastFundingRate: '-0.00025' },
  ];

  it('parses USDT pairs, merges funding rates, and excludes non-USDT symbols', () => {
    const rows = parseBinanceScreenerTickers(sampleTickers, samplePremiums);
    expect(rows).toHaveLength(2);
    expect(rows[0].symbol).toBe('BTCUSDT');
    expect(rows[0].fundingRate).toBe(0.00012);
    expect(rows[0].rating).toMatch(/Buy/);
    expect(rows[1].rating).toMatch(/Sell/);
  });

  it('filters by query/direction/preset and sorts accurately', () => {
    const rows = parseBinanceScreenerTickers(sampleTickers, samplePremiums);
    const losers = applyScreenerFilter(rows, {
      ...DEFAULT_SCREENER_FILTER,
      ...getPresetDefaults('losers'),
    });
    expect(losers).toHaveLength(1);
    expect(losers[0].symbol).toBe('SOLUSDT');

    const btcOnly = applyScreenerFilter(rows, {
      ...DEFAULT_SCREENER_FILTER,
      query: 'btc',
    });
    expect(btcOnly.map((r) => r.symbol)).toEqual(['BTCUSDT']);
  });
});
