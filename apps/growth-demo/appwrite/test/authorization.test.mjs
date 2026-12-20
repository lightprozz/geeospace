import assert from 'node:assert/strict';
import test from 'node:test';
import { createService } from '../core/service.mjs';

for (const [label, award] of [
  ['another student in a different class', { studentId: 'stu-02', classId: 'beta', badgeCode: 'kind-friend' }],
  ['another badge for the same student', { studentId: 'stu-01', classId: 'alpha', badgeCode: 'bright-idea' }],
]) {
  test(`manual grant cannot replay an ID belonging to ${label}`, async () => {
    let writes = 0;
    const db = {
      getRow: async ({ tableId }) => {
        if (tableId === 'students') return { $id: 'stu-01', classId: 'alpha' };
        if (tableId === 'awards') return { $id: 'known-award', source: 'manual', xp: 20, ...award };
        throw { code: 404 };
      },
      listRows: async () => ({ rows: [] }),
      upsertRow: async ({ rowId, data }) => { writes++; return { $id: rowId, ...data }; },
      createRow: async () => { writes++; throw new Error('Unexpected write'); },
    };
    const teams = {
      listMemberships: async ({ teamId }) => ({ memberships: teamId === 'class-alpha-teachers' ? [{ confirm: true }] : [] }),
    };
    const service = createService(null, { db, teams });
    await assert.rejects(service.grantBadge('teacher-alpha', {
      id: 'known-award', studentId: 'stu-01', badgeId: 'kind-friend', reason: 'Ghi nhận sự giúp đỡ',
    }), error => error.code === 'id_conflict' && error.status === 409);
    assert.equal(writes, 0, 'Reject before changing or repairing any ledger');
  });
}
