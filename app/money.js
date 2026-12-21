// The money view: what everything costs, by month and by category, what cancelling saves,
// which prices went up and what is about to be charged. Pure functions (no DOM).
import { addMonths, addPeriods, daysBetween, fromParts, isRecurring, nextOnOrAfter, parts, periodMonths } from './dates.js';
import { activeItems, effectiveDate, isCancelled, isTrial, yearlyCost, yourShare } from './items.js';

const round2 = (n) => Math.round(n * 100) / 100;

/** Your yearly share of one item: the yearly cost divided between the people who share it. */
export function yearlyShare(item) {
  if (!isRecurring(item.repeat)) return 0;
  const share = yourShare(item);
  return share ? round2((share * 12) / periodMonths(item.repeat)) : 0;
}

export const monthlyShare = (item) => round2(yearlyShare(item) / 12);

/**
 * Converts an amount into the home currency with the user's own rates: rates[cur] = how many units of the
 * home currency one unit of `cur` buys. Returns null when no rate is known.
 */
export function convert(amount, currency, home, rates = {}) {
  if (currency === home) return amount;
  const r = Number(rates[currency]);
  return Number.isFinite(r) && r > 0 ? round2(amount * r) : null;
}

/**
 * Cleans the rate table the user types: positive numbers only, never a rate for the home currency.
 */
export function cleanRates(raw, home) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [cur, v] of Object.entries(raw)) {
    const c = String(cur).trim().toUpperCase();
    const n = Number(v);
    if (/^[A-Z]{3}$/.test(c) && c !== home && Number.isFinite(n) && n > 0 && n < 1e7) out[c] = n;
  }
  return out;
}

/** Adds amounts per currency into a { USD: 12.5, EUR: 3 } table. */
function addTo(table, currency, amount) {
  if (!amount) return;
  table[currency] = round2((table[currency] || 0) + amount);
}

/**
 * Totals a list of { currency, amount } in the home currency.
 * { total, byCurrency, missing } where total is null-free only when every currency has a rate;
 * `missing` lists the currencies that could not be converted (their amounts are still in byCurrency).
 */
export function totalIn(home, rates, entries) {
  const byCurrency = {};
  let total = 0;
  const missing = new Set();
  for (const { currency, amount } of entries) {
    addTo(byCurrency, currency, amount);
    const v = convert(amount, currency, home, rates);
    if (v === null) missing.add(currency);
    else total += v;
  }
  return { total: round2(total), byCurrency, missing: [...missing], complete: missing.size === 0 };
}

/**
 * The spend summary for the money view.
 * per: 'month' | 'year'. Only active recurring items with a cost count; free trials count too (that is what they will cost).
 */
export function spendSummary(items, { per = 'month', home = 'USD', rates = {} } = {}) {
  const paying = activeItems(items).filter((i) => yearlyShare(i) > 0);
  const amountOf = (i) => (per === 'year' ? yearlyShare(i) : monthlyShare(i));
  const all = totalIn(home, rates, paying.map((i) => ({ currency: i.currency, amount: amountOf(i) })));

  const cats = new Map();
  for (const i of paying) {
    const c = cats.get(i.category) || { category: i.category, count: 0, entries: [] };
    c.count += 1;
    c.entries.push({ currency: i.currency, amount: amountOf(i) });
    cats.set(i.category, c);
  }
  const categories = [...cats.values()]
    .map((c) => ({ category: c.category, count: c.count, ...totalIn(home, rates, c.entries) }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  const max = categories.reduce((m, c) => Math.max(m, c.total), 0);
  for (const c of categories) c.fraction = max ? c.total / max : 0;

  const fullPrice = totalIn(
    home,
    rates,
    paying.map((i) => ({ currency: i.currency, amount: per === 'year' ? yearlyCost(i) : round2(yearlyCost(i) / 12) })),
  );

  return { per, home, count: paying.length, ...all, categories, fullPrice: fullPrice.total, shared: paying.some((i) => i.split > 1) };
}

/** What the cancelled items would have cost: a yearly total and the list, most expensive first. */
export function savings(items, { home = 'USD', rates = {} } = {}) {
  const cancelled = items.filter((i) => isCancelled(i) && yearlyShare(i) > 0);
  const list = cancelled
    .map((item) => ({ item, yearly: yearlyShare(item), currency: item.currency }))
    .sort((a, b) => b.yearly - a.yearly);
  return { count: cancelled.length, list, ...totalIn(home, rates, list.map((x) => ({ currency: x.currency, amount: x.yearly }))) };
}

/** Items whose price changed since the first price on record, with the change in percent. */
export function priceChanges(items) {
  const out = [];
  for (const item of items) {
    const h = Array.isArray(item.history) ? item.history.filter((p) => p.currency === item.currency) : [];
    if (h.length < 2) continue;
    const first = h[0];
    const last = h[h.length - 1];
    if (first.cost === last.cost) continue;
    out.push({
      item,
      from: first.cost,
      to: last.cost,
      since: last.date,
      pct: first.cost ? Math.round(((last.cost - first.cost) / first.cost) * 100) : null,
      up: last.cost > first.cost,
    });
  }
  return out.sort((a, b) => (b.to - b.from) - (a.to - a.from));
}

/**
 * Every expected charge in the next `days` days: recurring items with a cost that renew by themselves
 * (something you renew by hand is a decision, not a charge). Soonest first.
 */
export function upcomingCharges(items, today, days = 30, { home = 'USD', rates = {} } = {}) {
  const list = [];
  for (const item of activeItems(items)) {
    if (!item.autoRenew || !isRecurring(item.repeat) || !(yourShare(item) > 0)) continue;
    let date = effectiveDate(item, today);
    while (daysBetween(today, date) <= days) {
      list.push({ item, date, amount: yourShare(item), currency: item.currency, trial: isTrial(item) && date === item.date });
      date = addPeriods(date, item.repeat, 1, item.anchorDay);
    }
  }
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.item.name.localeCompare(b.item.name)));
  const paid = list.filter((c) => !c.trial);
  return { list, count: paid.length, ...totalIn(home, rates, paid.map((c) => ({ currency: c.currency, amount: c.amount }))) };
}

/**
 * Expected spend per calendar month for the next `months` months, starting with the current month.
 * Every recurring item's occurrences are counted (whether renewed by hand or not), and one-time items with a cost
 * count once, on their date. Returns [{ month: 'YYYY-MM', date, total, byCurrency, complete, items: n }].
 */
export function monthlySchedule(items, today, months = 12, { home = 'USD', rates = {} } = {}) {
  const { y, m } = parts(today);
  const start = fromParts(y, m, 1);
  const end = addMonths(start, months);
  const buckets = [];
  for (let i = 0; i < months; i++) {
    const date = addMonths(start, i);
    buckets.push({ month: date.slice(0, 7), date, entries: [], names: new Set() });
  }
  const bucketOf = (date) => {
    const p = parts(date);
    return buckets[(p.y - y) * 12 + (p.m - m)];
  };
  for (const item of activeItems(items)) {
    const share = yourShare(item);
    if (!share) continue;
    if (!isRecurring(item.repeat)) {
      if (item.date >= start && item.date < end) {
        const b = bucketOf(item.date);
        b.entries.push({ currency: item.currency, amount: share });
        b.names.add(item.id);
      }
      continue;
    }
    // Count from the first occurrence on or after the start of this month, trial end included.
    let date = item.date >= start ? item.date : nextOnOrAfter(item.date, item.repeat, start, item.anchorDay);
    let guard = 0;
    while (date < end && guard++ < 400) {
      const b = bucketOf(date);
      if (b) {
        b.entries.push({ currency: item.currency, amount: share });
        b.names.add(item.id);
      }
      date = addPeriods(date, item.repeat, 1, item.anchorDay);
    }
  }
  const out = buckets.map((b) => ({ month: b.month, date: b.date, items: b.names.size, ...totalIn(home, rates, b.entries) }));
  const max = out.reduce((x, b) => Math.max(x, b.total), 0);
  for (const b of out) b.fraction = max ? b.total / max : 0;
  return out;
}

/** Free trials that end within `days` days (they then start charging). */
export function trialsEnding(items, today, days = 30) {
  return activeItems(items)
    .filter((i) => isTrial(i) && daysBetween(today, i.date) <= days)
    .map((item) => ({ item, date: item.date, days: daysBetween(today, item.date), amount: yourShare(item), currency: item.currency }))
    .sort((a, b) => a.days - b.days);
}

// --- duplicates ---------------------------------------------------------------

const STOP = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'my', 'our', 'plan', 'premium', 'basic', 'standard', 'monthly', 'yearly', 'annual', 'subscription', 'membership', 'insurance', 'renewal']);

/** Words that identify an item: lower-case, letters and digits only, without filler words. */
export function nameTokens(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** 0..1: how alike two names are (shared words over the shorter name's words). */
export function nameSimilarity(a, b) {
  const ta = nameTokens(a);
  const tb = new Set(nameTokens(b));
  if (!ta.length || !tb.size) return 0;
  const shared = ta.filter((w) => tb.has(w)).length;
  return shared / Math.min(ta.length, tb.size);
}

/**
 * Pairs of active items that look like the same thing twice: the same statement merchant, or names that match
 * and the same category. Each pair once, as { a, b, reason }.
 */
export function findDuplicates(items) {
  const list = activeItems(items);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.merchant && a.merchant === b.merchant) out.push({ a, b, reason: 'same charge on your statement' });
      else if (a.category === b.category && nameSimilarity(a.name, b.name) >= 0.99) out.push({ a, b, reason: 'same name' });
    }
  }
  return out;
}

// --- report -----------------------------------------------------------------------

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const periodText = (r) => (!isRecurring(r) ? 'one-time' : r.unit === 'month' ? (r.interval === 1 ? 'monthly' : `every ${r.interval} months`) : r.interval === 1 ? 'yearly' : `every ${r.interval} years`);

/**
 * The spending report: one row per item with its cost, your share, the yearly amount, status and the dates that matter,
 * then a blank line and the totals by category and by month.
 */
export function spendingReport(items, today, { home = 'USD', rates = {} } = {}) {
  const rows = [
    ['Name', 'Category', 'Status', 'Cost', 'Currency', 'Billed', 'People sharing', 'Your share per period', 'Your share per year', 'Next date', 'Free trial', 'Cancelled on', 'Last charged', 'Charges on record', 'Price history', 'Link', 'Notes'],
  ];
  const sorted = [...items].sort((a, b) => yearlyShare(b) - yearlyShare(a) || a.name.localeCompare(b.name));
  for (const i of sorted) {
    const charges = Array.isArray(i.charges) ? i.charges : [];
    const history = Array.isArray(i.history) ? i.history : [];
    rows.push([
      i.name,
      i.category,
      isCancelled(i) ? 'cancelled' : 'active',
      typeof i.cost === 'number' ? i.cost.toFixed(2) : '',
      i.currency,
      periodText(i.repeat),
      i.split > 1 ? i.split : 1,
      yourShare(i) ? yourShare(i).toFixed(2) : '',
      yearlyShare(i) ? yearlyShare(i).toFixed(2) : '',
      isCancelled(i) ? '' : effectiveDate(i, today),
      isTrial(i) ? `ends ${i.date}` : '',
      i.cancelledOn || '',
      charges.length ? charges[charges.length - 1].date : '',
      charges.length,
      history.map((p) => `${p.date} ${p.cost} ${p.currency}`).join('; '),
      i.url || '',
      i.notes || '',
    ]);
  }
  const yearly = spendSummary(items, { per: 'year', home, rates });
  rows.push([], ['Yearly total of your shares', home, yearly.complete ? yearly.total.toFixed(2) : `${yearly.total.toFixed(2)} (plus amounts without a rate)`]);
  for (const [cur, amount] of Object.entries(yearly.byCurrency)) rows.push(['  in', cur, amount.toFixed(2)]);
  rows.push([], ['Category', 'Items', `Per year (${home})`]);
  for (const c of yearly.categories) rows.push([c.category, c.count, c.total.toFixed(2)]);
  const saved = savings(items, { home, rates });
  if (saved.count) rows.push([], ['Saved per year by cancelling', home, saved.total.toFixed(2), `${saved.count} item${saved.count === 1 ? '' : 's'}`]);
  rows.push([], ['Month', 'Expected spend', 'Items']);
  for (const b of monthlySchedule(items, today, 12, { home, rates })) rows.push([b.month, b.total.toFixed(2), b.items]);
  return toCsv(rows);
}
