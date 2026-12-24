// The bell (SHELL-06): every job of the hospital can be sent a message (to a person, to a job, to whoever is on duty), so every job reads its own
// messages. The right is computed as the installation does it: the accounts of the personas and of secrets.sh, the additions of pilot-roles.catalog,
// and the jobs that join them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {featureStatuses,moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r/g,"");
const rows=f=>read("deploy/synthetic/init/"+f).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const rights=text=>(text??"").match(/\bm37:\w+/g)??[];
const held=new Map(),add=(key,more)=>held.set(key,new Set([...(held.get(key)??[]),...more]));
for(const l of read("deploy/synthetic/init/secrets.sh").split("\n")){const m=/^(\w+)\|[^|]*\|\$\w+\|\$TENANT\|\$FACILITY\|\$CELL\|(.*)$/.exec(l);if(m)add(m[1],rights(m[2]));}
for(const r of rows("personas.catalog"))add(r[1],r[3]==="operations"?rights(r[4]):[]);
for(const r of rows("pilot-roles.catalog"))if(r[1]==="operations")add(r[0],rights(r[3]));
const jobs=[];
for(const [key,,members] of rows("job-accounts.catalog")){
 const [own,head]=members.split(";").map(x=>x.split(",").filter(Boolean));
 for(const [name,list] of [[key,own],[key+"2",[...own,...head]]]){
  for(const m of list)assert.ok(held.has(m),name+": unknown member "+m);
  add(name,list.flatMap(m=>[...held.get(m)]));jobs.push(name);
 }
}
const M37=JSON.parse(read("apps/web/lib/app-shell/catalog.json").match(/\{\s*"id": "M37",[\s\S]*?"permissionPrefixes": \[[^\]]*\]/)[0]+"}");
const seen=permissions=>{const exchange={operations:{ok:true,permissions}};
 return [moduleStatus(M37,{[M37.originEnv]:"https://operations.test"},{signedIn:true,identityReady:true},exchange),featureStatuses(exchange)["read.inbox"]];};

test("every job, and its head of department, holds the right to its own messages and is shown the bell with its list",()=>{
 assert.equal(jobs.length,74);
 assert.deepEqual(jobs.filter(j=>!held.get(j).has("m37:inbox")),[]);
 for(const j of jobs)assert.deepEqual(seen([...held.get(j)]),["available","available"],j);
 assert.deepEqual(seen(["m22:request"]),["role","role"],"without the right there is no bell: this is what the test guards");
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/const notificationsHref=state\.signedIn&&isNavigableStatus\(state\.statuses\.M37\)/);
 assert.match(shell,/\{notificationsHref&&<NotificationBell /);
});
test("the right opens one's own messages only, on the server",()=>{
 const service=read("services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java");
 // The list: sent to this person or delivered to them for a job; what was escalated in the hospital needs m37:acknowledge.
 assert.match(service,/public List<Map<String,Object>> inbox\([^)]*UUID itemId\)\{\s*if\(!a\.permissions\(\)\.contains\("m37:acknowledge"\)\)a\.require\("m37:inbox"\);/);
 assert.match(service,/n\.recipient_ref IN \(\?,\?\) OR EXISTS\(SELECT 1 FROM medicuria_operations\.notification_role_deliveries d [\s\S]{0,160}d\.staff_ref=\?\) OR \(\? AND \(n\.state='ESCALATED'/);
 // Acknowledging: only one's own.
 assert.match(service,/boolean accountable=a\.permissions\(\)\.contains\("m37:acknowledge"\);\s*if\(!accountable\)a\.require\("m37:inbox"\);/);
 assert.match(service,/boolean mine=j!=null&&\(own\(a,j\.recipient\(\)\)\|\|roleMember\(a,item\)\);\s*if\(j==null\|\|\(!accountable&&!mine\)\)throw new WorkflowViolation\("not_found"\);/);
});
