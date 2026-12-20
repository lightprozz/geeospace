import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedWriter } from '../core/seed-writer.mjs';

const fakeDb = rows => ({
  createRow: async ({ rowId, data }) => { if (rows[rowId]) throw Object.assign(new Error('exists'), { code: 409 }); rows[rowId] = data; },
  upsertRow: async ({ rowId, data }) => { rows[rowId] = data; },
});

test('rerunning the seed keeps rows an operator customized', async () => {
  const rows = { first: { name: 'Huy hiệu do GV đổi tên' } };
  const write = createSeedWriter(fakeDb(rows));
  await write('achievements', 'badges', 'first', { name: 'First' });
  await write('achievements', 'badges', 'voice', { name: 'Voice' });
  assert.equal(rows.first.name, 'Huy hiệu do GV đổi tên');
  assert.equal(rows.voice.name, 'Voice');
  assert.deepEqual(write.stats, { created: 1, kept: 1, overwritten: 0 });
});

test('--overwrite-seed resets rows to the repo seed', async () => {
  const rows = { first: { name: 'custom' } };
  await createSeedWriter(fakeDb(rows), { overwrite: true })('achievements', 'badges', 'first', { name: 'First' });
  assert.equal(rows.first.name, 'First');
});

test('non-conflict errors still fail provisioning', async () => {
  const db = { createRow: async () => { throw Object.assign(new Error('bad'), { code: 400 }); } };
  await assert.rejects(createSeedWriter(db)('l', 't', 'r', {}), /bad/);
});
