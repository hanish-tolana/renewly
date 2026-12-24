// Saving and loading. Everything stays in this browser's localStorage; nothing is sent anywhere.
// Storage is injectable so tests can use a plain object instead of localStorage.
import { daysInMonth, isValidDate, parts } from './dates.js';
import { CATEGORIES, MAX_CHARGES, MAX_DOCS, MAX_HISTORY, MAX_REMINDER_DAYS, MAX_SPLIT } from './items.js';

export const STORAGE_KEY = 'cadentia:v1';
/** Saved data that could not be read in full is copied here before anything is saved over it. */
export const UNREADABLE_KEY = 'cadentia:v1:unreadable';
/** Where the app saved its data while it was called Renewly (before 2.0.0). */
export const OLD_STORAGE_KEY = 'renewly:v1';
export const OLD_UNREADABLE_KEY = 'renewly:v1:unreadable';
export const DATA_VERSION = 1;

/** Older data shapes are upgraded here, one version at a time. */
const MIGRATIONS = {
  // 0 → 1: a bare array of items, or an object without a version (never shipped, kept as the example of a migration step).
  0: (data) => ({ version: 1, items: Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [], meta: {} }),
};

export function migrate(data) {
  let current = data;
  let version = Array.isArray(current) ? 0 : Number(current?.version ?? 0);
  while (version < DATA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    current = step(current);
    version = Number(current.version);
  }
  return current;
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cleans one item from any source (form, storage, backup file).
 * Returns { item } or { error } with a short reason.
 */
export function normalizeItem(raw, { defaultCurrency = 'USD' } = {}) {
  if (!raw || typeof raw !== 'object') return { error: 'not an object' };
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  if (!name) return { error: 'missing name' };
  if (!isValidDate(raw.date)) return { error: `"${name}" has no valid date` };

  let repeat = { unit: 'none', interval: 0 };
  if (raw.repeat && (raw.repeat.unit === 'month' || raw.repeat.unit === 'year')) {
    const max = raw.repeat.unit === 'month' ? 120 : 50;
    const interval = Math.round(Number(raw.repeat.interval));
    if (Number.isFinite(interval) && interval >= 1 && interval <= max) {
      repeat = { unit: raw.repeat.unit, interval };
    }
  }

  let cost = null;
  if (raw.cost !== null && raw.cost !== undefined && raw.cost !== '') {
    const n = Number(raw.cost);
    const rounded = Math.round(n * 100) / 100; // Infinity for huge numbers such as 1e308
    if (Number.isFinite(rounded) && n >= 0) cost = rounded;
  }

  const currency =
    typeof raw.currency === 'string' && /^[A-Za-z]{3}$/.test(raw.currency.trim())
      ? raw.currency.trim().toUpperCase()
      : defaultCurrency;

  const reminders = Array.isArray(raw.remindBefore) ? raw.remindBefore : [];
  const remindBefore = [
    ...new Set(
      reminders
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= MAX_REMINDER_DAYS),
    ),
  ].sort((a, b) => b - a);

  // The anchor is the date's own day, or a later day when the date was clamped to a month's end (Jan 31 → Feb 28).
  const anchor = Math.round(Number(raw.anchorDay));
  const p = parts(raw.date);
  const atMonthEnd = p.d === daysInMonth(p.y, p.m);
  const anchorDay = anchor === p.d || (atMonthEnd && anchor > p.d && anchor <= 31) ? anchor : p.d;

  const now = Date.now();
  const recurring = repeat.unit !== 'none';
  const cancelled = raw.status === 'cancelled';
  const split = Math.round(Number(raw.split));
  return {
    item: {
      id: typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : newId(),
      name,
      category: CATEGORIES.includes(raw.category) ? raw.category : 'Other',
      date: raw.date,
      anchorDay,
      repeat,
      autoRenew: recurring && !cancelled && raw.autoRenew === true,
      cost,
      currency,
      remindBefore,
      notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 2000) : '',
      status: cancelled ? 'cancelled' : 'active',
      cancelledOn: cancelled && isValidDate(raw.cancelledOn) ? raw.cancelledOn : null,
      trial: recurring && !cancelled && raw.trial === true,
      url: cleanUrl(raw.url),
      split: Number.isFinite(split) && split >= 1 && split <= MAX_SPLIT ? split : 1,
      merchant: typeof raw.merchant === 'string' ? raw.merchant.trim().toLowerCase().slice(0, 80) : '',
      history: cleanPricePoints(raw.history, MAX_HISTORY),
      charges: cleanCharges(raw.charges),
      docs: cleanDocs(raw.docs),
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    },
  };
}

/** Only web links are kept, so a stored value can never run anything when it is opened. */
export function cleanUrl(value) {
  if (typeof value !== 'string') return '';
  const s = value.trim().slice(0, 500);
  if (!s) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.href;
  } catch {
    return '';
  }
}

const money = (v) => {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const code = (v) => (typeof v === 'string' && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null);

function cleanPricePoints(list, max) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const p of list) {
    if (!p || !isValidDate(p.date)) continue;
    const cost = money(p.cost);
    const currency = code(p.currency);
    if (cost === null || !currency) continue;
    out.push({ date: p.date, cost, currency, source: p.source === 'statement' ? 'statement' : 'edit' });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-max);
}

function cleanCharges(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c || !isValidDate(c.date)) continue;
    const amount = money(c.amount);
    const currency = code(c.currency);
    if (amount === null || !currency) continue;
    const key = `${c.date}|${amount}|${currency}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date: c.date, amount, currency });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-MAX_CHARGES);
}

function cleanDocs(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const d of list) {
    if (!d || typeof d.id !== 'string' || !ID_RE.test(d.id)) continue;
    const name = typeof d.name === 'string' ? d.name.trim().slice(0, 160) : '';
    if (!name) continue;
    const size = Math.round(Number(d.size));
    out.push({
      id: d.id,
      name,
      type: typeof d.type === 'string' ? d.type.slice(0, 80) : '',
      size: Number.isFinite(size) && size >= 0 ? size : 0,
      addedAt: Number.isFinite(d.addedAt) ? d.addedAt : Date.now(),
    });
    if (out.length >= MAX_DOCS) break;
  }
  return out;
}

/**
 * Reads a backup file's parsed JSON. Accepts our export format or a bare array of items.
 * A backup may carry the document vault: its settings and the encrypted files (never readable without the passphrase).
 */
export function validateImport(data, options) {
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object' && Array.isArray(data.items)) list = data.items;
  if (!list) return { items: [], errors: ['This file is not a Cadentia backup.'], vault: null };
  const items = [];
  const errors = [];
  list.forEach((raw, i) => {
    const { item, error } = normalizeItem(raw, options);
    if (item) items.push(item);
    else errors.push(`Item ${i + 1}: ${error}`);
  });
  return { items, errors, vault: cleanVault(data.vault) };
}

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** The vault as saved in a backup: { salt, check, files: [{ id, iv, data }] }, every value base64. */
export function cleanVault(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const b64 = (v, max = 64) => (typeof v === 'string' && v.length <= max && B64.test(v) ? v : null);
  const salt = b64(raw.salt);
  // The check is "iv.data": two base64 values.
  const check = typeof raw.check === 'string' && raw.check.length <= 200 && raw.check.split('.').length === 2 && raw.check.split('.').every((p) => B64.test(p)) ? raw.check : null;
  if (!salt || !check) return null;
  const files = [];
  for (const f of Array.isArray(raw.files) ? raw.files : []) {
    if (!f || typeof f.id !== 'string' || !ID_RE.test(f.id)) continue;
    const iv = b64(f.iv);
    const data = typeof f.data === 'string' && f.data.length <= 40_000_000 && B64.test(f.data) ? f.data : null;
    if (iv && data) files.push({ id: f.id, iv, data });
  }
  return { salt, check, files };
}

function sameContent(a, b) {
  const strip = ({ createdAt, updatedAt, ...rest }) => JSON.stringify(rest);
  return strip(a) === strip(b);
}

/**
 * Merges imported items into existing ones by id.
 * A matching id is replaced only when the imported copy is at least as new.
 */
export function mergeItems(existing, incoming) {
  const byId = new Map(existing.map((i) => [i.id, i]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const item of incoming) {
    const current = byId.get(item.id);
    if (!current) {
      byId.set(item.id, item);
      added += 1;
    } else if (sameContent(current, item) || (item.updatedAt || 0) < (current.updatedAt || 0)) {
      unchanged += 1;
    } else {
      byId.set(item.id, item);
      updated += 1;
    }
  }
  return { items: [...byId.values()], added, updated, unchanged };
}

export function exportData(items, now = new Date(), vault = null) {
  const data = { app: 'cadentia', version: DATA_VERSION, exportedAt: now.toISOString(), items };
  if (vault) data.vault = vault;
  return JSON.stringify(data, null, 2);
}

const hasItems = (d) => Array.isArray(d) || (!!d && typeof d === 'object' && Array.isArray(d.items));

/** Reads saved text: { items, meta, whole }, where `whole` is false if anything in it was lost, or null if it is no list. */
function parseSaved(text, options) {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (hasItems(data)) data = migrate(data);
  if (!hasItems(data)) return null;
  const { items, errors } = validateImport(data, options);
  const meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
  return { items, meta, whole: !errors.length && !(Number(data.version) > DATA_VERSION) };
}

/**
 * Wraps a Storage-like object ({ getItem, setItem, removeItem }).
 * read() keeps a copy of saved data it cannot read in full (bad JSON, the wrong shape, items it has to drop,
 * or a newer version) under UNREADABLE_KEY and marks the result `unreadable`, so the next save loses nothing.
 * If there is no room for the copy, it is held in memory and write() refuses to save until release().
 */
export function createStore(storage = globalThis.localStorage, options = {}) {
  let pending = null; // unreadable data that could not be copied to storage

  function keepUnreadable(text) {
    try {
      if (storage.getItem(UNREADABLE_KEY) !== text) storage.setItem(UNREADABLE_KEY, text);
      pending = null;
    } catch {
      pending = text;
    }
  }

  function read() {
    const empty = { version: DATA_VERSION, items: [], meta: {} };
    let text = null;
    try {
      text = storage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return empty;
    }
    if (!text) return empty;
    const saved = parseSaved(text, options);
    if (!saved?.whole) keepUnreadable(text);
    if (!saved) return { ...empty, unreadable: true };
    const result = { version: DATA_VERSION, items: saved.items, meta: saved.meta };
    if (!saved.whole) result.unreadable = true;
    return result;
  }

  /**
   * Moves a list saved under the app's previous name into `state` ({ items, meta }) and saves it.
   * The old entry is removed only after the new one is safely written; if that fails, it stays and is tried again
   * at the next start. Returns null when there is nothing to move, otherwise { state, added, saved, unreadable }.
   */
  function bringOver(state) {
    const get = (key) => {
      try {
        return storage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    };
    const drop = (key) => {
      try {
        storage.removeItem(key);
      } catch {
        /* it stays, and is merged again next time */
      }
    };
    // There is room for one unreadable copy. While it is taken, anything else that needs it waits where it is.
    const rescue = (key, text) => {
      if (unreadableCopy() !== null) return false;
      keepUnreadable(text);
      if (canSave()) drop(key);
      return true;
    };

    let result = null;
    const text = get(OLD_STORAGE_KEY);
    const old = text ? parseSaved(text, options) : null;
    if (text && !old) {
      if (rescue(OLD_STORAGE_KEY, text)) result = { state, added: 0, saved: true, unreadable: true };
    } else if (old && (old.whole || unreadableCopy() === null)) {
      if (!old.whole) keepUnreadable(text);
      const merged = mergeItems(state.items, old.items);
      const next = { items: merged.items, meta: { ...old.meta, ...state.meta } };
      // Two vaults have two passphrases. This app's own stays in use; the other one's settings are kept, not lost.
      const vault = old.meta.vault;
      if (vault && state.meta.vault && vault.salt !== state.meta.vault.salt) next.meta.otherVault = vault;
      result = { state: next, added: merged.added, saved: false, unreadable: !old.whole };
      try {
        write(next);
        result.saved = true;
        drop(OLD_STORAGE_KEY);
      } catch {
        /* no room, or blocked: the old entry stays */
      }
    }
    const oldUnreadable = get(OLD_UNREADABLE_KEY);
    if (oldUnreadable && rescue(OLD_UNREADABLE_KEY, oldUnreadable)) {
      result = { state, added: 0, saved: true, ...result, unreadable: true };
    }
    return result;
  }

  function write(state) {
    if (pending !== null) throw new Error('Unreadable saved data has not been kept yet');
    storage?.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: DATA_VERSION, items: state.items, meta: state.meta || {} }),
    );
  }

  /** The kept copy of unreadable data (from storage, or from memory when storage had no room), or null. */
  function unreadableCopy() {
    try {
      return storage?.getItem(UNREADABLE_KEY) ?? pending;
    } catch {
      return pending;
    }
  }

  /** Saving is allowed again once the user has the copy (for example, downloaded). */
  function release() {
    pending = null;
  }

  const canSave = () => pending === null;

  function discardUnreadable() {
    pending = null;
    try {
      storage?.removeItem?.(UNREADABLE_KEY);
    } catch {
      /* nothing to remove */
    }
  }

  return { read, write, bringOver, canSave, unreadableCopy, keepUnreadable, release, discardUnreadable };
}
