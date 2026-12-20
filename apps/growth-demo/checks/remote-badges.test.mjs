import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoteBadgeActions, syncRemoteAwards } from '../lib/remote-badges.ts';
import { badgeStatuses, EMPTY_STORE, markSeen, reconcileAll, totalXp } from '../lib/badges.ts';

const award = { id: 'server-award', studentId: 'stu-01', badgeId: 'kind-friend', reason: 'Ghi nhận giúp bạn', createdAt: '2026-12-20T10:00:00.000Z', xp: 20 };
const success = value => ({ ok: true, value, replay: false });

test('remote grant publishes only the confirmed server row, never optimistic XP', async () => {
 let resolve, published = [];
 const backend = { grantBadge: () => new Promise(r => { resolve = r; }) };
 const actions = createRemoteBadgeActions(backend, row => published.push(row));
 const pending = actions.grant({ id: 'request', studentId: 'stu-01', badgeId: 'kind-friend', reason: award.reason });
 assert.deepEqual(published, []);
 resolve(success(award));
 assert.deepEqual(await pending, award);
 assert.deepEqual(published, [award]);
});

test('failed remote writes publish nothing and preserve the request on retry', async () => {
 const attempts = [], published = [];
 const actions = createRemoteBadgeActions({ grantBadge: async input => { attempts.push(input); return { ok: false, code: 'network', message: 'Failed to fetch' }; }, revokeBadge: async () => ({ ok: false, code: 'forbidden', message: 'Không có quyền.' }) }, row => published.push(row));
 const input = { id: 'same-request', studentId: 'stu-01', badgeId: 'kind-friend', reason: award.reason };
 await assert.rejects(actions.grant(input), /Chưa nhận xác nhận từ Appwrite/);
 await assert.rejects(actions.grant(input), /Chưa nhận xác nhận từ Appwrite/);
 await assert.rejects(actions.revoke({ id: award.id, reason: 'Thu hồi thử nghiệm' }), /Không có quyền/);
 assert.deepEqual(published, []);
 assert.deepEqual(attempts.map(a => a.id), ['same-request', 'same-request']);
});

test('confirmed revoke preserves the server timestamp and reason', async () => {
 const revoked = { ...award, revokedAt: '2026-12-20T11:00:00.000Z', revokeReason: 'Thu hồi thử nghiệm' };
 let published;
 const actions = createRemoteBadgeActions({ revokeBadge: async () => success(revoked) }, row => { published = row; });
 assert.deepEqual(await actions.revoke({ id: award.id, reason: revoked.revokeReason }), revoked);
 assert.deepEqual(published, revoked);
});

test('reload hydrates manual awards and their revoke history without double-counting XP', () => {
 let store = reconcileAll(syncRemoteAwards(EMPTY_STORE, [award]), [], ['stu-01']);
 assert.equal(totalXp([], store, 'stu-01'), 20);
 store = markSeen(store, 'stu-01', badgeStatuses([], store, 'stu-01'));
 const revoked = { ...award, revokedAt: '2026-12-20T11:00:00.000Z', revokeReason: 'Thu hồi thử nghiệm' };
 store = reconcileAll(syncRemoteAwards(store, [revoked]), [], ['stu-01']);
 assert.equal(totalXp([], store, 'stu-01'), 0);
 assert.equal(store.log.filter(e => e.ref === award.id).length, 2);
 assert.ok(!store.seen['stu-01'].includes('kind-friend:1'));
 const fresh = reconcileAll(syncRemoteAwards(EMPTY_STORE, [revoked]), [], ['stu-01']);
 assert.equal(totalXp([], fresh, 'stu-01'), 0);
 assert.equal(fresh.log.filter(e => e.ref === award.id).length, 2);
 assert.equal(syncRemoteAwards(fresh, [revoked]), fresh);
});

test('a remote snapshot replaces stale/browser-only awards without mutating the local store', () => {
 const local = syncRemoteAwards(EMPTY_STORE, [{ ...award, id: 'local-only' }]);
 const remote = syncRemoteAwards(local, [award]);
 assert.deepEqual(remote.manual.map(a => a.id), ['server-award']);
 assert.equal(totalXp([], remote, 'stu-01'), 20);
 assert.deepEqual(local.manual.map(a => a.id), ['local-only']);
 assert.equal(syncRemoteAwards(remote, []).manual.length, 0);
 assert.deepEqual(local.manual.map(a => a.id), ['local-only']);
});
