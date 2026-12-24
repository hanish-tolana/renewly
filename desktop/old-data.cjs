// Brings over what the desktop app saved under its previous name.
// The system keeps each app's data in a folder named after the app, so a renamed app starts empty.
// Nothing in the old folder is changed: its saved data is copied, the copy is opened once in a hidden window,
// and the named entries are handed to the page, which merges them into its own list.
// Set in package.json: "desktop": { "movedFrom": { "folder": "Old name", "keys": ["old:key"] } }
'use strict';

const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PAGE = '/_old-data'; // an empty page on the app's own address, only served here
const blank = () => new Response('<!doctype html><title>Old data</title>', { headers: { 'content-type': 'text/html' } });

const withTimeout = (promise, ms) => {
  let timer;
  const late = new Promise((_ok, no) => {
    timer = setTimeout(() => no(new Error('reading the old data took too long')), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

/** The old entries as { key: text }, or null when there are none. */
async function readOld(from, copy, keys, scheme, origin) {
  await fs.promises.cp(from, path.join(copy, 'Local Storage'), {
    recursive: true,
    filter: (file) => path.basename(file) !== 'LOCK', // held by the old app while it is open
  });
  const old = session.fromPath(copy);
  old.protocol.handle(scheme, blank);
  const win = new BrowserWindow({ show: false, webPreferences: { session: old, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  try {
    await win.loadURL(origin + PAGE);
    const values = await win.webContents.executeJavaScript(`${JSON.stringify(keys)}.map((k) => localStorage.getItem(k))`);
    const found = keys.map((k, i) => [k, values[i]]).filter(([, v]) => typeof v === 'string');
    return found.length ? Object.fromEntries(found) : null;
  } finally {
    win.destroy();
    await old.clearStorageData().catch(() => {});
  }
}

/** Runs before the first page of `win` loads. Does its work once; a failure is tried again at the next start. */
async function bringOver(win, movedFrom, scheme, origin) {
  const data = app.getPath('userData');
  const copy = path.join(data, 'Old data');
  const done = path.join(data, `Moved from ${movedFrom.folder}`);
  const clean = () => fs.promises.rm(copy, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  await clean(); // Windows keeps the emptied copy locked until the app closes, so it goes at the next start
  const from = path.join(app.getPath('appData'), movedFrom.folder, 'Local Storage');
  if (fs.existsSync(done) || !fs.existsSync(from)) return;
  try {
    const entries = await withTimeout(readOld(from, copy, movedFrom.keys, scheme, origin), 10000);
    if (!entries) return;
    await win.loadURL(origin + PAGE);
    await win.webContents.executeJavaScript(`for (const [k, v] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(k, v)`);
    session.defaultSession.flushStorageData(); // on disk before this is called done
    await fs.promises.writeFile(done, '');
  } finally {
    await clean();
  }
}

module.exports = { PAGE, blank, bringOver };
