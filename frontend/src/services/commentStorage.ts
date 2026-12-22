import type { CandleBar, ChartComment, EngineRun, TradeRecord } from '../types/engine';
import { formatCurrency, formatIstTimestamp, formatPct, formatPrice } from '../utils/formatters';

const STORAGE_KEY_PREFIX = 'quant-chart-comments:v1:';

export function loadCommentsForRun(runId: string): ChartComment[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${runId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChartComment[]) : [];
  } catch {
    return [];
  }
}

export function saveCommentsForRun(runId: string, comments: ChartComment[]): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${runId}`, JSON.stringify(comments));
  } catch {
    // Ignore storage quota errors in restricted browser contexts.
  }
}

/**
 * Generates a structured debug prompt combining the user's chart question,
 * exact candle state, indicator snapshot, and engine trade reasoning so the
 * user can paste it straight into Claude / their AI workflow.
 */
export function buildEngineDiagnosticPrompt(params: {
  run: EngineRun;
  commentText: string;
  bar?: CandleBar;
  trade?: TradeRecord;
}): string {
  const { run, commentText, bar, trade } = params;
  const lines: string[] = [
    `## Engine Diagnostic Request (${run.engineVersion} — ${run.strategyName})`,
    `- **Symbol / Timeframe:** ${run.symbol} (${run.timeframe})`,
    `- **Run ID:** ${run.runId}`,
    '',
    `### My Question / Chart Note`,
    commentText.trim(),
    '',
  ];

  if (bar) {
    lines.push(
      `### Candle Snapshot @ ${formatIstTimestamp(bar.time)} IST`,
      `- Open: ${formatPrice(bar.open)} | High: ${formatPrice(bar.high)} | Low: ${formatPrice(bar.low)} | Close: ${formatPrice(bar.close)}${bar.volume !== undefined ? ` | Vol: ${bar.volume}` : ''}`,
    );
    const indVals = run.indicators
      .map((ind) => {
        const pt = ind.points.find((p) => p.time === bar.time);
        return pt ? `${ind.name}: ${pt.value.toFixed(2)}` : null;
      })
      .filter(Boolean);
    if (indVals.length > 0) {
      lines.push(`- Indicators: ${indVals.join(' | ')}`);
    }
    lines.push('');
  }

  if (trade) {
    lines.push(
      `### Trade Record (${trade.id} — ${trade.side.toUpperCase()})`,
      `- **Entry:** ${formatIstTimestamp(trade.entryTime)} IST @ ${formatPrice(trade.entryPrice)}`,
      `- **Exit:** ${formatIstTimestamp(trade.exitTime)} IST @ ${formatPrice(trade.exitPrice)}`,
      `- **PnL:** ${formatCurrency(trade.pnl)} (${formatPct(trade.pnlPct)}) | Fees: ${formatCurrency(trade.fee)} | Slippage: ${formatCurrency(trade.slippage)}`,
      `- **Entry Reason Logged:** ${trade.entryReason}`,
      `- **Exit Reason Logged:** ${trade.exitReason}`,
    );
    if (trade.researchBasis) {
      lines.push(`- **Research Basis:** ${trade.researchBasis}`);
    }
    if (trade.evidence && trade.evidence.length > 0) {
      lines.push('- **Rule Evidence:**');
      for (const ev of trade.evidence) {
        lines.push(`  - [${ev.passed ? 'PASS' : 'FAIL'}] ${ev.label}: ${ev.value}`);
      }
    }
    lines.push('');
  }

  lines.push(
    `### What I Need Explained`,
    `1. Explain why my engine took (or exited) this trade based on the logged inputs and strategy logic.`,
    `2. Identify whether this failed due to lookahead bias, missing regime/volatility filter, stop placement, or execution friction.`,
    `3. Propose the exact concrete rule change to test in the next engine upgrade step.`,
  );

  return lines.join('\n');
}

export function exportCommentsAsMarkdown(run: EngineRun, comments: ChartComment[]): string {
  const header = [
    `# Engine Review Notes — ${run.symbol} (${run.timeframe})`,
    `- **Run:** ${run.runId} | **Engine:** ${run.engineVersion} | **Strategy:** ${run.strategyName}`,
    `- **Exported:** ${new Date().toISOString()}`,
    '',
  ];

  if (comments.length === 0) {
    return [...header, '_No pinned comments recorded._'].join('\n');
  }

  const body = comments.map((c, idx) => {
    const trade = c.tradeId ? run.trades.find((t) => t.id === c.tradeId) : undefined;
    const status = c.resolved ? 'RESOLVED' : 'OPEN';
    return [
      `## ${idx + 1}. [${c.category.toUpperCase()} · ${status}] @ ${formatIstTimestamp(c.time)} IST`,
      trade
        ? `- **Linked Trade:** ${trade.id} (${trade.side.toUpperCase()}, PnL ${formatCurrency(trade.pnl)})`
        : '',
      `- **Note:** ${c.text}`,
      c.engineReply ? `- **Diagnostic / Resolution:** ${c.engineReply}` : '',
      '',
    ]
      .filter(Boolean)
      .join('\n');
  });

  return [...header, ...body].join('\n');
}
