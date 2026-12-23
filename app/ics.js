// iCalendar (RFC 5545) export, so reminders live in the user's own calendar app.
import { addDays, isRecurring, parts } from './dates.js';
import { formatMoney, repeatLabel } from './items.js';

const CRLF = '\r\n';
const encoder = new TextEncoder();

/** Escapes a TEXT value: backslash, semicolon, comma and newlines. Other control characters are not allowed, so they are dropped. */
export function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

/**
 * Folds a content line so no physical line is longer than 75 octets (UTF-8).
 * Continuation lines start with one space. Multi-byte characters are never split.
 */
export function foldLine(line) {
  const out = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > limit) {
      out.push(current);
      current = ' ';
      size = 1;
      limit = 75;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join(CRLF);
}

function compactDate(s) {
  return s.replace(/-/g, '');
}

function utcStamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * RRULE for a repeat rule. Month-end dates use BYSETPOS so "the 31st" becomes the last day
 * of shorter months instead of being skipped (which is what a plain BYMONTHDAY=31 would do).
 */
export function rrule(repeat, date, anchorDay) {
  if (!isRecurring(repeat)) return null;
  const { m, d } = parts(date);
  const day = anchorDay || d;
  if (repeat.unit === 'month') {
    let rule = `FREQ=MONTHLY;INTERVAL=${repeat.interval}`;
    if (day > 28) {
      const days = [];
      for (let i = 28; i <= day; i += 1) days.push(i);
      rule += `;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
    }
    return rule;
  }
  let rule = `FREQ=YEARLY;INTERVAL=${repeat.interval}`;
  // A February date anchored to the 29th or later (e.g. a month-end item) is the 29th in leap years.
  if (m === 2 && day >= 29) rule += ';BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1';
  return rule;
}

/**
 * Alarm trigger for "n days before" an all-day event, at 09:00 local time on that day.
 * All-day events start at midnight, so n days before at 09:00 is -(n-1) days and 15 hours.
 */
export function alarmTrigger(n) {
  if (n <= 0) return 'PT9H';
  return n === 1 ? '-PT15H' : `-P${n - 1}DT15H`;
}

function summaryFor(item) {
  if (!isRecurring(item.repeat)) return `${item.name} expires`;
  return item.autoRenew ? `${item.name} renews` : `${item.name} renewal due`;
}

function describe(item, locale) {
  const lines = [`Category: ${item.category}`, `Repeats: ${repeatLabel(item.repeat)}`];
  if (typeof item.cost === 'number' && item.cost > 0) {
    lines.push(`Cost: ${formatMoney(item.cost, item.currency || 'USD', locale)}`);
  }
  if (item.notes) lines.push('', item.notes);
  lines.push('', 'Added from Cadentia');
  return lines.join('\n');
}

function reminderText(item, n) {
  if (n <= 0) return `${summaryFor(item)} today`;
  return `${summaryFor(item)} in ${n} day${n === 1 ? '' : 's'}`;
}

/** Lines (unfolded) for one VEVENT. */
export function eventLines(item, { now = new Date(), locale } = {}) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${item.id}@cadentia`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;VALUE=DATE:${compactDate(item.date)}`,
    `DTEND;VALUE=DATE:${compactDate(addDays(item.date, 1))}`,
    `SUMMARY:${escapeText(summaryFor(item))}`,
    `DESCRIPTION:${escapeText(describe(item, locale))}`,
    `CATEGORIES:${escapeText(item.category)}`,
    'TRANSP:TRANSPARENT',
  ];
  const rule = rrule(item.repeat, item.date, item.anchorDay);
  if (rule) lines.push(`RRULE:${rule}`);
  const reminders = [...new Set(item.remindBefore || [])].sort((a, b) => b - a);
  for (const n of reminders) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(reminderText(item, n))}`,
      `TRIGGER:${alarmTrigger(n)}`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT');
  return lines;
}

/** A complete calendar file for the given items. */
export function buildCalendar(items, { now = new Date(), locale, name = 'Cadentia' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cadentia//Cadentia 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
  ];
  for (const item of items) lines.push(...eventLines(item, { now, locale }));
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}
