import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../electron/jsonStore.js';

function tempFile(name = 'data.json') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-store-'));
  return path.join(dir, name);
}

test('berkas yang belum ada terbaca sebagai missing', async () => {
  const store = createJsonStore(tempFile());
  const res = await store.read();
  assert.equal(res.status, 'missing');
  assert.equal(res.data, null);
});

test('tulis lalu baca menghasilkan data yang sama dan tidak menyisakan .tmp', async () => {
  const file = tempFile();
  const store = createJsonStore(file);
  await store.write({ a: 1, b: [1, 2] });
  const res = await store.read();
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.data, { a: 1, b: [1, 2] });
  assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test('update bersamaan tidak saling menimpa', async () => {
  const store = createJsonStore(tempFile());
  await store.write({ n: 0 });
  await Promise.all(
    Array.from({ length: 50 }, () => store.update((cur) => ({ n: (cur ? cur.n : 0) + 1 })))
  );
  const res = await store.read();
  assert.equal(res.data.n, 50);
});

test('penulisan menyimpan versi sebelumnya di .bak', async () => {
  const file = tempFile();
  const store = createJsonStore(file);
  await store.write({ v: 1 });
  await store.write({ v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')), { v: 1 });
});

test('berkas rusak dipulihkan dari .bak', async () => {
  const file = tempFile();
  const store = createJsonStore(file);
  await store.write({ v: 1 });
  await store.write({ v: 2 });
  fs.writeFileSync(file, '{"v": 2, "terpotong');
  const res = await store.read();
  assert.equal(res.status, 'recovered');
  assert.deepEqual(res.data, { v: 1 });
});

test('berkas rusak tanpa .bak disalin ke .corrupt-* sebelum tertimpa', async () => {
  const file = tempFile();
  fs.writeFileSync(file, 'bukan json');
  const store = createJsonStore(file);
  const res = await store.read();
  assert.equal(res.status, 'corrupt');
  assert.equal(res.data, null);
  const copies = fs.readdirSync(path.dirname(file)).filter((n) => n.includes('.corrupt-'));
  assert.equal(copies.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), copies[0]), 'utf8'), 'bukan json');
});

test('BOM UTF-8 di awal berkas tidak membuat parse gagal', async () => {
  const file = tempFile();
  fs.writeFileSync(file, '\uFEFF{"x":1}');
  const res = await createJsonStore(file).read();
  assert.deepEqual(res.data, { x: 1 });
});

test('idle menunggu semua operasi antre selesai', async () => {
  const file = tempFile();
  const store = createJsonStore(file);
  store.write({ v: 1 });
  store.write({ v: 2 });
  await store.idle();
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { v: 2 });
});
