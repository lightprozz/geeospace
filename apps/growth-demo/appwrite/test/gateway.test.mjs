import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readBody, BodyError } from '../gateway/body.mjs';

test('readBody keeps UTF-8 characters split across chunks', async () => {
  const bytes = Buffer.from(JSON.stringify({ evidence: 'Học sinh nói “mắt, mũi”' }));
  const cut = bytes.indexOf(Buffer.from('ọ')) + 1;
  const body = await readBody(Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)]));
  assert.equal(JSON.parse(body).evidence, 'Học sinh nói “mắt, mũi”');
});

test('readBody turns an aborted upload into a 400 BodyError', async () => {
  const req = new Readable({ read() { this.destroy(new Error('aborted')); } });
  await assert.rejects(readBody(req), e => e instanceof BodyError && e.status === 400);
});

test('readBody rejects oversized payloads with 413', async () => {
  await assert.rejects(readBody(Readable.from([Buffer.alloc(10)]), 5), e => e instanceof BodyError && e.status === 413);
});
