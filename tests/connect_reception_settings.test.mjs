// The reception desk follows the hospital's settings: where a patient is sent, how long a setting is kept, and the words about merging.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const OFFICE="apps/web/components/dashboards/office/";
const run=(code,out,args={})=>new Function(...Object.keys(args),stripTypeScriptTypes(code).replaceAll("export function","function")+`\nreturn ${out};`)(...Object.values(args));
const cut=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a);assert.ok(a>=0&&b>a,from);return text.slice(a,b);};

test("where the patient went is what the service says, not what was chosen",()=>{
 const sentTo=run(cut(read(OFFICE+"visit-job.ts"),"const FREE=","const same="),"sentTo");
 assert.equal(sentTo({admission:"QUEUED",paymentState:"NOT_REQUIRED"}),"triage");       // payment before the consultation is off
 assert.equal(sentTo({admission:"QUEUED",paymentState:"FEE_NOT_CONFIGURED"}),"triage");
 assert.equal(sentTo({admission:null,paymentState:"AWAITING_PAYMENT",paymentDeferred:true}),"cashier"); // emergencies do not skip payment here
 assert.equal(sentTo({admission:"AWAITING_PAYMENT",paymentState:null}),"cashier");
 assert.equal(sentTo({admission:"QUEUED",paymentState:"EMERGENCY_PAYMENT_DEFERRED",paymentDeferred:true}),"triage");
 for(const unread of [null,{admission:null,paymentState:null}])assert.equal(sentTo(unread),undefined);
 const toCashier=run(cut(read(OFFICE+"ReceptionPages.tsx"),"const toCashier=","const sentLine="),"toCashier");
 assert.equal(toCashier("SEND_TO_CASHIER","triage"),false);
 assert.equal(toCashier("EMERGENCY_PAY_LATER","cashier"),true);
 assert.equal(toCashier("SEND_TO_CASHIER",undefined),true);
});
test("a setting changed on the settings page reaches an open desk within a minute; a failed read keeps the last answer",async()=>{
 const code=cut(read(OFFICE+"reception-kit.tsx"),"const SETTINGS_KEPT_MS","/** The hospital's reception settings");
 let now=1e6,calls=0,answer={ok:true,data:{settings:[{key:"m01.reception.noAnswerButton",value:"HIDDEN"}]}};
 const get=run(code,"readReceptionSettings",{Date:{now:()=>now},getJson:async()=>{calls++;return answer;},RECEPTION_DEFAULTS:{preparation:{en:"",fr:""}},optionsOf:()=>null,localeOk:(_v,d)=>d});
 assert.equal((await get()).noAnswerButton,false);
 answer={ok:true,data:{settings:[{key:"m01.reception.noAnswerButton",value:"SHOWN"}]}};
 now+=30_000;assert.equal((await get()).noAnswerButton,false);assert.equal(calls,1);
 now+=31_000;assert.equal((await get()).noAnswerButton,true);assert.equal(calls,2);
 answer={ok:false};now+=61_000;assert.equal((await get()).noAnswerButton,true);
 assert.match(read(OFFICE+"reception-kit.tsx"),/setInterval\(read,SETTINGS_KEPT_MS\)/);
});
test("a merge is said to be decided by the records office: one or two persons is the hospital's setting",()=>{
 for(const f of [OFFICE+"ReceptionWorkflows.tsx",OFFICE+"ReceptionPages.tsx","apps/workforce-mobile/src/drawn/wire/reception/records.ts"])
  for(const line of read(f).split("\n"))if(/merge|fusion/i.test(line))assert.doesNotMatch(line,/(second|another) person[^.;|]{0,30} decides|(seconde|autre) personne[^.;|]{0,30} décide/i,f);
});
test("both registration forms start with the hospital's first language",()=>{
 for(const f of ["apps/web/components/registry/RegistrationForm.tsx","apps/web/components/dashboards/doctor/drawn/PatientActions.tsx"])
  assert.match(read(f),/value=\{v\.language\|\|registrationLanguage\}/,f);
});
test("the portal: the death setting reaches the service, and no request is offered where the hospital takes none",()=>{
 assert.match(read("deploy/synthetic/compose.yaml"),/MEDICURIA_PORTAL_SETTING_DEATH_CLOSES_ACCESS: "\$\{MEDICURIA_PORTAL_SETTING_DEATH_CLOSES_ACCESS:-true\}"/);
 assert.match(read("apps/web/components/patient-portal/PatientPortal.tsx"),/label=\{x\.askSlot\} disabled=\{notTaken\}/);
});
test("sex is always required at registration: no switch can turn it off",()=>{
 assert.doesNotMatch(read("registers/facility-settings.d/workflow-rules.json"),/REGISTRATION_SEX_REQUIRED/);
 assert.doesNotMatch(read("apps/web/lib/facility-configuration/facility-settings.json"),/REGISTRATION_SEX_REQUIRED/);
 assert.doesNotMatch(read("apps/web/lib/facility-configuration/workflows.json"),/REGISTRATION_SEX_REQUIRED/);
 assert.doesNotMatch(read("services/clinical-core/src/main/java/org/medicuria/registration/RegistrationJdbc.java"),/WorkflowRule/);
});
test("portal settings: a second person is a setting, on by default, and never for that rule itself",()=>{
 const sql=read("services/portal-core/db/migration/V1573__m18_portal_settings_by_one_person_is_a_setting.sql");
 assert.match(sql,/single_person_allowed/);assert.match(sql,/setting_changes_other_person_decides/);assert.match(sql,/settingsSecondPerson/);
 assert.ok(read("services/portal-core/db/undo/U1573__m18_portal_settings_by_one_person_is_a_setting.sql").includes("single_person_allowed"));
 // Until the hospital decides the database asks for two people itself: what the service or the installation says is not read.
 assert.match(sql,/NEW\.single_person_allowed:=COALESCE\(NOT second_person,false\);/);
 for(const f of ["deploy/synthetic/compose.yaml","services/portal-core/src/main/resources/application.yml"])assert.doesNotMatch(read(f),/SETTINGS_SECOND_PERSON/,f);
 const s=JSON.parse(read("registers/facility-settings.d/portal-admin.json")),row=(Array.isArray(s)?s:s.settings).find(x=>x.key==="m18.settingsSecondPerson");
 assert.equal(row.default,true);
});
test("appointments are written in the date and time format of the hospital profile",()=>{
 const page=read("apps/web/components/scheduling/SchedulingWorkbench.tsx");
 assert.doesNotMatch(page,/clockLang/);
 assert.match(page,/const when=\(iso:string\)=>showDateTime\(iso,hospital\.values,/);
 assert.match(page,/const hhmm=\(iso:string\)=>showDateTime\(iso,hospital\.values,\{noZone:true,part:"time"\}/);
});
test("appointments or arrivals switched off: other pages offer no step of them and read nothing of them",()=>{
 const W="apps/web/components/",off=(f,...marks)=>{const s=read(W+f);for(const m of marks)assert.ok(s.includes(m),f+": "+m);};
 off("registry/PatientIdentityPanel.tsx",'{booking&&<Link className={s.primary} href={screenPath("M02-S02")}','{arrivals&&<Link className={s.secondary} href={screenPath("M03-S01")}');
 off("registry/RegistrationForm.tsx",'{booking&&<Link className={ps.secondary} href={screenPath("M02-S02")}','{arrivals&&<Link className={ps.secondary} href={screenPath("M03-S01")}');
 off("scheduling/SchedulingWorkbench.tsx",'{arrivals&&<Link className="button-secondary" href={screenPath("M03-S01")}');
 off("triage/ConsultationQueue.tsx",'{booking&&<PatientTaskLink screen="M02-S02"');
 off("dashboards/doctor/drawn/ResultReviewDrawer.tsx",'{booking&&<PatientTaskLink screen="M02-S04"');
 off("dashboards/doctor/drawn/DoctorWorkday.tsx","booking?apptUrl:null");
 off("dashboards/doctor/DoctorDashboard.tsx",'{booking&&<section id="doctor-followups"','{booking&&<section className={styles.chartCard} aria-labelledby="doctor-chart-hours"');
 off("consultation/ConsultationOverview.tsx",'if(booking)void fetchStatus("/api/scheduling/proxy/follow-ups','{booking&&<li className="cvw-step">{overButton("followup"');
 off("dashboards/doctor/drawn/ReportSheet.tsx",'filter(k=>booking||k!=="follow")');
});
test("the patient app offers no booking where the hospital takes none",()=>{
 assert.match(read("apps/patient-mobile/ported/copy.ts"),/noBooking/);
 assert.ok((read("apps/patient-mobile/ported/screens.tsx").match(/useBookingTaken\(/g)??[]).length>=3);
});
test("the archive says in words that a document cannot be released while the patient portal is switched off",()=>{
 const s=read("apps/web/components/records/connections-21.ts");
 assert.match(s,/actCheck:\{a1:async\(_row,lang\)=>moduleOn\("M18"\)\?\{notes:\[\]\}:\{notes:\[\],stop:/);
 assert.doesNotMatch(read("docs/drawings/23-control-panel.html"),/sex_required/);
});
test("an access to a patient's record: two people as shipped, stamped by the database, and never for oneself",()=>{
 const sql=read("services/portal-core/db/migration/V1575__m18_access_by_one_person_is_a_setting.sql"),java=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java");
 const s=JSON.parse(read("registers/facility-settings.d/portal-admin.json")).find(x=>x.key==="m18.accessSecondPerson");
 assert.equal(s.default,true);assert.match(s.helpEn,/Risk:/);assert.match(s.helpFr,/Risque :/);
 assert.match(sql,/s\.setting_key='m18\.accessSecondPerson'[^;]*LIMIT 1\),false\)/,"nothing decided: two people");
 assert.match(sql,/IN\('m18\.settingsSecondPerson','m18\.resultsSecondPerson','m18\.accessSecondPerson'\) THEN NEW\.single_person_allowed:=false/);
 for(const step of ["reinstate","verify","activate"])assert.match(sql,new RegExp(step+"_single_person_allowed IS TRUE AND "+step+"_not_own IS TRUE"));
 assert.equal(sql.match(/portal_own_access_denied/g).length,2);
 assert.equal(java.match(/decidesAccess\(actor,alone,v\.notOwnAccess\(\),/g).length,3,"reopen, check, put in force");
 for(const f of ["ProxyAccessWorkbench","PortalStaffDesk"])assert.match(read("apps/web/components/patient-portal/"+f+".tsx"),/notOwn\?\{notOwnAccess:true\}/,f);
 const steps=JSON.parse(read("apps/web/lib/facility-configuration/workflows.json")).find(w=>w.id==="portal").steps;
 assert.ok(steps.find(x=>x.id==="family").settings.includes("m18.accessSecondPerson"));
});
