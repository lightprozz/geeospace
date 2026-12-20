import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAssessmentRequest } from '../lib/assessment-request.ts';
import { EMPTY_STATE, saveAssessment } from '../lib/model.ts';

const input = { studentId: 'stu-01', outcomeId: 'M0-U2-S', session: '2026-12-20', formId: 'B', ratings: [3, 3, 3], evidence: 'Em nói đúng ba đồ vật độc lập.' };

test('retry resumes the same assessment after the server saved it but failed to confirm', async () => {
  let server = EMPTY_STATE;
  let attempts = 0;
  async function submit(request) {
    server = saveAssessment(server, request.input);
    if (++attempts === 1) throw new Error('achievements_busy');
    return server;
  }

  const request = prepareAssessmentRequest(null, input);
  await assert.rejects(submit(request), /achievements_busy/);
  assert.equal(server.assessments.length, 1, 'the first unconfirmed write already exists');
  const retry = prepareAssessmentRequest(request, { ...input, ratings: [...input.ratings] });
  const confirmed = await submit(retry);
  assert.equal(retry.input.id, request.input.id);
  assert.equal(confirmed.assessments.length, 1);
  assert.equal(confirmed.activity.length, 1);
});

test('editing assessment content creates a new request instead of replaying old content', () => {
  const original = prepareAssessmentRequest(null, input);
  for (const edit of [
    { studentId: 'stu-08' }, { outcomeId: 'M0-U2-L' }, { session: '2026-12-19' },
    { formId: 'A' }, { ratings: [4, 3, 3] }, { responses: ['ears'] },
    { evidence: 'Em cần gợi ý trước khi trả lời.' }, { supersedes: 'prior-record' },
  ]) {
    const changed = prepareAssessmentRequest(original, { ...input, ...edit });
    assert.notEqual(changed.input.id, original.input.id);
    assert.equal(prepareAssessmentRequest(changed, { ...input, ...edit }).input.id, changed.input.id);
  }
});
