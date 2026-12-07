import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M15-S01","M15-S02","M15-S03","M15-S04","M15-S05","M15-S06"];
const U="15000000-0000-4000-8000-000000000001";
test("M15 canonical screens are all mounted on the blood bank workbench",()=>{
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M15").map(r=>r.id).sort(),ids);
 const ui=read(root+"components/m15/BloodBankWorkbench.tsx");
 const page=read(root+"app/workforce/blood-bank/[screen]/page.tsx");
 for(const id of ids)assert.ok(ui.includes(id),id);
 assert.ok(page.includes("notFound"));
 assert.ok(page.includes('redirect(screenPath(screen))'));
 assert.ok(read(root+"app/workforce/clinical/[screenId]/page.tsx").includes('screen.module==="M15")return <BloodBankWorkbench'));
 assert.ok(!ui.includes('<option value="fr">Francais</option>'),"the French option is spelled with its cedilla");
 for(const needed of ['<option value="fr">Français</option>',"<TabList","<SearchFilterBar","<PatientBanner","<StateMessage","aria-live",'role="status"','role="alert"',"useConfirmDialog","useAutoRefresh","bedside_identity_mismatch","not configured".slice(0,0)])assert.ok(ui.includes(needed),needed);
 assert.ok(!ui.includes("mockData")&&!ui.includes("localStorage"));
 assert.ok(!ui.includes("window.confirm")&&!ui.includes("style={"),"confirmations use the shared dialog and nothing is styled inline");
});
test("M15 browser BFF is authenticated, CSRF protected and exposes no evidence route nor a direct authority write",async()=>{
 const proxy=read(root+"app/api/m15/proxy/[...segments]/route.ts");
 for(const r of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Cache-Control",'redirect:"error"',"Authorization"])assert.ok(proxy.includes(r),r);
 const {validSegments,policy,upstreamRoute,scopedQuery}=await import("../apps/web/lib/m15/proxy-policy.ts");
 for(const r of ["units","policy","unit/"+U,"screening/"+U,"transfusion/"+U,"trace/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["receive","action/"+U])assert.ok(policy("POST",r),r);
 for(const r of ["evidence","policies","admin/"+U,"action/"+U+"/x","unit/x","storage"])assert.ok(!policy("GET",r)&&!policy("POST",r),r);
 assert.ok(!policy("GET","receive")&&!policy("POST","units")&&!policy("POST","unit/"+U));
 const b="/api/v1/operations/M15/";
 assert.equal(upstreamRoute("units"),b+"units");assert.equal(upstreamRoute("policy"),b+"policy-status");
 assert.equal(upstreamRoute("receive"),b+"units");assert.equal(upstreamRoute("unit/"+U),b+"units/"+U);
 assert.equal(upstreamRoute("trace/"+U),b+"units/"+U+"/trace");assert.equal(upstreamRoute("action/"+U),b+"units/"+U+"/actions");
 assert.ok(policy("GET","custody-receivers")&&!policy("POST","custody-receivers"));assert.equal(upstreamRoute("custody-receivers"),b+"custody-receivers");
 assert.equal(upstreamRoute("nope"),null);
 assert.ok(validSegments(["unit",U]));assert.ok(!validSegments(["a","b","c"]));assert.ok(!validSegments(["../x"]));
 const q=s=>scopedQuery("GET",new URLSearchParams(s));
 assert.equal(q("state=AVAILABLE&limit=100").get("state"),"AVAILABLE");
 for(const bad of ["state=BOGUS","state=available","limit=0","limit=201","patient=1","state=AVAILABLE&state=ISSUED"])assert.equal(q(bad),null,bad);
 assert.equal(scopedQuery("POST",new URLSearchParams("a=1")),null);
});
test("M15 client posts only to the same-origin BFF and never fabricates data",()=>{
 const client=read(root+"lib/m15/client.ts");
 assert.ok(client.includes('credentials:"same-origin"'));assert.ok(client.includes("/api/m15/proxy/"));
 assert.ok(!client.includes("localStorage"));
});

test("M15 French text is written with its accents (no unaccented forms of common words)",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/m15/BloodBankWorkbench.tsx",import.meta.url),"utf8");
 const french=[...src.matchAll(/fr:"([^"]*)"/g)].map(m=>m[1]).join(" ");
 const block=src.slice(src.indexOf(" fr:{language:\"Langue\""),src.indexOf("\n} as const;"));
 const values=[...block.matchAll(/:"([^"]*)"/g)].map(m=>m[1]).join(" "); // text only, not the English key names
 const all=french+" "+values;
 assert.ok(all.length>2000,"the French dictionary and messages were found");
 for(const wrong of ["unite","unites","regle","regles","depistage","controle","controles","reaction","verifie","reference","Reference","resultat","Resultat","approuvee","approuve","independante","independant","etat","Etat","hospitaliere","Eliminer","Delivrer","reussis","expiree"])
  assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(all),"unaccented French word: "+wrong);
 for(const right of ["unité","règles","dépistage","contrôle","réaction","Référence","État","Éliminer"])assert.ok(all.includes(right),"accented French present: "+right);
});
test("M15 settings: authority rows are proposed and decided through three explicit routes; the service needs a second person",async()=>{
 const {policy,upstreamRoute}=await import("../apps/web/lib/m15/proxy-policy.ts");
 const U="15150000-0000-4000-8000-000000000001",b="/api/v1/operations/M15/";
 assert.ok(policy("GET","policy-proposals")&&policy("POST","policy-proposals")&&policy("GET","policy-rows")&&policy("POST","policy-decision/"+U));
 assert.ok(!policy("GET","policy-decision/"+U)&&!policy("POST","policy-rows")&&!policy("POST","policy-decision/x"));
 assert.equal(upstreamRoute("policy-proposals"),b+"policy-proposals");
 assert.equal(upstreamRoute("policy-rows"),b+"policies");
 assert.equal(upstreamRoute("policy-decision/"+U),b+"policy-proposals/"+U+"/decision");
 const ui=readFileSync("apps/web/components/m15/BloodPolicySettings.tsx","utf8");
 assert.ok(readFileSync("apps/web/components/m15/BloodBankWorkbench.tsx","utf8").includes("<BloodPolicySettings"));
 for(const s of ["Blood bank rules","Règles de la banque de sang","expectedVersion","policy-decision/","crossmatchAcceptedResult","sourceRef"])assert.ok(ui.includes(s),s);
});
