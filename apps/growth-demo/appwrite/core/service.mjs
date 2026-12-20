// Trusted write path. Runs with a server API key inside the Appwrite Function (or the gateway) and is the only writer of ledgers.
import { Client, TablesDB, Teams, Query, Permission, Role, ID } from 'node-appwrite';
import { validateAssessment, conditionState, isPassing, effective, badgeSkill, progress, XP_PER_MASTERY, RuleError, MIN_REASON, rowId, VALID_ID } from './rules.mjs';
import { TEAMS } from '../schema.mjs';

export function serverClient({ endpoint, projectId, key }) {
  return new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
}

const L = 'learning', A = 'achievements';
const rowsOf = r => r.rows;
const one = async (db, tableId, queries) => (await db.listRows({ databaseId: tableId[0], tableId: tableId[1], queries: [...queries, Query.limit(1)] })).rows[0] ?? null;
const readFor = classId => [Permission.read(Role.team(`class-${classId}-teachers`)), Permission.read(Role.team(TEAMS.admins))];
const now = () => new Date().toISOString();
const MAX_SYNC_PASSES = 3;

export function createService(client, { db = new TablesDB(client), teams = new Teams(client) } = {}) {
  const list = (databaseId, tableId, queries = []) => db.listRows({ databaseId, tableId, queries: [...queries, Query.limit(500)] }).then(rowsOf);
  const getRow = (databaseId, tableId, rowId) => !rowId ? Promise.resolve(null) : db.getRow({ databaseId, tableId, rowId }).catch(e => (e.code === 404 ? null : Promise.reject(e)));

  async function authorize(userId, classId) {
    if (!userId) throw new RuleError('unauthenticated', 'Cần đăng nhập.', 401);
    for (const teamId of [`class-${classId}-teachers`, TEAMS.admins]) {
      const m = await teams.listMemberships({ teamId, queries: [Query.equal('userId', userId)] }).catch(() => ({ memberships: [] }));
      if (m.memberships.some(x => x.confirm)) return;
    }
    throw new RuleError('forbidden', 'Tài khoản không phụ trách lớp này.', 403);
  }

  async function log(action, actorId, classId, studentId, title, detail, refTable, refId, id = ID.unique()) {
    await db.upsertRow({ databaseId: A, tableId: 'audit_log', rowId: id, data: { actorId, action, classId, studentId, title, detail, refTable, refId }, permissions: readFor(classId) });
  }

  async function xpEvent(student, delta, kind, { awardId = null, signalId = null }, idempotencyKey, actorId) {
    await db.createRow({ databaseId: A, tableId: 'xp_events', rowId: ID.unique(), data: { studentId: student.$id, delta, kind, awardId, signalId, classId: student.classId, createdBy: actorId, idempotencyKey }, permissions: readFor(student.classId) });
  }

  // One outcome_mastered signal per uninterrupted mastery interval (as lib/signals.ts): revoked when mastery breaks, a new one when it returns.
  async function refreshDerived(student, outcome, instrument, rules, actorId) {
    const mine = await list(L, 'assessment_records', [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code), Query.orderAsc('$createdAt')]);
    const cs = conditionState(student, mine, rules);
    const perms = readFor(student.classId);
    await db.upsertRow({
      databaseId: L, tableId: 'condition_states', rowId: rowId(`${student.$id}__${outcome.code}`),
      data: { studentId: student.$id, outcomeCode: outcome.code, instrumentCode: instrument.code, state: cs.state, passingSessions: cs.passingSessions, latestScore: cs.latestScore, conditionsJson: JSON.stringify(cs), evaluatedAt: now() },
      permissions: perms,
    });
    const byOutcome = [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code), Query.equal('type', 'outcome_mastered')];
    const live = await one(db, [L, 'outcome_signals'], [...byOutcome, Query.isNull('revokedAt')]);
    if (cs.state === 'achieved') {
      const evidenceIds = effective(mine).filter(r => isPassing(r, rules)).map(r => r.$id).slice(-20);
      if (live) await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: live.$id, data: { evidenceIds } });
      else {
        const signalId = (await one(db, [L, 'outcome_signals'], byOutcome)) ? ID.unique() : rowId(`signal-${student.$id}-${outcome.code}`);
        await db.createRow({ databaseId: L, tableId: 'outcome_signals', rowId: signalId, permissions: perms, data: {
          studentId: student.$id, type: 'outcome_mastered', outcomeCode: outcome.code, skill: badgeSkill(outcome.skill, instrument.code), instrumentCode: instrument.code,
          instrumentVersion: instrument.version, conditionPolicyVersion: 1, evidenceIds, emittedAt: now(), idempotencyKey: `mastered:${signalId}`,
        } });
        await xpEvent(student, XP_PER_MASTERY, 'mastery', { signalId }, `mastery:${signalId}`, actorId);
        await log('outcome.mastered', actorId, student.classId, student.$id, `Làm chủ ${outcome.title}`, `+${XP_PER_MASTERY} XP`, 'outcome_signals', signalId);
      }
    } else if (live) {
      await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: live.$id, data: { revokedAt: now() } });
      await xpEvent(student, -XP_PER_MASTERY, 'mastery_revoke', { signalId: live.$id }, `mastery-revoke:${live.$id}`, actorId);
      await log('outcome.revoked', actorId, student.classId, student.$id, `Thu hồi tín hiệu ${outcome.title}`, `−${XP_PER_MASTERY} XP · bản điều chỉnh làm mất điều kiện`, 'outcome_signals', live.$id);
    }
    return cs;
  }

  // Rule badges are awarded and relocked by the server from live signals; manual awards only change through grant/revoke.
  const liveSignals = student => list(L, 'outcome_signals', [Query.equal('studentId', student.$id), Query.isNull('revokedAt')]);
  const liveAwards = student => list(A, 'awards', [Query.equal('studentId', student.$id), Query.isNull('revokedAt')]);
  // Awards are read before signals: an award is only created after its signal, so every award in the snapshot has its signal
  // in the (later) signal snapshot unless that signal was really revoked; a sync never relocks an award it has no signal view of.
  const liveInputs = async student => {
    const awards = await liveAwards(student);
    return { awards, signals: await liveSignals(student) };
  };
  // Every live signal and award, rule awards included, so any write other than this sync's own forces another pass.
  const inputsKey = ids => [...ids].sort().join(',');

  // A concurrent write can land after this sync read its inputs and before it wrote; re-reading after the writes catches it,
  // and another pass then overwrites the stale awards/summary. Every pass is verified: a summary is only returned once its
  // inputs held still; past the budget the caller gets a retryable error (a replay of the same request re-runs the sync).
  async function syncAchievements(student, actorId) {
    for (let pass = 1; pass <= MAX_SYNC_PASSES; pass++) {
      const { summary, seen } = await syncOnce(student, actorId);
      const { signals, awards } = await liveInputs(student);
      if (inputsKey([...signals, ...awards].map(x => x.$id)) === seen) return summary;
    }
    throw new RuleError('achievements_busy', 'Thành tích của học sinh đang được cập nhật đồng thời, vui lòng gửi lại.', 409);
  }

  async function syncOnce(student, actorId) {
    const [badges, levels, { signals, awards }, prev] = await Promise.all([
      list(A, 'badges', [Query.equal('status', 'published')]), list(A, 'levels'),
      liveInputs(student),
      getRow(A, 'student_summaries', student.$id),
    ]);
    const live = new Set([...signals, ...awards].map(x => x.$id));
    const p = progress({ badges, signals, manualAwards: awards.filter(a => a.source === 'manual'), levels });
    const perms = readFor(student.classId);
    const want = p.statuses.filter(s => s.badge.rule !== 'manual').flatMap(s => s.tierSignals.map((sig, i) => ({ badge: s.badge, maxTier: s.maxTier, tier: i + 1, signalId: sig?.$id ?? null })));
    // Oldest active rule award per badge tier is kept; later duplicates (from syncs racing on different snapshots) are relocked below.
    const byAge = (a, b) => String(a.$createdAt ?? '').localeCompare(String(b.$createdAt ?? '')) || a.$id.localeCompare(b.$id);
    const ruleAwards = awards.filter(a => a.source === 'rule').sort(byAge);
    const kept = new Map();
    for (const a of ruleAwards) if (!kept.has(`${a.badgeCode}:${a.tier ?? 1}`)) kept.set(`${a.badgeCode}:${a.tier ?? 1}`, a);
    for (const w of want) {
      if (kept.has(`${w.badge.code}:${w.tier}`)) continue;
      // Keyed by the signal that unlocks the tier: a new unlock always comes from a signal that never unlocked this tier before,
      // so the id needs no award history, and a concurrent sync computing the same unlock hits 409 and leaves it to the winner.
      const id = rowId(`rule-${student.$id}-${w.badge.code}-${w.tier}-${w.signalId}`);
      const label = w.maxTier > 1 ? `${w.badge.name} cấp ${w.tier}` : w.badge.name;
      const created = await db.createRow({ databaseId: A, tableId: 'awards', rowId: id, permissions: perms, data: {
        studentId: student.$id, badgeCode: w.badge.code, classId: student.classId, xp: w.badge.xpReward, tier: w.tier, reason: 'Mở khóa tự động từ tín hiệu outcome',
        source: 'rule', signalId: w.signalId, awardedBy: actorId, idempotencyKey: id,
      } }).catch(e => (e.code === 409 ? null : Promise.reject(e)));
      if (!created) continue;
      live.add(id);
      await xpEvent(student, w.badge.xpReward, 'badge', { awardId: id, signalId: w.signalId }, `award:${id}`, actorId);
      await log('badge.unlock', actorId, student.classId, student.$id, `Mở khóa ${label}`, `+${w.badge.xpReward} XP`, 'awards', id);
    }
    for (const a of ruleAwards) {
      const tierKey = `${a.badgeCode}:${a.tier ?? 1}`;
      const duplicate = kept.get(tierKey) !== a;
      if (!duplicate && want.some(w => `${w.badge.code}:${w.tier}` === tierKey)) continue;
      await db.updateRow({ databaseId: A, tableId: 'awards', rowId: a.$id, data: { revokedAt: now(), revokedBy: actorId, revokeReason: duplicate ? 'Bản trùng của cùng một cấp huy hiệu' : 'Tín hiệu outcome đã bị thu hồi' } });
      live.delete(a.$id);
      const relocked = await xpEvent(student, -a.xp, 'badge_revoke', { awardId: a.$id, signalId: a.signalId ?? null }, `revoke:${a.$id}`, actorId).then(() => true, e => (e.code === 409 ? false : Promise.reject(e)));
      if (!relocked) continue;
      await log('badge.relock', actorId, student.classId, student.$id, `Khóa lại ${badges.find(b => b.code === a.badgeCode)?.name ?? a.badgeCode}`, `−${a.xp} XP · tín hiệu outcome đã bị thu hồi`, 'awards', a.$id);
    }
    const summary = { classId: student.classId, totalXp: p.totalXp, level: p.level, rankKey: p.rankKey, badgeCount: p.statuses.filter(s => s.tier > 0).length, masteredCount: p.masteredCount, updatedAt: now() };
    await db.upsertRow({ databaseId: A, tableId: 'student_summaries', rowId: student.$id, data: summary, permissions: perms });
    if (prev && prev.level !== p.level) {
      const up = p.level > prev.level;
      await log(up ? 'rank.up' : 'rank.down', actorId, student.classId, student.$id, `${up ? 'Lên' : 'Xuống'} cấp ${p.level} · ${p.rankNameVi ?? ''}`.trim(), `Cấp ${prev.level} → ${p.level}`, 'student_summaries', student.$id);
    }
    return { summary, seen: inputsKey(live) };
  }

  return {
    async createAssessment(userId, input) {
      const student = await getRow(A, 'students', input.studentId);
      if (student) await authorize(userId, student.classId);
      const outcome = await one(db, [L, 'outcomes'], [Query.equal('code', String(input.outcomeId ?? ''))]);
      const instrument = outcome && (await one(db, [L, 'assessment_instruments'], [Query.contains('outcomeCodes', [outcome.code]), Query.equal('status', 'active'), Query.orderDesc('version')]));
      const [criteria, rules] = instrument ? await Promise.all([list(L, 'instrument_criteria', [Query.equal('instrumentCode', instrument.code)]), list(L, 'condition_rules', [Query.equal('instrumentCode', instrument.code)])]) : [[], []];
      const existing = student && outcome ? await list(L, 'assessment_records', [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code), Query.orderAsc('$createdAt')]) : [];
      const row = validateAssessment(input, { student, outcome, instrument, criteria, rules, existing });
      if (!row) return { record: existing.find(r => r.$id === input.id), summary: await syncAchievements(student, userId), replay: true };
      const record = await db.createRow({ databaseId: L, tableId: 'assessment_records', rowId: input.id, data: { ...row, assessedBy: userId, assessedAt: now() }, permissions: readFor(student.classId) });
      if (row.supersedesId) await db.updateRow({ databaseId: L, tableId: 'assessment_records', rowId: row.supersedesId, data: { status: 'superseded' } });
      await log('assessment.create', userId, student.classId, student.$id, 'Ghi nhận đánh giá', `${outcome.title} · ${row.score}% · ${row.session}`, 'assessment_records', record.$id, record.$id);
      const condition = await refreshDerived(student, outcome, instrument, rules, userId);
      const summary = await syncAchievements(student, userId);
      return { record, condition, summary, replay: false };
    },

    async grantBadge(userId, { id, studentId, badgeId, reason }) {
      if (!VALID_ID.test(String(id ?? ''))) throw new RuleError('id_invalid', 'Mã bản ghi không hợp lệ.', 400);
      const student = await getRow(A, 'students', studentId);
      if (!student) throw new RuleError('student_not_found', 'Không tìm thấy học sinh.', 404);
      await authorize(userId, student.classId);
      const existing = await getRow(A, 'awards', id);
      if (existing) return { award: existing, summary: await syncAchievements(student, userId), replay: true };
      const badge = await one(db, [A, 'badges'], [Query.equal('code', badgeId), Query.equal('status', 'published')]);
      if (!badge) throw new RuleError('badge_not_eligible', 'Chưa đủ điều kiện nhận huy hiệu này.');
      if (badge.rule !== 'manual') throw new RuleError('badge_automatic', 'Huy hiệu này mở khóa tự động từ kết quả outcome, không trao tay.');
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Vui lòng ghi lý do ít nhất 8 ký tự.');
      const active = await one(db, [A, 'awards'], [Query.equal('studentId', studentId), Query.equal('badgeCode', badgeId), Query.isNull('revokedAt')]);
      if (active) return { award: active, summary: await syncAchievements(student, userId), replay: true };
      const award = await db.createRow({ databaseId: A, tableId: 'awards', rowId: id, data: { studentId, badgeCode: badgeId, classId: student.classId, xp: badge.xpReward, tier: 1, reason: reason.trim(), source: 'manual', signalId: null, awardedBy: userId, idempotencyKey: id }, permissions: readFor(student.classId) });
      await xpEvent(student, badge.xpReward, 'badge', { awardId: id }, `award:${id}`, userId);
      await log('badge.grant', userId, student.classId, studentId, `Trao huy hiệu ${badge.name}`, `+${badge.xpReward} XP · ${reason.trim()}`, 'awards', id, id);
      const summary = await syncAchievements(student, userId);
      return { award, summary, replay: false };
    },

    async revokeBadge(userId, { id, reason }) {
      const award = await getRow(A, 'awards', id);
      if (!award) throw new RuleError('award_not_found', 'Không tìm thấy huy hiệu.', 404);
      await authorize(userId, award.classId);
      if (award.revokedAt) return { award, summary: await syncAchievements(await getRow(A, 'students', award.studentId), userId), replay: true };
      if (award.source === 'rule') throw new RuleError('badge_automatic', 'Huy hiệu tự động chỉ khóa lại khi tín hiệu outcome bị thu hồi.');
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Lý do thu hồi cần ít nhất 8 ký tự.');
      const updated = await db.updateRow({ databaseId: A, tableId: 'awards', rowId: id, data: { revokedAt: now(), revokedBy: userId, revokeReason: reason.trim() } });
      const student = await getRow(A, 'students', award.studentId);
      await xpEvent(student, -award.xp, 'badge_revoke', { awardId: id }, `revoke:${id}`, userId);
      await log('badge.revoke', userId, award.classId, award.studentId, 'Thu hồi huy hiệu', `−${award.xp} XP · ${reason.trim()}`, 'awards', id, rowId(`revoke-${id}`));
      const summary = await syncAchievements(student, userId);
      return { award: updated, summary, replay: false };
    },
  };
}

export async function dispatch(service, userId, body) {
  try {
    const { action, payload } = typeof body === 'string' ? JSON.parse(body || '{}') : body ?? {};
    const fn = { createAssessment: service.createAssessment, grantBadge: service.grantBadge, revokeBadge: service.revokeBadge }[action];
    if (!fn) throw new RuleError('unknown_action', `Unknown action: ${action}`, 400);
    return { status: 200, body: { ok: true, ...(await fn(userId, payload ?? {})) } };
  } catch (e) {
    const status = e instanceof RuleError ? e.status : e.code === 409 ? 409 : 500;
    return { status, body: { ok: false, code: e.code ?? 'error', message: e instanceof RuleError || status === 409 ? e.message : 'Lỗi máy chủ khi ghi dữ liệu.' } };
  }
}
