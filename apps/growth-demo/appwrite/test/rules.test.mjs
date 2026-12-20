import test from 'node:test';
import assert from 'node:assert/strict';
import { weightedScore, validateAssessment, conditionState, badgeEligible, effective, RuleError } from '../core/rules.mjs';

const criteria = [{ weight: 40, sort: 0 }, { weight: 35, sort: 1 }, { weight: 25, sort: 2 }];
const ctx = (existing = [], student = { $id: 'stu-01', classId: 'demo-a1', attendance: 8, lessons: 6 }) => ({
  student, outcome: { code: 'M0-U2-S', status: 'active' }, instrument: { code: 'demo-3c', version: 1, status: 'active' }, criteria, rules: [], existing,
});
const input = { id: 'a1', session: 'Buổi 07', ratings: [3, 3, 3], evidence: 'Nói độc lập với tranh mới' };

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
  const r = (id, session, ratings, score) => ({ $id: id, session, ratings, score, status: 'valid' });
  assert.equal(conditionState(student, [], []).state, 'ready');
  assert.equal(conditionState(student, [r('1', 'B5', [3, 3, 3], 75), r('2', 'B5x', [2, 3, 3], 65)], []).state, 'assessed');
  assert.equal(conditionState(student, [r('1', 'B5', [3, 3, 3], 75), r('2', 'B6', [4, 3, 3], 85)], []).state, 'achieved');
  assert.equal(conditionState({ attendance: 2, lessons: 2 }, [], []).state, 'not_eligible');
});

test('badge rules read derived outcome state', () => {
  const student = { attendance: 8 };
  assert.equal(badgeEligible({ rule: 'first' }, { student, validCount: 0, secured: [] }), false);
  assert.equal(badgeEligible({ rule: 'speaking' }, { student, validCount: 2, secured: [{ skill: 'Nói' }] }), true);
  assert.equal(badgeEligible({ rule: 'explorer' }, { student, validCount: 2, secured: [{ skill: 'Nói' }, { skill: 'Nói' }] }), false);
  assert.equal(badgeEligible({ rule: 'attendance' }, { student, validCount: 0, secured: [] }), true);
});

test('row ids stay valid and stable', async () => {
  const { rowId } = await import('../core/rules.mjs');
  assert.equal(rowId('stu-01'), 'stu-01');
  const long = rowId('M1-U2-L4-PHO-sound-of-letter-t-t-and-more');
  assert.ok(long.length <= 36 && /^[a-zA-Z0-9._-]+$/.test(long));
  assert.equal(long, rowId('M1-U2-L4-PHO-sound-of-letter-t-t-and-more'));
  assert.notEqual(rowId('M0-U2-S'), rowId('M0_U2_S'));
});
