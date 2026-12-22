export function formatCurrency(value: number, compact = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (compact && abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (compact && abs >= 10_000) {
    return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPct(value: number, showPlus = true): string {
  const prefix = value > 0 && showPlus ? '+' : '';
  return `${prefix}${value.toFixed(2)}%`;
}

export function formatPrice(value: number): string {
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (Math.abs(value) >= 1) {
    return value.toFixed(4).replace(/\.?0+$/, '');
  }
  return value.toFixed(6).replace(/\.?0+$/, '');
}

export function toUnixMs(unixSecondsOrMs: number): number {
  if (!Number.isFinite(unixSecondsOrMs)) return 0;
  return unixSecondsOrMs > 1e11 ? Math.floor(unixSecondsOrMs) : Math.floor(unixSecondsOrMs * 1000);
}

/** Fixed UTC+05:30 offset for Indian Standard Time (India observes no DST). */
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toIstShiftedDate(unixSecondsOrMs: number): Date {
  return new Date(toUnixMs(unixSecondsOrMs) + IST_OFFSET_MS);
}

function resolveChartTimeUnix(time: unknown): number | null {
  if (typeof time === 'number' && Number.isFinite(time)) {
    return time;
  }
  if (time && typeof time === 'object' && 'year' in time && 'month' in time && 'day' in time) {
    const bd = time as { year: number; month: number; day: number };
    return Math.floor(Date.UTC(bd.year, bd.month - 1, bd.day) / 1000);
  }
  return null;
}

export function formatUtcTimestamp(unixSecondsOrMs: number): string {
  const d = new Date(toUnixMs(unixSecondsOrMs));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatIstTimestamp(unixSecondsOrMs: number): string {
  const d = toIstShiftedDate(unixSecondsOrMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatIstChartTooltip(time: unknown): string {
  const unix = resolveChartTimeUnix(time);
  if (unix === null) return '';
  return `${formatIstTimestamp(unix)} IST`;
}

/**
 * Formats Lightweight Charts x-axis tick marks in IST (UTC+05:30).
 * TickMarkType enum values: Year=0, Month=1, DayOfMonth=2, Time=3, TimeWithSeconds=4.
 */
export function formatIstTickMark(time: unknown, tickMarkType: number): string {
  const unix = resolveChartTimeUnix(time);
  if (unix === null) return '';
  const d = toIstShiftedDate(unix);
  const yyyy = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth();
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const sec = String(d.getUTCSeconds()).padStart(2, '0');

  if (tickMarkType === 0) return String(yyyy);
  if (tickMarkType === 1) return `${MONTHS_SHORT[monthIdx]} '${String(yyyy).slice(-2)}`;
  if (tickMarkType === 2) return `${dd} ${MONTHS_SHORT[monthIdx]}`;
  if (tickMarkType === 4) return `${hh}:${min}:${sec}`;
  return `${hh}:${min}`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(0, Math.round(seconds / 60));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs < 24) return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`;
}
