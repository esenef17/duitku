import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

test('service-worker upgrades remove only Duitku caches on a shared Pages origin', async () => {
  const removed = [];
  const events = new Map();
  const self = { addEventListener: (type, fn) => events.set(type, fn), clients: { claim: async () => {} } };
  const caches = { keys: async () => ['other-app-v1','duitku-static-v1','duitku-static-v4'], delete: async key => removed.push(key) };
  const script = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  vm.runInNewContext(script, { self, caches });
  let pending;
  events.get('activate')({ waitUntil(promise) { pending = promise; } });
  await pending;
  assert.deepEqual(removed, ['duitku-static-v1']);
});
