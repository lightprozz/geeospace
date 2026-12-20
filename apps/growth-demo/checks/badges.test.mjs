import test from 'node:test';
import assert from 'node:assert/strict';
import { activeSignals, badgeStatuses, EMPTY_STORE, grantManual, levelFor, markSeen, newlyUnlocked, parseStore, revokeManual, totalXp, XP_PER_MASTERY } from '../lib/badges.ts';

let n = 0;
const sig = (outcomeId, skill, extra = {}) => ({ id: `s${++n}`, studentId: 'a', outcomeId, outcomeTitle: outcomeId, skill, type: 'outcome_mastered', instrumentVersion: 'v1', conditionPolicyVersion: 'p1', evidenceIds: ['e1', 'e2'], emittedAt: `2026-12-0${n % 9 + 1}T00:00:00Z`, ...extra });
const status = (signals, id, store = EMPTY_STORE) => badgeStatuses(signals, store, 'a').find(s => s.badge.id === id);

test('only non-revoked, evidenced, own signals count once per outcome', () => {
 const signals = [sig('o1', 'speaking'), sig('o1', 'speaking'), sig('o2', 'reading', { revokedAt: '2026-12-10T00:00:00Z' }), sig('o3', 'writing', { evidenceIds: [] }), sig('o4', 'listening', { studentId: 'b' })];
 assert.deepEqual(activeSignals(signals, 'a').map(s => s.outcomeId), ['o1']);
});

test('revoking the source signal locks dependent badges again', () => {
 const s = sig('o1', 'speaking');
 assert.equal(status([s], 'brave-voice').unlocked, true);
 assert.equal(status([{ ...s, revokedAt: '2026-12-11T00:00:00Z' }], 'brave-voice').unlocked, false);
 assert.equal(totalXp([{ ...s, revokedAt: '2026-12-11T00:00:00Z' }], EMPTY_STORE, 'a'), 0);
});

test('tiered collector badge progresses 2/4/6', () => {
 const signals = ['o1', 'o2', 'o3', 'o4', 'o5'].map(o => sig(o, 'reading'));
 const c = status(signals, 'collector');
 assert.equal(c.tier, 2); assert.equal(c.current, 5); assert.equal(c.target, 6); assert.equal(c.maxTier, 3);
 assert.equal(c.xp, 2 * c.badge.xp);
});

test('skill and distinct-skill badges', () => {
 const signals = [sig('o1', 'listening'), sig('o2', 'phonics')];
 assert.equal(status(signals, 'sharp-ears').unlocked, true);
 assert.equal(status(signals, 'brave-voice').unlocked, false);
 assert.equal(status(signals, 'explorer').unlocked, true);
 assert.equal(status(signals, 'all-rounder').unlocked, false);
 const four = [sig('a1', 'listening'), sig('a2', 'speaking'), sig('a3', 'reading'), sig('a4', 'writing')];
 assert.equal(status(four, 'all-rounder').unlocked, true);
});

test('xp includes mastery and badge rewards; level and rank derive from xp', () => {
 const signals = [sig('o1', 'speaking')];
 const badgeXp = badgeStatuses(signals, EMPTY_STORE, 'a').reduce((t, s) => t + s.xp, 0);
 assert.equal(totalXp(signals, EMPTY_STORE, 'a'), XP_PER_MASTERY + badgeXp);
 assert.deepEqual([levelFor(0).level, levelFor(0).rank.key], [1, 'seed']);
 assert.equal(levelFor(59).level, 1); assert.equal(levelFor(60).level, 2); assert.equal(levelFor(60).toNext, 80);
 assert.equal(levelFor(360).rank.key, 'leaf');
 assert.equal(levelFor(5000).progress, 100);
});

test('manual awards need a reason, are unique, and revoke with history', () => {
 assert.throws(() => grantManual(EMPTY_STORE, { id: 'm1', studentId: 'a', badgeId: 'kind-friend', reason: 'ngắn' }));
 assert.throws(() => grantManual(EMPTY_STORE, { id: 'm1', studentId: 'a', badgeId: 'brave-voice', reason: 'Không được trao tay' }));
 const s1 = grantManual(EMPTY_STORE, { id: 'm1', studentId: 'a', badgeId: 'kind-friend', reason: 'Giúp bạn nhặt đồ dùng' });
 assert.equal(status([], 'kind-friend', s1).unlocked, true);
 assert.equal(grantManual(s1, { id: 'm2', studentId: 'a', badgeId: 'kind-friend', reason: 'Giúp bạn lần nữa nhé' }), s1);
 assert.throws(() => revokeManual(s1, 'm1', 'nhầm'));
 const s2 = revokeManual(s1, 'm1', 'Trao nhầm học sinh');
 assert.equal(status([], 'kind-friend', s2).unlocked, false);
 assert.equal(s2.manual[0].revokeReason, 'Trao nhầm học sinh');
});

test('seen tracking surfaces each unlock once, tier-aware', () => {
 const signals = [sig('o1', 'reading'), sig('o2', 'reading')];
 const st = badgeStatuses(signals, EMPTY_STORE, 'a');
 assert.ok(newlyUnlocked(st, EMPTY_STORE, 'a').length > 0);
 const seen = markSeen(EMPTY_STORE, 'a', st);
 assert.equal(newlyUnlocked(st, seen, 'a').length, 0);
 const more = badgeStatuses([...signals, sig('o3', 'reading'), sig('o4', 'reading')], seen, 'a');
 assert.deepEqual(newlyUnlocked(more, seen, 'a').map(s => s.badge.id), ['collector']);
});

test('parseStore tolerates bad input', () => {
 assert.deepEqual(parseStore(null), EMPTY_STORE);
 assert.deepEqual(parseStore('{bad'), EMPTY_STORE);
 assert.deepEqual(parseStore('{"version":9}'), EMPTY_STORE);
});

test('unreachable badges are flagged from the outcome catalog', async () => {
 const { reachableTiers, badgeCatalog } = await import('../lib/badges.ts');
 const catalog = [{ id: 'L', skill: 'listening' }, { id: 'S', skill: 'speaking' }, { id: 'P', skill: 'phonics' }];
 const st = Object.fromEntries(badgeStatuses([], EMPTY_STORE, 'a', catalog).map(s => [s.badge.id, s]));
 assert.equal(st['little-reader'].available, false); assert.equal(st['little-writer'].available, false); assert.equal(st['all-rounder'].available, false);
 assert.equal(st['sound-magic'].available, true); assert.equal(st.explorer.available, true); assert.equal(st['kind-friend'].available, true);
 assert.equal(st.collector.reachableTiers, 1);
 assert.equal(reachableTiers(badgeCatalog.find(b => b.id === 'collector')), 3);
});

test('reconcile keeps an append-only log across a correction', async () => {
 const { reconcile, badgeLogEntries } = await import('../lib/badges.ts');
 const s = { ...sig('o9', 'speaking'), id: 'sig-x', studentId: 'z', emittedAt: '2026-12-20T01:00:00Z' };
 let store = reconcile(EMPTY_STORE, [s], 'z', '2026-12-20T01:00:00Z');
 const afterUnlock = store.log.length;
 assert.ok(store.log.some(e => e.kind === 'mastered') && store.log.some(e => e.kind === 'unlocked'));
 assert.equal(reconcile(store, [s], 'z'), store);
 store = reconcile(store, [{ ...s, revokedAt: '2026-12-20T02:00:00Z' }], 'z', '2026-12-20T02:00:00Z');
 const kinds = store.log.map(e => e.kind);
 assert.equal(store.log.length > afterUnlock, true);
 assert.ok(kinds.includes('signal_revoked') && kinds.includes('relocked'));
 assert.equal(store.log.reduce((t, e) => t + e.xpDelta, 0), 0);
 assert.equal(reconcile(store, [{ ...s, revokedAt: '2026-12-20T02:00:00Z' }], 'z'), store);
 assert.equal(badgeLogEntries(store, 'z')[0].at, '2026-12-20T02:00:00Z');
});

test('mastery gained and corrected while unobserved still logs both sides; dropped signals log a revoke', async () => {
 const { reconcile } = await import('../lib/badges.ts');
 const s = { ...sig('o8', 'listening'), id: 'sig-y', studentId: 'y', revokedAt: '2026-12-20T03:00:00Z' };
 const store = reconcile(EMPTY_STORE, [s], 'y');
 assert.deepEqual([...new Set(store.log.map(e => e.kind))].sort(), ['mastered', 'relocked', 'signal_revoked', 'unlocked']);
 assert.equal(store.log.reduce((t, e) => t + e.xpDelta, 0), 0);
 const live = { ...s, revokedAt: undefined };
 const s2 = reconcile(EMPTY_STORE, [live], 'y');
 const s3 = reconcile(s2, [], 'y', '2026-12-21T00:00:00Z');
 assert.ok(s3.log.some(e => e.kind === 'signal_revoked' && e.title.includes('o8')));
});

test('manual award history and rank changes are logged', async () => {
 const { reconcile, grantManual, revokeManual } = await import('../lib/badges.ts');
 let st = reconcile(EMPTY_STORE, [], 'm', '2026-12-20T00:00:00Z');
 st = grantManual(st, { id: 'a1', studentId: 'm', badgeId: 'kind-friend', reason: 'Giúp bạn nhặt đồ', now: '2026-12-20T01:00:00Z', grantedBy: 'Cô Lan' });
 st = revokeManual(st, 'a1', 'Trao nhầm học sinh', '2026-12-20T02:00:00Z');
 st = grantManual(st, { id: 'a2', studentId: 'm', badgeId: 'kind-friend', reason: 'Chia sẻ bút màu', now: '2026-12-20T03:00:00Z' });
 st = reconcile(st, [], 'm', '2026-12-20T03:00:00Z');
 assert.equal(st.log.filter(e => e.kind === 'unlocked').length, 2);
 assert.equal(st.log.filter(e => e.kind === 'relocked').length, 1);
 assert.ok(st.log.some(e => e.detail.includes('Cô Lan')));
 assert.equal(reconcile(st, [], 'm'), st);
 const s1 = reconcile(EMPTY_STORE, [], 'r', '2026-12-20T00:00:00Z');
 const s2 = reconcile(s1, [{ ...sig('o1', 'listening'), studentId: 'r', id: 'q1' }], 'r', '2026-12-20T05:00:00Z');
 assert.ok(s2.log.some(e => e.kind === 'rank_up'));
 const s3 = reconcile(s2, [], 'r', '2026-12-21T00:00:00Z');
 assert.ok(s3.log.some(e => e.kind === 'rank_down'));
});

test('reconcile replays history in time order: disjoint mastery intervals never stack', async () => {
 const { reconcile } = await import('../lib/badges.ts');
 const a = { ...sig('oA', 'listening'), id: 'sig-a', studentId: 'd', emittedAt: '2027-01-01T00:00:00Z', revokedAt: '2027-01-02T00:00:00Z' };
 const b = { ...sig('oB', 'listening'), id: 'sig-b', studentId: 'd', emittedAt: '2027-01-03T00:00:00Z' };
 const store = reconcile(EMPTY_STORE, [a, b], 'd', '2027-01-04T00:00:00Z');
 assert.ok(!store.log.some(e => e.ref.startsWith('collector:')), 'collector never reached 2 at once');
 assert.ok(!store.log.some(e => e.ref.startsWith('explorer:')));
 const ears = store.log.filter(e => e.ref === 'sharp-ears:1').map(e => `${e.kind}@${e.at.slice(0, 10)}`);
 assert.deepEqual(ears, ['unlocked@2027-01-01', 'relocked@2027-01-02', 'unlocked@2027-01-03']);
 assert.equal(store.log.reduce((t, e) => t + e.xpDelta, 0), totalXp([a, b], store, 'd'));
 assert.equal(reconcile(store, [a, b], 'd'), store);
});

test('overlapping mastery intervals still unlock the shared badge', async () => {
 const { reconcile } = await import('../lib/badges.ts');
 const a = { ...sig('oA', 'listening'), id: 'sig-a2', studentId: 'e', emittedAt: '2027-01-01T00:00:00Z', revokedAt: '2027-01-05T00:00:00Z' };
 const b = { ...sig('oB', 'speaking'), id: 'sig-b2', studentId: 'e', emittedAt: '2027-01-03T00:00:00Z' };
 const store = reconcile(EMPTY_STORE, [a, b], 'e', '2027-01-06T00:00:00Z');
 assert.deepEqual(store.log.filter(e => e.ref === 'collector:1').map(e => `${e.kind}@${e.at.slice(0, 10)}`), ['unlocked@2027-01-03', 'relocked@2027-01-05']);
});
