import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// One person may hold several jobs (staff_onboarding_v1.sql). Their rights are then added up, and a limit on the way refuses the whole person.
// Counted from the catalogues the installation reads, with the additional rights of a head of department, so a new right or job is counted too.
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const lines=p=>read("deploy/synthetic/init/"+p).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
function installedJobs(){
 const seed=read("deploy/synthetic/init/secrets.sh"),vars={},people=new Map();
 for(const [,name,text] of seed.matchAll(/^([A-Z][A-Z0-9_]*)=(?:"([^"\n]*)"|([a-z0-9-]+))$/gm))vars[name]=text;
 for(const m of seed.matchAll(/^([A-Z][A-Z0-9_]*)=([a-z0-9-]+)$/gm))vars[m[1]]=m[2];
 const fill=t=>t.replace(/\$\{?([A-Z][A-Z0-9_]*)\}?/g,(all,n)=>vars[n]??all);
 const give=(key,audience,list)=>{const p=people.get(key)??people.set(key,new Map()).get(key);const s=p.get(audience)??p.set(audience,new Set()).get(audience);for(const r of list)if(r)s.add(r);};
 const actors={},bad=[];
 const pers=seed.slice(seed.indexOf("<<PERS\n")+7,seed.indexOf("\nPERS\n"));
 for(const l of pers.split("\n")){if(!l||l.startsWith("#"))continue;const f=l.split("|");const a=/^\$([A-Z0-9_]+)$/.exec(f[2]);if(a)actors[a[1]]=f[0];
  if(!people.has(f[0]))people.set(f[0],new Map());
  for(const e of fill(f.slice(6).join("|")).split(";")){const [aud,list=""]=e.split("=");if(!aud.startsWith("medicuria-synthetic-"))bad.push(l);if(/\$/.test(list))bad.push(l);give(f[0],aud.replace("medicuria-synthetic-",""),list.split(","));}}
 for(const [,name,key] of seed.matchAll(/^\s*([A-Z][A-Z0-9_]*)=\$\(grep '\^([a-z0-9]+)\|'/gm))actors[name]??=key;
 for(const [,key,,aud,perms] of lines("personas.catalog"))if(aud!=="existing")give(key,aud,(perms??"").split(","));
 for(const [,key,aud,list] of seed.matchAll(/\/\^([a-z0-9]+)\|\/ s\|\\\$\|;medicuria-synthetic-([a-z]+)=([a-z0-9_:.,]*)\|/g))give(key,aud,list.split(","));
 const clinical=(name,list)=>{if(!actors[name])bad.push("actor "+name);else give(actors[name],"clinical",list);};
 for(const [,name,list] of seed.matchAll(/^grant\.\d+\.actor=\$([A-Z0-9_]+)\n(?:grant\.\d+\.(?:tenant|facility)=.*\n)*grant\.\d+\.capabilities=(.*)$/gm))clinical(name,list.split(","));
 const table=seed.slice(seed.indexOf("done <<EOF3\n")+12,seed.indexOf("\nEOF3\n"));
 for(const l of table.split("\n")){const [who,,caps]=l.split("|");clinical(who.slice(1),[...caps.split(","),"patient:read","patient:view","facility:view"]);}
 for(const [key,aud,,list] of lines("pilot-roles.catalog"))give(key,aud,list.split(","));
 for(const [key,aud,right] of lines("retired-grants.catalog"))people.get(key)?.get(aud)?.delete(right);
 const self=/^SELF_PERMS=(.*)$/m.exec(read("deploy/synthetic/init/staff-self-profile.sh"))[1].split(",");
 for(const key of people.keys())give(key,"hr",self);
 const catalog=new Set(lines("job-access.catalog").map(f=>f[0])),jobs=new Map();
 for(const [job,,members] of lines("job-accounts.catalog")){
  const [own,head]=members.split(";"),build=list=>{for(const m of list.split(",").filter(Boolean)){if(!people.has(m))bad.push("member "+m);for(const [aud,s] of people.get(m)??[])give(job,aud,s);}};
  build(own);const plain=new Map([...people.get(job)].map(([a,s])=>[a,new Set(s)]));
  build(head);for(const [a,s] of people.get("departmenthead"))give(job,a,s);
  const full=people.get(job);people.set(job,plain);jobs.set(job,full);
 }
 return {jobs,bad,catalog};
}

const {jobs,bad,catalog}=installedJobs();
const names=[...catalog],audiences=[...new Set(names.flatMap(n=>[...jobs.get(n)?.keys()??[]]))];
const of=(job,audience)=>jobs.get(job).get(audience)??new Set();
/** The grant of a person: what the clinical and the operations service read from the database. */
const grant=job=>new Set([...of(job,"clinical"),...of(job,"operations")]);
/** The largest set of rights of any one, two or three installed jobs. */
function largest(rights){
 const sets=names.map(rights);let best={size:0};
 const see=(set,...who)=>{if(set.size>best.size)best={size:set.size,set,who:who.map(i=>names[i])};};
 sets.forEach((a,i)=>{see(a,i);for(let j=i+1;j<sets.length;j++){const two=new Set([...a,...sets[j]]);see(two,i,j);
  for(let k=j+1;k<sets.length;k++){let n=two.size;for(const r of sets[k])if(!two.has(r))n++;if(n>best.size)see(new Set([...two,...sets[k]]),i,j,k);}}});
 return best;
}
const J="src/main/java/org/medicuria/",W="apps/web/lib/",N="([0-9]+)";
const LIMITS=[
 ["services/identity/db/rights_ceiling_v1.sql","BETWEEN 1 AND "+N],["services/identity/db/rights_ceiling_v1.sql","array_length\\(v_perms,1\\)>"+N],
 ["services/identity/db/job_roles_added_rights_v1.sql","cardinality\\(v_add\\)>"+N],["services/identity/db/job_roles_activity_log_v1.sql","cardinality\\(a\\.add\\)<="+N],
 ["services/identity/db/staff_onboarding_v1.sql","permissions[^\\n]*(?:BETWEEN 0 AND |BETWEEN 1 AND |<=)"+N],
 ["services/operations-core/db/migration/V1391__one_ceiling_for_the_rights_of_a_person.sql","BETWEEN 1 AND "+N],
 ...["operations-core/"+J+"operations/ModuleGrants","operations-core/"+J+"operations/archive/ArchiveAdmission","cell-lifecycle-core/"+J+"fleet/Platform",
  "cell-lifecycle-core/"+J+"fleet/edge/CellEdgeForwarder","offline-sync-core/"+J+"offline/Platform","portal-core/"+J+"portal/PortalPlatform",
  "privacy-core/"+J+"privacy/PrivacyPlatform","programmes-core/"+J+"programmes/Platform","reliability-core/"+J+"reliability/Platform",
  "referrals-core/"+J+"referrals/ReferralApplication","specialty-core/"+J+"specialty/SpecialtyApplication","scheduling-core/"+J+"scheduling/SchedulingApplication",
  "integration-management-core/"+J+"integrationmanagement/IntegrationApplication"].map(f=>["services/"+f+".java","(?:grants|perms|list|ps)\\.size\\(\\)>"+N]),
 ...["analytics-core/"+J+"analytics/Platform","audit-core/"+J+"auditcore/AuditPlatform","clinical-content-core/"+J+"content/Platform","hr-payroll-core/"+J+"hr/Platform",
  "nutrition-core/"+J+"nutrition/Platform","pharmacy-core/"+J+"pharmacy/Platform","insurance-core/"+J+"insurance/InsuranceApplication"].map(f=>["services/"+f+".java","MAX_GRANTS="+N]),
 ["services/clinical-core/"+J+"longitudinal/inboxops/InboxCapabilityGrant.java","capabilities\\.size\\(\\)<="+N],
 ...["clinical-session","oidc-workforce-grants","opaque-staff-session","staff-role-capability-policy","verified-oidc-session","oidc-staff-verification"]
  .map(f=>[W+f+".mjs","(?:capabilities|caps|grants|[sS]copes)\\.length>"+N]),
 ...["staff-session-resolver","clinical-cell"].map(f=>[W+f+".mjs","capabilities\\.length<="+N]),
 [W+"identity-and-access/grant-admin-http.mjs","b\\.permissions(?:\\.length>|,)"+N],
 ["apps/web/app/api/analytics/proxy/staff-authorization.mjs","grants\\.length>"+N]
];

test("the count reads every installed job",()=>{
 assert.deepEqual(bad,[]);assert.ok(names.length>=37);for(const n of names)assert.ok(jobs.get(n)&&grant(n).size+of(n,"hr").size>0,n);
});
test("any two or three installed jobs of one person stay under every limit on rights",()=>{
 const worst=[grant,...audiences.map(a=>job=>of(job,a))].map(largest).reduce((a,b)=>a.size>=b.size?a:b);
 assert.ok(worst.size>128,"two jobs already passed the former limit");
 for(const [file,pattern] of LIMITS){
  const found=[...read(file).matchAll(new RegExp(pattern,"g"))].map(m=>Number(m[1]));
  assert.ok(found.length,file+": the limit is where this test looks for it");
  for(const limit of found){assert.equal(limit,512,file+": one ceiling everywhere");assert.ok(worst.size<limit,file+": "+worst.who+" hold "+worst.size);}
 }
});
test("a right that a service does not know is ignored in every service: it never locks the person out",()=>{
 const services=LIMITS.filter(([f])=>/\/(Platform|\w+Platform|\w+Application)\.java$/.test(f));assert.equal(services.length,17);
 for(const [file] of services){
  const text=read(file);
  assert.match(text,/Set<String> \w+=known\((?:grants|list|perms|ps|jwt\.getClaimAsStringList\("medicuria_permissions"\))[,)]/,file);assert.match(text,/if\(kept\.isEmpty\(\)\)throw/,file+": nothing known at all is a refusal");
  assert.doesNotMatch(text,/!(?:PERMISSIONS|Perm\.ALL)\.containsAll\(/,file);
 }
});
test("the tokens and headers of a person with every job still pass",()=>{
 // RS256: header, claims and a 2048-bit signature in base64url. 1500 characters are kept for the claims beside the rights.
 const token=audience=>{const all=new Set(names.flatMap(n=>[...of(n,audience)]));return Math.ceil((JSON.stringify([...all]).length+1500)*4/3)+60+342;};
 const shape=file=>Number(/bearerShape=\/.*?\{16,([0-9]+)\}/.exec(read(W+file))[1]);
 const exchange=shape("service-token-exchange.mjs"),phone=shape("mobile-gateway.mjs");
 const service={analytics:"analytics-core",audit:"audit-core",content:"clinical-content-core",fleet:"cell-lifecycle-core",hr:"hr-payroll-core",insurance:"insurance-core",
  integration:"integration-management-core",nutrition:"nutrition-core",offline:"offline-sync-core",operations:"operations-core",pharmacy:"pharmacy-core",portal:"portal-core",
  privacy:"privacy-core",programmes:"programmes-core",referrals:"referrals-core",reliability:"reliability-core",scheduling:"scheduling-core",specialty:"specialty-core"};
 for(const audience of audiences){
  const size=token(audience);assert.ok(size<exchange&&size<phone,audience+" token "+size);
  if(audience==="clinical")continue; // its token carries no rights: the service reads them from the database
  assert.ok(service[audience],audience);
  const kb=/max-http-request-header-size: *([0-9]+)KB/.exec(read("services/"+service[audience]+"/src/main/resources/application.yml"));
  // Operations also receives the person's HR token in the same request. 1500 characters are kept for the other headers.
  const sent=size+(audience==="operations"?token("hr"):0)+1500;
  assert.ok(sent<(kb?Number(kb[1]):8)*1024,audience+": "+sent+" characters of headers");
 }
});
