// Live E2E against a provisioned Appwrite + growth gateway, signed in as a class teacher.
// Env: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, GROWTH_GATEWAY_URL, TEACHER_EMAIL, TEACHER_PASSWORD; optional STUDENT_ID (default stu-03).
// Writes real rows (assessments, signals, rule + manual awards, XP events); run on a demo project only, on a student with no ledger rows. Exits 1 on the first unexpected result.
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, GROWTH_GATEWAY_URL, TEACHER_EMAIL, TEACHER_PASSWORD, STUDENT_ID: S = 'stu-03' } = process.env;
if (!E || !P || !GROWTH_GATEWAY_URL || !TEACHER_EMAIL || !TEACHER_PASSWORD) { console.error('Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, GROWTH_GATEWAY_URL, TEACHER_EMAIL, TEACHER_PASSWORD'); process.exit(1); }
const h = { 'content-type': 'application/json', 'X-Appwrite-Project': P };
const login = await fetch(`${E}/account/sessions/email`, { method: 'POST', headers: h, body: JSON.stringify({ email: TEACHER_EMAIL, password: TEACHER_PASSWORD }) });
if (login.status !== 201) { console.error('login failed', login.status); process.exit(1); }
const cookie = login.headers.getSetCookie().map(x => x.split(';')[0]).join('; ');
const { jwt } = await (await fetch(`${E}/account/jwts`, { method: 'POST', headers: { ...h, cookie } })).json();

let failed = 0;
async function step(label, expectStatus, action, payload, check = () => true) {
  const r = await fetch(`${GROWTH_GATEWAY_URL.replace(/\/$/, '')}/v1/growth`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-appwrite-jwt': jwt }, body: JSON.stringify({ action, payload }) });
  const j = await r.json();
  const ok = r.status === expectStatus && check(j);
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${label}: ${r.status} ${j.code ?? ''} ${j.condition?.state ?? ''}`);
  return j;
}

const T = Date.now().toString(36), day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const [d1, d2] = [day(-200 - (Date.now() % 97)), day(-100 - (Date.now() % 89))];
const right = ['ears', 'eyes', 'mouth', 'nose'], ev = 'Quan sát trực tiếp trên lớp (E2E)';
const base = { studentId: S, outcomeId: 'M0-U2-L', evidence: ev };

await step('empty payload is a rule error', 400, 'createAssessment', {});
await step('objective form A 4/4', 200, 'createAssessment', { ...base, id: `e2e-${T}-a`, session: d1, formId: 'A', responses: right }, j => j.record.score === 100 && j.record.correctCount === 4);
await step('replay is idempotent', 200, 'createAssessment', { ...base, id: `e2e-${T}-a`, session: d1, formId: 'A', responses: right }, j => j.replay === true);
await step('same session duplicate', 409, 'createAssessment', { ...base, id: `e2e-${T}-d`, session: d1, formId: 'A', responses: right });
await step('ratings on objective instrument', 422, 'createAssessment', { ...base, id: `e2e-${T}-r`, session: day(-1), formId: 'A', ratings: [3, 3, 3] });
await step('form B on second date secures outcome', 200, 'createAssessment', { ...base, id: `e2e-${T}-b`, session: d2, formId: 'B', responses: right }, j => j.condition.state === 'achieved' && j.summary.totalXp === 120 && j.summary.level === 2 && j.summary.rankKey === 'seed');
await step('superseding B with 2/4 retracts mastery', 200, 'createAssessment', { ...base, id: `e2e-${T}-b2`, session: d2, formId: 'B', responses: ['ears', 'ears', 'ears', 'nose'], supersedes: `e2e-${T}-b` }, j => j.record.score === 50 && j.condition.state === 'assessed' && j.summary.totalXp === 0);
await step('automatic badge cannot be granted by hand', 422, 'grantBadge', { id: `e2e-${T}-g0`, studentId: S, badgeId: 'first-step', reason: 'Kiểm thử E2E trực tiếp' }, j => j.code === 'badge_automatic');
await step('grant manual badge', 200, 'grantBadge', { id: `e2e-${T}-g`, studentId: S, badgeId: 'kind-friend', reason: 'Kiểm thử E2E trực tiếp' }, j => j.summary.totalXp === 20);
await step('duplicate grant returns existing award', 200, 'grantBadge', { id: `e2e-${T}-g2`, studentId: S, badgeId: 'kind-friend', reason: 'Kiểm thử E2E trực tiếp' }, j => j.replay === true);
await step('revoke badge', 200, 'revokeBadge', { id: `e2e-${T}-g`, reason: 'Thu hồi kiểm thử E2E' }, j => !!j.award.revokedAt);

const direct = await fetch(`${E}/tablesdb/learning/tables/assessment_records/rows`, { method: 'POST', headers: { ...h, 'x-appwrite-jwt': jwt }, body: JSON.stringify({ rowId: `e2e-${T}-x`, data: { studentId: S, classId: 'demo-a1', outcomeCode: 'M0-U2-L', instrumentCode: 'x', instrumentVersion: 1, session: d1, score: 100, evidence: 'forged evidence', status: 'valid', formId: 'A' } }) });
if (direct.status < 400) failed++;
console.log(`${direct.status >= 400 ? '✓' : '✗'} direct client write to ledger denied: ${direct.status}`);
process.exit(failed ? 1 : 0);
