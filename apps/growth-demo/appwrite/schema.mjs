// TablesDB schema for the Gee-O growth demo (Appwrite >= 1.9).
// Column helpers: s=string(size) t=text i=integer f=float b=boolean d=datetime e=enum; `a` marks arrays, `r` required.
export const CLASS_ID = 'demo-a1';
export const TEAMS = { admins: 'admins', classTeachers: `class-${CLASS_ID}-teachers` };

const s = (key, size, o = {}) => ({ type: 'string', key, size, ...o });
const i = (key, o = {}) => ({ type: 'integer', key, ...o });
const f = (key, o = {}) => ({ type: 'float', key, ...o });
const b = (key, o = {}) => ({ type: 'boolean', key, ...o });
const d = (key, o = {}) => ({ type: 'datetime', key, ...o });
const e = (key, elements, o = {}) => ({ type: 'enum', key, elements, ...o });
const idx = (key, columns, type = 'key') => ({ key, columns, type });

// Catalogs: readable by signed-in staff, writable by admins only. Ledgers/derived: row security, no client writes.
const CATALOG = { access: 'catalog' };
const LEDGER = { access: 'ledger' };

export const databases = [
  {
    id: 'learning',
    name: 'Learning outcomes',
    tables: [
      { id: 'skills', ...CATALOG, columns: [s('code', 40, { required: true }), s('nameVi', 80, { required: true }), s('nameEn', 80)], indexes: [idx('code_u', ['code'], 'unique')] },
      { id: 'outcomes', ...CATALOG, columns: [
        s('code', 80, { required: true }), e('kind', ['assessable', 'curriculum'], { required: true }), s('levelId', 8, { required: true }), i('unit'), i('lesson'),
        s('skill', 40, { required: true }), s('topic', 80), s('title', 255, { required: true }), s('prompt', 1000), s('source', 255),
        s('activityIds', 40, { array: true }), i('difficulty'), e('status', ['draft', 'active', 'retired'], { required: true }), i('sort'),
      ], indexes: [idx('code_u', ['code'], 'unique'), idx('level_kind', ['levelId', 'kind'])] },
      { id: 'mastery_bands', ...CATALOG, columns: [s('band', 20, { required: true }), i('minPct', { required: true }), i('maxPct', { required: true }), s('labelVi', 40), s('color', 20)], indexes: [idx('band_u', ['band'], 'unique')] },
      { id: 'assessment_instruments', ...CATALOG, columns: [
        s('code', 80, { required: true }), i('version', { required: true }), s('nameVi', 255, { required: true }), s('nameEn', 255), s('levelId', 8),
        s('outcomeCodes', 80, { array: true }), e('mode', ['teacherRubric', 'objective', 'observation'], { required: true }),
        e('scoring', ['weighted_pct', 'objective_count'], { required: true }), s('itemsJson', 8000), s('presentationVi', 1000),
        e('status', ['draft', 'active', 'retired'], { required: true }),
      ], indexes: [idx('code_version_u', ['code', 'version'], 'unique')] },
      { id: 'instrument_criteria', ...CATALOG, columns: [
        s('instrumentCode', 80, { required: true }), s('code', 40, { required: true }), s('nameVi', 120, { required: true }), i('weight', { required: true }),
        s('descriptorsVi', 255, { array: true }), i('sort'),
      ], indexes: [idx('instrument_code_u', ['instrumentCode', 'code'], 'unique')] },
      { id: 'condition_rules', ...CATALOG, columns: [
        s('instrumentCode', 80, { required: true }), e('phase', ['eligibility', 'attempt', 'achievement'], { required: true }),
        e('kind', ['min_attendance', 'min_lessons', 'after_lesson', 'assessor_role', 'min_score_pct', 'min_level_all_criteria', 'min_correct', 'min_passing_sessions', 'distinct_forms', 'evidence_min_chars'], { required: true }),
        s('params', 1000, { required: true }), i('sort'),
      ], indexes: [idx('instrument', ['instrumentCode'])] },
      { id: 'assessment_records', ...LEDGER, columns: [
        s('studentId', 36, { required: true }), s('classId', 36, { required: true }), s('outcomeCode', 80, { required: true }), s('instrumentCode', 80, { required: true }),
        i('instrumentVersion', { required: true }), s('session', 40, { required: true }), i('ratings', { array: true }), i('score', { required: true }),
        s('evidence', 2000, { required: true }), e('status', ['valid', 'superseded', 'rejected'], { required: true }), s('supersedesId', 36), s('assessedBy', 36, { required: true }),
        d('assessedAt', { required: true }), s('idempotencyKey', 64, { required: true }),
        s('responses', 40, { array: true }), e('formId', ['A', 'B']), i('correctCount'), i('conditionPolicyVersion'),
      ], indexes: [idx('idem_u', ['idempotencyKey'], 'unique'), idx('student_outcome', ['studentId', 'outcomeCode']), idx('class', ['classId'])] },
      { id: 'condition_states', ...LEDGER, columns: [
        s('studentId', 36, { required: true }), s('outcomeCode', 80, { required: true }), s('instrumentCode', 80, { required: true }),
        e('state', ['not_eligible', 'ready', 'assessed', 'achieved'], { required: true }), i('passingSessions', { required: true }), i('latestScore'),
        s('conditionsJson', 2000, { required: true }), d('evaluatedAt', { required: true }),
      ], indexes: [idx('student_outcome_u', ['studentId', 'outcomeCode'], 'unique')] },
      { id: 'outcome_signals', ...LEDGER, columns: [
        s('studentId', 36, { required: true }), e('type', ['outcome_mastered'], { required: true }), s('outcomeCode', 80), s('skill', 40),
        s('instrumentCode', 80), i('instrumentVersion'), i('conditionPolicyVersion'), s('evidenceIds', 36, { array: true }), d('emittedAt', { required: true }), d('revokedAt'), s('idempotencyKey', 128, { required: true }),
      ], indexes: [idx('idem_u', ['idempotencyKey'], 'unique'), idx('student_type', ['studentId', 'type'])] },
    ],
  },
  {
    id: 'achievements',
    name: 'Badges and achievements',
    tables: [
      { id: 'students', ...LEDGER, columns: [
        s('fullName', 120, { required: true }), s('initials', 4), s('color', 20), s('classId', 36, { required: true }), s('campusId', 36),
        i('attendance', { required: true }), i('lessons', { required: true }), i('baseXp', { required: true }), i('skillBaseline', { array: true }),
      ], indexes: [idx('class', ['classId'])] },
      { id: 'badges', ...CATALOG, columns: [
        s('code', 40, { required: true }), s('name', 120, { required: true }), s('description', 500), s('category', 40), i('xpReward', { required: true }),
        s('color', 20), s('iconKey', 40), e('rule', ['mastered_count', 'skill', 'distinct_skills', 'manual'], { required: true }), s('ruleParams', 200), b('hidden'),
        e('rarity', ['common', 'rare', 'epic', 'legendary']), e('status', ['draft', 'published', 'retired'], { required: true }), i('sortOrder'),
      ], indexes: [idx('code_u', ['code'], 'unique')] },
      { id: 'levels', ...CATALOG, columns: [i('level', { required: true }), i('xpRequired', { required: true }), s('rankKey', 20), s('rankNameVi', 40)], indexes: [idx('level_u', ['level'], 'unique')] },
      { id: 'awards', ...LEDGER, columns: [
        s('studentId', 36, { required: true }), s('badgeCode', 40, { required: true }), s('classId', 36, { required: true }), i('xp', { required: true }),
        s('reason', 500, { required: true }), e('source', ['manual', 'rule'], { required: true }), i('tier'), s('signalId', 36), s('awardedBy', 36, { required: true }),
        d('revokedAt'), s('revokedBy', 36), s('revokeReason', 500), s('idempotencyKey', 64, { required: true }),
      ], indexes: [idx('idem_u', ['idempotencyKey'], 'unique'), idx('student_badge', ['studentId', 'badgeCode']), idx('class', ['classId'])] },
      { id: 'xp_events', ...LEDGER, columns: [
        s('studentId', 36, { required: true }), i('delta', { required: true }), e('kind', ['mastery', 'mastery_revoke', 'badge', 'badge_revoke', 'classroom_reward', 'adjustment'], { required: true }),
        s('awardId', 36), s('signalId', 36), s('classId', 36, { required: true }), s('createdBy', 36, { required: true }), s('idempotencyKey', 64, { required: true }),
      ], indexes: [idx('idem_u', ['idempotencyKey'], 'unique'), idx('student', ['studentId'])] },
      { id: 'student_summaries', ...LEDGER, columns: [
        s('classId', 36, { required: true }), i('totalXp', { required: true }), i('level', { required: true }), s('rankKey', 20), i('badgeCount', { required: true }), i('masteredCount'), d('updatedAt', { required: true }),
      ], indexes: [idx('class_xp', ['classId', 'totalXp'])] },
      { id: 'audit_log', ...LEDGER, columns: [
        s('actorId', 36, { required: true }), s('action', 40, { required: true }), s('studentId', 36), s('title', 255, { required: true }), s('detail', 1000),
        s('refTable', 40), s('refId', 36), s('classId', 36, { required: true }),
      ], indexes: [idx('student', ['studentId']), idx('class', ['classId'])] },
    ],
  },
];
