// Every registered screen keeps its old coded addresses: each one redirects to the plain address, and an unknown code redirects nowhere.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonicalRedirect,screens,screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const root=new URL("..",import.meta.url);
const read=path=>readFileSync(new URL(path,root),"utf8");
const areaOf=route=>route.split("/")[2];
const renamedAreas={scheduling:"appointments","access-admin":"access"};

test("the catalogue still registers 272 screens with distinct plain addresses",()=>{
 assert.equal(screens.length,272);
 assert.equal(new Set(screens.map(s=>s.route)).size,272);
 for(const s of screens)assert.match(s.route,/^\/(workforce|portal\/patient)\/[a-z0-9-]+(\/[a-z0-9-]+)?$/,s.id);
});

test("every coded address shape of every screen redirects to its plain address",()=>{
 for(const s of screens){
  const module=s.id.split("-")[0];
  const shapes=["/"+s.id,"/workforce/"+s.id,"/workforce/clinical/"+s.id];
  // The per-area alias pages: any staff area followed by the code.
  if(s.route.startsWith("/workforce/")){
   shapes.push("/workforce/"+areaOf(s.route)+"/"+s.id);
   for(const [old,now] of Object.entries(renamedAreas))if(areaOf(s.route)===now)shapes.push("/workforce/"+old+"/"+s.id);
  }
  if(/^M\d{2}$/.test(module))shapes.push("/workforce/operations/"+module+"/"+s.id);
  if(s.legacyRoute&&!s.legacyRoute.includes("?"))shapes.push(s.legacyRoute);
  for(const shape of shapes)assert.equal(canonicalRedirect(shape,""),s.route,shape);
  if(s.legacyRoute?.includes("?")){
   const [path,query]=s.legacyRoute.split("?");
   assert.equal(canonicalRedirect(path,query),s.route,s.legacyRoute);
  }
 }
});

test("a code that names no registered screen redirects nowhere",()=>{
 for(const path of ["/M17-S99","/workforce/M99-S01","/workforce/clinical/M17-S99","/workforce/specialties/M17-S99","/workforce/specialties/M00-S01","/workforce/operations/M21/M22-S01","/workforce/operations/M99/M99-S01","/workforce/billing/M19-S99","/workforce/scheduling/M16-S01","/workforce/specialties/M02-S01","/workforce/specialties/m17-s01","/workforce/a/b/M17-S01"])
  assert.equal(canonicalRedirect(path,""),null,path);
 assert.equal(canonicalRedirect("/workforce/revenue/billing","screen=M19-S99"),null);
 assert.equal(canonicalRedirect("/workforce/revenue/billing","screen=M18-S01"),null);
 assert.equal(canonicalRedirect("/portal/patient","screen=M19-S01"),null);
 assert.equal(canonicalRedirect("/portal/patient","screen=appointment"),null);
});

test("a plain address is never redirected, and a selector on it is dropped",()=>{
 for(const s of screens){
  assert.equal(canonicalRedirect(s.route,""),null,s.route);
  assert.equal(canonicalRedirect(s.route,"screen=M01-S01&lang=fr"),s.route+"?lang=fr",s.route);
 }
});

test("no screen code is written into the routing configuration or the route helper",()=>{
 const code=/\bM\d{2}(?:-P\d{2})?-(?:S\\?d?\d|S0|S\(|setup)/;
 for(const path of ["apps/web/next.config.ts","apps/web/lib/app-shell/workforce-routes.mjs","apps/web/app/workforce/specialties/[screen]/page.tsx"]){
  const lines=read(path).split(/\r?\n/).filter(line=>!/^\s*(\/\/|\*|\/\*)/.test(line)&&code.test(line));
  assert.deepEqual(lines.map(line=>line.slice(0,120)),[],path);
 }
});

test("renumbering the billing screens in the catalogue moves the special addresses with it",()=>{
 // The billing set-up page and the billing tabs are found through the catalogue's own old addresses, not by a code in the source.
 const setup=screens.find(s=>s.legacyRoute==="/workforce/revenue/billing?screen=M19-setup");
 assert.ok(setup);
 assert.equal(canonicalRedirect("/workforce/billing/settings","lang=fr"),screenPath(setup.id)+"?lang=fr");
 assert.equal(canonicalRedirect("/workforce/revenue/billing","screen=M19-setup"),screenPath(setup.id));
});
