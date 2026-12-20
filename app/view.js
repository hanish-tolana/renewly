// View maths for the glass UI: countdown labels, ring fill and the 12-month timeline layout.
// Pure functions (no DOM) so they can be tested in Node.
import { addMonths, daysBetween, fromParts, parts } from './dates.js';

/**
 * Short countdown for the centre of a ring.
 * { num: "12", unit: "days" } · { num: "Today", unit: "" } · { num: "3", unit: "days late" } · { num: "10", unit: "years" }
 */
export function compactCountdown(days) {
  if (days === 0) return { num: 'Today', unit: '' };
  const abs = Math.abs(days);
  const late = days < 0 ? ' late' : '';
  if (abs < 100) return { num: String(abs), unit: `${abs === 1 ? 'day' : 'days'}${late}` };
  if (abs < 730) {
    const n = Math.round(abs / 30.4375);
    return { num: String(n), unit: `${n === 1 ? 'month' : 'months'}${late}` };
  }
  const n = Math.round(abs / 365.25);
  return { num: String(n), unit: `${n === 1 ? 'year' : 'years'}${late}` };
}

/**
 * How full a countdown ring is (0..1): full while the date is further away than the reminder window,
 * then emptying day by day. Overdue items show a full ring (drawn in red).
 */
export function ringFraction(days, windowDays) {
  if (days < 0) return 1;
  if (!(windowDays > 0)) return days > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, days / windowDays));
}

/** Ring colour state: 'danger' when overdue, 'warn' inside the reminder window, otherwise 'ok'. */
export function ringTone(state) {
  if (state === 'overdue') return 'danger';
  if (state === 'soon') return 'warn';
  return 'ok';
}

/**
 * Lays out the 12-month timeline.
 * entries: [{ id, date, days }]  (date = effective date, days = days from today)
 * Returns months (labels and x), today's x, and one bubble per entry with x, lane and zone:
 *   'overdue' (left gutter), 'range' (on the calendar), 'later' (right gutter, beyond the 12 months).
 */
export function timelineLayout(entries, today, { months = 12, pxPerDay = 5, gutter = 96, bubble = 44, maxLanes = 4 } = {}) {
  const { y, m } = parts(today);
  const start = fromParts(y, m, 1);
  const end = addMonths(start, months);
  const x0 = gutter;
  const rangeWidth = daysBetween(start, end) * pxPerDay;
  const width = x0 + rangeWidth + gutter;

  const monthList = [];
  for (let i = 0; i < months; i++) {
    const d = addMonths(start, i);
    const next = addMonths(start, i + 1);
    const p = parts(d);
    monthList.push({
      date: d,
      month: p.m,
      year: p.y,
      x: x0 + daysBetween(start, d) * pxPerDay,
      width: daysBetween(d, next) * pxPerDay,
    });
  }

  const placed = entries.map((e) => {
    let zone;
    let x;
    if (e.days < 0) {
      zone = 'overdue';
      x = gutter / 2;
    } else if (e.date >= end) {
      zone = 'later';
      x = x0 + rangeWidth + gutter / 2;
    } else {
      zone = 'range';
      x = x0 + daysBetween(start, e.date) * pxPerDay + pxPerDay / 2;
    }
    return { ...e, zone, x: Math.round(x) };
  });

  // Greedy lanes so bubbles never overlap (until maxLanes is reached).
  const order = [...placed].sort((a, b) => a.x - b.x || String(a.id).localeCompare(String(b.id)));
  const laneEnds = [];
  for (const b of order) {
    let lane = laneEnds.findIndex((endX) => endX <= b.x - bubble);
    if (lane < 0) {
      if (laneEnds.length < maxLanes) lane = laneEnds.length;
      else lane = laneEnds.indexOf(Math.min(...laneEnds));
    }
    laneEnds[lane] = b.x;
    b.lane = lane;
  }

  return {
    start,
    end,
    width,
    x0,
    rangeWidth,
    months: monthList,
    todayX: x0 + daysBetween(start, today) * pxPerDay + Math.round(pxPerDay / 2),
    bubbles: placed,
    lanes: Math.max(1, laneEnds.length),
    pxPerDay,
  };
}

/** The date under an x position on the timeline (clamped to the 12-month range). */
export function dateAtX(layout, x) {
  const day = Math.floor((x - layout.x0) / layout.pxPerDay);
  const max = layout.rangeWidth / layout.pxPerDay - 1;
  const clamped = Math.max(0, Math.min(max, day));
  const { y, m, d } = parts(layout.start);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d + clamped);
  return fromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
