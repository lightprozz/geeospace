import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../core/service.mjs';

// Minimal in-memory TablesDB double; enforces required audit columns and rejects equal() on array columns like Appwrite does.
function fakeDb(seed) {
  const tables = structuredClone(seed);
  const calls = [];
  const rows = t => (tables[t] ??= {});
  const match = (row, q) => {
    const { method, attribute, values } = JSON.parse(q);
    if (method === 'equal') {
      if (Array.isArray(row[attribute])) throw Object.assign(new Error(`Cannot query equal on attribute "${attribute}" because it is an array.`), { code: 400 });
      return values.includes(row[attribute]);
    }
    if (method === 'contains') return values.some(v => row[attribute]?.includes(v));
    if (method === 'isNull') return row[attribute] == null;
    return true;
  };
  const write = (kind) => async ({ tableId, rowId, data }) => {
    calls.push({ kind, tableId, rowId, data });
    if (tableId === 'audit_log') for (const k of ['actorId', 'action', 'title', 'classId']) if (!data[k]) throw Object.assign(new Error(`Missing required attribute "${k}"`), { code: 400 });
    const row = { ...(rows(tableId)[rowId] ?? {}), ...data, $id: rowId };
    rows(tableId)[rowId] = row;
    return row;
  };
  return {
    calls,
    listRows: async ({ tableId, queries }) => ({ rows: Object.values(rows(tableId)).filter(r => queries.every(q => match(r, q))) }),
    getRow: async ({ tableId, rowId }) => rows(tableId)[rowId] ?? Promise.reject(Object.assign(new Error('not found'), { code: 404 })),
    createRow: write('create'), updateRow: write('update'), upsertRow: write('upsert'),
  };
}
const teams = { listMemberships: async () => ({ memberships: [{ confirm: true }] }) };
const seed = () => ({
  students: { 'stu-01': { $id: 'stu-01', classId: 'demo-a1', attendance: 8, lessons: 6, baseXp: 100 } },
  outcomes: { 'M0-U2-L': { $id: 'M0-U2-L', code: 'M0-U2-L', kind: 'assessable', title: 'Body parts', skill: 'listening', status: 'active' } },
  assessment_instruments: { 'li-v1': { $id: 'li-v1', code: 'li', version: 1, outcomeCodes: ['M0-U2-L'], mode: 'objective', status: 'active', itemsJson: JSON.stringify([{ choices: ['ears', 'eyes'], correct: 'ears' }, { choices: ['ears', 'eyes'], correct: 'eyes' }]) } },
  badges: { first: { $id: 'first', code: 'first', name: 'First', rule: 'first', xpReward: 20, status: 'published' } },
  assessment_records: { 'as-0': { $id: 'as-0', studentId: 'stu-01', outcomeCode: 'M0-U2-L', session: '2026-12-01', formId: 'A', responses: ['ears', 'eyes'], correctCount: 2, score: 100, status: 'valid' } },
  awards: { 'aw-1': { $id: 'aw-1', studentId: 'stu-01', classId: 'demo-a1', xp: 20, revokedAt: null } },
});
const audit = db => db.calls.filter(c => c.tableId === 'audit_log').map(c => c.data.action);

test('badge grant and revoke log audit rows with their action', async () => {
  const db = fakeDb(seed());
  const svc = createService(null, { db, teams });
  await svc.grantBadge('teacher', { id: 'aw-2', studentId: 'stu-01', badgeId: 'first', reason: 'Lần đầu đạt' });
  await svc.revokeBadge('teacher', { id: 'aw-1', reason: 'Trao nhầm lớp' });
  assert.deepEqual(audit(db), ['badge.grant', 'badge.revoke']);
});

test('assessment finds its instrument via contains on the outcomeCodes array and logs the write', async () => {
  const db = fakeDb(seed());
  const svc = createService(null, { db, teams });
  const out = await svc.createAssessment('teacher', { id: 'as-1', studentId: 'stu-01', outcomeId: 'M0-U2-L', session: '2026-12-10', formId: 'B', responses: ['ears', 'ears'], evidence: 'Quan sát trên lớp' });
  assert.equal(out.record.instrumentCode, 'li');
  assert.equal(out.record.correctCount, 1);
  assert.deepEqual(audit(db), ['assessment.create']);
});

test('empty payload is a rule error, not a server error', async () => {
  const svc = createService(null, { db: fakeDb(seed()), teams });
  await assert.rejects(svc.createAssessment('teacher', {}), e => e.code === 'id_invalid' && e.status === 400);
});
