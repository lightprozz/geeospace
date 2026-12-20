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
const MAX_QUERY_LENGTH = 4096;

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
    await db.createRow({ databaseId: A, tableId: 'xp_events', rowId: ID.unique(), data: { studentId: student.$id, delta, kind, awardId, signalId, classId: student.classId, createdBy: actorId, idempotencyKey }, permissions: readFor(student.classId) })
      .catch(e => (e.code === 409 ? null : Promise.reject(e)));
  }

  // Each signal and award change (emitted/revoked, granted/unlocked/revoked/relocked) is followed by one XP event and one audit
  // row, both keyed by the changed row. A request that fails in between leaves them missing; its replay `settle`s them.
  const tierLabel = (badge, tier) => (JSON.parse(badge?.ruleParams || '{}').tiers?.length > 1 ? `${badge.name} cấp ${tier}` : badge?.name);
  const signalFollowUps = (s, title) => ({
    on: { xp: [XP_PER_MASTERY, 'mastery', { signalId: s.$id }, `mastery:${s.$id}`], log: ['outcome.mastered', `Làm chủ ${title}`, `+${XP_PER_MASTERY} XP`, 'outcome_signals', s.$id, rowId(`log-mastered-${s.$id}`)] },
    off: { xp: [-XP_PER_MASTERY, 'mastery_revoke', { signalId: s.$id }, `mastery-revoke:${s.$id}`], log: ['outcome.revoked', `Thu hồi tín hiệu ${title}`, `−${XP_PER_MASTERY} XP · bản điều chỉnh làm mất điều kiện`, 'outcome_signals', s.$id, rowId(`log-revoked-${s.$id}`)] },
  });
  // An award's follow-ups are attributed to whoever granted/revoked it (awardedBy/revokedBy), not to the request that repairs them.
  const awardFollowUps = (a, badge) => a.source === 'manual' ? {
    on: { by: a.awardedBy, xp: [a.xp, 'badge', { awardId: a.$id }, `award:${a.$id}`], log: ['badge.grant', `Trao huy hiệu ${badge?.name ?? a.badgeCode}`, `+${a.xp} XP · ${a.reason}`, 'awards', a.$id, a.$id] },
    off: { by: a.revokedBy, xp: [-a.xp, 'badge_revoke', { awardId: a.$id }, `revoke:${a.$id}`], log: ['badge.revoke', 'Thu hồi huy hiệu', `−${a.xp} XP · ${a.revokeReason}`, 'awards', a.$id, rowId(`revoke-${a.$id}`)] },
  } : {
    on: { by: a.awardedBy, xp: [a.xp, 'badge', { awardId: a.$id, signalId: a.signalId ?? null }, `award:${a.$id}`], log: ['badge.unlock', `Mở khóa ${tierLabel(badge, a.tier ?? 1) ?? a.badgeCode}`, `+${a.xp} XP`, 'awards', a.$id, rowId(`log-unlock-${a.$id}`)] },
    off: { by: a.revokedBy, xp: [-a.xp, 'badge_revoke', { awardId: a.$id, signalId: a.signalId ?? null }, `revoke:${a.$id}`], log: ['badge.relock', `Khóa lại ${badge?.name ?? a.badgeCode}`, `−${a.xp} XP · tín hiệu outcome đã bị thu hồi`, 'awards', a.$id, rowId(`log-relock-${a.$id}`)] },
  };
  async function apply(student, requestActorId, { by, xp: [delta, kind, refs, key], log: [action, title, detail, refTable, refId, id] }, { skipXp = false, skipLog = false } = {}) {
    const actorId = by ?? requestActorId;
    if (!skipXp) await xpEvent(student, delta, kind, refs, key, actorId);
    if (!skipLog) await log(action, actorId, student.classId, student.$id, title, detail, refTable, refId, id);
  }
  // Appwrite rejects a query string over 4096 characters (100 UUID-based keys exceed it), so batches are bounded by serialized size.
  const listIn = async (databaseId, tableId, attribute, values) => {
    const batches = [];
    for (const v of values) {
      const last = batches.at(-1);
      if (last && last.length < 100 && Query.equal(attribute, [...last, v]).length <= MAX_QUERY_LENGTH) last.push(v);
      else batches.push([v]);
    }
    return (await Promise.all(batches.map(b => list(databaseId, tableId, [Query.equal(attribute, b)])))).flat();
  };
  async function settle(student, actorId, changes) {
    const due = changes.flatMap(({ row, f }) => (row.revokedAt ? [f.on, f.off] : [f.on]));
    if (!due.length) return;
    const [xps, logs] = await Promise.all([listIn(A, 'xp_events', 'idempotencyKey', due.map(d => d.xp[3])), listIn(A, 'audit_log', '$id', due.map(d => d.log[5]))]);
    const haveXp = new Set(xps.map(x => x.idempotencyKey)), haveLog = new Set(logs.map(x => x.$id));
    for (const d of due) await apply(student, actorId, d, { skipXp: haveXp.has(d.xp[3]), skipLog: haveLog.has(d.log[5]) });
  }
  async function listAll(databaseId, tableId, queries) {
    const out = [];
    for (;;) {
      const page = await list(databaseId, tableId, [...queries, ...(out.length ? [Query.cursorAfter(out.at(-1).$id)] : [])]);
      out.push(...page);
      if (page.length < 500) return out;
    }
  }
  // The student's whole award history, paged: a failed request's award or relock is repaired however many rows came after it.
  async function settleAwards(student, actorId) {
    const [badges, awards] = await Promise.all([list(A, 'badges'), listAll(A, 'awards', [Query.equal('studentId', student.$id)])]);
    await settle(student, actorId, awards.map(row => ({ row, f: awardFollowUps(row, badges.find(b => b.code === row.badgeCode)) })));
  }

  // One outcome_mastered signal per uninterrupted mastery interval (as lib/signals.ts): revoked when mastery breaks, a new one when it returns.
  // Like syncAchievements, every pass re-reads its inputs after writing: a concurrent correction or assessment that landed between
  // this pass's record read and its signal write forces another pass, and concurrent intervals collapse to the oldest.
  async function refreshDerived(student, outcome, instrument, rules, actorId) {
    const byOutcome = [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code), Query.equal('type', 'outcome_mastered')];
    const records = () => list(L, 'assessment_records', [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code), Query.orderAsc('$createdAt')]);
    const liveOf = async () => (await list(L, 'outcome_signals', [...byOutcome, Query.isNull('revokedAt')])).sort((x, y) => x.$createdAt.localeCompare(y.$createdAt) || x.$id.localeCompare(y.$id));
    const key = (mine, live) => inputsKey([...mine.map(r => `${r.$id}:${r.status}`), ...live.map(s => s.$id)]);
    const perms = readFor(student.classId);
    for (let pass = 1; ; pass++) {
      const mine = await records();
      const live = await liveOf();
      const cs = conditionState(student, mine, rules);
      await db.upsertRow({
        databaseId: L, tableId: 'condition_states', rowId: rowId(`${student.$id}__${outcome.code}`),
        data: { studentId: student.$id, outcomeCode: outcome.code, instrumentCode: instrument.code, state: cs.state, passingSessions: cs.passingSessions, latestScore: cs.latestScore, conditionsJson: JSON.stringify(cs), evaluatedAt: now() },
        permissions: perms,
      });
      let keep = null;
      if (cs.state === 'achieved') {
        const evidenceIds = effective(mine).filter(r => isPassing(r, rules)).map(r => r.$id).slice(-20);
        if (live[0]) keep = await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: live[0].$id, data: { evidenceIds } });
        else {
          const signalId = (await one(db, [L, 'outcome_signals'], byOutcome)) ? ID.unique() : rowId(`signal-${student.$id}-${outcome.code}`);
          keep = await db.createRow({ databaseId: L, tableId: 'outcome_signals', rowId: signalId, permissions: perms, data: {
            studentId: student.$id, type: 'outcome_mastered', outcomeCode: outcome.code, skill: badgeSkill(outcome.skill, instrument.code), instrumentCode: instrument.code,
            instrumentVersion: instrument.version, conditionPolicyVersion: 1, evidenceIds, emittedAt: now(), idempotencyKey: `mastered:${signalId}`,
          } });
          await apply(student, actorId, signalFollowUps(keep, outcome.title).on);
        }
      }
      for (const s of live.filter(s => s.$id !== keep?.$id)) {
        await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: s.$id, data: { revokedAt: now() } });
        await apply(student, actorId, signalFollowUps(s, outcome.title).off);
      }
      const again = await records();
      if (key(again, await liveOf()) === key(mine, keep ? [keep] : [])) return cs;
      if (pass === MAX_SYNC_PASSES) throw new RuleError('achievements_busy', 'Thành tích của học sinh đang được cập nhật đồng thời, vui lòng gửi lại.', 409);
    }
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
      const created = await db.createRow({ databaseId: A, tableId: 'awards', rowId: id, permissions: perms, data: {
        studentId: student.$id, badgeCode: w.badge.code, classId: student.classId, xp: w.badge.xpReward, tier: w.tier, reason: 'Mở khóa tự động từ tín hiệu outcome',
        source: 'rule', signalId: w.signalId, awardedBy: actorId, idempotencyKey: id,
      } }).catch(e => (e.code === 409 ? null : Promise.reject(e)));
      if (!created) continue;
      live.add(id);
      await apply(student, actorId, awardFollowUps(created, w.badge).on);
    }
    for (const a of ruleAwards) {
      const tierKey = `${a.badgeCode}:${a.tier ?? 1}`;
      const duplicate = kept.get(tierKey) !== a;
      if (!duplicate && want.some(w => `${w.badge.code}:${w.tier}` === tierKey)) continue;
      await db.updateRow({ databaseId: A, tableId: 'awards', rowId: a.$id, data: { revokedAt: now(), revokedBy: actorId, revokeReason: duplicate ? 'Bản trùng của cùng một cấp huy hiệu' : 'Tín hiệu outcome đã bị thu hồi' } });
      live.delete(a.$id);
      await apply(student, actorId, awardFollowUps(a, badges.find(b => b.code === a.badgeCode)).off);
    }
    const summary = { classId: student.classId, totalXp: p.totalXp, level: p.level, rankKey: p.rankKey, badgeCount: p.statuses.filter(s => s.tier > 0).length, masteredCount: p.masteredCount, updatedAt: now() };
    // Logged before the summary moves, keyed by the summary it moves from: a retry after a failed summary write reuses the row.
    if (prev && prev.level !== p.level) {
      const up = p.level > prev.level;
      await log(up ? 'rank.up' : 'rank.down', actorId, student.classId, student.$id, `${up ? 'Lên' : 'Xuống'} cấp ${p.level} · ${p.rankNameVi ?? ''}`.trim(), `Cấp ${prev.level} → ${p.level}`, 'student_summaries', student.$id, rowId(`rank-${student.$id}-${prev.updatedAt}-${p.level}`));
    }
    await db.upsertRow({ databaseId: A, tableId: 'student_summaries', rowId: student.$id, data: summary, permissions: perms });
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
      const replay = !row;
      const record = replay ? existing.find(r => r.$id === input.id)
        : await db.createRow({ databaseId: L, tableId: 'assessment_records', rowId: input.id, data: { ...row, assessedBy: userId, assessedAt: now() }, permissions: readFor(student.classId) });
      // Every step after the insert is idempotent, so a replay re-runs them all to finish whatever the first request left undone.
      if (record.supersedesId) await db.updateRow({ databaseId: L, tableId: 'assessment_records', rowId: record.supersedesId, data: { status: 'superseded' } });
      await log('assessment.create', record.assessedBy ?? userId, student.classId, student.$id, 'Ghi nhận đánh giá', `${outcome.title} · ${record.score}% · ${record.session}`, 'assessment_records', record.$id, record.$id);
      const condition = await refreshDerived(student, outcome, instrument, rules, userId);
      if (replay) {
        const signals = await listAll(L, 'outcome_signals', [Query.equal('studentId', student.$id), Query.equal('outcomeCode', outcome.code)]);
        await settle(student, userId, signals.map(row => ({ row, f: signalFollowUps(row, outcome.title) })));
      }
      const summary = await syncAchievements(student, userId);
      if (replay) await settleAwards(student, userId);
      return { record, condition, summary, replay };
    },

    async grantBadge(userId, { id, studentId, badgeId, reason }) {
      if (!VALID_ID.test(String(id ?? ''))) throw new RuleError('id_invalid', 'Mã bản ghi không hợp lệ.', 400);
      const student = await getRow(A, 'students', studentId);
      if (!student) throw new RuleError('student_not_found', 'Không tìm thấy học sinh.', 404);
      await authorize(userId, student.classId);
      // Same request id, or the badge is already held (maybe from a request that failed after its insert): finish, don't grant.
      const held = async award => {
        const summary = await syncAchievements(student, userId);
        await settleAwards(student, userId);
        return { award, summary, replay: true };
      };
      const existing = await getRow(A, 'awards', id);
      if (existing && (existing.studentId !== student.$id || existing.badgeCode !== badgeId)) {
        throw new RuleError('id_conflict', 'Mã yêu cầu đã thuộc một lượt trao khác.', 409);
      }
      if (existing) return held(existing);
      const badge = await one(db, [A, 'badges'], [Query.equal('code', badgeId), Query.equal('status', 'published')]);
      if (!badge) throw new RuleError('badge_not_eligible', 'Chưa đủ điều kiện nhận huy hiệu này.');
      if (badge.rule !== 'manual') throw new RuleError('badge_automatic', 'Huy hiệu này mở khóa tự động từ kết quả outcome, không trao tay.');
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Vui lòng ghi lý do ít nhất 8 ký tự.');
      const active = await one(db, [A, 'awards'], [Query.equal('studentId', studentId), Query.equal('badgeCode', badgeId), Query.isNull('revokedAt')]);
      if (active) return held(active);
      const award = await db.createRow({ databaseId: A, tableId: 'awards', rowId: id, data: { studentId, badgeCode: badgeId, classId: student.classId, xp: badge.xpReward, tier: 1, reason: reason.trim(), source: 'manual', signalId: null, awardedBy: userId, idempotencyKey: id }, permissions: readFor(student.classId) });
      await apply(student, userId, awardFollowUps(award, badge).on);
      const summary = await syncAchievements(student, userId);
      return { award, summary, replay: false };
    },

    async revokeBadge(userId, { id, reason }) {
      const award = await getRow(A, 'awards', id);
      if (!award) throw new RuleError('award_not_found', 'Không tìm thấy huy hiệu.', 404);
      await authorize(userId, award.classId);
      if (award.revokedAt) {
        const student = await getRow(A, 'students', award.studentId);
        const summary = await syncAchievements(student, userId);
        await settleAwards(student, userId);
        return { award, summary, replay: true };
      }
      if (award.source === 'rule') throw new RuleError('badge_automatic', 'Huy hiệu tự động chỉ khóa lại khi tín hiệu outcome bị thu hồi.');
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Lý do thu hồi cần ít nhất 8 ký tự.');
      const updated = await db.updateRow({ databaseId: A, tableId: 'awards', rowId: id, data: { revokedAt: now(), revokedBy: userId, revokeReason: reason.trim() } });
      const student = await getRow(A, 'students', award.studentId);
      await apply(student, userId, awardFollowUps(updated, null).off);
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
