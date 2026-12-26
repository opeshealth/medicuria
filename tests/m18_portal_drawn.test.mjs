/**
 * The patient portal follows its drawing: menus in order, English and French word for word, no sample rows, no invented Health ID.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/components/patient-portal/";
const text=await import("../apps/web/components/patient-portal/portal-text.ts");

test("the drawn patient menu and the family proxy menu are the ones in the drawing, in order",()=>{
 const names=m=>m.map(s=>text.screenName(s,"en"));
 assert.deepEqual(names(text.PATIENT_MENU),["My work","My care","My health record","Book an appointment","My appointments","Messages to the care team","Family access","My bills","Preferences and corrections","Reports","Notifications","Help"]);
 assert.deepEqual(names(text.PROXY_MENU),["My work","My care","My health record","My appointments","Messages to the care team","My bills","Reports","Notifications","Help"]);
 for(const s of Object.keys(text.SCREEN_TEXT)){
  assert.ok(text.screenName(s,"fr")&&text.screenSub(s,"fr"),s+" has French");
  assert.ok(text.MENU_ICON[s],s+" has an icon");
 }
});

test("English and French wording match key for key and no French word is left in English",()=>{
 assert.deepEqual(Object.keys(text.X.fr).sort(),Object.keys(text.X.en).sort());
 for(const k of Object.keys(text.X.en))assert.ok(text.X.fr[k]!==undefined&&String(text.X.fr[k]).length>0,k);
});

test("screens that no service feeds say so and never show a sample row",()=>{
 const more=read(root+"PortalMore.tsx"),admin=read(root+"PortalAdminDrawn.tsx"),shell=read(root+"PatientPortal.tsx");
 for(const x of ["SCareScreen","SFamilyScreen","SNoticesScreen","SReportsScreen","SHelpScreen"])assert.ok(more.includes("function "+x),x);
 // 2026-12-19: portal-core now feeds My care, Family access, Notices and Reports; each reads its own view and shows the read state
 // (loading, refused, unreachable) instead of a "not connected" notice. A screen that loses its feed must go back to <NotConnected>.
 for(const v of ["care","family"])assert.ok(more.includes('useLoad<')&&more.includes('("'+v+'"'),v+" is read from the portal service");
 assert.ok((more.match(/<StateView/g)||[]).length>=4,"every fed screen shows its read state");
 assert.ok((admin.match(/<NotConnected/g)||[]).length===2);
 for(const bad of ["mockData","fakePatient","Math.random","sampleRows","Sarah Tamba","Ebenezer"])for(const src of [more,admin,shell,read(root+"portal-kit.tsx")])assert.ok(!src.includes(bad),bad);
 assert.ok(shell.includes("Dw20"),"the portal is drawn inside the drawing's own wrapper");
});

test("the portal never invents a Health ID and only knows male and female",()=>{
 for(const f of ["PatientPortal.tsx","PortalMore.tsx","PortalPublic.tsx","PortalAdminDrawn.tsx"]){
  const src=read(root+f);
  assert.ok(!/\bPP-\d{4,}/.test(src),f+": no sample patient record");
  assert.ok(!/intersex|non-binary|nonbinary/i.test(src),f);
 }
});

test("words given up in a form are gone, and a cancellation by the desk is told in both languages",()=>{
 const shell=read(root+"PatientPortal.tsx"),more=read(root+"PortalMore.tsx");
 // The words written about one document never open in the form of another.
 assert.match(shell,/setFormItem\(null\);setReason\(""\);setErr\(""\);c\.setCorrectionTarget\(""\);\}\} title=\{x\.reportMistake/);
 // A booking request that was closed forgets the appointment it was to move.
 assert.match(shell,/const close=\(\)=>\{setOpen\(false\);setErrors\(\{\}\);c\.setReschedule\(null\);setF\(/);
 assert.match(shell,/setReplying\(false\);setText\(""\);\}\} title=\{x\.reply\}/);
 assert.match(more,/APPOINTMENT_CANCELLED:\["Appointment cancelled by the hospital","Rendez-vous annulé par l'hôpital"\]/);
 assert.match(read("services/portal-core/src/main/java/org/medicuria/portal/PatientStore.java"),/status='CANCELLED' AND cancel_reason='BOOKING_CANCELLED'/);
});

test("a patient whose portal was never opened is told to ask the reception",async()=>{
 const {readFileSync}=await import("node:fs"),read=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
 assert.match(read("components/patient-portal/portal-core.tsx"),/code==="account_not_found"\)return <Empty icon="info">\{t\.notOpened\}/);
 assert.match(read("components/patient-portal/PatientPortal.tsx"),/lossCode==="account_not_found"\?lossCode:""/);
 assert.equal((read("lib/patient-portal/patient-i18n.ts").match(/notOpened:"/g)??[]).length,2);
});
