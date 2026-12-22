export interface RiskSizingParams {
  equity: number;
  riskPct: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit?: number;
  leverage?: number;
}

export interface RiskSizingEstimate {
  qty: number;
  riskUsd: number;
  stopDistance: number;
  notionalUsd: number;
  marginRequiredUsd: number;
  riskRewardRatio: number | null;
}

export function calculateRiskBasedSizing(params: RiskSizingParams): RiskSizingEstimate | null {
  const { equity, riskPct, entryPrice, stopLoss, takeProfit, leverage = 5 } = params;
  if (
    !Number.isFinite(equity) ||
    !Number.isFinite(riskPct) ||
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(stopLoss) ||
    equity <= 0 ||
    riskPct <= 0 ||
    entryPrice <= 0 ||
    stopLoss <= 0
  ) {
    return null;
  }

  const stopDistance = Math.abs(entryPrice - stopLoss);
  if (stopDistance <= 0) return null;

  const riskUsd = equity * (riskPct / 100);
  const rawQty = riskUsd / stopDistance;
  const qty = Math.floor(rawQty * 10000) / 10000;
  if (qty <= 0) return null;

  const notionalUsd = qty * entryPrice;
  const effLeverage = leverage > 0 ? leverage : 1;
  const marginRequiredUsd = notionalUsd / effLeverage;

  let riskRewardRatio: number | null = null;
  if (takeProfit !== undefined && Number.isFinite(takeProfit) && takeProfit > 0) {
    const rewardDistance = Math.abs(takeProfit - entryPrice);
    if (rewardDistance > 0) {
      riskRewardRatio = Number((rewardDistance / stopDistance).toFixed(2));
    }
  }

  return {
    qty,
    riskUsd: Number(riskUsd.toFixed(2)),
    stopDistance,
    notionalUsd: Number(notionalUsd.toFixed(2)),
    marginRequiredUsd: Number(marginRequiredUsd.toFixed(2)),
    riskRewardRatio,
  };
}

export function estimateOrderCost(params: {
  qty: number;
  price: number;
  leverage: number;
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  takerFeeBps: number;
  makerFeeBps: number;
}): { notional: number; margin: number; fee: number } {
  const qty = Number.isFinite(params.qty) && params.qty > 0 ? params.qty : 0;
  const price = Number.isFinite(params.price) && params.price > 0 ? params.price : 0;
  const lev = params.leverage > 0 ? params.leverage : 1;
  const notional = qty * price;
  const margin = notional / lev;
  const bps = params.orderType === 'LIMIT' ? params.makerFeeBps : params.takerFeeBps;
  const fee = notional * (bps / 10000);
  return {
    notional,
    margin,
    fee,
  };
}

export function computeUnrealizedPnlClient(
  side: 'LONG' | 'SHORT',
  qty: number,
  entryPrice: number,
  markPrice: number,
): number {
  if (!Number.isFinite(qty) || !Number.isFinite(entryPrice) || !Number.isFinite(markPrice)) {
    return 0;
  }
  const delta = side === 'LONG' ? markPrice - entryPrice : entryPrice - markPrice;
  return delta * qty;
}

export interface CapitalAllocationParams {
  equity: number;
  capitalPct: number;
  leverage: number;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  stopPct: number;
  rrRatio: number;
}

export interface CapitalAllocationPlan {
  qty: number;
  marginUsedUsd: number;
  notionalUsd: number;
  stopLoss: number;
  takeProfit: number;
  riskRewardRatio: number;
  expectedProfitUsd: number;
  expectedLossUsd: number;
  expectedProfitPctOnMargin: number;
  expectedLossPctOnMargin: number;
}

export function calculateCapitalAllocationPlan(
  params: CapitalAllocationParams,
): CapitalAllocationPlan | null {
  const { equity, capitalPct, leverage, side, entryPrice, stopPct, rrRatio } = params;
  if (
    !Number.isFinite(equity) ||
    !Number.isFinite(capitalPct) ||
    !Number.isFinite(leverage) ||
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(stopPct) ||
    !Number.isFinite(rrRatio) ||
    equity <= 0 ||
    capitalPct <= 0 ||
    leverage <= 0 ||
    entryPrice <= 0 ||
    stopPct <= 0 ||
    rrRatio <= 0
  ) {
    return null;
  }

  const clampedPct = Math.min(100, capitalPct);
  const marginUsedUsd = Number((equity * (clampedPct / 100)).toFixed(2));
  const notionalUsd = Number((marginUsedUsd * leverage).toFixed(2));
  const qty = Math.floor((notionalUsd / entryPrice) * 10000) / 10000;
  if (qty <= 0) return null;

  const stopDist = entryPrice * (stopPct / 100);
  const precision = entryPrice >= 1000 ? 2 : entryPrice >= 1 ? 4 : 6;
  const stopLoss = Number(
    (side === 'BUY' ? entryPrice - stopDist : entryPrice + stopDist).toFixed(precision),
  );
  const takeProfit = Number(
    (side === 'BUY' ? entryPrice + stopDist * rrRatio : entryPrice - stopDist * rrRatio).toFixed(
      precision,
    ),
  );
  const expectedLossUsd = Number((qty * stopDist).toFixed(2));
  const expectedProfitUsd = Number((qty * stopDist * rrRatio).toFixed(2));
  const denom = Math.max(marginUsedUsd, 0.01);

  return {
    qty,
    marginUsedUsd,
    notionalUsd,
    stopLoss,
    takeProfit,
    riskRewardRatio: Number(rrRatio.toFixed(2)),
    expectedProfitUsd,
    expectedLossUsd,
    expectedProfitPctOnMargin: Number(((expectedProfitUsd / denom) * 100).toFixed(2)),
    expectedLossPctOnMargin: Number(((expectedLossUsd / denom) * 100).toFixed(2)),
  };
}
