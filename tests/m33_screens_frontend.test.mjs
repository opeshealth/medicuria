/**
 * Access requests, sessions and the access audit on the web: every state in both languages, and an unread session list is never "nobody
 * signed in".
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const ui=read("apps/web/components/identity-and-access/ScreensWorkbench.tsx");
const route=read("apps/web/app/api/identity-and-access/screens/[...segments]/route.ts");
const page=read("apps/web/components/identity-and-access/M33Workstation.tsx");
test("M33-S01/S02/S04/S06/S07 and G-S09 are in the canonical register and routed",()=>{
 const reg=JSON.parse(read("registers/canonical-screens.json")).screen_register.map(x=>x.id);
 for(const id of ["M33-S01","M33-S02","M33-S04","M33-S06","M33-S07","G-S09"])assert.ok(reg.includes(id),id);
 for(const id of ["M33-S01","M33-S02","M33-S04","M33-S06","M33-S07"]){assert.ok(page.includes(id),id);assert.ok(ui.includes(id),id);}
});
test("workbench: EN/FR, loading/empty/error/forbidden/signin, confirmations, no unlabeled controls",()=>{
 for(const s of ["loading","signin","forbidden","error","none:","fr:{","useConfirmDialog","<AccessFrame",
  "confirmVerify","confirmApprove","confirmBgRevoke","bgAck","sessionsEmpty","noProcedures","bgNoEligible","rolesNone"])
  assert.ok(ui.includes(s),s);
 // The decision form opens in InFrontDialog, which names itself with aria-labelledby (kit/InFrontDialog.tsx).
 assert.ok(ui.includes("aria-labelledby")||ui.includes("<InFrontDialog"),"decision dialog is labelled");
 assert.ok(!/onClick=\{\(\)=>\{\}\}/.test(ui));
 assert.ok(!/<nav|aria-current|slice\(0,8\)/.test(ui),"no in-page menu and no identifier fragments");
});
test("route is server-side, CSRF/origin guarded, identity only from the verified session, no secrets",()=>{
 for(const s of ["opsCheckOrigin","opsCheckCsrf","resolveAdminIdentity","m33_not_configured","rejectUnauthorized:true","MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL"])
  assert.ok(route.includes(s),s);
 assert.ok(!/adminId\s*:\s*body|body\.adminId/.test(route));
});

test("S07 audit panel: EN/FR states, verified/broken chain, redacted, read-only",()=>{
 for(const s of ["break-glass-audit","bgAuditLoading","bgAuditForbidden","bgAuditError","bgAuditEmpty","chainOk","chainBroken","linkOk","hashOk"])
  assert.ok(ui.includes(s),s);
 assert.equal((ui.match(/bgAuditForbidden:/g)||[]).length,2,"EN and FR");
 assert.equal((ui.match(/chainBroken:/g)||[]).length,2,"EN and FR");
 assert.ok(!ui.includes('"POST","break-glass-audit"'));
});

test("both emergency access forms ask for the PIN where the hospital does, and send none where it does not",()=>{
 assert.match(route,/"break-glass-eligible"\)\s*return out\(200,\{\.\.\.result\.body,pinRequired:await breakGlassPinRequired\(signinBackChannel\(\)\)\}\)/);
 for(const text of [ui,read("apps/web/components/dashboards/doctor/drawn/PatientActions.tsx")]){
  assert.match(text,/setAskPin\([^;]*pinRequired!==false\)/);assert.match(text,/\{askPin&&</);assert.match(text,/acknowledged:true,\.\.\.\(askPin\?\{pin/);
 }
 for(const code of ["pin_required","pin_refused","pin_locked","pin_check_unavailable"])assert.ok(read("apps/web/components/identity-and-access/AccessFrame.tsx").includes(" "+code+":["),code);
});

test("an empty session list never reads as nobody signed in",()=>{
 const drawn=read("apps/web/lib/identity-and-access/admin-it/bindings/sessions.ts");
 for(const text of [ui,drawn]){assert.ok(text.includes("so people may be signed in now."));assert.ok(text.includes("des personnes peuvent donc être connectées en ce moment."));}
 assert.ok(!ui.includes("appears here as soon as"));
 assert.ok(read("apps/web/components/identity-and-access/admin-it/Register.tsx").includes("bi(BINDINGS[page]?.none,lang)||t.nothing"));
});

test("the right asked for in an emergency is shown in words on both forms, English and French",async()=>{
 const {stateWord}=await import("../apps/web/components/reliability/state-words.ts"),code="clinical:emergency-patient-access";
 assert.equal(stateWord("en",code),"Open this patient’s record in an emergency");assert.equal(stateWord("fr",code),"Ouvrir le dossier de ce patient en urgence");
 assert.match(read("apps/web/components/dashboards/doctor/drawn/PatientActions.tsx"),/\{stateWord\(lang,p\)\}<\/label>/);
 assert.match(ui,/k==="permissions"\?stateWord\(lang,v\)/);
});
