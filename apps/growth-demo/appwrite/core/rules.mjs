// Pure validation and scoring rules shared by the Function, the gateway and tests. No I/O here.
import { createHash } from 'node:crypto';

export const MIN_EVIDENCE = 8;

/** Appwrite row ids: <=36 chars of [a-zA-Z0-9._-]; long or unsafe ids get a stable hash suffix. */
export function rowId(raw) {
  const safe = String(raw).replace(/[^a-zA-Z0-9._-]/g, '_');
  return safe.length <= 36 && safe === raw ? safe : `${safe.slice(0, 27)}_${createHash('sha1').update(String(raw)).digest('hex').slice(0, 8)}`;
}
export const MIN_REASON = 8;
export const VALID_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export class RuleError extends Error {
  constructor(code, message, status = 422) { super(message); this.code = code; this.status = status; }
}

export function weightedScore(ratings, criteria) {
  if (!Array.isArray(ratings) || ratings.length !== criteria.length || ratings.some(x => !Number.isInteger(x) || x < 1 || x > 4)) {
    throw new RuleError('ratings_invalid', `Vui lòng chọn đủ ${criteria.length} tiêu chí từ mức 1 đến 4.`);
  }
  return Math.round(ratings.reduce((sum, r, i) => sum + (r / 4) * criteria[i].weight, 0));
}

export function conditionParams(rules, phase, kind, fallback) {
  const rule = rules.find(r => r.phase === phase && r.kind === kind);
  return rule ? JSON.parse(rule.params) : fallback;
}

export function eligibility(student, rules) {
  const att = conditionParams(rules, 'eligibility', 'min_attendance', { min: 3 }).min;
  const les = conditionParams(rules, 'eligibility', 'min_lessons', { min: 3 }).min;
  return { attendance: { required: att, actual: student.attendance, ok: student.attendance >= att }, lessons: { required: les, actual: student.lessons, ok: student.lessons >= les } };
}

export const effective = records => {
  const superseded = new Set(records.map(r => r.supersedesId).filter(Boolean));
  return records.filter(r => r.status !== 'rejected' && !superseded.has(r.$id));
};

/** Objective instruments pass on correct answers; rubric instruments on score and every criterion level. */
export function isPassing(record, rules) {
  if (record.responses?.length) return (record.correctCount ?? 0) >= conditionParams(rules, 'attempt', 'min_correct', { min: record.responses.length }).min;
  const minPct = conditionParams(rules, 'attempt', 'min_score_pct', { min: 75 }).min;
  const minLevel = conditionParams(rules, 'attempt', 'min_level_all_criteria', { min: 3 }).min;
  return record.ratings?.length > 0 && record.score >= minPct && record.ratings.every(x => x >= minLevel);
}

export function objectiveScore(responses, items) {
  if (!Array.isArray(responses) || responses.length !== items.length || responses.some((r, i) => !items[i].choices.includes(r))) {
    throw new RuleError('responses_invalid', 'Vui lòng nhập đủ lựa chọn học sinh đã thực hiện.');
  }
  const correctCount = responses.filter((r, i) => r === items[i].correct).length;
  return { correctCount, score: Math.round((correctCount / items.length) * 100) };
}

export function validSession(session) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(session ?? ''))) return false;
  const d = new Date(`${session}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === session;
}

export function conditionState(student, records, rules) {
  const elig = eligibility(student, rules);
  const eff = effective(records);
  const passed = eff.filter(r => isPassing(r, rules));
  const passingSessions = new Set(passed.map(r => r.session)).size;
  const need = conditionParams(rules, 'achievement', 'min_passing_sessions', { min: 2 }).min;
  const requiredForms = conditionParams(rules, 'achievement', 'distinct_forms', { forms: ['A', 'B'] }).forms;
  const forms = new Set(passed.map(r => r.formId));
  const formsOk = requiredForms.every(f => forms.has(f));
  const state = !elig.attendance.ok || !elig.lessons.ok ? 'not_eligible' : passingSessions >= need && formsOk ? 'achieved' : eff.length ? 'assessed' : 'ready';
  return { state, passingSessions, requiredSessions: need, passedForms: [...forms].filter(Boolean).sort(), requiredForms, latestScore: eff.at(-1)?.score ?? null, eligibility: elig };
}

/** Validates an assessment against catalog + existing records for the same student/outcome. Returns the row to write or null if it already exists. */
export function validateAssessment(input, { student, outcome, instrument, criteria, rules, existing }) {
  if (!VALID_ID.test(String(input.id ?? ''))) throw new RuleError('id_invalid', 'Mã bản ghi không hợp lệ.', 400);
  if (!student) throw new RuleError('student_not_found', 'Không tìm thấy học sinh.', 404);
  const elig = eligibility(student, rules);
  if (!elig.attendance.ok || !elig.lessons.ok) throw new RuleError('not_eligible', `Chưa đủ điều kiện: cần tối thiểu ${elig.attendance.required} buổi có mặt và ${elig.lessons.required} bài đã học.`);
  const minEvidence = conditionParams(rules, 'attempt', 'evidence_min_chars', { min: MIN_EVIDENCE }).min;
  if (!outcome || outcome.status !== 'active' || !input.session || String(input.evidence ?? '').trim().length < minEvidence) {
    throw new RuleError('input_invalid', `Cần outcome, buổi đánh giá và mô tả bằng chứng ít nhất ${minEvidence} ký tự.`);
  }
  if (!instrument || instrument.status !== 'active') throw new RuleError('instrument_inactive', 'Bộ đánh giá chưa được kích hoạt.');
  if (!validSession(input.session) || !['A', 'B'].includes(input.formId)) throw new RuleError('session_invalid', 'Cần ngày đánh giá hợp lệ (YYYY-MM-DD) và phiên bản đề A/B.');
  if (existing.some(r => r.$id === input.id)) return null;
  const previous = effective(existing).find(r => r.session === input.session);
  if (previous && input.supersedes !== previous.$id) throw new RuleError('session_taken', 'Buổi này đã có đánh giá. Chọn buổi khác hoặc tạo bản điều chỉnh.', 409);
  if (input.supersedes && input.supersedes !== previous?.$id) throw new RuleError('supersede_invalid', 'Bản ghi thay thế không hợp lệ.', 409);
  let scored;
  if (instrument.mode === 'objective') scored = { ratings: [], responses: input.responses, ...objectiveScore(input.responses, JSON.parse(instrument.itemsJson || '[]')) };
  else scored = { ratings: input.ratings, responses: [], correctCount: null, score: weightedScore(input.ratings, [...criteria].sort((a, b) => a.sort - b.sort)) };
  return {
    studentId: student.$id, classId: student.classId, outcomeCode: outcome.code, instrumentCode: instrument.code, instrumentVersion: instrument.version,
    session: input.session, ...scored, formId: input.formId, conditionPolicyVersion: 1, evidence: String(input.evidence).trim().slice(0, 2000),
    status: 'valid', supersedesId: input.supersedes ?? null, idempotencyKey: input.id,
  };
}

// Badge, XP and level rules ported from lib/badges.ts (the UI is the standard). Badge rows carry `rule` (kind) + `ruleParams` JSON.
export const XP_PER_MASTERY = 50;
const SKILL_KEY = { Nghe: 'listening', 'Nói': 'speaking', 'Đọc': 'reading', 'Viết': 'writing' };

/** Badge skill of an outcome as lib/signals.ts derives it: phonics instruments count as phonics, otherwise the outcome skill. */
export function badgeSkill(outcomeSkill, instrumentCode) {
  return String(instrumentCode ?? '').includes('phonics') ? 'phonics' : SKILL_KEY[outcomeSkill] ?? outcomeSkill ?? null;
}

/** Live outcome_mastered signals with evidence, oldest first, one per outcome. */
export function activeMastered(signals) {
  const seen = new Set();
  return signals
    .filter(s => s.type === 'outcome_mastered' && !s.revokedAt && s.evidenceIds?.length > 0)
    .sort((a, b) => String(a.emittedAt).localeCompare(String(b.emittedAt)))
    .filter(s => !seen.has(s.outcomeCode) && seen.add(s.outcomeCode));
}

export const badgeRule = badge => ({ kind: badge.rule, ...JSON.parse(badge.ruleParams || '{}') });

/** Unlocked tiers per badge; `tierSignals[t]` is the signal that unlocked tier t+1 (null for manual badges). */
export function badgeStatuses(badges, active, manualAwards) {
  return [...badges].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map(badge => {
    const r = badgeRule(badge);
    if (r.kind === 'manual') {
      const tier = manualAwards.some(a => a.badgeCode === badge.code) ? 1 : 0;
      return { badge, tier, maxTier: 1, xp: tier * badge.xpReward, tierSignals: [] };
    }
    let used = active, targets = [];
    if (r.kind === 'mastered_count') targets = r.tiers ?? [1];
    if (r.kind === 'skill') { used = active.filter(s => s.skill === r.skill); targets = [1]; }
    if (r.kind === 'distinct_skills') {
      const firstPerSkill = new Map();
      const excluded = new Set(r.excludeSkills ?? []);
      for (const s of active) if (!excluded.has(s.skill) && !firstPerSkill.has(s.skill)) firstPerSkill.set(s.skill, s);
      used = [...firstPerSkill.values()]; targets = [r.count];
    }
    const tier = targets.filter(t => used.length >= t).length;
    return { badge, tier, maxTier: targets.length, xp: tier * badge.xpReward, tierSignals: targets.slice(0, tier).map(t => used[t - 1] ?? used.at(-1)) };
  });
}

/** Same totals as the UI: 50 XP per mastered outcome + XP of every unlocked badge tier; level and rank from the levels table. */
export function progress({ badges, signals, manualAwards, levels }) {
  const active = activeMastered(signals);
  const statuses = badgeStatuses(badges, active, manualAwards);
  const totalXp = active.length * XP_PER_MASTERY + statuses.reduce((sum, s) => sum + s.xp, 0);
  const lvl = levelFor(totalXp, levels);
  return { totalXp, level: lvl?.level ?? 1, rankKey: lvl?.rankKey ?? null, rankNameVi: lvl?.rankNameVi ?? null, masteredCount: active.length, statuses };
}

export function levelFor(totalXp, levels) {
  return [...levels].sort((a, b) => a.xpRequired - b.xpRequired).filter(l => totalXp >= l.xpRequired).at(-1) ?? levels[0];
}
