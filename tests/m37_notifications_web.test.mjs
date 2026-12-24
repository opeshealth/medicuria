/**
 * Messages and alerts on the web: only documented routes, honest delivery states, scheduling limits, and no patient content or recipient
 * named.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const proxy=read(root+"app/api/operations/proxy/[...segments]/route.ts");
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

function patterns(){
 const start=proxy.indexOf("const m37Queue="),end=proxy.indexOf("const mortuaryList=");
 assert.ok(start>0&&end>start,"M37 route patterns present");
 const uuid=proxy.match(/const uuid="([^"]+)";/)[1];
 return new Function("uuid",proxy.slice(start,end)+";return {m37Queue,m37Inbox,m37Item,m37Ack,m37Writes,m37Preferences,m37Redrive,m37Settings,m37Schedule};")(uuid);
}

test("the operations proxy allows exactly the documented M37 connector routes", () => {
 const p=patterns();
 assert.ok(p.m37Queue.test("connectors/M37/queue"));
 assert.ok(p.m37Inbox.test("connectors/M37/inbox")&&!p.m37Inbox.test("connectors/M37/inbox/"+ID));
 assert.ok(p.m37Item.test("connectors/M37/"+ID+"/attempts")&&p.m37Item.test("connectors/M37/"+ID+"/receipts"));
 assert.ok(p.m37Ack.test("connectors/M37/"+ID+"/acknowledge"));
 for (const w of ["templates","templates/activate","escalations/sweep","unconfirmed/sweep","dispatch"]) assert.ok(p.m37Writes.test("connectors/M37/"+w), w);
 assert.ok(p.m37Preferences.test("connectors/M37/preferences"));
 assert.ok(p.m37Redrive.test("connectors/M37/"+ID+"/redrive")&&p.m37Settings.test("connectors/M37/settings")&&p.m37Settings.test("connectors/M37/allocation")&&p.m37Settings.test("connectors/M37/limits"));
 assert.ok(p.m37Settings.test("connectors/M37/settings/critical-acknowledgement-note")&&!p.m37Settings.test("connectors/M37/settings/critical-acknowledgement-note/x"));
 assert.ok(p.m37Schedule.test("connectors/M37/"+ID+"/schedule"));
 // the HMAC-authenticated provider callback and anything else must never be reachable from the browser
 for (const bad of ["provider-callbacks/M37/p/c/f","connectors/M37/","connectors/M37/queue/x","connectors/M38/queue","connectors/M37/"+ID,"connectors/M37/not-a-uuid/attempts","connectors/M37/templates/../x","connectors/M37/preferences/x","connectors/M37/"+ID+"/schedule/x","connectors/M37/not-a-uuid/schedule","connectors/M37/settings/x","connectors/M37/"+ID+"/redrive/x","connectors/M37/not-a-uuid/redrive"]) {
  for (const re of Object.values(p)) assert.ok(!re.test(bad), bad);
  assert.ok(!p.m37Schedule.test(bad), bad);
 }
});

test("methods are bound to the routes: PUT only for preferences, 204 handled, CSRF and origin on every write", () => {
 // Updated 2026-12-19: per-type notification preferences are also saved with PUT (m37TypePreferences, cf543aaef).
 assert.ok(proxy.includes('if(method==="PUT")return m37Preferences.test(path)||m37TypePreferences.test(path)||m37Settings.test(path)||m29Profile.test(path);'));
 // redrive is POST only, settings are GET/PUT only; neither is reachable by the wrong verb
 const p=patterns();
 assert.ok(proxy.includes("m37Redrive.test(path)||m37Schedule.test(path)||m37Writes.test(path)")&&!/if\(method==="(?:GET|PUT)"\)return[^\n]*m37Schedule/.test(proxy)&&!/if\(method==="GET"\)return[^\n]*m37Redrive/.test(proxy));
 assert.ok(proxy.includes("export async function PUT"));
 assert.ok(proxy.includes('method!=="GET"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))'));
 assert.ok(proxy.includes("upstream.status===204"));
 assert.ok(proxy.includes('redirect:"error"')&&proxy.includes("Cache-Control"));
 // queue filters are validated before they are forwarded
 for (const needle of ['"invalid_state"','"invalid_cursor"',"isoInstant.test(afterAt)"]) assert.ok(proxy.includes(needle), needle);
 // the existing module list/transition routes were not widened
 assert.ok(proxy.includes('const moduleIds="M(?:21|22|23|25|29|31|37)"'));
});

test("all four canonical M37 screens render the live bilingual workstation", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M37").map(s=>s.id).sort();
 assert.deepEqual(canon,["M37-S01","M37-S02","M37-S03","M37-S04"]);
 for (const id of canon) assert.ok(ui.includes('"'+id+'"'), id);
 assert.ok(page.includes('screen.module==="M37"')&&page.includes("<NotificationWorkbench"));
 assert.ok(page.indexOf('screen.module==="M37"')<page.indexOf("opsCatalog.modules.find"),"M37 is routed before the generic workbench");
 for (const marker of ["Français","screenLabel(screen,lang)",'aria-live="polite"','role="status"','role="alert"',"htmlFor=",'aria-haspopup="dialog"',"<DetailPanel","lang={lang}",'loading:"Loading"','loading:"Chargement"',"{t.loading}"]) assert.ok(ui.includes(marker), marker);
 for (const call of ['"connectors/M37/queue"',"/attempts","/receipts","/acknowledge",'"connectors/M37/templates"','"connectors/M37/templates/activate"','"connectors/M37/preferences"','"connectors/M37/escalations/sweep"','"connectors/M37/unconfirmed/sweep"','"connectors/M37/dispatch"','"connectors/M37/settings"',"/redrive"]) assert.ok(ui.includes(call), call);
});

test("S01 and S02 show the signed-in person's own messages without naming a recipient, in EN and FR", () => {
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx"),inbox=read(root+"components/notifications/PersonalInbox.tsx");
 assert.ok(ui.includes('personal=screen==="M37-S01"||screen==="M37-S02"')&&ui.includes("{personal&&<PersonalInbox api={api}"));
 assert.ok(ui.includes('state==="forbidden"&&!(personal&&inbox)'),"a refusal of the staff queue does not hide the personal inbox, and shows when there is none");
 assert.ok(inbox.includes('"connectors/M37/inbox"')&&!/recipient/i.test(inbox));
 assert.ok(inbox.includes('m.state==="DELIVERED"||m.state==="ESCALATED"||(Boolean(m.local_escalated_at)&&m.state!=="ACKNOWLEDGED")'),"only what the server accepts can be acknowledged");
 const share=read(root+"components/notifications/ProviderShare.tsx"),part=l=>[...share.match(new RegExp("\\n "+l+":\\{(.*)\\}"))[1].matchAll(/(?:^|",)([a-z]+):"/g)].map(m=>m[1]);
 assert.deepEqual(part("en"),part("fr"));assert.ok(part("en").length>=11&&ui.includes('screen==="M37-S03"&&cfg&&<><ProviderShare'));
 assert.ok(inbox.includes("M11-S08")&&inbox.includes("M11-S09"));
 const keys=l=>[...inbox.match(new RegExp("\\n "+l+":\\{(.*)\\}"))[1].matchAll(/(?:^|",)([a-z]+):"/g)].map(m=>m[1]);
 assert.deepEqual(keys("en"),keys("fr"));assert.ok(keys("en").length>=17);
 assert.ok(inbox.includes("does not acknowledge a critical result")&&inbox.includes("n'acquitte pas un résultat critique"));
});

test("the UI keeps delivery states honest and sends no scope or clinical content", () => {
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 assert.ok(!/tenantId|facilityId|cellId|actorId/.test(ui));
 assert.ok(ui.includes("Sent means the delivery service accepted")&&ui.includes("None of these is a clinical review"));
 assert.ok(ui.includes('x-synq-ops-csrf')&&ui.includes('credentials:"same-origin"'));
 // acknowledgement is offered only for delivered or escalated notifications (the server enforces the same rule)
 assert.ok(ui.includes('["DELIVERED","ESCALATED"].includes(sel.state)'));
 // dead-lettered events are called out for a person, never shown as delivered
 assert.ok(ui.includes("t.dead")&&ui.includes("DEAD_LETTERED"));
 // a restricted-content consent cannot be set without an opt-in
 assert.ok(ui.includes("optedIn:f.opted,allowRestricted:f.opted&&f.restricted"));
});

test("UI states are exactly the database notification_jobs.state CHECK (no BOUNCED/CANCELLED)", () => {
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 const ui_states=[...ui.match(/const STATES=\[([^\]]+)\]/)[1].matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]);
 const sql=read("services/operations-core/db/migration/V014__m37_delivery_reliability.sql");
 const check=sql.match(/ADD CONSTRAINT notification_jobs_state_check CHECK\(state IN\s*\(([^)]+)\)\)/)[1];
 const db_states=[...check.matchAll(/'([A-Z_]+)'/g)].map(m=>m[1]);
 assert.deepEqual([...ui_states].sort(),[...db_states].sort());
 assert.ok(!ui_states.includes("BOUNCED")&&!ui_states.includes("CANCELLED"));
 // no later migration may redefine the constraint without this test being revisited
 const ops=readdirSync("services/operations-core/db/migration").filter(f=>/^V\d+__/.test(f)&&read("services/operations-core/db/migration/"+f).includes("notification_jobs_state_check"));
 assert.deepEqual(ops,["V014__m37_delivery_reliability.sql"]);
 // the failures view offers only states that exist and are failure-like, and the server (not the browser) filters
 const fail=[...ui.match(/const FAILURE_STATES=\[([^\]]+)\]/)[1].matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]);
 assert.ok(fail.every(x=>db_states.includes(x)));
 // The only rows.filter( allowed is "select all" for bulk acknowledgement (commit 41a08e2e0): it picks ids to tick,
 // it never hides rows, so the list shown is still exactly what the server returned.
 const selectAll='rows.filter(j=>["DELIVERED","ESCALATED"].includes(j.state)).map(j=>j.item_id)';
 assert.ok(!ui.split(selectAll).join("").includes("rows.filter("));
 // the Java service validates the same set
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java");
 const jstates=[...java.match(/Set<String> STATES=Set\.of\(([^)]+)\)/)[1].matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]);
 assert.deepEqual([...jstates].sort(),[...db_states].sort());
});

test("schedule UI: S02 queued only, future-and-30-day validation, confirmation, EN/FR, exact endpoint body", () => {
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(ui.includes('"/schedule"')||ui.includes('/schedule"'));
 assert.ok(ui.includes('screen==="M37-S02"&&sel.state==="QUEUED"')&&ui.includes('<FacilityDateTimeInput id="sch-at"'));
 assert.ok(ui.includes("SCHEDULE_MAX_DAYS=30")&&ui.includes("d.getTime()<=now")&&ui.includes("now+SCHEDULE_MAX_DAYS*86400000"));
 assert.ok(ui.includes("{at:d.toISOString()}"));
 assert.ok(ui.includes("ask({title:t.schedule,message:t.scheduleConfirm"));
 for (const k of ["scheduleAt","schedule","scheduleInvalid","scheduleConfirm","confirmRedrive","confirmDispatch","confirmSweep"]) assert.equal(ui.split(k+":").length-1,2,k+" present in EN and FR");
 // dangerous actions are confirmed before they are sent
 for (const needle of ["message:t.confirmRedrive","message:t.confirmDispatch","message:t.confirmSweep"]) assert.ok(ui.includes(needle), needle);
 // the primary S04 action (resolve a failure) also lets the accountable owner acknowledge an escalated item
 assert.ok(ui.includes('(screen==="M37-S02"||screen==="M37-S04")'));
});

test("one notification opens on its own page for every role, and the list links to it",async()=>{
 const {readFileSync}=await import("node:fs");const at=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
 const page=at("app/workforce/clinical/[screenId]/page.tsx"),list=at("components/dashboards/doctor/drawn/DoctorNotifications.tsx");
 const branch=page.slice(page.indexOf('if(screenId==="M37-S01"||screenId==="M37-S02")'));
 const answer=branch.slice(0,branch.indexOf("<InboxNotificationDetail"));
 assert.ok(answer.length<700,"the detail is answered in the first notifications branch, which every request of these addresses takes");
 assert.match(answer,/if\(notification===undefined\)return <DoctorNotifications\/>;/);
 assert.match(answer,/!validRecordId\.test\(notification\)\)notFound\(\);/);
 assert.equal(page.split("<InboxNotificationDetail").length,2,"answered once");
 assert.match(list,/href=\{notificationHref\(pick\.id\)\}>\{t\.details\}/);
 assert.match(list,/if\(!wanted\)return;setChosen\(wanted\)/,"the bell opens the chosen notification for every role");
});

test("M37: the loading label is localized, one language at a time",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/notifications/NotificationWorkbench.tsx",import.meta.url),"utf8");
 for(const glued of ["Loading / Chargement"])assert.ok(!src.includes(glued),"no hard-coded bilingual label: "+glued);
 assert.match(src,/<StateMessage kind="loading" message=\{t\.loading\}\/>/,"the loading state uses the dictionary");
 for(const key of ["loading"]){
  assert.match(src,new RegExp(' en:\\{language:"Language",refresh:"Refresh",[^\\n]*\\b'+key+':"'),"English defines "+key);
  assert.match(src,new RegExp(' fr:\\{language:"Langue",refresh:"Actualiser",[^\\n]*\\b'+key+':"'),"French defines "+key);
 }
});
test("M37-S03 shows only whether receipt keys are set; the proxy reads that status and nothing writes it",()=>{
 const proxy=readFileSync("apps/web/app/api/operations/proxy/[...segments]/route.ts","utf8");
 const ui=readFileSync("apps/web/components/notifications/NotificationWorkbench.tsx","utf8");
 assert.ok(proxy.split(/\r?\n/).some(l=>l.startsWith("extraGet.push(")&&l.includes("M37")&&l.endsWith("receipt-keys$/);")),"read-only route");
 assert.ok(!/m37Settings=.*receipt-keys/.test(proxy),"never writable");
 for(const s of ['"connectors/M37/receipt-keys"',"Receipt keys are set","Les clés de reçu sont définies","Receipt keys are not set","Les clés de reçu ne sont pas définies"])assert.ok(ui.includes(s),s);
});

test("M37-S03 role routes: proxy allows read/propose/activate only, and the form keeps the two-person rule server-side", () => {
 const start=proxy.indexOf("const m37RoleRoutes="),end=proxy.indexOf("extraGet.push(m37RoleRoutes);");
 assert.ok(start>0&&end>start,"role route patterns present");
 const {r,a}=new Function(proxy.slice(start,end)+";return {r:m37RoleRoutes,a:m37RoleActivate};")();
 assert.ok(r.test("connectors/M37/role-routes")&&a.test("connectors/M37/role-routes/activate"));
 for (const bad of ["connectors/M37/role-routes/","connectors/M37/role-routes/x","connectors/M37/role-routes/activate/x","connectors/M38/role-routes"]) assert.ok(!r.test(bad)&&!a.test(bad),bad);
 assert.ok(proxy.includes("extraGet.push(m37RoleRoutes);")&&!proxy.includes("extraGet.push(m37RoleActivate"));
 const ui=read(root+"components/notifications/RoleRoutes.tsx"),wb=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(wb.includes("<RoleRoutes api={api} lang={lang}/>"));
 assert.ok(ui.includes('"connectors/M37/role-routes/activate"')&&ui.includes('"maker_checker_required"'));
 // no client-side shortcut: the form never sends an approver or a status
 assert.ok(!/approvedBy\s*:/.test(ui.slice(ui.indexOf("const propose"))));
 for (const k of ["heading","propose","activate","twoPeople","none"]) assert.ok(/fr:\{heading:"Qui reçoit les messages envoyés à un rôle"/.test(ui)&&ui.includes(k+":"),k);
});

test("M37-S03 says when a list of receivers names nobody who works here, and offers the correction (EN and FR)", () => {
 const ui=read(root+"components/notifications/RoleRoutes.tsx");
 assert.ok(ui.includes('stranger:"This list names nobody who works here"')&&ui.includes('stranger:"Cette liste ne nomme personne qui travaille ici"'));
 assert.ok(ui.includes('known.filter(x=>x.status==="ACTIVE"&&x.namesNobody===true)')&&ui.includes("onClick={()=>correct(x.roleKey)}"),"only a certain answer of the server is shown");
 const s=read("services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java");
 assert.ok(s.includes("working(granted(a,listed),staff)")&&s.includes("if(strangers||target.isEmpty())target.addAll(holders)"),"strangers are passed over and the jobs of the role are told");
});

test("M37-S03 names receivers without typed ids, sets the critical note rule, and reception says when nobody is named (EN and FR)", () => {
 const ui=read(root+"components/notifications/RoleRoutes.tsx"),note=read(root+"components/notifications/CriticalNoteRule.tsx"),wb=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(ui.includes('scheduling<Row[]>("GET","resources"')&&ui.includes("useStaffDirectory()")&&ui.includes('"RECORDS_OFFICE"'));
 const part=l=>{const from=ui.indexOf("\n "+l+":{heading:");return [...ui.slice(from,ui.indexOf("Record<string,string>}",from)).matchAll(/(?:\{|",\s*)([a-zA-Z]+):["(]/g)].map(m=>m[1]);};
 assert.ok(part("en").includes("notNamed"));assert.deepEqual(part("en"),part("fr"));
 assert.ok(note.includes("settings/critical-acknowledgement-note")&&note.includes("{rule,expectedRevision:revision}")&&wb.includes("<CriticalNoteRule "));
 const pages=read(root+"components/dashboards/office/ReceptionPages.tsx"),desk=read(root+"components/dashboards/office/ReceptionDesk.tsx");
 for (const k of ["heldAny","heldNoReceiver","heldNobodyOnDuty","msgHeld"]) assert.equal(pages.split(k+":\"").length-1,2,k+" present in EN and FR"); // the defined texts, not a use of the word before a colon
 assert.equal(desk.split("alertHeld:\"").length-1,2);assert.ok(desk.includes('setSt("unsure");const seen=await alertOutcome(item?.id);setSt(seen==="told"?"sent":seen);'),"alerted is said only after delivery");
});

test("M37-S03 role route form validation mirrors the server rules", async () => {
 const src=read(root+"components/notifications/RoleRoutes.tsx");
 const body=src.slice(src.indexOf("const UUID="),src.indexOf("const text="))
  .replace(/export function checkRoleRoute\(([^)]*)\):[^{]*\{/,"function checkRoleRoute(role,resources,escalation,reason){");
 const check=new Function(body+";return checkRoleRoute;")();
 const id="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",id2="1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
 assert.deepEqual(check("m06_on_duty_team",id+", "+id2,"staff:"+id,"Ward A team"),{roleKey:"M06_ON_DUTY_TEAM",resourceIds:[id,id2],escalationRef:"staff:"+id,reason:"Ward A team"});
 assert.equal(check("M06_X",id+","+id,"staff:"+id,"dup ids"),null);
 assert.equal(check("M06_X",id,"role:M06_X","self escalation"),null);
 assert.equal(check("M06_X",id,"staff:nope","bad"),null);
 assert.equal(check("M06_X",id,"role:OTHER_ROLE","shrt".slice(0,4)),null);
 assert.equal(check("x",id,"role:OTHER_ROLE","valid reason"),null);
 assert.ok(check("M06_X",id,"role:OTHER_ROLE","valid reason"));
});

test("urgent alerts to management: the setting is reachable, in both languages, and both homes show the unread critical ones", () => {
 const p=patterns();
 assert.ok(p.m37Settings.test("connectors/M37/settings/urgent-alert-receivers")&&!p.m37Settings.test("connectors/M37/settings/urgent-alert-receivers/x"));
 const form=read(root+"components/notifications/UrgentAlertReceivers.tsx"),wb=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(wb.includes("<UrgentAlertReceivers ")&&form.includes("{jobs,expectedRevision:revision}")&&form.includes("holders.every(h=>h.count===0)"));
 for(const k of ["heading","note","legend","none","noneDetail","one","many","save","ok","refused"])assert.equal(form.split(new RegExp("\\b"+k+":\"")).length-1,2,k+" in EN and FR");
 const strip=read(root+"components/notifications/HomeUrgentAlerts.tsx");
 assert.ok(strip.includes("x.critical&&!x.read")&&strip.includes("<CriticalAlert ")&&strip.includes('inbox.phase==="failed"'));
 for(const f of ["components/analytics/director/DirectorWorkspace.tsx","components/identity-and-access/admin-it/Pages.tsx"])assert.ok(read(root+f).includes("<HomeUrgentAlerts "),f);
});
