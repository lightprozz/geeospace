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
