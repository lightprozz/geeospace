import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeCatalog, LEVEL_XP, ranks, EMPTY_STORE, grantManual, badgeStatuses as uiStatuses, totalXp as uiTotalXp, levelFor as uiLevelFor } from '../../lib/badges.ts';
import { badgeRows, levelRows } from '../seed/ui-catalog.mjs';
import { progress } from '../core/rules.mjs';

const badges = badgeRows(badgeCatalog);
const levels = levelRows(LEVEL_XP, ranks);
const SKILLS = ['listening', 'speaking', 'reading', 'writing', 'phonics'];

test('seed rows carry the UI catalog: 12 badges, 10 levels, 5 ranks', () => {
  assert.equal(badges.length, 12);
  assert.deepEqual(badges.map(b => b.code), badgeCatalog.map(b => b.id));
  assert.deepEqual(badges.find(b => b.code === 'collector'), { ...badges.find(b => b.code === 'collector'), rule: 'mastered_count', ruleParams: '{"tiers":[2,4,6]}', xpReward: 40 });
  assert.equal(badges.find(b => b.code === 'all-rounder').hidden, true);
  assert.deepEqual(JSON.parse(badges.find(b => b.code === 'all-rounder').ruleParams), { count: 4, excludeSkills: ['phonics'] });
  assert.deepEqual(levels.map(l => l.xpRequired), [0, 60, 140, 240, 360, 500, 660, 840, 1040, 1260]);
  assert.deepEqual([...new Set(levels.map(l => `${l.rankKey}:${l.rankNameVi}`))], ['seed:Hạt mầm', 'sprout:Chồi non', 'leaf:Lá xanh', 'tree:Cây vững', 'grove:Đại thụ']);
  assert.deepEqual(levels.filter(l => l.rankKey === 'tree').map(l => l.level), [7, 8]);
});

// Deterministic PRNG so failures are reproducible.
const rng = seed => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

test('backend progress matches the UI for random signal histories and manual awards', () => {
  const rand = rng(7);
  for (let run = 0; run < 300; run++) {
    const uiSignals = [], rows = [];
    const n = Math.floor(rand() * 10);
    for (let i = 0; i < n; i++) {
      const outcome = `o${Math.floor(rand() * 7)}`, skill = SKILLS[Math.floor(rand() * 5)], revoked = rand() < 0.2, noEvidence = rand() < 0.1;
      const emittedAt = new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), evidenceIds = noEvidence ? [] : [`r${i}`];
      uiSignals.push({ id: `s${i}`, studentId: 'stu', outcomeId: outcome, outcomeTitle: outcome, skill, type: 'outcome_mastered', instrumentVersion: '1', conditionPolicyVersion: '1', evidenceIds, emittedAt, ...(revoked ? { revokedAt: emittedAt } : {}) });
      rows.push({ $id: `s${i}`, studentId: 'stu', outcomeCode: outcome, skill, type: 'outcome_mastered', evidenceIds, emittedAt, revokedAt: revoked ? emittedAt : null });
    }
    let store = EMPTY_STORE;
    const manual = ['kind-friend', 'bright-idea', 'helping-hand'].filter(() => rand() < 0.4);
    for (const badgeId of manual) store = grantManual(store, { id: `m-${badgeId}`, studentId: 'stu', badgeId, reason: 'Ghi nhận trên lớp' });

    const p = progress({ badges, signals: rows, manualAwards: manual.map(badgeCode => ({ badgeCode })), levels });
    const xp = uiTotalXp(uiSignals, store, 'stu');
    const ui = uiLevelFor(xp);
    assert.equal(p.totalXp, xp, `run ${run}`);
    assert.equal(p.level, ui.level, `run ${run}`);
    assert.equal(p.rankKey, ui.rank.key, `run ${run}`);
    assert.deepEqual(p.statuses.map(s => [s.badge.code, s.tier]), uiStatuses(uiSignals, store, 'stu').map(s => [s.badge.id, s.tier]), `run ${run}`);
  }
});
