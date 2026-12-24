/**
 * Who receives a critical alert: the published duty rota is read, an unanswered alert is passed on, and the settings page says who
 * answers and when nobody is on duty.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const service=read("services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java");

test("the demo and the live set read HR's published rota for alerts and for the roster",()=>{
 const compose=read("deploy/synthetic/compose.e2e.yaml"),links=read("deploy/synthetic/init/round3-links.sh");
 assert.match(compose,/MEDICURIA_SCHEDULING_M24ROSTER_ORIGIN: https:/);assert.match(compose,/MEDICURIA_OPS_NOTIFY_ROTAURL: https:/);
 for(const dir of ["m02-rota","m37-rota"]){assert.ok(compose.includes("/run/medicuria-peers/"+dir));assert.ok(links.includes(dir+":"));}
 assert.match(links,/m24:shift_authority_read/);
});
test("an unanswered critical alert is passed on by the sweep, and the setting exists in the database and the contract",()=>{
 const sweep=service.slice(service.indexOf("public int escalateOverdue("),service.indexOf("public int expireUnconfirmed("));
 assert.match(sweep,/List<UUID> second=secondCallPeople\(a\);[\s\S]*for\(UUID id:due\)\{[\s\S]*secondCall\(a,id,without\(second,by\.person\(\)\),by\.named\(\)\);/,"every overdue message goes to the second call");
 assert.match(service,/private void secondCall\(OperationWorkflow\.Actor a,UUID item,List<UUID> people,boolean called\)\{[\s\S]{0,400}'CRITICAL'[\s\S]{0,120}for\(UUID p:people\)\s*jdbc\.update\("INSERT INTO medicuria_operations\.notification_role_deliveries/,"a critical one reaches those people");
 assert.match(service,/var second=holdersOf\(a,escalationJobs\(a\)\);return second\.isEmpty\(\)\?management\(a\):second;/,"management, when nobody holds the second-call jobs");
 assert.match(read("services/operations-core/db/migration/V1333__m37_alert_roles_by_job_and_second_call.sql"),/escalation_jobs text\[\] NOT NULL DEFAULT ARRAY\['JOB_DOCTOR','JOB_MEDICAL_DIRECTOR'\]/);
 const contract=JSON.parse(read("contracts/openapi/medicuria-m37-notification-delivery-v1.json"));
 assert.deepEqual(Object.keys(contract.paths["/api/v1/operations/connectors/M37/settings/alert-cover"]),["get","put"]);
 assert.match(read("registers/facility-settings.d/m37-roles.json"),/m37\.escalationJobs/);
});
test("the settings page shows who answers and a time without anybody on duty, in both languages",()=>{
 const page=read("apps/web/components/notifications/AlertCover.tsx");
 for(const words of ["Nobody on duty","Personne de garde","rotaRead","gapFrom"])assert.ok(page.includes(words),words);
 assert.match(read("apps/web/components/notifications/NotificationWorkbench.tsx"),/<AlertCover api=/);
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/settings\\\/alert-cover/);
});
