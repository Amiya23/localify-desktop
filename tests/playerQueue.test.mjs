import test from 'node:test';
import assert from 'node:assert/strict';
import { queueReducer, initialQueue, neighborId, upNextIds } from '../src/playerQueue.mjs';

const run = (actions, start = initialQueue) => actions.reduce(queueReducer, start);
/* random() selalu 0: Fisher–Yates menukar tiap elemen dengan indeks 0 */
const zero = () => 0;

test('play tanpa acak: antrian = daftar, base sama', () => {
  const s = run([{ type: 'play', ids: ['a', 'b', 'c'], currentId: 'b' }]);
  assert.deepEqual(s, { queue: ['a', 'b', 'c'], base: ['a', 'b', 'c'], shuffle: false });
});

test('play dengan acak: lagu yang diklik di depan, base tetap urutan asli', () => {
  const s = run([
    { type: 'setShuffle', value: true },
    { type: 'play', ids: ['a', 'b', 'c', 'd'], currentId: 'c', random: zero }
  ]);
  assert.equal(s.queue[0], 'c');
  assert.deepEqual([...s.queue].sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(s.base, ['a', 'b', 'c', 'd']);
});

test('putar berikutnya & tambah ke antrian tidak hilang saat acak dimatikan', () => {
  const s = run([
    { type: 'play', ids: ['a', 'b', 'c'], currentId: 'a' },
    { type: 'toggleShuffle', currentId: 'a', random: zero },
    { type: 'playNext', currentId: 'a', id: 'x' },
    { type: 'append', id: 'y' },
    { type: 'toggleShuffle', currentId: 'a' }
  ]);
  assert.equal(s.shuffle, false);
  assert.deepEqual(s.queue, ['a', 'x', 'b', 'c', 'y']);
  assert.deepEqual(s.base, s.queue);
});

test('geser saat tidak diacak ikut mengubah base; saat diacak tidak', () => {
  const plain = run([{ type: 'play', ids: ['a', 'b', 'c'] }, { type: 'move', from: 'c', to: 'a' }]);
  assert.deepEqual(plain.queue, ['c', 'a', 'b']);
  assert.deepEqual(plain.base, plain.queue);

  const shuffled = run([
    { type: 'play', ids: ['a', 'b', 'c'] },
    { type: 'toggleShuffle', currentId: 'a', random: zero },
    { type: 'move', from: 'c', to: 'a' }
  ]);
  assert.deepEqual(shuffled.base, ['a', 'b', 'c']);
});

test('playShuffled menyalakan acak dengan urutan yang diberikan', () => {
  const s = run([{ type: 'playShuffled', ids: ['a', 'b'], order: ['b', 'a'] }]);
  assert.deepEqual(s, { shuffle: true, base: ['a', 'b'], queue: ['b', 'a'] });
});

test('toggleShuffle pada antrian kosong hanya mengubah mode', () => {
  assert.deepEqual(run([{ type: 'toggleShuffle' }]), { queue: [], base: [], shuffle: true });
});

test('remap mengganti id lama; tanpa perubahan state sama dikembalikan', () => {
  const s = run([{ type: 'play', ids: ['a', 'b'] }]);
  const r = queueReducer(s, { type: 'remap', idMap: { a: 'A' } });
  assert.deepEqual(r.queue, ['A', 'b']);
  assert.deepEqual(r.base, ['A', 'b']);
  assert.equal(queueReducer(s, { type: 'remap', idMap: { z: 'Z' } }), s);
});

test('restore memakai base terpisah, atau queue kalau tidak ada', () => {
  assert.deepEqual(run([{ type: 'restore', queue: ['b', 'a'], base: ['a', 'b'] }]).base, ['a', 'b']);
  assert.deepEqual(run([{ type: 'restore', queue: ['b', 'a'] }]).base, ['b', 'a']);
});

test('aksi tak dikenal tidak mengubah state', () => {
  assert.equal(queueReducer(initialQueue, { type: 'tidak-ada' }), initialQueue);
});

test('neighborId menghormati mode ulang', () => {
  const q = ['a', 'b', 'c'];
  assert.equal(neighborId(q, 'b', 1, 'off'), 'c');
  assert.equal(neighborId(q, 'c', 1, 'off'), null);
  assert.equal(neighborId(q, 'c', 1, 'all'), 'a');
  assert.equal(neighborId(q, 'a', -1, 'all'), 'c');
  assert.equal(neighborId(q, 'zzz', 1, 'off'), 'a');
  assert.equal(neighborId([], 'a', 1, 'all'), null);
});

test('upNextIds: sisa antrian, berputar saat ulang semua', () => {
  assert.deepEqual(upNextIds(['a', 'b', 'c'], 'b', 'off'), ['c']);
  assert.deepEqual(upNextIds(['a', 'b', 'c'], 'b', 'all'), ['c', 'a']);
  assert.deepEqual(upNextIds(['a', 'b'], null, 'off'), ['a', 'b']);
});
