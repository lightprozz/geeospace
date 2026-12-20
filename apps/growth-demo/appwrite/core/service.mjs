// Trusted write path. Runs with a server API key inside the Appwrite Function (or the gateway) and is the only writer of ledgers.
import { Client, TablesDB, Teams, Query, Permission, Role, ID } from 'node-appwrite';
import { validateAssessment, conditionState, badgeEligible, levelFor, effective, RuleError, MIN_REASON, rowId, VALID_ID } from './rules.mjs';
import { TEAMS } from '../schema.mjs';

export function serverClient({ endpoint, projectId, key }) {
  return new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
}

const L = 'learning', A = 'achievements';
const rowsOf = r => r.rows;
const one = async (db, tableId, queries) => (await db.listRows({ databaseId: tableId[0], tableId: tableId[1], queries: [...queries, Query.limit(1)] })).rows[0] ?? null;
const readFor = classId => [Permission.read(Role.team(`class-${classId}-teachers`)), Permission.read(Role.team(TEAMS.admins))];
const now = () => new Date().toISOString();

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

  async function outcomeContext(studentId) {
    const records = await list(L, 'assessment_records', [Query.equal('studentId', studentId), Query.orderAsc('$createdAt')]);
    const outcomes = await list(L, 'outcomes', [Query.equal('kind', 'assessable')]);
    return { records, outcomes };
  }

  async function refreshDerived(student, outcomeCode, instrumentCode, rules, actorId) {
    const { records, outcomes } = await outcomeContext(student.$id);
    const mine = records.filter(r => r.outcomeCode === outcomeCode);
    const cs = conditionState(student, mine, rules);
    await db.upsertRow({
      databaseId: L, tableId: 'condition_states', rowId: rowId(`${student.$id}__${outcomeCode}`),
      data: { studentId: student.$id, outcomeCode, instrumentCode, state: cs.state, passingSessions: cs.passingSessions, latestScore: cs.latestScore, conditionsJson: JSON.stringify(cs), evaluatedAt: now() },
      permissions: readFor(student.classId),
    });
    const eff = effective(records);
    const securedKey = `secured:${student.$id}:${outcomeCode}`;
    const signals = [];
    if (eff.length) signals.push({ type: 'first_valid_assessment', key: `first:${student.$id}`, evidenceIds: [eff[0].$id] });
    if (cs.state === 'achieved') signals.push({ type: 'outcome_secured', key: securedKey, outcomeCode, evidenceIds: effective(mine).map(r => r.$id).slice(-5) });
    if (cs.state !== 'achieved') {
      const live = await one(db, [L, 'outcome_signals'], [Query.equal('idempotencyKey', securedKey), Query.isNull('revokedAt')]);
      if (live) await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: live.$id, data: { revokedAt: now() } });
    }
    for (const s of signals) {
      const exists = await one(db, [L, 'outcome_signals'], [Query.equal('idempotencyKey', s.key)]);
      if (exists?.revokedAt) await db.updateRow({ databaseId: L, tableId: 'outcome_signals', rowId: exists.$id, data: { revokedAt: null, evidenceIds: s.evidenceIds, emittedAt: now() } });
      if (exists) continue;
      const skill = outcomes.find(o => o.code === s.outcomeCode)?.skill ?? null;
      await db.createRow({ databaseId: L, tableId: 'outcome_signals', rowId: ID.unique(), data: { studentId: student.$id, type: s.type, outcomeCode: s.outcomeCode ?? null, skill, instrumentCode, evidenceIds: s.evidenceIds, emittedAt: now(), idempotencyKey: s.key }, permissions: readFor(student.classId) });
    }
    return cs;
  }

  async function recomputeSummary(student) {
    const [awards, levels] = await Promise.all([list(A, 'awards', [Query.equal('studentId', student.$id), Query.isNull('revokedAt')]), list(A, 'levels')]);
    const totalXp = student.baseXp + awards.reduce((s, a) => s + a.xp, 0);
    const lvl = levelFor(totalXp, levels);
    await db.upsertRow({ databaseId: A, tableId: 'student_summaries', rowId: student.$id, data: { classId: student.classId, totalXp, level: lvl?.level ?? 1, rankKey: lvl?.rankKey ?? null, badgeCount: awards.length, updatedAt: now() }, permissions: readFor(student.classId) });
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
      if (!row) return { record: existing.find(r => r.$id === input.id), replay: true };
      const record = await db.createRow({ databaseId: L, tableId: 'assessment_records', rowId: input.id, data: { ...row, assessedBy: userId, assessedAt: now() }, permissions: readFor(student.classId) });
      if (row.supersedesId) await db.updateRow({ databaseId: L, tableId: 'assessment_records', rowId: row.supersedesId, data: { status: 'superseded' } });
      await log('assessment.create', userId, student.classId, student.$id, 'Ghi nhận đánh giá', `${outcome.title} · ${row.score}% · ${row.session}`, 'assessment_records', record.$id, record.$id);
      const condition = await refreshDerived(student, outcome.code, instrument.code, rules, userId);
      return { record, condition, replay: false };
    },

    async grantBadge(userId, { id, studentId, badgeId, reason }) {
      if (!VALID_ID.test(String(id ?? ''))) throw new RuleError('id_invalid', 'Mã bản ghi không hợp lệ.', 400);
      const student = await getRow(A, 'students', studentId);
      if (!student) throw new RuleError('student_not_found', 'Không tìm thấy học sinh.', 404);
      await authorize(userId, student.classId);
      const existing = await getRow(A, 'awards', id);
      if (existing) return { award: existing, replay: true };
      const badge = await one(db, [A, 'badges'], [Query.equal('code', badgeId), Query.equal('status', 'published')]);
      const [{ records, outcomes }, signals] = await Promise.all([outcomeContext(studentId), list(L, 'outcome_signals', [Query.equal('studentId', studentId), Query.isNull('revokedAt')])]);
      const secured = signals.filter(s => s.type === 'outcome_secured').map(s => ({ skill: s.skill ?? outcomes.find(o => o.code === s.outcomeCode)?.skill }));
      if (!badge || !badgeEligible(badge, { student, validCount: effective(records).length, secured })) throw new RuleError('badge_not_eligible', 'Chưa đủ điều kiện nhận huy hiệu này.');
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Vui lòng ghi lý do ít nhất 8 ký tự.');
      const active = await one(db, [A, 'awards'], [Query.equal('studentId', studentId), Query.equal('badgeCode', badgeId), Query.isNull('revokedAt')]);
      if (active) return { award: active, replay: true };
      const signalId = signals.find(s => (badge.rule === 'first' && s.type === 'first_valid_assessment') || (badge.rule !== 'first' && s.type === 'outcome_secured'))?.$id ?? null;
      const perms = readFor(student.classId);
      const award = await db.createRow({ databaseId: A, tableId: 'awards', rowId: id, data: { studentId, badgeCode: badgeId, classId: student.classId, xp: badge.xpReward, reason: reason.trim(), source: badge.rule === 'manual' ? 'manual' : 'rule', signalId, awardedBy: userId, idempotencyKey: id }, permissions: perms });
      await db.createRow({ databaseId: A, tableId: 'xp_events', rowId: ID.unique(), data: { studentId, delta: badge.xpReward, kind: 'badge', awardId: id, classId: student.classId, createdBy: userId, idempotencyKey: `award:${id}` }, permissions: perms });
      await log('badge.grant', userId, student.classId, studentId, `Trao huy hiệu ${badge.name}`, `+${badge.xpReward} XP · ${reason.trim()}`, 'awards', id, id);
      await recomputeSummary(student);
      return { award, replay: false };
    },

    async revokeBadge(userId, { id, reason }) {
      const award = await getRow(A, 'awards', id);
      if (!award) throw new RuleError('award_not_found', 'Không tìm thấy huy hiệu.', 404);
      await authorize(userId, award.classId);
      if (award.revokedAt) return { award, replay: true };
      if (String(reason ?? '').trim().length < MIN_REASON) throw new RuleError('reason_short', 'Lý do thu hồi cần ít nhất 8 ký tự.');
      const updated = await db.updateRow({ databaseId: A, tableId: 'awards', rowId: id, data: { revokedAt: now(), revokedBy: userId, revokeReason: reason.trim() } });
      await db.createRow({ databaseId: A, tableId: 'xp_events', rowId: ID.unique(), data: { studentId: award.studentId, delta: -award.xp, kind: 'badge_revoke', awardId: id, classId: award.classId, createdBy: userId, idempotencyKey: `revoke:${id}` }, permissions: readFor(award.classId) });
      await log('badge.revoke', userId, award.classId, award.studentId, 'Thu hồi huy hiệu', `−${award.xp} XP · ${reason.trim()}`, 'awards', id, rowId(`revoke-${id}`));
      await recomputeSummary(await getRow(A, 'students', award.studentId));
      return { award: updated, replay: false };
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
