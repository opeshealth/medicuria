/**
 * The list of installed specialties is the same in the web app and in the service, and no route lets a browser install one.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {PACKAGES,scopedQuery,policy,upstreamRoute} from '../apps/web/lib/specialty/proxy-policy.ts';
import {INSTALLED_SPECIALTY_CODES} from '../apps/web/lib/specialty/installed-specialty-codes.ts';
const legacy=['OBGYN','PEDIATRICS_NEONATOLOGY','CARDIOLOGY','DENTISTRY','DERMATOLOGY','ENDOCRINOLOGY_CHRONIC','ONCOLOGY','REHABILITATION'];
const reserved=['OPHTHALMOLOGY','ENT_AUDIOLOGY','NEPHROLOGY_DIALYSIS','PSYCHIATRY','NEUROLOGY','GASTROENTEROLOGY','PULMONOLOGY','UROLOGY','RHEUMATOLOGY','HEMATOLOGY','INFECTIOUS_DISEASE','PALLIATIVE_MEDICINE'];
test('native TypeScript module resolution preserves eight installed codes',()=>{assert.deepEqual(PACKAGES,legacy);assert.deepEqual([...INSTALLED_SPECIALTY_CODES],legacy);assert.ok(Object.isFrozen(INSTALLED_SPECIALTY_CODES));});
for(const code of legacy)test('existing package filter '+code,()=>assert.equal(scopedQuery('GET',new URLSearchParams({package:code})).get('package'),code));
for(const code of reserved)test('reserved package filter refused '+code,()=>assert.equal(scopedQuery('GET',new URLSearchParams({package:code})),null));
test('no typed or installation write routes exposed',()=>{for(const r of ['install','typed','cfg-install','activate']){assert.equal(policy('POST',r),false);assert.equal(upstreamRoute(r),null);}});
// W4-01: the web list must be the server's list. A hand edit of either generated file (as in 4f3948906) fails here.
test('web installed codes equal server InstalledSpecialtyCodes.java and the shipped package screens',async()=>{
 const {readFileSync}=await import('node:fs');
 const java=readFileSync(new URL('../services/specialty-core/src/main/java/org/medicuria/specialty/InstalledSpecialtyCodes.java',import.meta.url),'utf8');
 const m=java.match(/Set\.of\(([^)]*)\)/);assert.ok(m,'server code set not found');
 const server=[...m[1].matchAll(/"([A-Z0-9_]+)"/g)].map(x=>x[1]);
 assert.deepEqual([...INSTALLED_SPECIALTY_CODES],server);
 const {SPECIALTY_PACKAGES,packageName}=await import('../apps/web/lib/specialty/package-screens.ts');
 assert.deepEqual(SPECIALTY_PACKAGES.map(p=>p.code),server,'package screens use server codes');
 for(const code of [...server,...reserved])for(const lang of ['en','fr']){const name=packageName(code,lang);assert.notEqual(name,code);assert.ok(!/^[A-Z0-9_]+$/.test(name),code+' shown raw');}
});
