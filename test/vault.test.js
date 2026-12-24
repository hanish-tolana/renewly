import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptedType, createVault, decryptBytes, deriveKey, encryptBytes, formatBytes, fromBase64, passphraseProblem, toBase64, unlockVault } from '../app/vault.js';

test('base64 round trip for binary data', () => {
  const bytes = new Uint8Array(70000).map((_, i) => i % 256);
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});

test('a vault opens with the right passphrase only, and files decrypt only with its key', async () => {
  const { settings, key } = await createVault('correct horse battery');
  assert.ok(settings.salt && settings.check.includes('.'));
  assert.ok(await unlockVault('correct horse battery', settings));
  assert.equal(await unlockVault('wrong passphrase', settings), null);
  assert.equal(await unlockVault('correct horse battery', { salt: 'x', check: 'y' }), null);

  const plain = new TextEncoder().encode('passport scan bytes');
  const record = await encryptBytes(key, plain);
  assert.notEqual(record.data, toBase64(plain));
  assert.deepEqual(await decryptBytes(key, record), plain);
  const other = await deriveKey('another one', fromBase64(settings.salt));
  assert.equal(await decryptBytes(other, record), null);
  assert.equal(await decryptBytes(key, { iv: record.iv, data: record.data.slice(0, -4) + 'AAAA' }), null);
});

test('passphrase rules and file types', () => {
  assert.equal(passphraseProblem('short'), 'Use at least 8 characters.');
  assert.equal(passphraseProblem('long enough'), null);
  assert.equal(acceptedType({ name: 'scan.PDF', type: '' }), 'application/pdf');
  assert.equal(acceptedType({ name: 'photo.jpg', type: 'image/jpeg' }), 'image/jpeg');
  assert.equal(acceptedType({ name: 'virus.exe', type: 'application/octet-stream' }), null);
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.0 MB');
});

test('a vault made when the app was called Renewly opens with its passphrase', async () => {
  const { settings } = await createVault('correct horse battery');
  const key = await deriveKey('correct horse battery', fromBase64(settings.salt));
  const check = await encryptBytes(key, new TextEncoder().encode('renewly-vault-ok'));
  const old = { salt: settings.salt, check: `${check.iv}.${check.data}` };
  assert.ok(await unlockVault('correct horse battery', old));
  assert.equal(await unlockVault('wrong passphrase', old), null);
  const other = await encryptBytes(key, new TextEncoder().encode('something else'));
  assert.equal(await unlockVault('correct horse battery', { salt: settings.salt, check: `${other.iv}.${other.data}` }), null);
});
