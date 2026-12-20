import test from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createService } from '../core/service.mjs';
import { rowId } from '../core/rules.mjs';

// Minimal in-memory TablesDB double; enforces required audit columns and rejects equal() on array columns like Appwrite does.
function fakeDb(seed, { beforeList = async () => {}, afterList = async () => {}, failAt = 0, lostReply = false } = {}) {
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
    if (method === 'isNotNull') return row[attribute] != null;
    return true;
  };
  let writes = 0;
  const stamp = () => new Date(Date.UTC(2026, 0, 1) + writes * 1000).toISOString();
  const write = (kind) => async ({ tableId, rowId, data }) => {
    await new Promise(setImmediate);
    const injected = ++writes === failAt && Object.assign(new Error(`Injected failure on write ${writes} (${kind} ${tableId})`), { code: 500 });
    if (injected && !lostReply) throw injected;
    if (kind === 'create' && (rows(tableId)[rowId] || (data.idempotencyKey && Object.values(rows(tableId)).some(r => r.idempotencyKey === data.idempotencyKey)))) {
      throw Object.assign(new Error('Row with the requested ID or idempotencyKey already exists.'), { code: 409 });
    }
    calls.push({ kind, tableId, rowId, data });
    if (tableId === 'audit_log') for (const k of ['actorId', 'action', 'title', 'classId']) if (!data[k]) throw Object.assign(new Error(`Missing required attribute "${k}"`), { code: 400 });
    const row = { $createdAt: stamp(), ...(rows(tableId)[rowId] ?? {}), ...data, $id: rowId, $updatedAt: stamp() };
    rows(tableId)[rowId] = row;
    if (injected) throw injected;
    return row;
  };
  return {
    calls, tables, writes: () => writes, failNext: n => { failAt = writes + n; },
    listRows: async ({ tableId, queries }) => {
      await new Promise(setImmediate);
      await beforeList(tableId, queries);
    if (queries.some(q => q.length > 4096)) throw Object.assign(new Error('Invalid `queries` param: Value must be a valid string and at least 1 chars and no longer than 4096 chars'), { code: 400 });
      const limit = Math.min(...queries.map(q => JSON.parse(q)).filter(q => q.method === 'limit').map(q => q.values[0]));
      const parsed = queries.map(q => JSON.parse(q));
      let found = Object.values(rows(tableId)).filter(r => queries.every(q => match(r, q)));
      for (const o of parsed.filter(q => q.method === 'orderAsc' || q.method === 'orderDesc')) {
        found.sort((a, b) => String(a[o.attribute] ?? '').localeCompare(String(b[o.attribute] ?? '')) * (o.method === 'orderDesc' ? -1 : 1));
      }
      const after = parsed.find(q => q.method === 'cursorAfter');
      if (after) found = found.slice(found.findIndex(r => r.$id === after.values[0]) + 1);
      found = found.slice(0, limit).map(r => ({ ...r }));
      await afterList(tableId, queries);
      return { rows: found };
    },
    getRow: async ({ tableId, rowId }) => rows(tableId)[rowId] ?? Promise.reject(Object.assign(new Error('not found'), { code: 404 })),
    createRow: write('create'), updateRow: write('update'), upsertRow: write('upsert'),
  };
}
const teams = { listMemberships: async () => ({ memberships: [{ confirm: true }] }) };
const seed = () => ({
  students: { 'stu-01': { $id: 'stu-01', classId: 'demo-a1', attendance: 8, lessons: 6, baseXp: 100 } },
  outcomes: { 'M0-U2-L': { $id: 'M0-U2-L', code: 'M0-U2-L', kind: 'assessable', title: 'Body parts', skill: 'Nghe', status: 'active' } },
  assessment_instruments: { 'li-v1': { $id: 'li-v1', code: 'li', version: 1, outcomeCodes: ['M0-U2-L'], mode: 'objective', status: 'active', itemsJson: JSON.stringify([{ choices: ['ears', 'eyes'], correct: 'ears' }, { choices: ['ears', 'eyes'], correct: 'eyes' }]) } },
  badges: {
    'first-step': { $id: 'first-step', code: 'first-step', name: 'Bước đầu tỏa sáng', rule: 'mastered_count', ruleParams: '{"tiers":[1]}', xpReward: 30, status: 'published', sortOrder: 0 },
    'sharp-ears': { $id: 'sharp-ears', code: 'sharp-ears', name: 'Đôi tai tinh tường', rule: 'skill', ruleParams: '{"skill":"listening"}', xpReward: 40, status: 'published', sortOrder: 1 },
    'kind-friend': { $id: 'kind-friend', code: 'kind-friend', name: 'Người bạn tuyệt vời', rule: 'manual', ruleParams: '{}', xpReward: 20, status: 'published', sortOrder: 2 },
    'bright-idea': { $id: 'bright-idea', code: 'bright-idea', name: 'Ý tưởng lấp lánh', rule: 'manual', ruleParams: '{}', xpReward: 20, status: 'published', sortOrder: 3 },
  },
  levels: Object.fromEntries([0, 60, 140].map((xpRequired, i) => [`level-${i + 1}`, { $id: `level-${i + 1}`, level: i + 1, xpRequired, rankKey: i < 2 ? 'seed' : 'sprout', rankNameVi: i < 2 ? 'Hạt mầm' : 'Chồi non' }])),
  assessment_records: { 'as-0': { $id: 'as-0', studentId: 'stu-01', outcomeCode: 'M0-U2-L', session: '2026-12-01', formId: 'A', responses: ['ears', 'eyes'], correctCount: 2, score: 100, status: 'valid' } },
  awards: { 'aw-1': { $id: 'aw-1', studentId: 'stu-01', badgeCode: 'kind-friend', classId: 'demo-a1', xp: 20, tier: 1, source: 'manual', revokedAt: null } },
});
const audit = db => db.calls.filter(c => c.tableId === 'audit_log').map(c => c.data.action);

test('badge grant and revoke log audit rows with their action', async () => {
  const db = fakeDb(seed());
  const svc = createService(null, { db, teams });
  await svc.grantBadge('teacher', { id: 'aw-2', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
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

const rowsIn = (db, tableId) => Object.values(db.tables?.[tableId] ?? {});

test('mastery emits outcome_mastered, unlocks rule badges with UI XP, and a correction relocks them', async () => {
  const db = fakeDb(seed());
  const svc = createService(null, { db, teams });
  const pass = { studentId: 'stu-01', outcomeId: 'M0-U2-L', session: '2026-12-10', formId: 'B', responses: ['ears', 'eyes'], evidence: 'Quan sát trên lớp' };
  const won = await svc.createAssessment('teacher', { ...pass, id: 'as-1' });
  assert.equal(won.condition.state, 'achieved');
  const signal = db.calls.find(c => c.tableId === 'outcome_signals' && c.kind === 'create');
  assert.equal(signal.rowId, 'signal-stu-01-M0-U2-L');
  assert.deepEqual([signal.data.type, signal.data.skill, signal.data.evidenceIds], ['outcome_mastered', 'listening', ['as-0', 'as-1']]);
  const ruleAwards = db.calls.filter(c => c.tableId === 'awards' && c.kind === 'create').map(c => [c.data.badgeCode, c.data.source, c.data.xp]);
  assert.deepEqual(ruleAwards, [['first-step', 'rule', 30], ['sharp-ears', 'rule', 40]]);
  // 50 mastery + 30 + 40 rule badges + 20 manual kind-friend = 140 → level 3 (Chồi non).
  assert.deepEqual([won.summary.totalXp, won.summary.level, won.summary.rankKey, won.summary.badgeCount, won.summary.masteredCount], [140, 3, 'sprout', 3, 1]);

  await assert.rejects(svc.grantBadge('teacher', { id: 'aw-9', studentId: 'stu-01', badgeId: 'sharp-ears', reason: 'Trao tay thử nghiệm' }), e => e.code === 'badge_automatic');
  const ruleAwardId = db.calls.find(c => c.tableId === 'awards' && c.data.source === 'rule').rowId;
  await assert.rejects(svc.revokeBadge('teacher', { id: ruleAwardId, reason: 'Thu hồi tay thử nghiệm' }), e => e.code === 'badge_automatic');

  const lost = await svc.createAssessment('teacher', { ...pass, id: 'as-2', supersedes: 'as-1', responses: ['ears', 'ears'] });
  assert.equal(lost.condition.state, 'assessed');
  assert.ok(db.calls.some(c => c.tableId === 'outcome_signals' && c.kind === 'update' && c.rowId === 'signal-stu-01-M0-U2-L' && c.data.revokedAt));
  assert.equal(db.calls.filter(c => c.tableId === 'awards' && c.kind === 'update' && c.data.revokedAt).length, 2);
  const deltas = db.calls.filter(c => c.tableId === 'xp_events').map(c => `${c.data.kind}:${c.data.delta}`);
  assert.deepEqual(deltas, ['mastery:50', 'badge:30', 'badge:40', 'mastery_revoke:-50', 'badge_revoke:-30', 'badge_revoke:-40']);
  assert.deepEqual([lost.summary.totalXp, lost.summary.level], [20, 1]);
  assert.deepEqual(audit(db), ['assessment.create', 'outcome.mastered', 'badge.unlock', 'badge.unlock', 'assessment.create', 'outcome.revoked', 'badge.relock', 'badge.relock', 'rank.down']);

  // Mastery returning opens a new interval: a new signal row, not a restored one.
  await svc.createAssessment('teacher', { ...pass, id: 'as-3', session: '2026-12-12', formId: 'B' });
  const signals = db.calls.filter(c => c.tableId === 'outcome_signals' && c.kind === 'create');
  assert.equal(signals.length, 2);
  assert.notEqual(signals[1].rowId, signals[0].rowId);
});

// Two assessable outcomes (listening + phonics), each with a passing form A on 2026-12-01, so one passing form B on another date masters it.
const twoOutcomeSeed = () => {
  const s = seed();
  s.outcomes['M0-U3-R'] = { $id: 'M0-U3-R', code: 'M0-U3-R', kind: 'assessable', title: 'Phonics', skill: 'Đọc', status: 'active' };
  s.assessment_instruments['phonics-v1'] = { ...s.assessment_instruments['li-v1'], $id: 'phonics-v1', code: 'phonics', outcomeCodes: ['M0-U3-R'] };
  s.assessment_records['as-0r'] = { ...s.assessment_records['as-0'], $id: 'as-0r', outcomeCode: 'M0-U3-R' };
  return s;
};
const pass = { studentId: 'stu-01', session: '2026-12-10', formId: 'B', responses: ['ears', 'eyes'], evidence: 'Quan sát trên lớp' };

test('concurrent first masteries of two outcomes award each rule badge tier once', async () => {
  const db = fakeDb(twoOutcomeSeed());
  const svc = createService(null, { db, teams });
  const results = await Promise.all([
    svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' }),
    svc.createAssessment('teacher', { ...pass, id: 'as-r', outcomeId: 'M0-U3-R' }),
  ]);
  assert.deepEqual(results.map(r => r.condition.state), ['achieved', 'achieved']);
  const active = rowsIn(db, 'awards').filter(a => a.source === 'rule' && !a.revokedAt).map(a => `${a.badgeCode}:${a.tier}`).sort();
  assert.deepEqual(active, ['first-step:1', 'sharp-ears:1']);
  const badgeXp = rowsIn(db, 'xp_events').filter(e => e.kind === 'badge').map(e => e.delta).sort();
  assert.deepEqual(badgeXp, [30, 40]);
  assert.equal(audit(db).filter(a => a === 'badge.unlock').length, 2);
});

test('a rule unlock is not skipped when the student has more than one page of old awards', async () => {
  const s = seed();
  // 501 earlier relocked first-step awards: more than one 500-row page.
  for (let n = 0; n <= 500; n++) s.awards[`rule-stu-01-first-step-1-${n}`] = { $id: `rule-stu-01-first-step-1-${n}`, studentId: 'stu-01', badgeCode: 'first-step', classId: 'demo-a1', xp: 30, tier: 1, source: 'rule', revokedAt: '2026-12-02T00:00:00.000Z', idempotencyKey: `rule-stu-01-first-step-1-${n}` };
  const db = fakeDb(s);
  const svc = createService(null, { db, teams });
  const won = await svc.createAssessment('teacher', { ...pass, id: 'as-1', outcomeId: 'M0-U2-L' });
  const active = rowsIn(db, 'awards').filter(a => a.source === 'rule' && !a.revokedAt).map(a => a.badgeCode).sort();
  assert.deepEqual(active, ['first-step', 'sharp-ears']);
  const badgeXp = rowsIn(db, 'xp_events').filter(e => e.kind === 'badge').map(e => e.delta).sort();
  assert.deepEqual(badgeXp, [30, 40]);
  assert.equal(won.summary.totalXp, 50 + 30 + 40 + 20);
});

test('duplicate active rule awards for one badge tier are relocked down to the oldest', async () => {
  const s = seed();
  s.outcome_signals = { 'sig-l': { $id: 'sig-l', studentId: 'stu-01', type: 'outcome_mastered', outcomeCode: 'M0-U2-L', skill: 'listening', evidenceIds: ['as-0'], emittedAt: '2026-12-01T00:00:00.000Z', revokedAt: null } };
  const rule = (id, at) => ({ $id: id, $createdAt: at, studentId: 'stu-01', badgeCode: 'first-step', classId: 'demo-a1', xp: 30, tier: 1, source: 'rule', signalId: 'sig-l', revokedAt: null, idempotencyKey: id });
  s.awards['dup-b'] = rule('dup-b', '2026-12-01T00:00:02.000Z');
  s.awards['dup-a'] = rule('dup-a', '2026-12-01T00:00:01.000Z');
  const db = fakeDb(s);
  const svc = createService(null, { db, teams });
  await svc.grantBadge('teacher', { id: 'aw-2', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
  assert.deepEqual(rowsIn(db, 'awards').filter(a => a.badgeCode === 'first-step' && !a.revokedAt).map(a => a.$id), ['dup-a']);
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.kind === 'badge_revoke').map(e => [e.awardId, e.delta]), [['dup-b', -30]]);
});

test('concurrent corrections that each remove a different mastery relock everything and leave a fresh summary', async () => {
  // Replay: as-l2 reads its achievement snapshot (outcome R still mastered), then as-r2 runs to completion, then as-l2 writes.
  let pause = null;
  const db = fakeDb(twoOutcomeSeed(), { afterList: async (tableId, queries) => {
    const syncRead = tableId === 'outcome_signals' && !queries.some(q => q.includes('outcomeCode'));
    if (syncRead && pause) { const p = pause; pause = null; await p(); }
  } });
  const svc = createService(null, { db, teams });
  await svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' });
  await svc.createAssessment('teacher', { ...pass, id: 'as-r', outcomeId: 'M0-U3-R' });
  assert.equal(rowsIn(db, 'awards').filter(a => a.source === 'rule' && !a.revokedAt).length, 2);
  const fail = { ...pass, responses: ['ears', 'ears'] };
  let other;
  pause = () => (other = svc.createAssessment('teacher', { ...fail, id: 'as-r2', outcomeId: 'M0-U3-R', supersedes: 'as-r' }));
  await svc.createAssessment('teacher', { ...fail, id: 'as-l2', outcomeId: 'M0-U2-L', supersedes: 'as-l' });
  await other;
  assert.equal(rowsIn(db, 'outcome_signals').filter(x => !x.revokedAt).length, 0);
  assert.deepEqual(rowsIn(db, 'awards').filter(a => a.source === 'rule' && !a.revokedAt).map(a => a.badgeCode), []);
  const xp = rowsIn(db, 'xp_events').reduce((sum, e) => sum + e.delta, 0);
  const summary = db.tables.student_summaries['stu-01'];
  assert.deepEqual([summary.totalXp, summary.masteredCount, summary.level], [20, 0, 1]);
  assert.equal(xp, 0, 'mastery and badge XP events net to zero; the seeded manual award has no XP event');
});

test('a sync whose inputs keep changing through every pass fails retryably, and a replay converges', async () => {
  // Replay: after each sync read of stu-01's live signals, a new manual award lands (contention on every pass, including the last).
  let contend = true, n = 0;
  const db = fakeDb(twoOutcomeSeed(), { afterList: async (tableId, queries) => {
    const syncRead = tableId === 'outcome_signals' && !queries.some(q => q.includes('outcomeCode'));
    if (syncRead && contend) db.tables.awards[`noise-${++n}`] = { $id: `noise-${n}`, studentId: 'stu-01', badgeCode: 'bright-idea', classId: 'demo-a1', xp: 20, tier: 1, source: 'manual', revokedAt: null, idempotencyKey: `noise-${n}` };
  } });
  const svc = createService(null, { db, teams });
  await assert.rejects(svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' }), e => e.code === 'achievements_busy' && e.status === 409);
  assert.equal(n, 6, 'three passes, each read once by the pass and once by its verification');
  assert.ok(db.tables.assessment_records['as-l'], 'the assessment itself is saved before the sync');
  contend = false;
  const again = await svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' });
  assert.equal(again.replay, true);
  // 50 mastery + 30 first-step + 40 sharp-ears + 20 kind-friend + 20 bright-idea (the contending awards are one manual badge).
  assert.deepEqual([again.summary.totalXp, again.summary.masteredCount], [160, 1]);
  assert.equal(db.tables.student_summaries['stu-01'].totalXp, 160);
});

test('a sync whose award and signal reads straddle a concurrent mastery keeps that mastery\'s badges, once each', async () => {
  // Replay: grantBadge(aw-2) takes its first ledger snapshot read, then as-l (stu-01's first mastery) runs to completion,
  // then grantBadge takes its second read. Reading awards after the new mastery but signals before it relocked as-l's badges
  // for good (their signal-keyed ids then 409 on every later pass).
  let reads = 0, other;
  const ledgerRead = (tableId, queries) => (tableId === 'outcome_signals' && !queries.some(q => q.includes('outcomeCode')))
    || (tableId === 'awards' && queries.some(q => q.includes('isNull')) && !queries.some(q => q.includes('badgeCode')));
  const db = fakeDb(twoOutcomeSeed(), { beforeList: async (tableId, queries) => {
    if (ledgerRead(tableId, queries) && ++reads === 2) await (other = svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' }));
  } });
  const svc = createService(null, { db, teams });
  const granted = await svc.grantBadge('teacher', { id: 'aw-2', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
  await other;
  const liveRule = rowsIn(db, 'awards').filter(a => a.source === 'rule' && !a.revokedAt).map(a => a.badgeCode).sort();
  assert.deepEqual(liveRule, ['first-step', 'sharp-ears']);
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.kind.startsWith('badge')).map(e => [e.kind, e.delta]).sort(), [['badge', 20], ['badge', 30], ['badge', 40]]);
  // 50 mastery + 30 first-step + 40 sharp-ears + 20 kind-friend + 20 bright-idea.
  assert.equal(db.tables.student_summaries['stu-01'].totalXp, 160);
  assert.equal(granted.summary.totalXp, 160);
});

// twoOutcomeSeed whose manual award aw-1 also has its grant XP event and audit row, as every award written by the service does.
const settledSeed = () => {
  const s = twoOutcomeSeed();
  s.xp_events = { 'xp-aw-1': { $id: 'xp-aw-1', studentId: 'stu-01', delta: 20, kind: 'badge', awardId: 'aw-1', idempotencyKey: 'award:aw-1' } };
  s.audit_log = { 'aw-1': { $id: 'aw-1', action: 'badge.grant', refId: 'aw-1', detail: '+20 XP · Giúp bạn' } };
  s.awards['aw-1'].reason = 'Giúp bạn';
  return s;
};

test('a request that fails after any one of its writes is finished by its replay, with no duplicate XP or audit rows', async () => {
  // Replay: the four write requests below, run once uninterrupted, then once per write index k with write k failing once
  // (after the assessment insert, between a signal/award change and its XP or audit row, before the summary, ...);
  // the failed request is replayed with the same id and the run continues. Every run must end in the uninterrupted ledger.
  // Each k runs twice: the write fails, or the write lands and its reply is lost.
  const fail = { ...pass, responses: ['ears', 'ears'] };
  const steps = [
    svc => svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' }),
    svc => svc.createAssessment('teacher', { ...pass, id: 'as-r', outcomeId: 'M0-U3-R' }),
    svc => svc.createAssessment('teacher', { ...fail, id: 'as-l2', outcomeId: 'M0-U2-L', supersedes: 'as-l' }),
    svc => svc.grantBadge('teacher', { id: 'aw-2', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' }),
    svc => svc.revokeBadge('teacher', { id: 'aw-2', reason: 'Trao nhầm học sinh' }),
  ];
  const ledger = db => JSON.stringify({
    records: rowsIn(db, 'assessment_records').map(r => [r.$id, r.status]).sort(),
    conditions: rowsIn(db, 'condition_states').map(r => [r.$id, r.state]).sort(),
    signals: rowsIn(db, 'outcome_signals').map(r => [r.$id, !!r.revokedAt]).sort(),
    awards: rowsIn(db, 'awards').map(r => [r.$id, !!r.revokedAt]).sort(),
    xp: rowsIn(db, 'xp_events').map(r => [r.idempotencyKey, r.delta]).sort(),
    audit: rowsIn(db, 'audit_log').map(r => [r.action, r.refId, r.detail]).sort(),
    summary: (({ updatedAt, $createdAt, $updatedAt, ...rest }) => rest)(db.tables.student_summaries["stu-01"]),
  });
  const run = async (failAt, lostReply = false) => {
    const db = fakeDb(settledSeed(), { failAt, lostReply });
    const svc = createService(null, { db, teams });
    let failed = 0;
    for (const step of steps) await step(svc).catch(async e => { assert.equal(e.code, 500, e.message); failed++; await step(svc); });
    return { db, failed };
  };
  const base = await run(0);
  assert.equal(JSON.parse(ledger(base.db)).summary.totalXp, 100, '50 phonics mastery + 30 first-step + 20 kind-friend');
  for (let k = 1; k <= base.db.writes(); k++) for (const lostReply of [false, true]) {
    const { db, failed } = await run(k, lostReply);
    assert.equal(failed, 1, `write ${k} was reached`);
    assert.equal(ledger(db), ledger(base.db), `${lostReply ? 'lost reply' : 'failure'} at write ${k}`);
  }
});

test('a revoke whose XP and audit failed is finished by its replay even after more than 100 newer revoked awards', async () => {
  // Replay: grant aw-old, revoke it with the XP write failing (award already revoked), then 101 newer granted-and-revoked
  // awards (with their XP/audit), then replay revokeBadge(aw-old).
  const db = fakeDb(settledSeed());
  const svc = createService(null, { db, teams });
  await svc.grantBadge('teacher', { id: 'aw-old', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
  db.failNext(2);
  await assert.rejects(svc.revokeBadge('teacher', { id: 'aw-old', reason: 'Trao nhầm học sinh' }), e => e.code === 500);
  for (let i = 0; i < 101; i++) {
    await svc.grantBadge('teacher', { id: `aw-n${i}`, studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
    await svc.revokeBadge('teacher', { id: `aw-n${i}`, reason: 'Trao nhầm học sinh' });
  }
  const before = rowsIn(db, 'xp_events').length;
  const again = await svc.revokeBadge('teacher', { id: 'aw-old', reason: 'Trao nhầm học sinh' });
  assert.equal(again.replay, true);
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.awardId === 'aw-old').map(e => e.delta).sort(), [-20, 20]);
  assert.deepEqual(rowsIn(db, 'audit_log').filter(a => a.refId === 'aw-old').map(a => a.action).sort(), ['badge.grant', 'badge.revoke']);
  assert.equal(rowsIn(db, 'xp_events').length, before + 1);
  await svc.revokeBadge('teacher', { id: 'aw-old', reason: 'Trao nhầm học sinh' });
  assert.equal(rowsIn(db, 'xp_events').length, before + 1, 'a second replay writes nothing');
});

test('a grant whose XP failed is finished when the same badge is granted again under another request id', async () => {
  // Replay: grantBadge(aw-x) inserts the award and fails on its XP write; grantBadge(aw-y) for the same badge follows, twice.
  const db = fakeDb(settledSeed());
  const svc = createService(null, { db, teams });
  db.failNext(2);
  await assert.rejects(svc.grantBadge('teacher', { id: 'aw-x', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' }), e => e.code === 500);
  for (let i = 0; i < 2; i++) {
    const out = await svc.grantBadge('teacher', { id: 'aw-y', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
    assert.deepEqual([out.replay, out.award.$id, out.summary.totalXp], [true, 'aw-x', 40]);
  }
  assert.equal(db.tables.awards['aw-y'], undefined);
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.awardId === 'aw-x').map(e => e.delta), [20]);
  assert.deepEqual(rowsIn(db, 'audit_log').filter(a => a.refId === 'aw-x').map(a => a.action), ['badge.grant']);
});

test('a mastery whose XP failed is finished by its replay even behind more than 500 older mastery intervals', async () => {
  // Replay: 500 older, revoked M0-U2-L intervals (each with its XP and audit), then as-l emits interval 501 and fails on its
  // mastery XP write, then as-l is replayed.
  const s = settledSeed();
  for (let i = 0; i < 500; i++) {
    const id = `old-${i}`;
    s.outcome_signals = { ...s.outcome_signals, [id]: { $id: id, studentId: 'stu-01', type: 'outcome_mastered', outcomeCode: 'M0-U2-L', evidenceIds: ['as-0'], emittedAt: '2026-11-01T00:00:00.000Z', revokedAt: '2026-11-02T00:00:00.000Z' } };
    s.xp_events = { ...s.xp_events, [`m-${id}`]: { $id: `m-${id}`, studentId: 'stu-01', delta: 50, kind: 'mastery', signalId: id, idempotencyKey: `mastery:${id}` }, [`r-${id}`]: { $id: `r-${id}`, studentId: 'stu-01', delta: -50, kind: 'mastery_revoke', signalId: id, idempotencyKey: `mastery-revoke:${id}` } };
    s.audit_log = { ...s.audit_log, [rowId(`log-mastered-${id}`)]: { $id: rowId(`log-mastered-${id}`), action: 'outcome.mastered', refId: id }, [rowId(`log-revoked-${id}`)]: { $id: rowId(`log-revoked-${id}`), action: 'outcome.revoked', refId: id } };
  }
  const db = fakeDb(s);
  const svc = createService(null, { db, teams });
  db.failNext(5); // record, assessment audit, condition state, signal, then its mastery XP
  await assert.rejects(svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' }), e => e.code === 500);
  const fresh = rowsIn(db, 'outcome_signals').find(x => !x.revokedAt);
  assert.equal(rowsIn(db, 'xp_events').filter(e => e.signalId === fresh.$id && e.kind === 'mastery').length, 0);
  for (let i = 0; i < 2; i++) await svc.createAssessment('teacher', { ...pass, id: 'as-l', outcomeId: 'M0-U2-L' });
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.signalId === fresh.$id && e.kind === 'mastery').map(e => e.delta), [50]);
  assert.deepEqual(rowsIn(db, 'audit_log').filter(a => a.refId === fresh.$id).map(a => a.action), ['outcome.mastered']);
  assert.equal(rowsIn(db, 'xp_events').filter(e => e.kind === 'mastery').length, 501);
});

test('a revoke is finished by its replay when the repair lookup spans more UUID-keyed awards than fit one query', async () => {
  // Replay: the aw-old revoke fails on its XP write, 60 newer awards with crypto.randomUUID ids are granted and revoked, then
  // aw-old is replayed. 100 `revoke:<uuid>` keys serialize past Appwrite's 4096-character query limit, which the fake enforces.
  const db = fakeDb(settledSeed());
  const svc = createService(null, { db, teams });
  const old = randomUUID();
  await svc.grantBadge('teacher', { id: old, studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
  db.failNext(2);
  await assert.rejects(svc.revokeBadge('teacher', { id: old, reason: 'Trao nhầm học sinh' }), e => e.code === 500);
  for (let i = 0; i < 60; i++) {
    const id = randomUUID();
    await svc.grantBadge('teacher', { id, studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' });
    await svc.revokeBadge('teacher', { id, reason: 'Thu hồi để thử nghiệm' });
  }
  for (let i = 0; i < 2; i++) await svc.revokeBadge('teacher', { id: old, reason: 'Trao nhầm học sinh' });
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.awardId === old).map(e => e.delta), [20, -20]);
  assert.deepEqual(rowsIn(db, 'audit_log').filter(a => a.refId === old).map(a => a.action), ['badge.grant', 'badge.revoke']);
});

test('repaired award XP and audit rows keep the teacher who granted or revoked the award, not the one whose request repaired them', async () => {
  // Replay: teacher-a's grant of aw-x fails on its XP write and teacher-b's grant of the same badge (aw-y) finishes it; teacher-b's
  // revoke of aw-x fails on its XP write and teacher-a's replay of that revoke finishes it. Both teach the class.
  const db = fakeDb(settledSeed());
  const svc = createService(null, { db, teams });
  db.failNext(2);
  await assert.rejects(svc.grantBadge('teacher-a', { id: 'aw-x', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' }), e => e.code === 500);
  assert.equal((await svc.grantBadge('teacher-b', { id: 'aw-y', studentId: 'stu-01', badgeId: 'bright-idea', reason: 'Ý tưởng sáng tạo' })).award.$id, 'aw-x');
  db.failNext(2);
  await assert.rejects(svc.revokeBadge('teacher-b', { id: 'aw-x', reason: 'Trao nhầm học sinh' }), e => e.code === 500);
  await svc.revokeBadge('teacher-a', { id: 'aw-x', reason: 'Trao nhầm học sinh' });
  assert.deepEqual(rowsIn(db, 'xp_events').filter(e => e.awardId === 'aw-x').map(e => [e.delta, e.createdBy]), [[20, 'teacher-a'], [-20, 'teacher-b']]);
  assert.deepEqual(rowsIn(db, 'audit_log').filter(a => a.refId === 'aw-x').map(a => [a.action, a.actorId]), [['badge.grant', 'teacher-a'], ['badge.revoke', 'teacher-b']]);
});

test('an assessment replay that read its records before a concurrent correction does not re-emit the mastery that correction revoked', async () => {
  // Replay: as-1 masters M0-U2-L. Its replay reads the passing records; as-2 then supersedes as-1 with a failing score and revokes
  // the signal; the replay next reads no live signal.
  let armed = false, svc;
  const db = fakeDb(seed(), { beforeList: async (tableId, queries) => {
    if (!armed || tableId !== 'outcome_signals' || !queries.some(q => JSON.parse(q).method === 'isNull')) return;
    armed = false;
    await svc.createAssessment('teacher', { ...pass, id: 'as-2', outcomeId: 'M0-U2-L', supersedes: 'as-1', responses: ['ears', 'ears'] });
  } });
  svc = createService(null, { db, teams });
  await svc.createAssessment('teacher', { ...pass, id: 'as-1', outcomeId: 'M0-U2-L' });
  armed = true;
  const out = await svc.createAssessment('teacher', { ...pass, id: 'as-1', outcomeId: 'M0-U2-L' });
  assert.equal(rowsIn(db, 'assessment_records').find(r => r.$id === 'as-1').status, 'superseded');
  assert.deepEqual(rowsIn(db, 'outcome_signals').filter(s => !s.revokedAt).map(s => s.$id), []);
  assert.equal(rowsIn(db, 'condition_states')[0].state, 'assessed');
  assert.equal(out.condition.state, 'assessed');
  assert.equal(out.summary.masteredCount, 0);
});

test('two concurrent passing assessments that reopen a revoked mastery leave one live interval, with balanced XP', async () => {
  // Replay: as-1 masters, as-2 supersedes it with a failing score, then as-3 and as-4 (both passing) run concurrently.
  const db = fakeDb(seed());
  const svc = createService(null, { db, teams });
  await svc.createAssessment('teacher', { ...pass, id: 'as-1', outcomeId: 'M0-U2-L' });
  await svc.createAssessment('teacher', { ...pass, id: 'as-2', outcomeId: 'M0-U2-L', supersedes: 'as-1', responses: ['ears', 'ears'] });
  const outs = await Promise.all([
    svc.createAssessment('teacher', { ...pass, id: 'as-3', outcomeId: 'M0-U2-L', session: '2026-12-12' }),
    svc.createAssessment('teacher', { ...pass, id: 'as-4', outcomeId: 'M0-U2-L', session: '2026-12-13' }),
  ]);
  assert.equal(rowsIn(db, 'outcome_signals').filter(s => !s.revokedAt).length, 1);
  const net = id => rowsIn(db, 'xp_events').filter(e => e.signalId === id && e.kind.startsWith('mastery')).reduce((t, e) => t + e.delta, 0);
  for (const s of rowsIn(db, 'outcome_signals')) assert.equal(net(s.$id), s.revokedAt ? 0 : 50);
  assert.deepEqual(outs.map(o => o.summary.masteredCount), [1, 1]);
});
