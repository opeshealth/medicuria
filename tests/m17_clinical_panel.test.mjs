/**
 * The specialty clinical panel has no filled-in values and no calculators, follows the page language, and shows typed fields only when
 * they are commissioned.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MEASUREMENT_SETS,buildMeasurementSummary,buildFindingsSummary} from '../apps/web/lib/specialty/clinical-panel.ts';
import {INSTALLED_SPECIALTY_CODES} from '../apps/web/lib/specialty/installed-specialty-codes.ts';
test('W4-02: measurement sets are keyed by installed codes and carry no values',()=>{
 for(const code of Object.keys(MEASUREMENT_SETS))assert.ok(INSTALLED_SPECIALTY_CODES.includes(code),code);
 for(const set of Object.values(MEASUREMENT_SETS))for(const f of set.fields){assert.deepEqual(Object.keys(f).sort(),['key','label','type','unit'].filter(k=>k in f).sort());assert.ok(f.label.en&&f.label.fr);}
 for(const set of Object.values(MEASUREMENT_SETS))assert.equal(buildMeasurementSummary(set,{},'en'),'','nothing typed, nothing inserted');
});
test('W4-02: the panel has no pre-filled values and no calculators',()=>{
 const src=readFileSync(new URL('../apps/web/components/specialty/SpecialtyClinicalPanel.tsx',import.meta.url),'utf8');
 assert.ok(!/useState(<[^>]*>)?\("[^"]+"\)/.test(src),'no non-empty initial value');
 for(const bad of ['calculateNews2','calculatePews','280','Holliday','Mosteller','142','118/74','7.2','Undetectable','presets'])assert.ok(!src.includes(bad),bad);
 assert.match(src,/require clinical approval/);
});
test('W4-04: summaries follow the screen language',()=>{
 const set=MEASUREMENT_SETS.OBGYN;
 assert.equal(buildMeasurementSummary(set,{fhr:' 140 '},'fr'),'Rythme cardiaque fœtal (/min): 140');
 assert.equal(buildMeasurementSummary(set,{fhr:'140'},'en'),'Fetal heart rate (/min): 140');
 assert.equal(buildFindingsSummary([{category:'',finding:'x',status:'MONITOR',note:''}],'fr'),'- Constat: x [À surveiller]');
 assert.equal(buildFindingsSummary([{category:'',finding:'',status:'NORMAL',note:''}],'en'),'');
});
test('W4-03: the typed renderer is restored behind the commissioning gate',()=>{
 const src=readFileSync(new URL('../apps/web/components/specialty/TypedSpecialtyFields.tsx',import.meta.url),'utf8');
 assert.match(src,/export function TypedSpecialtyFields/);assert.match(src,/export function TypedFieldsGate/);
 const screen=readFileSync(new URL('../apps/web/components/specialty/SpecialtyPackageScreen.tsx',import.meta.url),'utf8');
 assert.match(screen,/<TypedFieldsGate definition=\{null\}/);
});
test('W4-05: no typed references on the episode forms',()=>{
 const src=readFileSync(new URL('../apps/web/components/specialty/SpecialtyWorkbench.tsx',import.meta.url),'utf8');
 for(const k of ['f.referral','f.ext','f.transfer'])assert.ok(!new RegExp('<Text[^>]*value=\{'+k.replace('.','\.')+'\}').test(src),k);
 assert.match(src,/<ReferralPicker /);assert.match(src,/<OwnerRecordPicker /);assert.match(src,/<TransferFacilityPicker /);
});
test('SP-13: the summary goes to a section of the current step',async()=>{
 const {SPECIALTY_PACKAGES}=await import('../apps/web/lib/specialty/package-screens.ts');
 for(const [code,set] of Object.entries(MEASUREMENT_SETS)){
  const pkg=SPECIALTY_PACKAGES.find(p=>p.code===code);assert.ok(pkg,code);
  for(const [stage,groups] of [['ASSESSMENT',pkg.assessmentGroups],['TREATMENT',pkg.treatmentGroups],['FOLLOWUP',pkg.followupGroups]])
   assert.ok(set.targetGroup[stage]>=0&&set.targetGroup[stage]<groups.length,code+' '+stage);
 }
});
test('SP-16 and SP-03: old addresses map by key, and no partogram is claimed',async()=>{
 const {packageScreen,LEGACY_SCREEN_ALIASES}=await import('../apps/web/lib/specialty/package-screens.ts');
 assert.equal(Object.keys(LEGACY_SCREEN_ALIASES).length,24);
 assert.equal(packageScreen('M17-S05').id,'M17-P01-S01');assert.equal(packageScreen('m17-s28').id,'M17-P08-S03');assert.equal(packageScreen('M17-S29'),null);
 assert.ok(!/partogram/i.test(readFileSync(new URL('../apps/web/lib/specialty/package-screens.ts',import.meta.url),'utf8')));
});
