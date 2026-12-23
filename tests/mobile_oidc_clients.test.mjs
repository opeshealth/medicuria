// Mobile sign-in clients and staff self-service grants (mobile audit 2026-12-09: SM-01, SM-02, RR-04, RR-05).
// The two Expo apps are public PKCE clients: no secret, one exact redirect <app.json scheme>://oauth/callback, and only the audiences they need.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createMobileGateway} from "../apps/web/lib/mobile-gateway.mjs";

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const scheme=app=>JSON.parse(read(`apps/${app}/app.json`)).expo.scheme;
/** id -> {redirect, audiences, fields} from lines in the issuer's mobile_clients format. */
function clients(text){
 const out=new Map();
 for(const line of text.split("\n")){
  if(!line.trim()||line.startsWith("#"))continue;
  const f=line.split("|");
  out.set(f[0],{redirect:f[1],audiences:(f[2]??"").split(","),fields:f.length});
 }
 return out;
}
const secrets=read("deploy/synthetic/init/secrets.sh");
const synthetic=clients(secrets.slice(secrets.indexOf('cat > "$OUT/issuer/mobile_clients" <<MOBILE\n')).split("\n").slice(1,secrets.length).join("\n").split("\nMOBILE\n")[0]);
const syntheticAudience=env=>{const m=read("deploy/synthetic/compose.yaml").match(new RegExp(env+":\\s*(medicuria-synthetic-[a-z0-9-]+)"));assert.ok(m,env);return m[1];};

test("synthetic issuer: staff app may exchange for offline sync and HR, patient app for portal and offline (SM-01)",()=>{
 assert.deepEqual([...synthetic.keys()].sort(),["medicuria-synthetic-patient-mobile","medicuria-synthetic-staff-mobile"]);
 const offline=syntheticAudience("MEDICURIA_OFFLINE_OIDC_AUDIENCE"),hr=syntheticAudience("MEDICURIA_HR_OIDC_AUDIENCE"),portal=syntheticAudience("MEDICURIA_PORTAL_OIDC_AUDIENCE");
 const staff=synthetic.get("medicuria-synthetic-staff-mobile"),patient=synthetic.get("medicuria-synthetic-patient-mobile");
 assert.deepEqual(staff.audiences.sort(),[hr,offline].sort());
 assert.deepEqual(patient.audiences.sort(),[offline,portal].sort());
 assert.equal(staff.redirect,scheme("staff-mobile")+"://oauth/callback");
 assert.equal(patient.redirect,scheme("patient-mobile")+"://oauth/callback");
 for(const c of synthetic.values())assert.equal(c.fields,3,"three fields: no secret");
 // The issuer reads exactly that format and holds the audience list as the only boundary for a public client.
 const issuer=read("deploy/synthetic/oidc-issuer/Issuer.java");
 assert.ok(issuer.includes("if (c.length == 3) mc.put(c[0], new MobileClient(c[0], c[1], List.of(c[2].split(\",\"))));"));
 assert.ok(issuer.includes("if (mobile != null && !mobile.audiences.contains(f.get(\"audience\"))) { json(x, 400, \"{\\\"error\\\":\\\"invalid_target\\\"}\"); return; }"));
});

test("refresh-personas adds the HR audience to an existing staff client once",()=>{
 const line=read("deploy/synthetic/init/refresh-personas.sh").split("\n").find(l=>l.includes("issuer/mobile_clients")&&l.includes("sed -i"));
 assert.ok(line,"refresh-personas.sh updates mobile_clients");
 const dir=mkdtempSync(join(tmpdir(),"mc-"));
 try{
  mkdirSync(join(dir,"issuer"));
  const file=join(dir,"issuer","mobile_clients");
  writeFileSync(file,"medicuria-synthetic-staff-mobile|com.medicuria.staff://oauth/callback|medicuria-synthetic-offline\nmedicuria-synthetic-patient-mobile|com.medicuria.patient://oauth/callback|medicuria-synthetic-portal,medicuria-synthetic-offline\n");
  for(let i=0;i<2;i++){const r=spawnSync("sh",["-c",line],{env:{...process.env,OUT:dir},encoding:"utf8"});assert.equal(r.status,0,r.stderr);}
  const got=clients(readFileSync(file,"utf8"));
  assert.deepEqual(got.get("medicuria-synthetic-staff-mobile").audiences,["medicuria-synthetic-offline","medicuria-synthetic-hr"]);
  assert.deepEqual(got.get("medicuria-synthetic-patient-mobile").audiences,["medicuria-synthetic-portal","medicuria-synthetic-offline"]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("production template: public PKCE clients with exact redirects and only their audiences, not enabled anywhere (RR-05)",()=>{
 const text=read("deploy/production/oidc/mobile_clients.template");
 for(const l of text.split("\n"))if(l.startsWith("#"))assert.ok(!l.includes("|"),"comment lines hold no field separator: "+l);
 assert.match(text,/TEMPLATE, NOT ENABLED/);
 assert.match(text,/PKCE \(S256\)/);
 const prod=clients(text);
 assert.equal(prod.size,2);
 const staff=prod.get("medicuria-staff-mobile"),patient=prod.get("medicuria-patient-mobile");
 assert.ok(staff&&patient,"both apps have a client");
 for(const [id,c] of prod){
  assert.equal(c.fields,3,id+": no secret field");
  assert.doesNotMatch(id,/synthetic/);
  assert.doesNotMatch(c.redirect,/[*?]/,"no wildcard redirect");
 }
 assert.equal(staff.redirect,scheme("staff-mobile")+"://oauth/callback");
 assert.equal(patient.redirect,scheme("patient-mobile")+"://oauth/callback");
 assert.deepEqual(staff.audiences,["${OFFLINE_AUDIENCE}","${HR_AUDIENCE}"]);
 assert.deepEqual(patient.audiences,["${PORTAL_AUDIENCE}","${OFFLINE_AUDIENCE}"]);
 // Each placeholder names the chart value of the service that checks it, and that service exists in the chart.
 const values=read("deploy/production/chart/medicuria/values.yaml");
 for(const [ph,svc] of [["OFFLINE_AUDIENCE","offline-sync-core"],["HR_AUDIENCE","hr-payroll-core"],["PORTAL_AUDIENCE","portal-core"]]){
  assert.match(text,new RegExp("\\$\\{"+ph+"\\}\\s+services\\."+svc+"\\.oidcAudience"));
  assert.match(values,new RegExp("\\n  "+svc+":\\n(?:    .*\\n)*?    oidcAudience: \"\""),svc+" has an owner-set audience in the chart");
 }
 // A template only: no chart template, compose file or script reads it, and nothing turns on the in-process synthetic issuer.
 for(const f of ["deploy/production/chart/medicuria/templates/web.yaml","deploy/production/chart/medicuria/templates/services.yaml","deploy/synthetic/compose.live.yaml","deploy/synthetic/compose.yaml"])
  assert.ok(!read(f).includes("mobile_clients.template"),f);
 assert.ok(!text.includes("MEDICURIA_SYNTHETIC_IN_PROCESS"));
});

test("live build variables are documented: every EXPO_PUBLIC_* name the apps read, no values (RR-04)",()=>{
 const doc=read("docs/deployment/MOBILE_APPS_LIVE_CONFIGURATION.md");
 const sources=["apps/staff-mobile/nativeOffline.ts","apps/patient-mobile/nativeOffline.ts","apps/staff-mobile/OfflinePanel.tsx","apps/patient-mobile/OfflinePanel.tsx","packages/mobile-runtime/src/controller.ts"];
 const names=new Set(sources.flatMap(f=>[...read(f).matchAll(/\bEXPO_PUBLIC_MEDICURIA_[A-Z_]+[A-Z]\b/g)].map(m=>m[0])));
 // controller.ts builds the client id name from the app: both spellings exist.
 names.add("EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID");names.add("EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID");
 assert.ok(names.size>=10,[...names].join(" "));
 for(const n of names)assert.ok(doc.includes("`"+n+"`"),n+" is documented");
 assert.match(doc,/EAS environment/);
 assert.match(doc,/eas env:create --environment production/);
 assert.ok(doc.includes("deploy/production/oidc/mobile_clients.template"));
 // No live value is filled in: no synthetic host, no real-looking address.
 assert.doesNotMatch(doc,/synthetic\.test|oidc-synthetic|https:\/\/[a-z0-9-]+\.[a-z]{2,}/i);
});

// SM-02: init/staff-self-profile.sh gives every staff account its own gate scan and workday, never anything more.
function runSelfProfile(lines){
 const dir=mkdtempSync(join(tmpdir(),"ssp-"));
 mkdirSync(join(dir,"issuer"));
 const file=join(dir,"issuer","personas.txt");
 writeFileSync(file,lines.join("\n")+"\n");
 const r=spawnSync("sh",[new URL("../deploy/synthetic/init/staff-self-profile.sh",import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,"$1"),dir],{encoding:"utf8"});
 const out=readFileSync(file,"utf8");
 rmSync(dir,{recursive:true,force:true});
 return {status:r.status,stderr:r.stderr,lines:out.trim().split("\n")};
}
const ents=line=>Object.fromEntries(line.split("|")[6].split(";").map(e=>{const [a,v=""]=e.split("=");return [a,v.split(",").filter(Boolean)];}));

test("staff-self-profile grants own gate scan and own workday to staff, keeps existing HR grants, skips patient accounts, runs twice safely (SM-02)",()=>{
 const id="t|f|c";
 const input=[
  `wardnurse|SYNTHETIC ward nurse|u1|${id}|medicuria-synthetic-clinical=`,
  `hrofficer|SYNTHETIC HR officer|u2|${id}|medicuria-synthetic-hr=m24:staff_read,m24:leave_request`,
  `portalsupport|SYNTHETIC M18 portal support|u3|${id}|medicuria-synthetic-portal=m18:read,m18:account_invite`,
  `patient|SYNTHETIC patient|u4|${id}|medicuria-synthetic-portal=patient.self`,
  `portalpatient|SYNTHETIC patient (mobile portal)|u5|${id}|medicuria-synthetic-portal=`,
 ];
 const once=runSelfProfile(input);
 assert.equal(once.status,0,once.stderr);
 const twice=runSelfProfile(once.lines);
 assert.deepEqual(twice.lines,once.lines,"idempotent");
 const [nurse,hr,support,patient,portalPatient]=once.lines.map(ents);
 const self=["staff:self_profile","m24:self_gate_scan","m24:self_workday_read"];
 assert.deepEqual(nurse["medicuria-synthetic-hr"],self);
 assert.deepEqual(nurse["medicuria-synthetic-clinical"],[]);
 assert.deepEqual(hr["medicuria-synthetic-hr"],["m24:staff_read","m24:leave_request",...self]);
 assert.deepEqual(support["medicuria-synthetic-hr"],self,"M18 portal staff are staff");
 assert.equal(patient["medicuria-synthetic-hr"],undefined);
 assert.equal(portalPatient["medicuria-synthetic-hr"],undefined);
 for(const l of once.lines)assert.deepEqual(l.split("|").slice(0,6),input[once.lines.indexOf(l)].split("|").slice(0,6),"account ids unchanged");
 for(const p of once.lines.flatMap(l=>Object.values(ents(l)).flat()))if(p.startsWith("m24:self_")||p.startsWith("staff:"))assert.doesNotMatch(p,/approve|manage|record|decide/);
 const bad=runSelfProfile([`broken|only|six|fields|here|x`]);
 assert.notEqual(bad.status,0);assert.deepEqual(bad.lines,["broken|only|six|fields|here|x"],"nothing changed on a bad file");
 // secrets.sh runs it on every new stack; refresh-personas.sh re-applies it on an existing one.
 assert.ok(secrets.includes('sh /init/staff-self-profile.sh "$OUT"'));
 assert.ok(read("deploy/synthetic/init/refresh-personas.sh").includes('sh /init/staff-self-profile.sh "$OUT"'));
 // The staff app checks exactly these names.
 const gate=read("apps/staff-mobile/GateAttendance.tsx");
 assert.ok(gate.includes("'m24:self_gate_scan'")&&gate.includes("'m24:self_workday_read'"));
});

test("mobile gateway: the HR token goes with the request-units read only, and a failed exchange changes nothing",async()=>{
 const sent=[],asked=[];let hr=true;
 const gateway=createMobileGateway({env:{MEDICURIA_OPS_API_ORIGIN:"https://ops.test"},verify:async()=>({sub:"u"}),
  exchange:async(_,service)=>{asked.push(service);if(service==="hr"&&!hr)throw new Error("away");return {ok:true,token:service+"-token"};},
  fetcher:async(url,init)=>{sent.push(init.headers);return new Response("{}",{status:200});}});
 const get=path=>gateway(new Request("https://web.test/api/mobile/v1/operations/"+path,{headers:{authorization:"Bearer aaaaaaaaaaaaaaaaaaaa"}}),["operations",...path.split("/")]);
 assert.equal((await get("operations/M22/stores/request-units")).status,200);
 assert.equal(sent[0].get("x-medicuria-hr-token"),"hr-token");assert.equal(sent[0].get("authorization"),"Bearer operations-token");
 await get("operations/M22/stores/items");assert.equal(sent[1].get("x-medicuria-hr-token"),null);
 hr=false;assert.equal((await get("operations/M22/stores/request-units")).status,200);assert.equal(sent[2].get("x-medicuria-hr-token"),null);
 assert.deepEqual(asked,["operations","hr","operations","operations","hr"]);
});

test("mobile gateway: an existing exchange client gets the portal once and keeps its secret; patients get no gateway",()=>{
 const dir=mkdtempSync(join(tmpdir(),"gw-"));
 try{
  mkdirSync(join(dir,"issuer"));mkdirSync(join(dir,"web"));writeFileSync(join(dir,"web","service.env"),"");
  writeFileSync(join(dir,"issuer","personas.txt"),"nurse|N|u1|t|f|c|medicuria-synthetic-clinical=\npatient|P|u2|t|f|c|medicuria-synthetic-portal=patient.self\n");
  const gw="medicuria-synthetic-mobile-gateway",old=`other|x|a|b\n${gw}|kept-value|${gw}|medicuria-synthetic-clinical\n`;
  writeFileSync(join(dir,"issuer","exchange_clients"),old);
  const script=join(dir,"mobile-gateway.sh");writeFileSync(script,read("deploy/synthetic/init/mobile-gateway.sh"));
  for(let i=0;i<2;i++){const r=spawnSync("sh",[script.replaceAll("\\","/"),dir.replaceAll("\\","/"),"https://issuer.test"],{encoding:"utf8"});assert.equal(r.status,0,r.stderr);}
  assert.equal(readFileSync(join(dir,"issuer","exchange_clients"),"utf8"),old.replace("synthetic-clinical\n","synthetic-clinical,medicuria-synthetic-portal\n"));
  const personas=readFileSync(join(dir,"issuer","personas.txt"),"utf8");
  assert.match(personas,/nurse.*mobile:gateway/);assert.doesNotMatch(personas,/patient\|.*mobile:gateway/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
