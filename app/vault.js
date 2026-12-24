// The document vault: files attached to items are encrypted on the device with a passphrase only the user knows
// (PBKDF2 → AES-256-GCM, through the browser's own WebCrypto) and kept in IndexedDB.
// The passphrase is never stored; without it the files cannot be read, not even by Cadentia.
// The crypto part has no DOM so it can be tested in Node; the storage part needs a browser.

export const PBKDF2_ITERATIONS = 310000;
export const MAX_DOC_BYTES = 15 * 1024 * 1024;
const CHECK_TEXT = 'cadentia-vault-ok';
const OLD_CHECK_TEXT = 'renewly-vault-ok'; // vaults made before 2.0.0, when the app was called Renewly
const subtle = () => globalThis.crypto.subtle;

export function toBase64(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/** Rules for a passphrase: at least 8 characters, so it cannot be guessed in a few tries. */
export function passphraseProblem(p) {
  if (typeof p !== 'string' || p.length < 8) return 'Use at least 8 characters.';
  if (p.length > 200) return 'That is too long.';
  return null;
}

export async function deriveKey(passphrase, saltBytes, iterations = PBKDF2_ITERATIONS) {
  const material = await subtle().importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBytes(key, bytes) {
  const iv = randomBytes(12);
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { iv: toBase64(iv), data: toBase64(data) };
}

/** Returns the plain bytes, or null when the key is wrong or the data was changed. */
export async function decryptBytes(key, record) {
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(record.iv) }, key, fromBase64(record.data)));
  } catch {
    return null;
  }
}

/**
 * Creates the vault settings for a new passphrase: { salt, check }. `check` is a known text encrypted with the key,
 * so a passphrase can be verified without storing anything derived from it.
 */
export async function createVault(passphrase) {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt);
  const check = await encryptBytes(key, new TextEncoder().encode(CHECK_TEXT));
  return { settings: { salt: toBase64(salt), check: `${check.iv}.${check.data}` }, key };
}

/** The key for the vault if the passphrase is right, otherwise null. */
export async function unlockVault(passphrase, settings) {
  if (!settings || typeof settings.salt !== 'string' || typeof settings.check !== 'string') return null;
  const [iv, data] = settings.check.split('.');
  if (!iv || !data) return null;
  let key;
  try {
    key = await deriveKey(passphrase, fromBase64(settings.salt));
  } catch {
    return null;
  }
  const plain = await decryptBytes(key, { iv, data });
  return plain && [CHECK_TEXT, OLD_CHECK_TEXT].includes(new TextDecoder().decode(plain)) ? key : null;
}

/** Only images and PDFs are attached: the kinds of file a passport scan or a policy comes as. */
export function acceptedType(file) {
  const t = (file.type || '').toLowerCase();
  if (/^image\/(jpeg|png|webp|heic|heif|gif)$/.test(t) || t === 'application/pdf') return t;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name || '')?.[1]?.toLowerCase();
  const byExt = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif', pdf: 'application/pdf' };
  return byExt[ext] || null;
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// --- IndexedDB (browser only) ------------------------------------------------------------

const DB_NAME = 'cadentia-vault';
const OLD_DB_NAME = 'renewly-vault';
const STORE = 'files';
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) {
      reject(new Error('no IndexedDB'));
      return;
    }
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('could not open the vault'));
    req.onblocked = () => reject(new Error('the vault is open in another tab'));
  }).catch((e) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

function run(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req?.result);
        tx.onerror = () => reject(tx.error || new Error('vault error'));
        tx.onabort = () => reject(tx.error || new Error('vault error'));
      }),
  );
}

/** Stores one encrypted file record { id, iv, data } (base64 strings). */
export const putFile = (record) => run('readwrite', (s) => s.put(record));
export const getFile = (id) => run('readonly', (s) => s.get(id));
export const deleteFile = (id) => run('readwrite', (s) => s.delete(id));
export const allFiles = () => run('readonly', (s) => s.getAll());
export const clearFiles = () => run('readwrite', (s) => s.clear());

/** Opens the vault from before 2.0.0, or gives null when there is none (looking must not create an empty one). */
function openOldDb() {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(OLD_DB_NAME);
    let none = false;
    req.onupgradeneeded = () => {
      none = true;
      req.transaction.abort();
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => (none ? resolve(null) : reject(req.error));
  });
}

/**
 * Moves the encrypted files saved under the app's previous name into this vault, one at a time.
 * The old vault is deleted only when every file has arrived. Returns how many were moved.
 */
export async function bringOverFiles() {
  const old = await openOldDb();
  if (!old) return 0;
  let moved = 0;
  try {
    if (old.objectStoreNames.contains(STORE)) {
      const ask = (fn) =>
        new Promise((resolve, reject) => {
          const req = fn(old.transaction(STORE, 'readonly').objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      for (const id of await ask((s) => s.getAllKeys())) {
        if (await getFile(id)) continue;
        await putFile(await ask((s) => s.get(id)));
        moved += 1;
      }
    }
  } finally {
    old.close();
  }
  globalThis.indexedDB.deleteDatabase(OLD_DB_NAME);
  return moved;
}

/** Roughly how much the vault takes on disk. */
export async function vaultSize() {
  const files = await allFiles();
  return files.reduce((n, f) => n + (f.data?.length || 0) * 0.75, 0);
}
