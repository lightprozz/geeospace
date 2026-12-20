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

export function isPassing(record, rules) {
  const minPct = conditionParams(rules, 'attempt', 'min_score_pct', { min: 75 }).min;
  const minLevel = conditionParams(rules, 'attempt', 'min_level_all_criteria', { min: 3 }).min;
  return record.score >= minPct && record.ratings.every(x => x >= minLevel);
}

export function conditionState(student, records, rules) {
  const elig = eligibility(student, rules);
  const eff = effective(records);
  const passingSessions = new Set(eff.filter(r => isPassing(r, rules)).map(r => r.session)).size;
  const need = conditionParams(rules, 'achievement', 'min_passing_sessions', { min: 2 }).min;
  const state = !elig.attendance.ok || !elig.lessons.ok ? 'not_eligible' : passingSessions >= need ? 'achieved' : eff.length ? 'assessed' : 'ready';
  return { state, passingSessions, requiredSessions: need, latestScore: eff.at(-1)?.score ?? null, eligibility: elig };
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
  if (existing.some(r => r.$id === input.id)) return null;
  const previous = effective(existing).find(r => r.session === input.session);
  if (previous && input.supersedes !== previous.$id) throw new RuleError('session_taken', 'Buổi này đã có đánh giá. Chọn buổi khác hoặc tạo bản điều chỉnh.', 409);
  if (input.supersedes && input.supersedes !== previous?.$id) throw new RuleError('supersede_invalid', 'Bản ghi thay thế không hợp lệ.', 409);
  const sorted = [...criteria].sort((a, b) => a.sort - b.sort);
  return {
    studentId: student.$id, classId: student.classId, outcomeCode: outcome.code, instrumentCode: instrument.code, instrumentVersion: instrument.version,
    session: String(input.session).slice(0, 40), ratings: input.ratings, score: weightedScore(input.ratings, sorted), evidence: String(input.evidence).trim().slice(0, 2000),
    status: 'valid', supersedesId: input.supersedes ?? null, idempotencyKey: input.id,
  };
}

/** Badge rule check from derived outcome state (mirrors the demo's eligible()). `secured` = outcomes in achieved state with their skill. */
export function badgeEligible(badge, { student, validCount, secured }) {
  switch (badge?.rule) {
    case 'manual': return true;
    case 'first': return validCount > 0;
    case 'speaking': return secured.some(o => o.skill === 'Nói');
    case 'explorer': return new Set(secured.map(o => o.skill)).size >= 2;
    case 'attendance': return student.attendance >= 8;
    default: return false;
  }
}

export function levelFor(totalXp, levels) {
  return [...levels].sort((a, b) => a.xpRequired - b.xpRequired).filter(l => totalXp >= l.xpRequired).at(-1) ?? levels[0];
}
