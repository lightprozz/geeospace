// Idempotent TablesDB provisioning + seed. Usage (server key needs databases.*, tables.*, columns.*, indexes.*, rows.*, teams.* scopes):
//   APPWRITE_ENDPOINT=https://host/v1 APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... node provision.mjs [--no-seed] [--overwrite-seed]
// Seed rows that already exist are kept (operator edits survive reruns); --overwrite-seed resets them to the repo seed.
// Never deletes or alters existing columns/rows; re-running only fills what is missing.
import { readFileSync } from 'node:fs';
import { TablesDB, Teams, Permission, Role } from 'node-appwrite';
import { databases, CLASS_ID, TEAMS } from './schema.mjs';
import { serverClient } from './core/service.mjs';
import { rowId as safeId } from './core/rules.mjs';
import { students, outcomes, criteria } from '../lib/model.ts';
import { badgeCatalog, LEVEL_XP, ranks } from '../lib/badges.ts';
import { badgeRows, levelRows } from './seed/ui-catalog.mjs';
import { createSeedWriter } from './core/seed-writer.mjs';

const { APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: key } = process.env;
if (!endpoint || !projectId || !key) { console.error('Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY'); process.exit(1); }
const client = serverClient({ endpoint, projectId, key });
const db = new TablesDB(client);
const teams = new Teams(client);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ignore409 = p => p.catch(e => { if (e.code !== 409) throw e; });

const staffRead = [Permission.read(Role.users())];
const catalogPerms = [...staffRead, Permission.create(Role.team(TEAMS.admins)), Permission.update(Role.team(TEAMS.admins)), Permission.delete(Role.team(TEAMS.admins))];
// Ledgers: no table-level grants; rows carry read grants for their class team, writes only via server key.
const tablePerms = t => (t.access === 'catalog' ? { permissions: catalogPerms, rowSecurity: false } : { permissions: [], rowSecurity: true });

async function createColumn(databaseId, tableId, c) {
  const base = { databaseId, tableId, key: c.key, required: !!c.required, array: !!c.array };
  const call = {
    string: () => db.createStringColumn({ ...base, size: c.size }),
    integer: () => db.createIntegerColumn(base),
    float: () => db.createFloatColumn(base),
    boolean: () => db.createBooleanColumn(base),
    datetime: () => db.createDatetimeColumn(base),
    enum: () => db.createEnumColumn({ ...base, elements: c.elements }),
  }[c.type];
  await ignore409(call());
}

async function waitColumns(databaseId, tableId) {
  for (let i = 0; i < 60; i++) {
    const { columns } = await db.listColumns({ databaseId, tableId });
    const failed = columns.filter(c => c.status === 'failed');
    if (failed.length) throw new Error(`${tableId}: failed columns ${failed.map(c => c.key)}`);
    if (columns.every(c => c.status === 'available')) return;
    await sleep(1000);
  }
  throw new Error(`${tableId}: columns not available in time`);
}

async function provisionSchema() {
  for (const d of databases) {
    await ignore409(db.create({ databaseId: d.id, name: d.name }));
    for (const t of d.tables) {
      const { permissions, rowSecurity } = tablePerms(t);
      await db.createTable({ databaseId: d.id, tableId: t.id, name: t.id, permissions, rowSecurity }).catch(async e => {
        if (e.code !== 409) throw e;
        await db.updateTable({ databaseId: d.id, tableId: t.id, name: t.id, permissions, rowSecurity });
      });
      // Appwrite checks the row-size budget before the duplicate key, so existing columns must be skipped, not retried for a 409.
      const existing = new Map((await db.listColumns({ databaseId: d.id, tableId: t.id })).columns.map(c => [c.key, c]));
      for (const c of t.columns) {
        const cur = existing.get(c.key);
        if (!cur) await createColumn(d.id, t.id, c);
        else if (c.type === 'enum' && String(cur.elements) !== String(c.elements)) {
          await db.updateEnumColumn({ databaseId: d.id, tableId: t.id, key: c.key, elements: c.elements, required: !!c.required, xdefault: null });
        }
      }
      await waitColumns(d.id, t.id);
      for (const ix of t.indexes) await ignore409(db.createIndex({ databaseId: d.id, tableId: t.id, key: ix.key, type: ix.type, columns: ix.columns }));
      console.log(`✓ ${d.id}.${t.id}`);
    }
  }
}

const upsert = createSeedWriter(db, { overwrite: process.argv.includes('--overwrite-seed') });

async function seed() {
  for (const teamId of [TEAMS.admins, TEAMS.classTeachers]) await ignore409(teams.create({ teamId, name: teamId, roles: ['owner', 'teacher'] }));
  const classRead = [Permission.read(Role.team(TEAMS.classTeachers)), Permission.read(Role.team(TEAMS.admins))];
  const catalog = JSON.parse(readFileSync(new URL('./seed/outcome-catalog.json', import.meta.url)));
  const skillVi = { Nghe: 'listening', 'Nói': 'speaking', 'Đọc': 'reading', 'Viết': 'writing' };

  for (const s of catalog.skills) await upsert('learning', 'skills', s.id, { code: s.id, nameVi: s.nameVi, nameEn: s.nameEn });
  for (const [band, minPct, maxPct, labelVi, color] of [['beginning', 0, 49, 'Mới bắt đầu', 'rose'], ['developing', 50, 74, 'Đang phát triển', 'amber'], ['secure', 75, 89, 'Vững vàng', 'emerald'], ['extending', 90, 100, 'Mở rộng', 'violet']]) {
    await upsert('learning', 'mastery_bands', band, { band, minPct, maxPct, labelVi, color });
  }
  let sort = 0;
  for (const o of outcomes) {
    await upsert('learning', 'outcomes', safeId(o.id), { code: o.id, kind: 'assessable', levelId: o.level, unit: Number(o.unit) || null, skill: o.skill, topic: o.topic, title: o.title, prompt: o.prompt, source: o.source, status: 'active', sort: sort++ });
  }
  for (const o of catalog.outcomes) {
    await upsert('learning', 'outcomes', safeId(o.id), { code: o.id, kind: 'curriculum', levelId: o.levelId, unit: o.unit, lesson: o.lesson, skill: o.skillId, topic: o.topicId, title: o.text.slice(0, 255), source: 'OutcomeList.xlsx', activityIds: o.activityIds ?? [], difficulty: o.difficulty, status: 'active', sort: sort++ });
  }
  // One versioned instrument per assessable outcome, mirroring lib/model.ts (objective items or 3-criteria rubric).
  for (const o of outcomes) {
    const code = o.instrumentId, objective = o.mode === 'objective';
    await upsert('learning', 'assessment_instruments', safeId(`${code}-v1`), { code, version: 1, nameVi: o.title, levelId: o.level, outcomeCodes: [o.id], mode: o.mode, scoring: objective ? 'objective_count' : 'weighted_pct', itemsJson: objective ? JSON.stringify(o.items) : null, presentationVi: o.prompt, status: 'active' });
    if (!objective) for (const [i, c] of criteria.entries()) await upsert('learning', 'instrument_criteria', safeId(`${code}-c${i}`), { instrumentCode: code, code: `c${i}`, nameVi: c.name, weight: c.weight, descriptorsVi: c.descriptors, sort: i });
    const attempt = objective ? [['attempt', 'min_correct', { min: o.minCorrect, of: o.items.length }]] : [['attempt', 'min_score_pct', { min: 75 }], ['attempt', 'min_level_all_criteria', { min: 3 }]];
    const rules = [['eligibility', 'min_attendance', { min: 3 }], ['eligibility', 'min_lessons', { min: 3 }], ['eligibility', 'after_lesson', { lessonId: o.requiredLesson }], ['eligibility', 'assessor_role', { team: 'class-teachers' }], ['attempt', 'evidence_min_chars', { min: 8 }], ...attempt, ['achievement', 'min_passing_sessions', { min: 2, distinctBy: 'session' }], ['achievement', 'distinct_forms', { forms: ['A', 'B'] }]];
    for (const [i, [phase, kind, params]] of rules.entries()) await upsert('learning', 'condition_rules', safeId(`${code}-r${i}`), { instrumentCode: code, phase, kind, params: JSON.stringify(params), sort: i });
  }

  for (const b of badgeRows(badgeCatalog)) await upsert('achievements', 'badges', b.code, b);
  for (const l of levelRows(LEVEL_XP, ranks)) await upsert('achievements', 'levels', `level-${l.level}`, l);
  for (const s of students) {
    await upsert('achievements', 'students', s.id, { fullName: s.name, initials: s.initials, color: s.color, classId: CLASS_ID, attendance: s.attendance, lessons: s.lessons, baseXp: s.baseXp, skillBaseline: s.skills }, classRead);
  }
  console.log(`✓ seed: ${outcomes.length} assessable + ${catalog.outcomes.length} catalog outcomes, ${badgeCatalog.length} badges, ${LEVEL_XP.length} levels, ${students.length} students`);
}

await provisionSchema();
if (!process.argv.includes('--no-seed')) await seed();
