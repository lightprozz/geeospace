import test from 'node:test';
import assert from 'node:assert/strict';
import { weightedScore, validateAssessment, conditionState, badgeSkill, progress, effective, RuleError } from '../core/rules.mjs';

const criteria = [{ weight: 40, sort: 0 }, { weight: 35, sort: 1 }, { weight: 25, sort: 2 }];
const ctx = (existing = [], student = { $id: 'stu-01', classId: 'demo-a1', attendance: 8, lessons: 6 }) => ({
  student, outcome: { code: 'M0-U2-S', status: 'active' }, instrument: { code: 'demo-3c', version: 1, status: 'active' }, criteria, rules: [], existing,
});
const input = { id: 'a1', session: '2026-12-15', formId: 'A', ratings: [3, 3, 3], evidence: 'Nói độc lập với tranh mới' };

test('weighted score matches demo rounding', () => {
  assert.equal(weightedScore([3, 3, 3], criteria), 75);
  assert.equal(weightedScore([4, 4, 3], criteria), 94);
  assert.throws(() => weightedScore([0, 3, 3], criteria), RuleError);
  assert.throws(() => weightedScore([3, 3], criteria), RuleError);
});

test('eligibility and evidence are enforced', () => {
  assert.throws(() => validateAssessment(input, ctx([], { $id: 's5', classId: 'c', attendance: 2, lessons: 2 })), /Chưa đủ điều kiện/);
  assert.throws(() => validateAssessment({ ...input, evidence: 'ngắn' }, ctx()), /bằng chứng/);
});

test('replay is idempotent, same session needs supersession', () => {
  const row = validateAssessment(input, ctx());
  assert.equal(row.score, 75);
  const stored = [{ ...row, $id: 'a1' }];
  assert.equal(validateAssessment(input, ctx(stored)), null);
  assert.throws(() => validateAssessment({ ...input, id: 'a2' }, ctx(stored)), e => e.code === 'session_taken');
  assert.throws(() => validateAssessment({ ...input, id: 'a2', supersedes: 'zz' }, ctx(stored)), e => e.code === 'session_taken');
  const fix = validateAssessment({ ...input, id: 'a2', supersedes: 'a1', ratings: [4, 4, 4] }, ctx(stored));
  assert.equal(fix.supersedesId, 'a1');
  assert.deepEqual(effective([...stored, { ...fix, $id: 'a2' }]).map(r => r.$id), ['a2']);
});

test('condition state needs two distinct passing sessions', () => {
  const student = { attendance: 8, lessons: 6 };
  const r = (id, session, ratings, score, formId = 'A') => ({ $id: id, session, ratings, score, formId, status: 'valid' });
  assert.equal(conditionState(student, [], []).state, 'ready');
  assert.equal(conditionState(student, [r('1', 'B5', [3, 3, 3], 75), r('2', 'B5x', [2, 3, 3], 65, 'B')], []).state, 'assessed');
  assert.equal(conditionState(student, [r('1', 'B5', [3, 3, 3], 75), r('2', 'B6', [4, 3, 3], 85)], []).state, 'assessed');
  assert.equal(conditionState(student, [r('1', 'B5', [3, 3, 3], 75), r('2', 'B6', [4, 3, 3], 85, 'B')], []).state, 'achieved');
  assert.equal(conditionState({ attendance: 2, lessons: 2 }, [], []).state, 'not_eligible');
});

test('badge tiers read only live outcome_mastered signals with evidence', () => {
  const badges = [
    { code: 'collector', rule: 'mastered_count', ruleParams: '{"tiers":[2,4,6]}', xpReward: 40, sortOrder: 0 },
    { code: 'brave-voice', rule: 'skill', ruleParams: '{"skill":"speaking"}', xpReward: 60, sortOrder: 1 },
    { code: 'explorer', rule: 'distinct_skills', ruleParams: '{"count":2}', xpReward: 100, sortOrder: 2 },
    { code: 'kind-friend', rule: 'manual', ruleParams: '{}', xpReward: 20, sortOrder: 3 },
  ];
  const levels = [{ level: 1, xpRequired: 0, rankKey: 'seed' }, { level: 2, xpRequired: 60, rankKey: 'seed' }, { level: 3, xpRequired: 140, rankKey: 'sprout' }];
  const sig = (id, outcomeCode, skill, extra = {}) => ({ $id: id, type: 'outcome_mastered', outcomeCode, skill, evidenceIds: ['r'], emittedAt: `2026-01-0${id}`, revokedAt: null, ...extra });
  const signals = [sig('1', 'a', 'speaking'), sig('2', 'a', 'speaking'), sig('3', 'b', 'listening', { revokedAt: '2026-02-01' }), sig('4', 'c', 'listening', { evidenceIds: [] }), sig('5', 'd', 'speaking')];
  const p = progress({ badges, signals, manualAwards: [{ badgeCode: 'kind-friend' }], levels });
  assert.deepEqual(p.statuses.map(s => [s.badge.code, s.tier]), [['collector', 1], ['brave-voice', 1], ['explorer', 0], ['kind-friend', 1]]);
  assert.equal(p.masteredCount, 2);
  assert.equal(p.totalXp, 2 * 50 + 40 + 60 + 20);
  assert.deepEqual([p.level, p.rankKey], [3, 'sprout']);
  assert.equal(p.statuses[0].tierSignals[0].$id, '5');
  assert.deepEqual(['Nghe', 'Nói', 'Đọc', 'Viết'].map(s => badgeSkill(s, 'demo')), ['listening', 'speaking', 'reading', 'writing']);
  assert.equal(badgeSkill('Đọc', 'demo-phonics-v1'), 'phonics');
});

test('row ids stay valid and stable', async () => {
  const { rowId } = await import('../core/rules.mjs');
  assert.equal(rowId('stu-01'), 'stu-01');
  const long = rowId('M1-U2-L4-PHO-sound-of-letter-t-t-and-more');
  assert.ok(long.length <= 36 && /^[a-zA-Z0-9._-]+$/.test(long));
  assert.equal(long, rowId('M1-U2-L4-PHO-sound-of-letter-t-t-and-more'));
  assert.notEqual(rowId('M0-U2-S'), rowId('M0_U2_S'));
});

test('objective instruments score responses, not ratings', () => {
  const items = ['ears', 'eyes', 'mouth', 'nose'].map(id => ({ id, choices: ['ears', 'eyes', 'mouth', 'nose'], correct: id }));
  const c = { ...ctx(), outcome: { code: 'M0-U2-L', status: 'active' }, instrument: { code: 'listen', version: 1, status: 'active', mode: 'objective', itemsJson: JSON.stringify(items) }, criteria: [] };
  const base = { id: 'o1', session: '2026-12-15', formId: 'A', ratings: [], evidence: 'Chọn ảnh theo âm nghe được', outcomeId: 'M0-U2-L' };
  const row = validateAssessment({ ...base, responses: ['ears', 'eyes', 'nose', 'nose'] }, c);
  assert.deepEqual([row.correctCount, row.score, row.ratings.length], [3, 75, 0]);
  assert.throws(() => validateAssessment({ ...base, responses: ['ears'] }, c), e => e.code === 'responses_invalid');
  assert.throws(() => validateAssessment({ ...base, session: '2026-02-30', responses: items.map(i => i.id) }, c), e => e.code === 'session_invalid');
  const rules = [{ phase: 'attempt', kind: 'min_correct', params: '{"min":3}' }];
  const rec = (id, session, formId, correctCount) => ({ $id: id, session, formId, correctCount, responses: ['x', 'x', 'x', 'x'], ratings: [], score: correctCount * 25, status: 'valid' });
  assert.equal(conditionState({ attendance: 8, lessons: 6 }, [rec('1', 'd1', 'A', 3), rec('2', 'd2', 'B', 4)], rules).state, 'achieved');
  assert.equal(conditionState({ attendance: 8, lessons: 6 }, [rec('1', 'd1', 'A', 3), rec('2', 'd2', 'B', 2)], rules).state, 'assessed');
});
