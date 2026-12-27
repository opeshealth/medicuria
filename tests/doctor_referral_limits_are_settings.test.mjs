/** The doctor's and the referrals' fixed limits are settings (27 December 2026), and no link leads to a module the hospital switched off. No PostgreSQL, Java or browser. */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n"),web=p=>file("apps/web/"+p);
const {parseHomeRules,HOME_RULES}=await import("../apps/web/lib/consultation/home-rules.ts");
const {ticketOfEarlierDay}=await import("../apps/web/lib/dashboards/doctor.mjs");
const {screenPath}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
const settings=JSON.parse(file("registers/facility-settings.d/doctor-and-referral-limits.json")),entry=k=>settings.find(s=>s.key===k);

test("every limit is a setting with today's number, in both languages, on the settings page",()=>{
 const page=web("lib/facility-configuration/facility-settings.json");
 const defaults={"m03.queue.oldTicketHours":6,"m02.followUps.reasonLookbackDays":90,"m02.followUps.lookbackDays":365,referral_reply_days_1:1,referral_reply_days_2:3,referral_reply_days_3:7};
 for(const [k,n] of Object.entries(defaults))assert.equal(Number(entry(k)?.default),n,k);
 assert.ok(entry("referral_settings_second_person").default,"two people unless the hospital says otherwise");
 for(const s of settings){for(const f of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(s[f]?.trim(),s.key+" "+f);assert.ok(page.includes('"'+s.key+'"'),s.key);}
});
test("the doctor's pages take the hospital's numbers; an older server or a wrong value leaves today's",()=>{
 assert.deepEqual({...HOME_RULES},{oldTicketHours:6,reasonLookbackDays:90,followUpLookbackDays:365});
 for(const b of [null,"x",{},{oldTicketHours:0,reasonLookbackDays:"90",followUpLookbackDays:5000}])assert.deepEqual(parseHomeRules(b),{...HOME_RULES});
 assert.deepEqual(parseHomeRules({oldTicketHours:12,reasonLookbackDays:30,followUpLookbackDays:730}),{oldTicketHours:12,reasonLookbackDays:30,followUpLookbackDays:730});
 const day=x=>new Date(x).toISOString().slice(0,10),now=Date.parse("2026-12-27T04:00:00Z"),row={state:"WAITING",queuedAt:"2026-12-26T20:00:00Z"};
 assert.equal(ticketOfEarlierDay(row,now,day),true,"eight hours, six by default");
 assert.equal(ticketOfEarlierDay(row,now,day,12),false,"the hospital waits twelve hours");
});
test("the database stamps the consent and the second person, reminds only urgent referrals, and can be undone",()=>{
 const up=file("services/referrals-core/db/migration/V570__m16_consent_urgent_reminders_settings.sql"),undo=file("services/referrals-core/db/undo/U570__m16_consent_urgent_reminders_settings.sql");
 for(const x of ["consent_required","consent_proof_id","register_setting_second_stamp","referral_settings_need_second","register_setting_changes_independent"]){assert.ok(up.includes(x),x);assert.ok(undo.includes(x),"undo "+x);}
 assert.match(up,/LIMIT 1\),true\)/,"no approved row means two people");
 const store=file("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralRegisterStore.java");
 assert.match(store,/if\(refuse\)throw new Problem\("form_consent_missing"\)/,"only the form's own setting refuses");assert.match(store,/URGENT_SINCE/);
 assert.match(up,/referral_setting_on\(NEW\.cell_id,NEW\.facility_id,'referral_form_consent_required'\)/);
 for(const x of ["escalation_second_stamp","escalation_needs_second","referral_escalations_independent","form_consent("]){assert.ok(up.includes(x),x);assert.ok(undo.includes(x),"undo "+x);}
 assert.equal(entry("referral_form_consent_required").default,0,"an update adds no stop");assert.equal(entry("referral_escalation_second_person").default,1);
 assert.ok(store.indexOf("CHANGE_KEY=")<store.indexOf("YES_NO_KEYS="),"declared before it is used");
 const words=web("lib/clinical/server-message.ts");assert.match(words,/form_consent_missing:p\("[^"]+",/);
});
test("the referral form follows the second-person setting, in the service and in the database",()=>{
 const up=file("services/referrals-core/db/migration/V571__m16_form_second_person.sql"),undo=file("services/referrals-core/db/undo/U571__m16_form_second_person.sql");
 assert.match(up,/referral_setting_on\(NEW\.cell_id,NEW\.facility_id,'referral_second_person'\)/);assert.match(up,/lock_timeout/);
 for(const x of ["register_step_second_stamp","register_steps_form_independent","form_second_person"]){assert.ok(up.includes(x),x);assert.ok(undo.includes(x),"undo "+x);}
 assert.match(file("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralRegisterStore.java"),/signs&&a\.id\(\)\.equals\(creator\)\|\|sends&&a\.id\(\)\.equals\(previous\)\)&&store\.secondPersonNow\(a\)/);
 const help=entry("referral_escalation_second_person");assert.match(help.helpEn,/Follow-up and closure/);assert.match(help.helpFr,/Suivi et cl\u00f4ture/);
});
test("the doctor's desk says when its settings were not read, and the phone keeps answering with the server of today",()=>{
 assert.match(web("components/dashboards/doctor/desk.ts"),/unread:true/);
 for(const p of ["OrdersPage.tsx","ResultsInbox.tsx"])assert.match(web("components/dashboards/doctor/"+p),/deskUnreadWords\(lang\)/,p);
 assert.match(file("apps/workforce-mobile/src/referrals/api.ts"),/mayEscalateAnswerClose !== false, \(\) => true\)/);
});
test("a link knows the module it opens, and a switched-off module gets no button on the doctor's, record and specialist pages",()=>{
 const src=web("lib/app-shell/link-on.ts");
 assert.match(src,/useModuleOn\(moduleOfLink\(target\)\)/);
 const wr=web("lib/app-shell/workforce-routes.mjs");assert.match(wr,/export function screenIdForHref/);
 const link=web("components/encounters/PatientTaskLink.tsx");
 assert.match(link,/if\(!on\)return className\?null:<>\{children\}<\/>;/);
 assert.match(web("components/dashboards/doctor/drawn/Kit.tsx"),/on=useLinkOn\(href\);\n if\(!on\)return null/);
 assert.match(web("components/dashboards/doctor/DoctorDashboard.tsx"),/on=useLinkOn\(asked\)/);
 const chart=web("components/consultation/ConsultationOverview.tsx");
 for(const m of ["M07","M08","M11","M12","M15","M16"])assert.ok(chart.includes('useModuleOn("'+m+'")'),m);
 assert.match(web("components/specialty/SpecialtyWorkbench.tsx"),/moduleOn\(o\[0\]\)/);
});
test("the module of a screen and of its address is the same; other addresses belong to no module",async()=>{
 const {moduleOfLink}=await import("../apps/web/lib/app-shell/link-on.ts");
 for(const id of ["M11-S02","M08-S03","M16-S02","M15-S03","M10-S03"]){assert.equal(moduleOfLink(id),id.slice(0,3));assert.equal(moduleOfLink(screenPath(id)),id.slice(0,3),id);}
 for(const x of [null,undefined,"","/workforce","/workforce/my-profile?tab=leave","P03-S01"])assert.equal(moduleOfLink(x),"",String(x));
});
test("the scope a referral setting is changed for comes with the read of the settings",async()=>{
 const api=file("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralRegisterApi.java");
 assert.match(api,/@GetMapping\("\/settings"\)[\s\S]{0,260}header\("X-Referral-Scope",ReferralApi\.commandScope\(who\)\)/);
 const route=web("app/api/referrals/proxy/[...segments]/route.ts"),at=route.indexOf('{"X-Referral-Scope":commandScope}'),rule=route.slice(route.lastIndexOf("...(",at),at);
 assert.match(rule,/route==="page"\|\|route==="register-settings"/);
 for(const s of settings.filter(s=>s.module==="M16"))assert.equal(s.web.write.scopeHeader,"X-Referral-Scope",s.key);
});
test("a referral form without a recorded consent warns, offers the page to record it, and can still be sent",async()=>{
 const say=async({missing,refuse,proofs,fail})=>{
  const old=globalThis.fetch;
  globalThis.fetch=async u=>{const p=String(u),json=b=>new Response(JSON.stringify(b),{status:200,headers:{"content-type":"application/json"}});
   if(/register-settings/.test(p))return fail?new Response("{}",{status:503}):json({settings:[{key:"referral_form_consent_required",value:refuse}],mayReadProofs:proofs});
   if(/registers\/rprep/.test(p))return json([{id:"11111111-1111-4111-8111-111111111111",screen:"rprep",status:"NEW",fields:{f1:"Laquintinie"},version:1,created_at:null,updated_at:null,...missing===undefined?{}:{consent_missing:missing}}]);
   if(/\/page/.test(p))return json({items:[],nextCursor:null});
   return json([]);};
  try{const {REFERRALS}=await import("../apps/web/components/drawn-support/register/connect-referrals.ts");const r=await REFERRALS.rprep.read();assert.equal(r.phase,"ready");return r.rows[0].warning;}
  finally{globalThis.fetch=old;}
 };
 const w=await say({missing:true,refuse:false,proofs:true});
 assert.equal(w.text.en,"No recorded consent for this hospital: record it now or go on.");assert.ok(w.text.fr);assert.match(w.link.href,/referral-preparation/);
 assert.equal((await say({missing:true,refuse:false,proofs:false})).link,undefined,"no button for a job that cannot record it");
 assert.doesNotMatch((await say({missing:true,refuse:true,proofs:true})).text.en,/go on/);
 assert.match((await say({missing:true,fail:true})).text.en,/go on/);
 assert.equal(await say({missing:false}),undefined);assert.equal(await say({}),undefined,"an older service says nothing");
});
