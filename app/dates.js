// Calendar-date helpers. Dates are plain "YYYY-MM-DD" strings (no time, no timezone).
// All arithmetic goes through UTC so a date never shifts by a day because of the user's timezone.

const DAY_MS = 86400000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True if s is a real calendar date written as YYYY-MM-DD. */
export function isValidDate(s) {
  if (typeof s !== 'string') return false;
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

/** Splits a valid date string into numbers. */
export function parts(s) {
  const m = ISO_RE.exec(s);
  if (!m) throw new RangeError(`Not a YYYY-MM-DD date: ${s}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Days in month m (1-12) of year y. */
export function daysInMonth(y, m) {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function pad(n, w = 2) {
  return String(n).padStart(w, '0');
}

export function fromParts(y, m, d) {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** Whole days since 1970-01-01 for a date string. */
export function toDayNumber(s) {
  const { y, m, d } = parts(s);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return Math.round(dt.getTime() / DAY_MS);
}

export function fromDayNumber(n) {
  const dt = new Date(n * DAY_MS);
  return fromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Today's date in the user's own timezone. */
export function todayLocal(now = new Date()) {
  return fromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(s, n) {
  return fromDayNumber(toDayNumber(s) + n);
}

/** b - a in days (positive when b is later). */
export function daysBetween(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

/**
 * Adds n months. The day is clamped to the month's length, so Jan 31 + 1 month = Feb 28 (or 29).
 * anchorDay keeps the intended day across short months: Feb 28 + 1 month with anchorDay 31 = Mar 31.
 */
export function addMonths(s, n, anchorDay) {
  const { y, m, d } = parts(s);
  const want = anchorDay || d;
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fromParts(ny, nm, Math.min(want, daysInMonth(ny, nm)));
}

export function addYears(s, n, anchorDay) {
  return addMonths(s, n * 12, anchorDay);
}

/** Repeat rules: { unit: 'none' } | { unit: 'month', interval } | { unit: 'year', interval } */
export function isRecurring(repeat) {
  return !!repeat && (repeat.unit === 'month' || repeat.unit === 'year') && repeat.interval >= 1;
}

export function periodMonths(repeat) {
  if (!isRecurring(repeat)) return 0;
  return repeat.unit === 'year' ? repeat.interval * 12 : repeat.interval;
}

/** The date one (or k) periods after s. */
export function addPeriods(s, repeat, k = 1, anchorDay) {
  const months = periodMonths(repeat);
  if (!months) return s;
  return addMonths(s, months * k, anchorDay);
}

/**
 * First occurrence of a recurring date that is on or after `today`.
 * Occurrences are counted from the original date so month-end dates don't drift.
 */
export function nextOnOrAfter(s, repeat, today, anchorDay) {
  if (!isRecurring(repeat) || s >= today) return s;
  const months = periodMonths(repeat);
  const a = parts(s);
  const t = parts(today);
  const diffMonths = (t.y - a.y) * 12 + (t.m - a.m);
  let k = Math.max(0, Math.floor(diffMonths / months));
  let next = addMonths(s, months * k, anchorDay);
  while (next < today) {
    k += 1;
    next = addMonths(s, months * k, anchorDay);
  }
  return next;
}

/** "today", "tomorrow", "in 12 days", "3 days ago", "in 4 months", "in 2 years" (localised). */
export function countdownText(days, locale) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(days);
  if (abs < 60) return rtf.format(days, 'day');
  if (abs < 730) return rtf.format(Math.round(days / 30.4375), 'month');
  return rtf.format(Math.round(days / 365.25), 'year');
}

/** Localised long date for display, e.g. "31 Jan 2027". */
export function formatDate(s, locale, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const { y, m, d } = parts(s);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(dt);
}
