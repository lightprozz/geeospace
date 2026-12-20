import { attemptPassed, mastery, outcomes, students } from './model';
import type { State } from './model';
import type { BadgeSignal, BadgeSkill } from './badges';

// Reconstruct each uninterrupted mastery interval from the append-only assessment ledger.
// A further passing attempt updates evidence, never moves the original mastery time.
export function deriveSignals(state: State): BadgeSignal[] {
 const signals: BadgeSignal[] = [];
 const skills: Record<string, BadgeSkill> = { Nghe: 'listening', Nói: 'speaking', Đọc: 'reading', Viết: 'writing' };
 for (const student of students) for (const outcome of outcomes) {
  const records=state.assessments.filter(r=>r.studentId===student.id&&r.outcomeId===outcome.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  let active:BadgeSignal|undefined;
  let interval=0;
  for(let i=0;i<records.length;i++){
   const m=mastery({...state,assessments:records.slice(0,i+1)},student.id,outcome.id);
   if(m.secure){
    if(!active){
     const base=`signal-${student.id}-${outcome.id}`;
     active={id:interval++?`${base}-${records[i].id}`:base,studentId:student.id,outcomeId:outcome.id,outcomeTitle:outcome.title,skill:outcome.instrumentId.includes('phonics')?'phonics':skills[outcome.skill],type:'outcome_mastered',instrumentVersion:'1',conditionPolicyVersion:'1',evidenceIds:[],emittedAt:records[i].createdAt};
     signals.push(active);
    }
    active.evidenceIds=m.records.filter(attemptPassed).map(r=>r.id);
   }else if(active){
    active.revokedAt=records[i].createdAt;
    active=undefined;
   }
  }
 }
 return signals;
}
