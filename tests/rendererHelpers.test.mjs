import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersister } from '../src/persist.mjs';
import { visibleRange } from '../src/virtualRange.mjs';
import { shuffleIds, appendUnique, unshuffledQueue } from '../src/queueOrder.mjs';

function fakeTimers() {
  let next = 1;
  const timers = new Map();
  return {
    setTimer: (fn) => {
      const id = next++;
      timers.set(id, fn);
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    runAll: () => {
      const fns = [...timers.values()];
      timers.clear();
      fns.forEach((fn) => fn());
    },
    get size() {
      return timers.size;
    }
  };
}

/* ---------------- persister ---------------- */

test('persist menggabungkan perubahan beruntun jadi satu penulisan', async () => {
  const t = fakeTimers();
  const writes = [];
  const p = createPersister((patch) => writes.push(patch), t);
  p.persist({ volume: 0.1 });
  p.persist({ volume: 0.2 });
  p.persist({ theme: 'light' });
  assert.equal(writes.length, 0);
  assert.equal(t.size, 1);
  t.runAll();
  await Promise.resolve();
  assert.deepEqual(writes, [{ volume: 0.2, theme: 'light' }]);
});

test('flush menulis segera dan membatalkan timer', async () => {
  const t = fakeTimers();
  const writes = [];
  const p = createPersister((patch) => writes.push(patch), t);
  p.persist({ a: 1 });
  await p.flush();
  assert.deepEqual(writes, [{ a: 1 }]);
  assert.equal(t.size, 0);
  assert.equal(p.hasPending(), false);
});

test('flush tanpa perubahan tidak menulis apa pun', async () => {
  const writes = [];
  const p = createPersister((patch) => writes.push(patch), fakeTimers());
  assert.equal(await p.flush(), true);
  assert.equal(writes.length, 0);
});

test('penulisan yang gagal tidak melempar', async () => {
  const p = createPersister(() => Promise.reject(new Error('disk penuh')), fakeTimers());
  p.persist({ a: 1 });
  assert.equal(await p.flush(), false);
});

test('patch bukan objek diabaikan', () => {
  const t = fakeTimers();
  const p = createPersister(() => {}, t);
  p.persist(null);
  p.persist([1]);
  assert.equal(p.hasPending(), false);
});

/* ---------------- virtualisasi ---------------- */

test('rentang awal saat daftar di atas viewport', () => {
  assert.deepEqual(
    visibleRange({ count: 1000, rowHeight: 50, listTop: 300, viewportHeight: 800, overscan: 5 }),
    { start: 0, end: 15 }
  );
});

test('rentang mengikuti scroll', () => {
  /* daftar sudah tergulir 5000px: baris 100 ada di atas viewport */
  assert.deepEqual(
    visibleRange({ count: 1000, rowHeight: 50, listTop: -5000, viewportHeight: 800, overscan: 5 }),
    { start: 95, end: 121 }
  );
});

test('rentang dibatasi jumlah baris', () => {
  assert.deepEqual(
    visibleRange({ count: 20, rowHeight: 50, listTop: -900, viewportHeight: 800, overscan: 5 }),
    { start: 13, end: 20 }
  );
  assert.deepEqual(visibleRange({ count: 0, rowHeight: 50, listTop: 0, viewportHeight: 800 }), {
    start: 0,
    end: 0
  });
});

test('daftar sudah lewat jauh di atas: rentang kosong di akhir, tidak negatif', () => {
  const r = visibleRange({ count: 10, rowHeight: 50, listTop: -10000, viewportHeight: 800, overscan: 2 });
  assert.equal(r.start, 10);
  assert.equal(r.end, 10);
});

/* ---------------- antrian ---------------- */

test('shuffleIds menaruh lagu aktif di depan dan tidak kehilangan id', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const out = shuffleIds(ids, 'c');
  assert.equal(out[0], 'c');
  assert.deepEqual([...out].sort(), [...ids].sort());
});

test('shuffleIds deterministik dengan random tetap', () => {
  const out = shuffleIds(['a', 'b', 'c'], null, () => 0);
  assert.deepEqual(out, ['b', 'c', 'a']);
});

test('appendUnique tidak menggandakan', () => {
  assert.deepEqual(appendUnique(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(appendUnique(['a', 'b'], 'a'), ['a', 'b']);
});

test('unshuffledQueue kembali ke urutan asli tanpa memindah lagu aktif ke depan', () => {
  const base = ['a', 'b', 'c', 'd'];
  const shuffled = ['c', 'a', 'd', 'b'];
  assert.deepEqual(unshuffledQueue(base, shuffled), ['a', 'b', 'c', 'd']);
});

test('unshuffledQueue mempertahankan lagu tambahan di akhir', () => {
  assert.deepEqual(unshuffledQueue(['a', 'b'], ['b', 'x', 'a']), ['a', 'b', 'x']);
});

test('unshuffledQueue tanpa base memakai antrian apa adanya', () => {
  assert.deepEqual(unshuffledQueue([], ['b', 'a']), ['b', 'a']);
});

/* ---------------- edit playlist & pemulihan sesi ---------------- */
import { moveIdRelative, remapIdList, restoreQueue, resumePosition } from '../src/queueOrder.mjs';

test('moveIdRelative: sebelum / sesudah target', () => {
  assert.deepEqual(moveIdRelative(['a', 'b', 'c', 'd'], 'd', 'b', 'before'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveIdRelative(['a', 'b', 'c', 'd'], 'a', 'c', 'after'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveIdRelative(['a', 'b'], 'a', 'x'), ['a', 'b']);
  assert.deepEqual(moveIdRelative(['a', 'b'], 'a', 'a'), ['a', 'b']);
});

test('remapIdList: referensi sama kalau tidak ada yang berubah', () => {
  const ids = ['a', 'b'];
  assert.equal(remapIdList(ids, { z: 'Z' }), ids);
  assert.deepEqual(remapIdList(ids, { a: 'b' }), ['b']);
});

test('restoreQueue: antrian tersimpan dipakai, id yang hilang dibuang', () => {
  const known = new Set(['a', 'b', 'c', 'd']);
  const r = restoreQueue({ saved: ['c', 'x', 'a'], currentId: 'a', known, shuffle: false, fallback: ['a', 'b', 'c', 'd'] });
  assert.deepEqual(r, { queue: ['c', 'a'], base: ['c', 'a'], restored: true });
});

test('restoreQueue: mode acak memulihkan urutan asli terpisah', () => {
  const known = new Set(['a', 'b', 'c']);
  const r = restoreQueue({
    saved: ['b', 'c', 'a'],
    savedBase: ['a', 'b', 'c'],
    currentId: 'b',
    known,
    shuffle: true,
    fallback: []
  });
  assert.deepEqual(r.queue, ['b', 'c', 'a']);
  assert.deepEqual(r.base, ['a', 'b', 'c']);
});

test('restoreQueue: tanpa antrian yang cocok jatuh ke semua lagu', () => {
  const known = new Set(['a', 'b']);
  const none = restoreQueue({ saved: null, currentId: 'b', known, shuffle: false, fallback: ['a', 'b'] });
  assert.deepEqual(none, { queue: ['a', 'b'], base: ['a', 'b'], restored: false });
  const missingCurrent = restoreQueue({ saved: ['a'], currentId: 'b', known, shuffle: true, fallback: ['a', 'b'], random: () => 0 });
  assert.equal(missingCurrent.restored, false);
  assert.equal(missingCurrent.queue[0], 'b');
});

test('resumePosition: mulai dari awal kalau tidak valid atau hampir selesai', () => {
  assert.equal(resumePosition(42.5, 200), 42.5);
  assert.equal(resumePosition(0.4, 200), 0);
  assert.equal(resumePosition(199, 200), 0);
  assert.equal(resumePosition('x', 200), 0);
  assert.equal(resumePosition(30, 0), 30);
});
