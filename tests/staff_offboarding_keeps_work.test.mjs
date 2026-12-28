// Owner's order O5: the director and the administrator can offboard a member of staff, and the person's data and work stay, because they
// belong to the hospital. The sign-in closes; nothing the person wrote is deleted; the name still stands on it; no list offers the person
// for new work. Source files are read with their line ends made plain: the checks run on Linux.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {findIn,splitDirectory} from "../apps/web/lib/hr/directory-split.ts";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const hr="services/hr-payroll-core/src/main/java/org/medicuria/hr/";
const person=(id,ref,name,left)=>({id,userRef:ref,displayName:name,role:"Nurse",department:"Ward 1",...(left===undefined?{}:{left})});

test("somebody who left is not offered for new work and keeps their name on what they wrote",()=>{
 const at=person("s1","u1","Synthetic One",false),gone=person("s2","u2","Synthetic Two",true),older=person("s3","u3","Synthetic Three");
 const d=splitDirectory([at,gone,older]);
 assert.deepEqual(d.entries.map(e=>e.id),["s1","s3"],"an older service that sends no `left` loses nobody");
 assert.deepEqual(d.everyone.map(e=>e.id),["s1","s2","s3"]);
 assert.equal(findIn(d.everyone,"u2")?.displayName,"Synthetic Two","by account reference");
 assert.equal(findIn(d.everyone,"s2")?.displayName,"Synthetic Two","by staff file");
 assert.equal(findIn(d.everyone,"u9"),null);assert.equal(findIn(d.everyone,null),null);
});
test("a person who came back is offered again, and a current file wins over an ended one of the same account",()=>{
 const ended=person("s1","u1","Synthetic Old File",true),current=person("s4","u1","Synthetic Current File",false);
 assert.equal(findIn([ended,current],"u1")?.id,"s4");
 assert.deepEqual(splitDirectory([{...ended,left:false}]).entries.map(e=>e.id),["s1"],"a rehire reopens the same file");
});
test("the hook gives pickers the people at work and looks names up among everybody",()=>{
 const s=read("apps/web/lib/hr/staff-directory.ts");
 assert.match(s,/splitDirectory\(items as DirectoryEntry\[\]\)/);
 assert.match(s,/find:ref=>findIn\(state\.everyone,ref\)/);
});
test("the staff directory marks who left and deletes nobody; the names of the staff keep everybody with an account",()=>{
 const s=read(hr+"ProfileService.java");
 const directory=s.slice(s.indexOf("public Map<String,Object> directory(Actor a)"),s.indexOf("public Map<String,Object> names(Actor a)"));
 assert.match(directory,/\(s\.status='TERMINATED'\) AS \\"left\\"/);
 assert.doesNotMatch(directory,/WHERE[^"]*status/,"the directory still answers for a person who left");
 const names=s.slice(s.indexOf("public Map<String,Object> names(Actor a)"),s.indexOf("public record WorkspaceChoice"));
 assert.match(names,/WHERE s\.user_ref IS NOT NULL ORDER BY/,"no status filter: an audit line of somebody who left keeps the name");
 assert.match(read("contracts/openapi/medicuria-m24-hr-v1.yaml"),/`left` is true for a person whose employment has ended/);
});
test("Human Resources, the IT administrator and the hospital director may record a leaving, never their own",()=>{
 const s=read(hr+"LeavingService.java");
 const start=s.slice(s.indexOf("public Reply start(Actor a"),s.indexOf("private void approveAlone"));
 assert.match(start,/requireHr\(a\);/);assert.doesNotMatch(start,/a\.require\(Perm\.STAFF_MANAGE\)/);
 assert.match(start,/notOwn\(staffId\);/);
 assert.match(start,/staff\.requestLeaving\(/);
 assert.match(s,/private static void requireHr\(Actor a\)\{if\(!a\.has\(Perm\.STAFF_MANAGE\)&&!a\.has\(Perm\.STAFF_APPROVE\)\)throw new Violation\("permission_denied"\);\}/);
 const decide=s.slice(s.indexOf("public Reply decide(Actor a"),s.indexOf("public Reply urgent(Actor a"));
 assert.match(decide,/approver_must_be_independent/,"whoever recorded it never approves it");
 const staff=read(hr+"StaffService.java");
 const only=staff.slice(staff.indexOf("Reply requestLeaving(Actor a"),staff.indexOf("private Reply insertChange(Actor a,UUID cmd,UUID staffId,ChangeRequest r){"));
 assert.match(only,/if\(!a\.has\(Perm\.STAFF_MANAGE\)\)a\.require\(Perm\.STAFF_APPROVE\);/);
 assert.match(only,/if\(!"TERMINATE"\.equals\(r\.kind\(\)\)\)throw new Violation/,"the director's right opens a leaving and no other change");
 assert.match(read("contracts/openapi/medicuria-m24-leaving-v1.yaml"),/summary: Record that somebody leaves \(`m24:staff_manage` or `m24:staff_approve`\)/);
});
test("the screens show Start leaving to the director too, never on the own file",()=>{
 assert.match(read("apps/web/components/hr/people/Leaving.tsx"),/!open&&!ended&&\(caps\.can\(M24\.staffManage\)\|\|caps\.can\(M24\.staffApprove\)\)&&<Btn label=\{t\("Start leaving"/);
 assert.match(read("apps/web/components/hr/people/StaffFile.tsx"),/role==="director"&&!own&&s\.status!=="TERMINATED"&&p\.caps\.can\(M24\.staffApprove\)===true&&<Btn label=\{t\("Start leaving","Lancer le départ"\)\}/);
});
test("no staff file, sign-in or account is ever deleted, and no foreign key deletes with them",()=>{
 for(const dir of ["services/hr-payroll-core/db/migration","services/staff-signin/db","services/identity/db"]){
  const walk=d=>readdirSync(new URL("../"+d+"/",import.meta.url),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+"/"+e.name):e.name.endsWith(".sql")?[d+"/"+e.name]:[]);
  for(const f of walk(dir).filter(f=>!/\/undo\//.test(f))){
   const sql=read(f);
   assert.doesNotMatch(sql,/ON DELETE (CASCADE|SET NULL)/i,f);
   assert.doesNotMatch(sql,/DELETE FROM\s+(medicuria_hr\.staff|medicuria_signin\.credentials|medicuria_identity\.workforce_accounts)\b/i,f);
  }
 }
 const java=readdirSync(new URL("../"+hr,import.meta.url)).filter(f=>f.endsWith(".java")).map(f=>read(hr+f)).join("\n");
 assert.deepEqual([...java.matchAll(/DELETE FROM ([a-z_.]+)/g)].map(m=>m[1]),["medicuria_hr.roster_shifts"],"only a draft shift of a roster is ever removed");
});
test("lists that read the directory themselves leave out who left",()=>{
 assert.match(read("apps/web/components/nursing/NurseDrawnForms.tsx"),/l\.filter\(x=>x&&x\.left!==true&&sx\(x\.id\)/);
 assert.match(read("apps/web/components/wards-maternity/WardDialogs.tsx"),/x\.userRef&&x\.left!==true&&\/doctor/);
 assert.match(read("apps/web/components/support-clinics/connections-18.ts"),/if\(x\.userRef&&x\.left!==true&&\(!only/);
 assert.match(read("apps/workforce-mobile/src/ward/api.ts"),/e\.userRef && e\.left !== true/);
 assert.match(read("apps/web/components/stores/StockRequestQueue.tsx"),/staff\.find\(r\.requestedBy\)\?\.displayName/,"a name is looked up among everybody");
});
