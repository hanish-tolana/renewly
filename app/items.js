// Item model and the rules that turn items into a dashboard. No DOM here.
import {
  addDays,
  addMonths,
  addPeriods,
  daysBetween,
  isRecurring,
  isValidDate,
  nextOnOrAfter,
  parts,
  periodMonths,
} from './dates.js';

export const CATEGORIES = [
  'ID & documents',
  'Insurance',
  'Warranty',
  'Subscription',
  'Membership',
  'Vehicle',
  'Home & utilities',
  'Health',
  'Other',
];

export const REMINDER_PRESETS = [90, 30, 14, 7, 1];
export const DEFAULT_REMINDERS = [30, 7];
export const MAX_REMINDER_DAYS = 365;

/** Choices for the repeat menu. 'custom-months' / 'custom-years' take a number from the user. */
export const REPEAT_OPTIONS = [
  { value: 'none', label: 'Does not repeat', repeat: { unit: 'none', interval: 0 } },
  { value: 'month-1', label: 'Every month', repeat: { unit: 'month', interval: 1 } },
  { value: 'month-3', label: 'Every 3 months', repeat: { unit: 'month', interval: 3 } },
  { value: 'month-6', label: 'Every 6 months', repeat: { unit: 'month', interval: 6 } },
  { value: 'year-1', label: 'Every year', repeat: { unit: 'year', interval: 1 } },
  { value: 'custom-months', label: 'Every … months', repeat: null },
  { value: 'custom-years', label: 'Every … years', repeat: null },
];

/** Maps a repeat rule back to a menu value (and the custom number, if any). */
export function repeatToOption(repeat) {
  if (!isRecurring(repeat)) return { value: 'none', interval: 1 };
  const preset = REPEAT_OPTIONS.find(
    (o) => o.repeat && o.repeat.unit === repeat.unit && o.repeat.interval === repeat.interval,
  );
  if (preset) return { value: preset.value, interval: repeat.interval };
  return { value: repeat.unit === 'year' ? 'custom-years' : 'custom-months', interval: repeat.interval };
}

export function optionToRepeat(value, interval) {
  if (value === 'custom-months') return { unit: 'month', interval: clampInt(interval, 1, 120, 1) };
  if (value === 'custom-years') return { unit: 'year', interval: clampInt(interval, 1, 50, 1) };
  const o = REPEAT_OPTIONS.find((x) => x.value === value);
  return o && o.repeat ? { ...o.repeat } : { unit: 'none', interval: 0 };
}

export function repeatLabel(repeat) {
  if (!isRecurring(repeat)) return 'One-time';
  const { unit, interval } = repeat;
  if (unit === 'month') return interval === 1 ? 'Monthly' : interval === 12 ? 'Yearly' : `Every ${interval} months`;
  return interval === 1 ? 'Yearly' : `Every ${interval} years`;
}

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** One-click starting points. Dates are filled in by the form (today + offset). */
export const TEMPLATES = [
  { key: 'passport', name: 'Passport', category: 'ID & documents', repeat: { unit: 'none', interval: 0 }, remindBefore: [180, 90, 30], plusMonths: 120 },
  { key: 'licence', name: "Driver's licence", category: 'ID & documents', repeat: { unit: 'none', interval: 0 }, remindBefore: [90, 30], plusMonths: 60 },
  { key: 'car-insurance', name: 'Car insurance', category: 'Insurance', repeat: { unit: 'year', interval: 1 }, remindBefore: [30, 7], plusMonths: 12 },
  { key: 'health-insurance', name: 'Health insurance', category: 'Insurance', repeat: { unit: 'year', interval: 1 }, remindBefore: [30, 7], plusMonths: 12 },
  { key: 'phone-warranty', name: 'Phone warranty', category: 'Warranty', repeat: { unit: 'none', interval: 0 }, remindBefore: [30], plusMonths: 12 },
  { key: 'streaming', name: 'Streaming subscription', category: 'Subscription', repeat: { unit: 'month', interval: 1 }, autoRenew: true, remindBefore: [3], plusMonths: 1 },
  { key: 'domain', name: 'Domain name', category: 'Subscription', repeat: { unit: 'year', interval: 1 }, remindBefore: [30, 7], plusMonths: 12 },
  { key: 'gym', name: 'Gym membership', category: 'Membership', repeat: { unit: 'year', interval: 1 }, remindBefore: [14], plusMonths: 12 },
];

export function templateDraft(key, today) {
  const t = TEMPLATES.find((x) => x.key === key);
  if (!t) return null;
  return {
    name: t.name,
    category: t.category,
    date: addMonths(today, t.plusMonths),
    repeat: { ...t.repeat },
    autoRenew: !!t.autoRenew,
    remindBefore: [...t.remindBefore],
    cost: null,
    currency: null,
    notes: '',
    url: '',
    split: 1,
    trial: false,
  };
}

// --- status, sharing and trials ----------------------------------------------

export const MAX_SPLIT = 20;
export const MAX_HISTORY = 60;
export const MAX_CHARGES = 36;
export const MAX_DOCS = 20;

export const isCancelled = (item) => item.status === 'cancelled';

/** Items that still count: everything that is not cancelled. */
export function activeItems(items) {
  return items.filter((i) => !isCancelled(i));
}

/** Cost per period that is yours: the full cost split between the people who share it. */
export function yourShare(item) {
  if (typeof item.cost !== 'number' || !(item.cost > 0)) return 0;
  const n = Number.isInteger(item.split) && item.split > 1 ? item.split : 1;
  return Math.round((item.cost / n) * 100) / 100;
}

/** A free trial: the item's date is the day the trial ends and the cost is what it will charge after that. */
export const isTrial = (item) => item.trial === true && isRecurring(item.repeat);

/** Marks a recurring item cancelled. It keeps its cost, so the money view can show what cancelling saves. */
export function cancelItem(item, today) {
  return { ...item, status: 'cancelled', cancelledOn: today, autoRenew: false, trial: false, updatedAt: Date.now() };
}

/** Brings a cancelled item back. Its next date is the first occurrence after today. */
export function reactivateItem(item, today) {
  const out = { ...item, status: 'active', cancelledOn: null, updatedAt: Date.now() };
  if (isRecurring(out.repeat) && out.date < today) out.date = nextOnOrAfter(out.date, out.repeat, today, out.anchorDay);
  return out;
}

/** Appends a price point when the price changed (the first point is the price itself). */
export function recordPrice(item, today, source = 'edit') {
  if (typeof item.cost !== 'number' || !(item.cost > 0)) return item;
  const history = Array.isArray(item.history) ? item.history : [];
  const last = history[history.length - 1];
  if (last && last.cost === item.cost && last.currency === item.currency) return item;
  const entry = { date: today, cost: item.cost, currency: item.currency, source };
  return { ...item, history: [...history, entry].slice(-MAX_HISTORY) };
}

/** Largest reminder window for an item, used to decide when it becomes "due soon". */
export function reminderWindow(item) {
  const list = Array.isArray(item.remindBefore) ? item.remindBefore : [];
  return list.length ? Math.max(...list) : 30;
}

/** The date that matters today: auto-renewing items roll forward on their own. */
export function effectiveDate(item, today) {
  if (item.autoRenew && isRecurring(item.repeat)) {
    return nextOnOrAfter(item.date, item.repeat, today, item.anchorDay);
  }
  return item.date;
}

/** { date, days, state } where state is 'overdue' | 'soon' | 'later'. */
export function itemStatus(item, today) {
  const date = effectiveDate(item, today);
  const days = daysBetween(today, date);
  let state = 'later';
  if (days < 0) state = 'overdue';
  else if (days <= reminderWindow(item)) state = 'soon';
  return { date, days, state };
}

const STATE_RANK = { overdue: 0, soon: 1, later: 2 };

export function sortByUrgency(items, today) {
  return items
    .map((item) => ({ item, status: itemStatus(item, today) }))
    .sort(
      (a, b) =>
        STATE_RANK[a.status.state] - STATE_RANK[b.status.state] ||
        a.status.days - b.status.days ||
        a.item.name.localeCompare(b.item.name),
    );
}

/** Cost per year for one recurring item (0 for one-time items or items without a cost). */
export function yearlyCost(item) {
  if (!isRecurring(item.repeat) || typeof item.cost !== 'number' || !(item.cost > 0)) return 0;
  return (item.cost * 12) / periodMonths(item.repeat);
}

/** Sum of yearly costs, grouped by currency: { USD: 120, EUR: 30 }. */
export function yearlyCostByCurrency(items) {
  const totals = {};
  for (const item of items) {
    const c = yearlyCost(item);
    if (!c) continue;
    const cur = item.currency || 'USD';
    totals[cur] = Math.round(((totals[cur] || 0) + c) * 100) / 100;
  }
  return totals;
}

export function summarize(allItems, today) {
  const items = activeItems(allItems);
  let overdue = 0;
  let next30 = 0;
  for (const item of items) {
    const { days } = itemStatus(item, today);
    if (days < 0) overdue += 1;
    else if (days <= 30) next30 += 1;
  }
  return { overdue, next30, total: items.length, yearly: yearlyCostByCurrency(items) };
}

/**
 * Mark a recurring item renewed: move it one period past its current due date.
 * If that is still today or earlier (renewed more than a period late), use the first date after today.
 */
export function markRenewed(item, today, newDate) {
  const now = Date.now();
  if (!isRecurring(item.repeat)) {
    if (!isValidDate(newDate)) throw new RangeError('A new expiry date is needed');
    return { ...item, date: newDate, anchorDay: parts(newDate).d, updatedAt: now };
  }
  const current = effectiveDate(item, today);
  let next = addPeriods(current, item.repeat, 1, item.anchorDay);
  if (next <= today) next = nextOnOrAfter(current, item.repeat, addDays(today, 1), item.anchorDay);
  return { ...item, date: next, updatedAt: now };
}

/**
 * Auto-renewing items whose stored date is in the past get their stored date moved forward.
 * A free trial whose end date has passed becomes a paid item.
 */
export function rollForward(items, today) {
  let changed = false;
  const out = items.map((item) => {
    if (isCancelled(item)) return item;
    const eff = effectiveDate(item, today);
    const trialOver = isTrial(item) && item.date < today;
    if (eff !== item.date || trialOver) {
      changed = true;
      return { ...item, date: eff, trial: trialOver ? false : item.trial };
    }
    return item;
  });
  return { items: out, changed };
}

/**
 * Items that should trigger a reminder today: inside a reminder window and not yet notified today.
 * Most urgent first, so a capped number of notifications shows the ones that matter.
 */
export function dueForNotification(items, today, lastNotified = {}) {
  const due = activeItems(items).filter((item) => {
    if (lastNotified[item.id] === today) return false;
    if (!Array.isArray(item.remindBefore) || !item.remindBefore.length) return false; // the user chose no reminders
    const { days } = itemStatus(item, today);
    return days <= reminderWindow(item);
  });
  return sortByUrgency(due, today).map(({ item }) => item);
}

/** 'cancelled' shows only cancelled items; every other category hides them. */
export function matchesFilter(item, query, category) {
  if (category === 'cancelled') {
    if (!isCancelled(item)) return false;
  } else {
    if (isCancelled(item)) return false;
    if (category && category !== 'all' && item.category !== category) return false;
  }
  if (!query) return true;
  const q = query.trim().toLowerCase();
  return [item.name, item.category, item.notes].some((s) => (s || '').toLowerCase().includes(q));
}

// --- currency ---------------------------------------------------------------

const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
const REGION_CURRENCY = {
  US: 'USD', GB: 'GBP', IN: 'INR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', HK: 'HKD',
  SG: 'SGD', KR: 'KRW', TW: 'TWD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK',
  HU: 'HUF', RO: 'RON', BG: 'BGN', TR: 'TRY', RU: 'RUB', UA: 'UAH', IL: 'ILS', AE: 'AED', SA: 'SAR',
  QA: 'QAR', KW: 'KWD', EG: 'EGP', ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', MA: 'MAD', BR: 'BRL',
  MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', ID: 'IDR', MY: 'MYR', TH: 'THB', VN: 'VND',
  PH: 'PHP', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', IS: 'ISK',
};

/** Best-guess currency for a locale such as "en-IN" → "INR". Falls back to USD. */
export function currencyForLocale(locale) {
  let region = '';
  try {
    region = new Intl.Locale(locale).maximize().region || '';
  } catch {
    region = (/[-_]([A-Za-z]{2})\b/.exec(locale || '') || [])[1] || '';
  }
  region = region.toUpperCase();
  if (EURO.includes(region)) return 'EUR';
  return REGION_CURRENCY[region] || 'USD';
}

export const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF', 'SGD', 'AED', 'BRL', 'MXN', 'ZAR', 'NGN', 'PKR', 'BDT', 'IDR', 'PHP', 'KRW'];

export function formatMoney(amount, currency, locale) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** How many items need attention now: overdue, or inside their own reminder window. Shown on the app's icon. */
export function dueCount(items, today) {
  return activeItems(items).filter((i) => itemStatus(i, today).days <= reminderWindow(i)).length;
}

/** A new item with the same details, for "one more like this". Dates, prices paid and documents stay with the original. */
export function copyDraft(item) {
  const { name, category, date, repeat, autoRenew, cost, currency, split, url, remindBefore, notes } = item;
  return { name: `${name} (copy)`, category, date, repeat: { ...repeat }, autoRenew, cost, currency, split, url, remindBefore: [...remindBefore], notes };
}
