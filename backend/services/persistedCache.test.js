const test = require('node:test');
const assert = require('node:assert/strict');
const { createPersistedCache } = require('./persistedCache');

const memStore = () => {
  const db = new Map();
  return {
    db,
    async load(k) { return db.has(k) ? { ...db.get(k) } : null; },
    async save(k, value, savedAt) { db.set(k, { value, savedAt }); }
  };
};
const fresh6h = (v, age) => age < 6 * 3600e3;
const tick = () => new Promise((r) => setImmediate(r));

test('שליפה ראשונה נשמרת, השנייה לא פונה ל-365', async () => {
  const store = memStore();
  const get = createPersistedCache({ store });
  let calls = 0;
  const produce = async () => { calls++; return { value: { a: 1 }, save: true }; };
  assert.deepEqual(await get('k', { isFresh: fresh6h }, produce), { a: 1 });
  assert.deepEqual(await get('k', { isFresh: fresh6h }, produce), { a: 1 });
  assert.equal(calls, 1);
  assert.ok(store.db.has('k'));
});

test('אחרי אתחול של השרת (זיכרון ריק) - נטען מהמסד, בלי 365', async () => {
  const store = memStore();
  let calls = 0;
  const produce = async () => { calls++; return { value: { a: 1 }, save: true }; };
  await createPersistedCache({ store })('k', { isFresh: fresh6h }, produce);
  const afterRestart = createPersistedCache({ store });
  assert.deepEqual(await afterRestart('k', { isFresh: fresh6h }, produce), { a: 1 });
  assert.equal(calls, 1);
});

test('נתון ישן מוגש מיד, ומתרענן ברקע', async () => {
  const store = memStore();
  let t = 0;
  const get = createPersistedCache({ store, now: () => t });
  let n = 0;
  const produce = async () => ({ value: { v: ++n }, save: true });
  await get('k', { isFresh: fresh6h }, produce);
  t = 7 * 3600e3;
  assert.deepEqual(await get('k', { isFresh: fresh6h }, produce), { v: 1 }, 'מגיש את הישן');
  await tick(); await tick();
  assert.deepEqual(await get('k', { isFresh: fresh6h }, produce), { v: 2 }, 'אחרי הרענון - החדש');
});

test('save=false - מוגש ולא נשמר', async () => {
  const store = memStore();
  const get = createPersistedCache({ store });
  let calls = 0;
  const produce = async () => { calls++; return { value: { partial: true }, save: false }; };
  await get('k', { isFresh: fresh6h }, produce);
  await get('k', { isFresh: fresh6h }, produce);
  assert.equal(calls, 2);
  assert.equal(store.db.size, 0);
});

test('כמה צופים בבת אחת - שליפה אחת', async () => {
  const get = createPersistedCache({ store: memStore() });
  let calls = 0;
  const produce = async () => { calls++; await tick(); return { value: 1, save: true }; };
  const r = await Promise.all([1, 2, 3].map(() => get('k', { isFresh: fresh6h }, produce)));
  assert.deepEqual(r, [1, 1, 1]);
  assert.equal(calls, 1);
});

test('refresh - עוקף את השמור', async () => {
  const get = createPersistedCache({ store: memStore() });
  let n = 0;
  const produce = async () => ({ value: ++n, save: true });
  await get('k', { isFresh: fresh6h }, produce);
  assert.equal(await get('k', { refresh: true, isFresh: fresh6h }, produce), 2);
});
