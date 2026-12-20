import { attemptPassed, mastery, outcomes, students } from './model';
import type { State } from './model';
import type { BadgeSignal, BadgeSkill } from './badges';

// One deterministic signal per learner/outcome. Re-evaluation, not raw score entry,
// is the only bridge between assessment evidence and achievement unlocks.
export function deriveSignals(state: State): BadgeSignal[] {
 const signals: BadgeSignal[] = [];
 const skills: Record<string, BadgeSkill> = { Nghe: 'listening', Nói: 'speaking', Đọc: 'reading', Viết: 'writing' };
 for (const student of students) for (const outcome of outcomes) {
  const current = mastery(state, student.id, outcome.id);
  let qualifying = current;
  let revokedAt: string | undefined;
  if (!current.secure) {
   // Preserve an explanatory trace when replacement evidence retracts mastery.
   for (let i = state.assessments.length - 1; i >= 0; i--) {
    const before = mastery({ ...state, assessments: state.assessments.slice(0, i) }, student.id, outcome.id);
    if (before.secure) { qualifying = before; revokedAt = state.assessments[i]?.createdAt; break; }
   }
  }
  if (!qualifying.secure) continue;
  const evidence = qualifying.records.filter(attemptPassed);
  signals.push({id:`signal-${student.id}-${outcome.id}`, studentId:student.id, outcomeId:outcome.id, outcomeTitle:outcome.title, skill:outcome.instrumentId.includes('phonics')?'phonics':skills[outcome.skill], type:'outcome_mastered', instrumentVersion:'1', conditionPolicyVersion:'1', evidenceIds:evidence.map(r=>r.id), emittedAt:evidence.at(-1)!.createdAt, ...(revokedAt ? {revokedAt} : {})});
 }
 return signals;
}
