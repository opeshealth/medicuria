/**
 * What keeps the first page and the long lists quick: the sign-in page does not carry the seal's bytes, one sign-in makes no needless request, the
 * director's desk does not load the control panel, and lists do not ask once for each row. Source and pure functions; no database and no measurement.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {sealAddress,sealMark} from "../apps/web/lib/patient-portal/seal-address.ts";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8").replaceAll("\r\n","\n");

test("the seal has an address of its own that changes with the picture",()=>{
 const one={sealMediaType:"image/png",sealBase64:"c2VhbA=="},two={...one,sealBase64:"b3RoZXI="};
 assert.match(sealAddress(one),/^\/api\/public\/hospital-seal\?v=[0-9a-f]{16}$/);
 assert.notEqual(sealMark(one),sealMark(two));
 for(const none of [{sealMediaType:null,sealBase64:null},{sealMediaType:"image/svg+xml",sealBase64:"PHN2Zz4="}])assert.equal(sealAddress(none),null);
 const page=read("apps/web/app/login/page.tsx");
 assert.equal((page.match(/sealBase64=\{hospital\.sealBase64\} address=\{seal\}/g)??[]).length,2,"both seals of the sign-in page");
});
test("the seal's route gives the public seal only, and is kept only under the mark of that picture",()=>{
 const route=read("apps/web/app/api/public/hospital-seal/route.ts");
 assert.ok(!/cookies\(|headers\(\)|request\.headers|Authorization/.test(route));
 assert.match(route,/expected\?"public, max-age=31536000, immutable":"no-store"/);
 assert.match(route,/status:404,headers:\{"Cache-Control":"no-store"\}/);
});
test("the sign-in form asks the service a second time only for the other language",()=>{
 const form=read("apps/web/app/login/StaffSignInForm.tsx");
 assert.match(form,/if\(opened\.documentElement\.lang!==locale\)\{\n\s+at\.searchParams\.set\("lang",locale\);\n\s+page=await fetch\(at/);
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/Pages.java"),/<html lang=\\""\)\.append\("fr"\.equals\(lang\) \? "fr" : "en"\)/,"the service says the language of its page");
});
test("the director's desk does not load the forms of the control panel",()=>{
 const seen=new Set(),open=["apps/web/components/analytics/director/DirectorWorkspace.tsx"];
 while(open.length){
  const file=open.pop();if(seen.has(file))continue;seen.add(file);
  for(const [,type,,spec] of read(file).matchAll(/(?:^|\n)(?:import|export)\s+(type\s+)?([^;"']*?from\s*)?["'](\.[^"']+)["']/g)){
   if(type)continue;
   const base=path.posix.join(path.posix.dirname(file),spec),hit=["",".ts",".tsx","/index.ts","/index.tsx"].map(e=>base+e).find(f=>/\.(tsx?|mjs)$/.test(f)&&existsSync(path.join(root,f)));
   if(hit)open.push(hit);
  }
 }
 assert.ok(seen.size>100,"the walk follows the imports");
 for(const heavy of ["SettingsRegister.tsx","control-panel/forms/index.ts"])assert.ok(!seen.has("apps/web/components/facility-configuration/"+heavy),heavy);
});
test("the cold chain log is one read, not one for each reading",()=>{
 const service=read("services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java");
 const from=service.indexOf("> temperatures("),list=service.slice(from,service.indexOf("\n }\n",from));
 assert.equal((list.match(/jdbc\./g)??[]).length,1);
 assert.match(list,/for \(var r : readings\) out\.add\(temperatureView\(r, a, changes, inForce\)\)/);
});
test("the indexes of V1930 and V1650 each have their undo",()=>{
 for(const [service,version,count] of [["operations-core","1930__lists_that_sorted_a_whole_table",3],["clinical-core","1650__outcomes_and_dose_log_indexes",3]]){
  const names=[...read(`services/${service}/db/migration/V${version}.sql`).matchAll(/CREATE INDEX IF NOT EXISTS (\w+) ON/g)].map(m=>m[1]);
  assert.equal(names.length,count);
  const undo=read(`services/${service}/db/undo/U${version}.sql`);
  for(const name of names)assert.match(undo,new RegExp("DROP INDEX IF EXISTS (?:medicuria_operations\\.)?"+name+";"));
 }
});
