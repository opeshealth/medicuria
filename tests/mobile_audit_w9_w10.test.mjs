/**
 * The phone apps: the staff app works offline and says states in words, the patient app uses the real patient routes, and both keep
 * sizes, colours and language. Reads source files only.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");

test("W10-07: the staff app has no early warning score calculator; it is the real offline work app again",()=>{
 const ui=read("packages/mobile-runtime/ui/StaffHome.tsx");
 for(const bad of ["computeNews2","NEWS2","useState('16')","useState('98')","useState('36.8')"])assert.ok(!ui.includes(bad),bad);
 assert.ok(ui.includes("readHeads")&&ui.includes("createCommand"),"the M38 queue screens are back");
 assert.ok(!ui.includes("t.idempotency"),"the duplicate-request key is not shown (W10-06)");
});

test("W10-06: the offline queue shows words, not states or duplicate-request keys, and links to the web conflict review",()=>{
 for(const app of ["apps/staff-mobile","apps/patient-mobile"]){
  const ui=read(app+"/OfflinePanel.tsx");
  assert.ok(!ui.includes("r.idempotencyRef"),app);
  assert.ok(!/\{r\.state\}/.test(ui),app);
  // Words, never the code: the patient panel uses the EN/FR label tables (audit OS-04 / PM-09); the staff panel still uses words().
  assert.ok(ui.includes("t.states[r.state]")&&(ui.includes("words(r.operationType)")||ui.includes("codeLabel('operation', r.operationType")),app);
  assert.ok(ui.includes('accessibilityRole="link"')&&ui.includes("Linking.openURL")&&ui.includes("/workforce/offline/synchronization-conflict-review"),app);
  assert.ok(ui.includes("u.protocol === 'https:'"),app+": only an https origin is linked");
 }
});

test("W10-10: the locked shells say why in words, never NAVIGATION_LOCKED or other reason codes",()=>{
 for(const app of ["apps/staff-mobile","apps/patient-mobile"]){
  const ui=read(app+"/App.tsx");
  assert.ok(!ui.includes('"":"NAVIGATION_LOCKED"'),app);
  assert.ok(ui.includes('lockReason(locale,"NAVIGATION_LOCKED")')&&ui.includes("NAVIGATION_LOCKED:{en:"),app);
  assert.ok(!/\{clinicalAction\.reason\}/.test(ui)&&!/\{queueStatus\.reason\}/.test(ui),app);
 }
});

test("W9-07: the patient app uses the real patient routes, books and messages, lists only granted dependants, and says what is web-only",()=>{
 const ui=read("packages/mobile-runtime/ui/PatientHome.tsx");
 for(const route of ["'home'","'appointments'","'appointments/services'","'threads'","'messages'","'read'","'record'","'time-zone'"])assert.ok(ui.includes(route),route);
 for(const bad of ["'/proxy/grants'","`/records","toLocaleString(","TextInput accessibilityLabel={t.proxy"])assert.ok(!ui.includes(bad),bad);
 assert.ok(ui.includes("proxySubjects")&&ui.includes("teamCode: d.teamCode"));
 assert.ok(ui.includes("Bills, preferences and correction requests are in the patient portal on the web"));
 const root=read("apps/patient-mobile/Root.tsx");
 assert.ok(root.includes("id: 'messages'"));
});

test("ac03920fc regression: the real sign-in runtime with per-service token exchange (portal audience included) is back",()=>{
 const index=read("packages/mobile-runtime/src/index.ts");
 assert.ok(index.includes('export * from "./controller.ts"')&&index.includes('export * from "./oidc.ts"'));
 assert.ok(!index.includes("token_exchange_requires_backend"));
 const controller=read("packages/mobile-runtime/src/controller.ts");
 assert.ok(controller.includes("exchangeFor(this.d.http, ep.value, c.oidc, session.value, c.portalAudience)"));
 const home=read("packages/mobile-runtime/ui/PatientHome.tsx");
 assert.ok(home.includes("controller.portal()")&&!home.includes("portalApi()"));
 const card=read("packages/mobile-runtime/ui/SessionCard.tsx");
 assert.ok(card.includes("verificationCode")&&card.includes("t.errors[s.error]"),"enrolment code shown; errors in words");
});

test("MOB-01..05, I18N-06: one token palette, 48 px chips, no 12-13 px text, 8 px radius, status on every tab, saved language",()=>{
 const kit=read("packages/mobile-runtime/ui/kit.tsx");
 assert.ok(kit.includes("from '../../ux-core/src/tokens.ts'")&&!/'#[0-9A-Fa-f]{6}'/.test(kit),"kit colours come from ux-core tokens");
 assert.ok(!/fontSize: 1[0-3]\b/.test(kit)&&!/borderRadius: 1\d/.test(kit));
 assert.ok(kit.includes("TOUCH = typography.bedsideTouchPx")&&kit.includes("numberOfLines={2}"));
 for(const app of ["apps/staff-mobile","apps/patient-mobile"]){
  const root=read(app+"/Root.tsx");
  assert.ok(root.includes("OfflineStatusLine")&&root.includes("useSavedLocale(AsyncStorage"),app);
  assert.ok(!/fontSize: 1[0-3]\b/.test(root),app);
  assert.ok(!read(app+"/OfflinePanel.tsx").includes("borderRadius: 12"),app);
 }
});
