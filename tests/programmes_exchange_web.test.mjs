import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {allowed,query,safeSegments} from "../apps/web/lib/programmes/proxy-policy.ts";
import {PAGES,SUR_PAGES,WORD_KEYS,ERROR_KEYS,word,errorText} from "../apps/web/lib/programmes/pages.ts";

const id="0b6f3c1e-8f1a-4d2b-9c3e-2a1b4c5d6e7f";
test("the eight exchange pages exist with their own route and EN/FR text",()=>{
 assert.deepEqual(PAGES.map(p=>p.id),["X-F-P01","X-F-P02","X-F-P03","X-F-P04","X-F-P05","X-F-P06","X-F-P07","X-F-P08"]);
 for(const p of PAGES){assert.ok(p.en&&p.fr&&p.introEn&&p.introFr&&p.en!==p.fr,p.id);}
 assert.ok(existsSync("apps/web/app/workforce/programmes/exchange/[page]/page.tsx"));
 for(const k of WORD_KEYS)assert.ok(word("en",k).length>0&&word("fr",k).length>0,k);
 for(const k of ERROR_KEYS)assert.notEqual(errorText("en",k),errorText("fr",k),k);
});
test("reads and commands are allowlisted; anything else is refused",()=>{
 assert.ok(allowed("GET","connection"));assert.ok(allowed("GET","outbox/"+id));
 assert.ok(allowed("POST","connection/"+id+"/handshake"));assert.ok(allowed("POST","datasets/surveillance.case.revised.v1/switch"));
 assert.ok(allowed("POST","exceptions/"+id+"/resolution"));assert.ok(allowed("POST","identity-links/"+id+"/decision"));
 assert.ok(!allowed("POST","outbox"),"the browser never submits owner events");
 assert.ok(!allowed("GET","connection/"+id+"/handshake"));assert.ok(!allowed("POST","connection/"+id+"/delete"));
 assert.ok(!allowed("GET","../actuator"));
});
test("path segments refuse traversal and odd characters",()=>{
 assert.ok(safeSegments(["datasets","claims.claim.submitted.v1","switch"]));
 for(const bad of [[".."],["."],["a/b"],["%2e%2e"],[],["a","b","c","d","e"]])assert.ok(!safeSegments(bad),JSON.stringify(bad));
});
test("only known filters with valid values pass",()=>{
 assert.equal(query("GET","outbox",new URLSearchParams("page=0&size=25&state=queued"))?.toString(),"page=0&size=25&state=queued");
 assert.equal(query("GET","outbox",new URLSearchParams("evil=1")),null);
 assert.equal(query("GET","outbox",new URLSearchParams("page=1&page=2")),null);
 assert.equal(query("GET","identity-links",new URLSearchParams("patient=not-a-uuid")),null);
 assert.equal(query("POST","connection",new URLSearchParams("x=1")),null);
});
test("the proxy keeps the security of the model proxy",()=>{
 const src=readFileSync("apps/web/app/api/programmes/proxy/[...segments]/route.ts","utf8");
 for(const s of ["opsCheckCsrf","opsCheckOrigin","readBoundedBody","redirect:\"error\"","idempotency_key_required",'serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"programmes")',"u.protocol!==\"https:\""])
  assert.ok(src.includes(s),s);
 assert.ok(readFileSync("apps/web/lib/service-token-exchange.mjs","utf8").includes('programmes:"MEDICURIA_PROGRAMMES_OIDC_AUDIENCE"'));
});
test("no product address of OHN is written in the web code",()=>{
 for(const f of ["apps/web/lib/programmes/pages.ts","apps/web/components/programmes/ExchangeWorkspace.tsx","apps/web/components/programmes/SurveillanceWorkspace.tsx"])
  assert.ok(!/opeshealthnetwork/i.test(readFileSync(f,"utf8")),f);
});
test("the first four surveillance pages exist with EN/FR text and their routes",()=>{
 assert.deepEqual(SUR_PAGES.map(p=>p.id),["SUR-F-P02","SUR-F-P03","SUR-F-P04","SUR-F-P10"]);
 for(const p of SUR_PAGES){assert.ok(p.en&&p.fr&&p.introEn&&p.introFr&&p.en!==p.fr,p.id);}
 assert.ok(existsSync("apps/web/app/workforce/programmes/sur/[page]/page.tsx"));
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 for(const p of SUR_PAGES){const r=reg.pages.find(x=>x.id===p.id);assert.equal(r.route,"/workforce/programmes/sur/"+p.slug,p.id);}
});
test("surveillance commands are allowlisted and the browser cannot write a case directly",()=>{
 assert.ok(allowed("GET","sur/cases"));assert.ok(allowed("GET","sur/cases/"+id));assert.ok(allowed("POST","sur/cases/"+id+"/revision"));assert.ok(allowed("POST","sur/cases/"+id+"/notification"));
 assert.ok(allowed("POST","sur/signals/"+id+"/review"));assert.ok(allowed("POST","sur/reports/drafts"));assert.ok(allowed("POST","sur/reports/"+id+"/decision"));
 assert.ok(!allowed("POST","sur/cases"),"cases open only from a reviewed signal");assert.ok(!allowed("POST","sur/cases/"+id+"/delete"));
 assert.equal(query("GET","sur/cases",new URLSearchParams("state=confirmed&page=0"))?.toString(),"state=confirmed&page=0");
 assert.equal(query("GET","sur/cases",new URLSearchParams("patient=x")),null);
});
test("the OHN Health ID calls are allowlisted and only the request list is readable",()=>{
 for(const p of ["health-ids/lookup","health-ids/match","health-ids/links","health-ids/requests"])assert.ok(allowed("POST",p),p);
 assert.ok(allowed("GET","health-ids/requests"));assert.ok(!allowed("GET","health-ids/lookup"));assert.ok(!allowed("POST","health-ids/issue"));
 assert.equal(query("GET","health-ids/requests",new URLSearchParams("patient="+id))?.toString(),"patient="+id);
 for(const k of ["health_id_off","ohn_unavailable","health_id_not_found"])assert.notEqual(errorText("en",k),errorText("fr",k));
});
test("malaria pages are views over the surveillance kernel",async()=>{
 const {MAL_PAGES}=await import("../apps/web/lib/programmes/pages.ts");
 assert.deepEqual(MAL_PAGES.map(p=>p.id),["MAL-F-P05","MAL-F-P06","MAL-F-P14"]);
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 for(const p of MAL_PAGES){assert.ok(p.en!==p.fr&&p.introEn&&p.introFr,p.id);assert.equal(reg.pages.find(x=>x.id===p.id).route,"/workforce/programmes/mal/"+p.slug,p.id);}
 const src=readFileSync("apps/web/components/programmes/SurveillanceWorkspace.tsx","utf8");
 assert.ok(src.includes('programme="MAL"')&&!/mal_cases|malaria_cases/.test(src),"no separate malaria record");
 assert.equal(query("GET","sur/reports",new URLSearchParams("programme=MAL"))?.toString(),"programme=MAL");
});
test("UHC-F-P02 reads the Health ID link and M20 coverage and keeps no copy",async()=>{
 const {UHC_PAGES}=await import("../apps/web/lib/programmes/pages.ts");
 assert.deepEqual(UHC_PAGES.map(p=>p.id),["UHC-F-P02"]);
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 assert.equal(reg.pages.find(x=>x.id==="UHC-F-P02").route,"/workforce/programmes/uhc/beneficiary-search");
 const src=readFileSync("apps/web/components/programmes/UhcWorkspace.tsx","utf8");
 assert.ok(src.includes('"identity-links?patient="')&&src.includes('"coverages"')&&src.includes("HealthIdPanel"));
 assert.ok(!/opeshealthnetwork/i.test(src));
});
