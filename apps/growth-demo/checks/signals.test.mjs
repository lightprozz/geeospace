import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
// The browser bundler resolves extensionless TypeScript imports; match that in Node's strip-types runner.
registerHooks({ resolve(s,c,next){ try{return next(s,c);}catch(e){if(s.startsWith('.')&&!s.split('/').at(-1).includes('.'))return next(s+'.ts',c);throw e;} } });
const { deriveSignals } = await import('../lib/signals.ts');
const { EMPTY_STORE, reconcile, totalXp } = await import('../lib/badges.ts');
const row=(id,session,formId,createdAt,extra={})=>({id,studentId:'stu-01',outcomeId:'M0-U2-S',session,formId,ratings:[3,3,3],score:75,evidence:'Independent observation',createdAt,...extra});
const base=[row('a','2026-01-01','A','2026-01-01T00:00:00Z'),row('b','2026-01-02','B','2026-01-02T00:00:00Z')];
const state=assessments=>({version:1,assessments,awards:[],activity:[]});
test('later passing evidence does not move uninterrupted mastery start',()=>{
 const signals=deriveSignals(state([...base,row('c','2026-01-05','B','2026-01-05T00:00:00Z')]));
 assert.equal(signals.length,1);assert.equal(signals[0].emittedAt,base[1].createdAt);assert.deepEqual(signals[0].evidenceIds,['a','b','c']);
});
test('correction and recovery retain two genuine mastery intervals',()=>{
 const rows=[...base,row('fix','2026-01-02','B','2026-01-03T00:00:00Z',{ratings:[2,2,2],score:50,supersedes:'b'}),row('again','2026-01-04','B','2026-01-04T00:00:00Z')];
 const signals=deriveSignals(state(rows));assert.equal(signals.length,2);assert.equal(signals[0].revokedAt,rows[2].createdAt);assert.equal(signals[1].revokedAt,undefined);assert.notEqual(signals[0].id,signals[1].id);
 const store=reconcile(EMPTY_STORE,signals,'stu-01','2026-01-05T00:00:00Z');assert.equal(store.log.filter(e=>e.kind==='mastered').length,2);assert.equal(store.log.filter(e=>e.kind==='signal_revoked').length,1);assert.equal(totalXp(signals,store,'stu-01'),140);
});
test('uninterrupted Speaking prevents false first-badge relock while Listening is corrected',()=>{
 const listening=[row('la','2026-01-01','A','2026-01-01T01:00:00Z',{outcomeId:'M0-U2-L',ratings:[],responses:['ears','eyes','mouth','nose'],score:100}),row('lb','2026-01-02','B','2026-01-02T01:00:00Z',{outcomeId:'M0-U2-L',ratings:[],responses:['ears','eyes','mouth','nose'],score:100}),row('lf','2026-01-02','B','2026-01-03T00:00:00Z',{outcomeId:'M0-U2-L',ratings:[],responses:['ears','ears','ears','nose'],score:50,supersedes:'lb'})];
 const signals=deriveSignals(state([...base,...listening,row('extra','2026-01-05','B','2026-01-05T00:00:00Z')]));
 const store=reconcile(EMPTY_STORE,signals,'stu-01','2026-01-06T00:00:00Z');assert.equal(store.log.filter(e=>e.kind==='relocked'&&e.ref.startsWith('first-step:')).length,0);
});
