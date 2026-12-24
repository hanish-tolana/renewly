// Opens the real desktop app next to a data folder from before it was renamed, and fails unless the old list shows up
// in the app, the old folder is unchanged and no copy of it is left behind.   node scripts/smoke-moved.cjs
// The app is opened twice: the second time must still show the list, once, and remove the working copy.
// Everything happens in a new temporary folder; the real data folders are never touched.
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { desktop } = require('../package.json');

if (!process.versions.electron) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'moved-'));
  let code = 0;
  for (const start of ['first', 'second']) code ||= spawnSync(require('electron'), [__filename, start, folder], { stdio: 'inherit' }).status ?? 1;
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  process.exit(code);
}

const { app, BrowserWindow, session } = require('electron');
const [start, root] = process.argv.slice(-2);
const second = start === 'second';
const oldDir = path.join(root, desktop.movedFrom.folder);
const newDir = path.join(root, 'New');
app.setPath('appData', root);
app.setPath('userData', newDir);

const NAME = 'Passport from the old app';
const list = JSON.stringify({ version: 1, items: [{ id: 'old-1', name: NAME, category: 'Passport & ID', date: '2031-05-04' }], meta: {} });

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const finish = (problem) => {
  if (problem) console.error(`The old list did not come along (${start} start): ${problem}`);
  else console.log(second ? 'It is still there at the second start' : 'The list saved under the old name came along');
  app.exit(problem ? 1 : 0);
};
setTimeout(() => finish('it took more than 60 seconds'), 60000);
process.on('uncaughtException', (e) => finish(e.message));
process.on('unhandledRejection', (e) => finish(e.message));
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (e) => { if (e.level === 'error') finish(`console error: ${e.message}`); }));

// The app declares its address before it is ready; its windows then wait until the old data is in place.
const ready = app.whenReady.bind(app);
let planted;
app.whenReady = () => planted;
planted = ready().then(async () => {
  const old = session.fromPath(oldDir);
  old.protocol.handle('app', () => new Response('<!doctype html><title>Old</title>', { headers: { 'content-type': 'text/html' } }));
  const win = new BrowserWindow({ show: false, webPreferences: { session: old } });
  await win.loadURL('app://local/index.html');
  if (!second) await win.webContents.executeJavaScript(`localStorage.setItem(${JSON.stringify(desktop.movedFrom.keys[0])}, ${JSON.stringify(list)})`);
  old.flushStorageData();
  await wait(1500);
  // The window stays open, as if the old app were still running.
  return win;
});

require('../desktop/main.cjs');

planted.then(async (oldWindow) => {
  const read = (win, js) => win.webContents.executeJavaScript(js);
  for (let i = 0; i < 80; i += 1) {
    await wait(500);
    const win = BrowserWindow.getAllWindows().find((w) => w !== oldWindow && w.webContents.getURL().endsWith('/index.html'));
    if (!win || win.webContents.isLoading()) continue;
    const text = await read(win, 'document.body.innerText');
    if (!text.includes(NAME)) continue;
    if ((await read(win, `JSON.parse(localStorage.getItem('cadentia:v1')).items.length`)) !== 1) return finish('the item is there more than once');
    const keys = await read(win, 'Object.keys(localStorage)');
    if (keys.some((k) => desktop.movedFrom.keys.includes(k))) return finish(`the old entry is still there (${keys})`);
    if ((await read(oldWindow, `localStorage.getItem(${JSON.stringify(desktop.movedFrom.keys[0])})`)) !== list) return finish('the old app lost its list');
    if (!win.isVisible()) return finish('the window is not shown');
    await wait(1000);
    const left = fs.readdirSync(newDir);
    if (!left.some((f) => f.startsWith('Moved from'))) return finish('the move is not marked as done');
    if (second && left.includes('Old data')) return finish(`a copy was left behind: ${fs.readdirSync(path.join(newDir, 'Old data'), { recursive: true })}`);
    return finish();
  }
  finish('the item is not in the list');
});
