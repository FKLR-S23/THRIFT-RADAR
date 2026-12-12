const SYMBOLS = { PHP: '₱', JPY: '¥', USD: '$', EUR: '€', GBP: '£', KRW: '₩', CNY: 'CN¥', HKD: 'HK$', SGD: 'S$', MYR: 'RM ', AUD: 'A$', CAD: 'C$' };

export function price(amount, currency = 'PHP') {
  if (amount === null || amount === undefined || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const decimals = ['JPY', 'KRW'].includes(currency) || Number.isInteger(n) ? 0 : 2;
  const num = n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const sym = SYMBOLS[currency];
  return sym ? `${sym}${num}` : `${num} ${currency}`;
}

export function relTime(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const m = 60000;
  const h = 60 * m;
  const d = 24 * h;
  let s;
  if (abs < m) s = 'just now';
  else if (abs < h) s = `${Math.round(abs / m)}m`;
  else if (abs < d) s = `${Math.round(abs / h)}h`;
  else if (abs < 30 * d) s = `${Math.round(abs / d)}d`;
  else return dateShort(iso);
  if (s === 'just now') return s;
  return diff >= 0 ? `${s} ago` : `in ${s}`;
}

export function dateShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function dateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((start(today) - start(d)) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** ISO -> value for <input type="datetime-local"> in local time. */
export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function levelOf(score, scoring) {
  if (score === null || score === undefined || score < 0) return 'none';
  if (score >= (scoring?.highThreshold ?? 70)) return 'high';
  if (score >= (scoring?.mediumThreshold ?? 40)) return 'medium';
  return 'low';
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export const AVAILABILITY_LABELS = {
  available: 'Available',
  reserved: 'Reserved',
  sold: 'Sold',
  removed: 'Removed',
  unknown: 'Unknown',
};

export const STATE_LABELS = { active: 'Active', disliked: 'Disliked', ignored: 'Ignored', archived: 'Archived' };
export const ORIGIN_LABELS = { manual: 'Manual', sample: 'Sample', collected: 'Collected', imported: 'Imported' };
