// Reads a bank or card statement (CSV) on the device and finds the charges that come back every month or year.
// Pure functions (no DOM, no network): the file never leaves the browser.
import { addMonths, daysBetween, daysInMonth, fromParts, isValidDate } from './dates.js';
import { CATEGORIES } from './items.js';
import { nameSimilarity } from './money.js';

export const MAX_STATEMENT_BYTES = 20 * 1024 * 1024;
export const MAX_ROWS = 50000;

// --- CSV ----------------------------------------------------------------------------

/** Picks the delimiter that splits the first lines most consistently. */
export function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ',';
  let bestScore = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = lines.map((l) => splitLine(l, d).length);
    const mode = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)] || 0;
    if (mode < 2) continue;
    const consistent = counts.filter((c) => c === mode).length;
    const score = consistent * 100 + mode;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function splitLine(line, d) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Parses CSV text into rows of trimmed strings. Quoted fields may contain the delimiter and line breaks. */
export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
      continue;
    }
    if (ch === '"') q = true;
    else if (ch === delimiter) {
      row.push(cur.trim());
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cur = '';
      if (rows.length >= MAX_ROWS) break;
    } else cur += ch;
  }
  row.push(cur.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

// --- amounts and dates --------------------------------------------------------------

/**
 * Reads a money amount written almost any way: "1,234.56", "1.234,56", "-12.00", "(12.00)", "$9.99", "9,99 €", "12.00 DR".
 * Returns a number (negative for money going out when the sign says so) or null.
 */
export function parseAmount(text) {
  if (text === null || text === undefined) return null;
  let s = String(text).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  // A minus before the number (even after a currency sign) or after it.
  if (/^[^\d]*-[^\d]*\d/.test(s) || /\d\s*-$/.test(s)) negative = true;
  if (/\b(DR|DB|DEBIT)\b/i.test(s)) negative = true;
  if (/\b(CR|CREDIT)\b/i.test(s)) negative = false;
  const digits = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(digits)) return null;
  const lastComma = digits.lastIndexOf(',');
  const lastDot = digits.lastIndexOf('.');
  let normalized;
  if (lastComma > -1 && lastDot > -1) {
    // Both present: whichever comes last is the decimal mark ("1.234,56" or "1,234.56").
    normalized = lastComma > lastDot ? digits.replace(/\./g, '').replace(',', '.') : digits.replace(/,/g, '');
  } else if (lastComma > -1) {
    // "1,234" and "1,234,567" group thousands; "9,99" and "12,5" are decimals.
    const after = digits.length - lastComma - 1;
    normalized = after === 3 ? digits.replace(/,/g, '') : digits.replace(/,/g, '').slice(0, -after) + '.' + digits.slice(-after);
  } else if (lastDot > -1) {
    // "1.234.567" groups thousands; a single dot is the decimal mark.
    normalized = digits.indexOf('.') !== lastDot ? digits.replace(/\./g, '') : digits;
  } else normalized = digits;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  const abs = Math.round(Math.abs(n) * 100) / 100;
  return negative ? -abs : abs;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/**
 * Reads a date in the common statement formats. `order` says how to read "a/b/c": 'dmy' or 'mdy'.
 * Returns "YYYY-MM-DD" or null.
 */
export function parseDate(text, order = 'dmy') {
  if (!text) return null;
  const s = String(text).trim();
  let m;
  const year = (y) => (y.length === 2 ? Number(y) + 2000 : Number(y));
  const make = (y, mo, d) => (isValidDate(fromParts(y, mo, d)) ? fromParts(y, mo, d) : null);
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s))) return make(Number(m[1]), Number(m[2]), Number(m[3]));
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return make(Number(m[1]), Number(m[2]), Number(m[3]));
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[T ].*)?$/.exec(s))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = year(m[3]);
    if (order === 'mdy' && b <= 31 && a <= 12) return make(y, a, b);
    if (a <= 31 && b <= 12) return make(y, b, a);
    if (b <= 31 && a <= 12) return make(y, a, b);
    return null;
  }
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{2}|\d{4})$/.exec(s))) {
    const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    return mo ? make(year(m[3]), mo, Number(m[1])) : null;
  }
  if ((m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/.exec(s))) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mo ? make(year(m[3]), mo, Number(m[2])) : null;
  }
  return null;
}

/** Looks at every "a/b/c" value: if any first number is over 12 the file is day-first, if any second is, month-first. */
export function detectDateOrder(values, fallback = 'dmy') {
  let dayFirst = false;
  let monthFirst = false;
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})/.exec(String(v || '').trim());
    if (!m) continue;
    if (Number(m[1]) > 12) dayFirst = true;
    if (Number(m[2]) > 12) monthFirst = true;
  }
  if (dayFirst && !monthFirst) return 'dmy';
  if (monthFirst && !dayFirst) return 'mdy';
  return fallback;
}

// --- columns --------------------------------------------------------------------------

const HEAD = {
  date: /^(transaction |posting |posted |value |booking |trans\.? ?)?(date|day|datum|fecha|data)\b|date$/i,
  amount: /^(amount|amt|transaction amount|value|sum|total|betrag|montant|importe|withdrawal|payment|charge)s?( \(.*\))?$/i,
  debit: /^(debit|withdrawals?|money out|paid out|out|spent|dr|charges?)( amount)?$/i,
  credit: /^(credit|deposits?|money in|paid in|in|received|cr)( amount)?$/i,
  description: /^(description|details?|narrative|memo|merchant|payee|name|transaction|particulars|text|reference|beschreibung|libell[eé]|concepto|descri[cç][aã]o)s?$/i,
  currency: /^(currency|ccy|curr|währung|devise|moneda)$/i,
};

/**
 * Works out which column holds what, with or without a header row.
 * Returns { header, date, amount, debit, credit, description, currency, order } (indexes, -1 when absent).
 */
export function detectColumns(rows, { locale = 'en' } = {}) {
  if (!rows.length) return null;
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length));
  const first = rows[0];
  const col = { header: false, date: -1, amount: -1, debit: -1, credit: -1, description: -1, currency: -1, order: 'dmy' };
  const fallbackOrder = /^en-US|^en$|^es-US|^fil|^en-PH/i.test(locale) ? 'mdy' : 'dmy';

  // 1. A header row names the columns.
  const looksLikeHeader = first.every((c) => !parseDate(c) && parseAmount(c) === null) && first.some((c) => /[a-z]{3,}/i.test(c));
  if (looksLikeHeader) {
    col.header = true;
    first.forEach((name, i) => {
      const n = name.trim();
      if (col.date < 0 && HEAD.date.test(n)) col.date = i;
      else if (col.debit < 0 && HEAD.debit.test(n)) col.debit = i;
      else if (col.credit < 0 && HEAD.credit.test(n)) col.credit = i;
      else if (col.amount < 0 && HEAD.amount.test(n)) col.amount = i;
      else if (col.description < 0 && HEAD.description.test(n)) col.description = i;
      else if (col.currency < 0 && HEAD.currency.test(n)) col.currency = i;
    });
  }
  const body = rows.slice(col.header ? 1 : 0, (col.header ? 1 : 0) + 200);
  if (!body.length) return null;

  // 2. Fill the gaps from the data itself.
  const score = (i, fn) => body.filter((r) => fn(r[i])).length / body.length;
  if (col.date < 0) {
    let best = 0;
    for (let i = 0; i < width; i++) {
      const s = score(i, (v) => !!parseDate(v, 'dmy'));
      if (s > best && s >= 0.6) {
        best = s;
        col.date = i;
      }
    }
  }
  if (col.amount < 0 && col.debit < 0) {
    const candidates = [];
    for (let i = 0; i < width; i++) {
      if (i === col.date) continue;
      const s = score(i, (v) => v !== '' && parseAmount(v) !== null && !/[a-z]{3,}/i.test(v) && !parseDate(v));
      const filled = score(i, (v) => v !== '');
      if (s >= 0.5 && filled >= 0.5) candidates.push({ i, s, negatives: score(i, (v) => parseAmount(v) < 0) });
    }
    // One signed column is the amount; two unsigned columns that rarely both have values are debit and credit.
    const signed = candidates.find((c) => c.negatives > 0.05);
    if (signed) col.amount = signed.i;
    else if (candidates.length >= 2) {
      col.debit = candidates[0].i;
      col.credit = candidates[1].i;
    } else if (candidates.length === 1) col.amount = candidates[0].i;
  }
  if (col.description < 0) {
    let best = -1;
    for (let i = 0; i < width; i++) {
      if ([col.date, col.amount, col.debit, col.credit, col.currency].includes(i)) continue;
      const avg = body.reduce((s, r) => s + (/[a-z]/i.test(r[i] || '') ? (r[i] || '').length : 0), 0) / body.length;
      if (avg > best) {
        best = avg;
        col.description = i;
      }
    }
  }
  if (col.date < 0 || (col.amount < 0 && col.debit < 0) || col.description < 0) return null;
  col.order = detectDateOrder(body.map((r) => r[col.date]), fallbackOrder);
  return col;
}

/**
 * Turns rows into transactions: [{ date, amount, description, currency }], amount > 0 for money that went out.
 * Deposits and refunds are dropped. Rows that cannot be read are counted in `skipped`.
 */
export function readTransactions(rows, col, { currency = null } = {}) {
  const list = [];
  let skipped = 0;
  for (const r of rows.slice(col.header ? 1 : 0)) {
    const date = parseDate(r[col.date], col.order);
    let out = null;
    if (col.amount >= 0) {
      const a = parseAmount(r[col.amount]);
      // Most statements show spending as negative. A few show it positive with a separate credit column already handled above.
      if (a !== null && a < 0) out = -a;
      else if (a !== null && a > 0 && col.credit < 0 && col.debit < 0 && isSpendPositive(rows, col)) out = a;
    } else {
      const d = parseAmount(r[col.debit]);
      if (d !== null && d !== 0) out = Math.abs(d);
    }
    const description = (r[col.description] || '').trim();
    if (!date || out === null || !description) {
      skipped += 1;
      continue;
    }
    const cur = col.currency >= 0 && /^[A-Za-z]{3}$/.test((r[col.currency] || '').trim()) ? r[col.currency].trim().toUpperCase() : currency;
    list.push({ date, amount: Math.round(out * 100) / 100, description, currency: cur });
  }
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { list, skipped };
}

const positiveCache = new WeakMap();
/** Card statements often list every charge as a positive number: true when the amount column is never negative. */
function isSpendPositive(rows, col) {
  if (positiveCache.has(rows)) return positiveCache.get(rows);
  const body = rows.slice(col.header ? 1 : 0);
  const result = !body.some((r) => (parseAmount(r[col.amount]) ?? 0) < 0);
  positiveCache.set(rows, result);
  return result;
}

// --- merchants ----------------------------------------------------------------------------

const NOISE = [
  /\b(pos|purchase|card purchase|debit card|credit card|visa|mastercard|contactless|chip|payment|pmt|recurring|recur|direct debit|dd|standing order|so|autopay|auto[- ]?pay|online|web|ach|e-?com|ecommerce|upi|neft|imps|ref|txn|trans|transaction|pending)\b/g,
  /\b(amzn mktp|amazon mktp|amazon\.com|google \*|apple\.com\/bill|paypal \*|pp\*|sq \*|sqc\*|tst\*|dri\*|www\.)/g,
  /\b\d{1,2}[-/.]\d{1,2}([-/.]\d{2,4})?\b/g, // dates inside the text
  /\b[a-z]{2,4}\d{4,}\b|\b\d{4,}[a-z0-9]*\b/g, // reference numbers
  /\b\d+\b/g, // phone numbers, store numbers, amounts
  /[#*]\s*[a-z0-9]{3,}\b/g, // "#1234", "*A9B8"
  /\b(usd|eur|gbp|inr|aud|cad|sgd|aed)\b/g,
];

/** The key that groups one merchant's charges: lower-case letters and digits without the noise statements add. */
export function merchantKey(description) {
  let s = String(description || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  for (const re of NOISE) s = s.replace(re, ' ');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  const words = s.split(' ').filter(Boolean);
  // Drop trailing city/state tokens when they vary: keep the first three words, which name the merchant.
  return words.slice(0, 3).join(' ');
}

/** A readable name from a merchant key: "netflix com" → "Netflix", "spotify ab" → "Spotify". */
export function merchantName(key) {
  const words = key.split(' ').filter((w) => !/^(com|co|inc|ltd|llc|ab|gmbh|plc|pte|pvt|bv|sa|srl|uk|us|eu|ie)$/.test(w));
  // Trailing two-letter tokens are usually a state or country code ("... CA").
  while (words.length > 1 && words[words.length - 1].length <= 2) words.pop();
  return (words.length ? words : key.split(' ')).map((w) => (w.length <= 3 && /^[a-z]+$/.test(w) && w !== 'the' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ') || 'Charge';
}

const CATEGORY_HINTS = [
  [/netflix|spotify|disney|hulu|hbo|max\b|prime video|youtube|apple\.? ?(music|tv|one)|audible|kindle|crunchyroll|paramount|peacock|deezer|tidal|hotstar|jio|sony ?liv|zee/i, 'Subscription'],
  [/icloud|google (one|storage)|dropbox|onedrive|microsoft 365|office 365|adobe|notion|canva|chatgpt|openai|github|domain|godaddy|namecheap|hosting|cloudflare|vpn|nord|express ?vpn|1password|lastpass|bitwarden|zoom|slack|figma|patreon|substack|medium|nytimes|news|times/i, 'Subscription'],
  [/gym|fitness|planet|anytime|crossfit|yoga|peloton|strava|club|membership|costco|sam'?s club|aaa\b|amex|annual fee/i, 'Membership'],
  [/insur|assur|geico|allstate|progressive|state farm|aviva|axa|lic\b|hdfc ergo|icici lombard|bupa|cigna|aetna|unitedhealth|humana|ntuc|prudential|aia\b/i, 'Insurance'],
  [/electric|power|energy|gas\b|water|utility|utilities|broadband|internet|fiber|fibre|wifi|mobile|wireless|cellular|verizon|at&t|t-mobile|vodafone|airtel|bsnl|singtel|starhub|bt\b|sky\b|virgin media|comcast|xfinity|spectrum|rent\b|council tax|hoa\b|condo/i, 'Home & utilities'],
  [/pharm|clinic|dental|medic|health|hospital|optic|therapy|doctor|labs?\b/i, 'Health'],
  [/toll|parking|fuel|petrol|shell|bp\b|exxon|chevron|car wash|dmv|rto\b|road tax|mot\b|vehicle|auto\b/i, 'Vehicle'],
  [/warranty|applecare|protection plan|asurion|squaretrade/i, 'Warranty'],
];

/** A best-guess category for a merchant name. */
export function suggestCategory(name) {
  for (const [re, cat] of CATEGORY_HINTS) if (re.test(name)) return cat;
  return 'Subscription';
}

// --- recurring detection ------------------------------------------------------------------

/** { unit, interval } for a typical gap in days, or null when the gap is not monthly or yearly. */
export function periodForDays(days) {
  if (days >= 25 && days <= 36) return { unit: 'month', interval: 1 };
  if (days >= 55 && days <= 66) return { unit: 'month', interval: 2 };
  if (days >= 84 && days <= 98) return { unit: 'month', interval: 3 };
  if (days >= 175 && days <= 190) return { unit: 'month', interval: 6 };
  if (days >= 350 && days <= 380) return { unit: 'year', interval: 1 };
  return null;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** The same date one period later, keeping the day of the month (the 31st becomes the 30th where needed). */
function nextCharge(date, period) {
  const d = Number(date.slice(8));
  const months = period.unit === 'year' ? 12 * period.interval : period.interval;
  const next = addMonths(date, months);
  const [y, m] = next.split('-').map(Number);
  return fromParts(y, m, Math.min(d, daysInMonth(y, m)));
}

/**
 * Groups transactions by merchant and keeps the groups that come back on a monthly or yearly rhythm.
 * Returns [{ key, name, category, amount, currency, period, count, first, last, next, charges, amounts, priceChanged, confidence }],
 * biggest yearly cost first.
 */
export function findRecurring(transactions, today) {
  const groups = new Map();
  for (const t of transactions) {
    const key = merchantKey(t.description);
    if (!key) continue;
    const g = groups.get(key) || { key, charges: [], descriptions: new Map() };
    g.charges.push({ date: t.date, amount: t.amount, currency: t.currency });
    g.descriptions.set(t.description, (g.descriptions.get(t.description) || 0) + 1);
    groups.set(key, g);
  }
  const out = [];
  for (const g of groups.values()) {
    // One charge per day: a merchant that bills twice on one day is still one subscription.
    const byDay = new Map();
    for (const c of g.charges) byDay.set(c.date, c);
    const charges = [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    if (charges.length < 2) continue;
    const gaps = [];
    for (let i = 1; i < charges.length; i++) gaps.push(daysBetween(charges[i - 1].date, charges[i].date));
    const period = periodForDays(median(gaps));
    if (!period) continue;
    // Every gap must be close to the rhythm (a one-off purchase at the same shop must not count).
    const target = period.unit === 'year' ? 365 : 30.4375 * period.interval;
    const regular = gaps.filter((d) => Math.abs(d - target) <= Math.max(6, target * 0.12)).length;
    if (regular < Math.max(1, gaps.length - 1)) continue;
    const amounts = charges.map((c) => c.amount);
    const latest = charges[charges.length - 1];
    const typical = median(amounts);
    // Amounts should be alike: a shop you visit monthly for different sums is not a subscription.
    const alike = amounts.filter((a) => Math.abs(a - typical) <= Math.max(1, typical * 0.25)).length;
    if (alike < Math.ceil(charges.length * 0.75)) continue;
    const first = charges[0].date;
    let next = nextCharge(latest.date, period);
    let guard = 0;
    while (next < today && guard++ < 120) next = nextCharge(next, period);
    const name = merchantName(g.key);
    const tight = regular === gaps.length && alike === charges.length;
    out.push({
      key: g.key,
      name,
      category: suggestCategory([...g.descriptions.keys()].join(' ') + ' ' + name),
      amount: latest.amount,
      currency: latest.currency || charges.find((c) => c.currency)?.currency || null,
      period,
      count: charges.length,
      first,
      last: latest.date,
      next,
      charges,
      amounts,
      priceChanged: Math.min(...amounts) !== Math.max(...amounts),
      lapsed: daysBetween(latest.date, today) > target * 1.6, // not seen for a while: probably already cancelled
      confidence: charges.length >= 3 && tight ? 'high' : charges.length >= 3 || tight ? 'medium' : 'low',
    });
  }
  return out.sort((a, b) => yearlyOf(b) - yearlyOf(a) || a.name.localeCompare(b.name));
}

const yearlyOf = (g) => (g.amount * 12) / (g.period.unit === 'year' ? 12 * g.period.interval : g.period.interval);

/** The existing item a recurring charge belongs to: the same merchant key, or a clearly matching name. */
export function matchItem(group, items) {
  const byKey = items.find((i) => i.merchant && i.merchant === group.key);
  if (byKey) return byKey;
  let best = null;
  let bestScore = 0;
  for (const i of items) {
    const s = Math.max(nameSimilarity(group.name, i.name), nameSimilarity(group.key, i.name));
    if (s > bestScore && s >= 0.99) {
      best = i;
      bestScore = s;
    }
  }
  return best;
}

/** A new item from a recurring charge, ready for the item form or for saving. */
export function draftFromGroup(group, { currency = 'USD', remindBefore = [3] } = {}) {
  return {
    name: group.name,
    category: CATEGORIES.includes(group.category) ? group.category : 'Subscription',
    date: group.next,
    repeat: { ...group.period },
    autoRenew: true,
    cost: group.amount,
    currency: group.currency || currency,
    remindBefore,
    notes: '',
    url: '',
    split: 1,
    trial: false,
    merchant: group.key,
    charges: group.charges.map((c) => ({ date: c.date, amount: c.amount, currency: c.currency || group.currency || currency })),
    history: priceHistoryOf(group, group.currency || currency),
  };
}

/** Price points from a run of charges: one entry each time the amount changed. */
function priceHistoryOf(group, currency) {
  const out = [];
  for (const c of group.charges) {
    const last = out[out.length - 1];
    if (!last || last.cost !== c.amount) out.push({ date: c.date, cost: c.amount, currency: c.currency || currency, source: 'statement' });
  }
  return out;
}

/**
 * Updates an existing item from its charges on a statement: records the charges, the price (and its history
 * when it changed), the merchant key, and moves the next date forward when the statement shows later charges.
 */
export function applyGroup(item, group, today) {
  const currency = group.currency || item.currency;
  const seen = new Set((item.charges || []).map((c) => `${c.date}|${c.amount}`));
  const charges = [...(item.charges || [])];
  for (const c of group.charges) {
    const k = `${c.date}|${c.amount}`;
    if (seen.has(k)) continue;
    seen.add(k);
    charges.push({ date: c.date, amount: c.amount, currency: c.currency || currency });
  }
  charges.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let history = [...(item.history || [])];
  const latest = group.charges[group.charges.length - 1];
  const lastPrice = history[history.length - 1];
  const changed = typeof item.cost !== 'number' || item.cost !== latest.amount || item.currency !== currency;
  if (changed && (!lastPrice || lastPrice.cost !== latest.amount || lastPrice.date < latest.date)) {
    if (!history.length && typeof item.cost === 'number' && item.cost > 0) history.push({ date: item.createdAt ? new Date(item.createdAt).toISOString().slice(0, 10) : today, cost: item.cost, currency: item.currency, source: 'edit' });
    history.push({ date: latest.date, cost: latest.amount, currency, source: 'statement' });
  }
  const out = { ...item, charges, history, merchant: group.key, cost: latest.amount, currency, updatedAt: Date.now() };
  if (item.status !== 'cancelled' && group.next > item.date) out.date = group.next;
  return out;
}

/** The whole job in one call, for the import sheet. */
export function analyzeStatement(text, { today, locale = 'en', currency = null, items = [] } = {}) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { error: 'This file has no rows to read.' };
  const col = detectColumns(rows, { locale });
  if (!col) return { error: 'Could not find the date, amount and description columns. Export the statement as CSV from your bank and try again.' };
  const { list, skipped } = readTransactions(rows, col, { currency });
  if (!list.length) return { error: 'No spending found in this file. Cadentia looks at money going out, not deposits.' };
  const groups = findRecurring(list, today).map((g) => ({ ...g, match: matchItem(g, items) }));
  const dates = list.map((t) => t.date);
  return {
    transactions: list.length,
    skipped,
    from: dates[0],
    to: dates[dates.length - 1],
    order: col.order,
    groups,
  };
}
