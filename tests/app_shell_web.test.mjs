/**
 * The staff menu: every module and screen is in it once, every entry opens a real page, and a module without a right or switched off is
 * never shown as available. The browser receives statuses only, never tokens or rights.
 * Needs no database, browser or running service.
 */
import {screenPath,canonicalRedirect} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {generateKeyPairSync,createSign} from "node:crypto";
import {moduleStatus,refusalKind,isRefusalCode} from "../apps/web/lib/app-shell/module-status.mjs";
import {verifiedClaims} from "../apps/web/lib/app-shell/verified-claims.mjs";

const read=p=>readFileSync(p,"utf8");
const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const modules=catalog.groups.flatMap(g=>g.modules);
const screens=[...catalog.shared.screens,...modules.flatMap(m=>m.screens)];

function routeExists(route){
 const path=route.split(/[?#]/)[0].replace(/^\//,"");
 const parts=path.split("/");
 const direct="apps/web/app/"+path+"/page.tsx";
 if(existsSync(direct))return true;
 const parent="apps/web/app/"+parts.slice(0,-1).join("/");
 return ["[screen]","[screenId]"].some(d=>existsSync(parent+"/"+d+"/page.tsx"));
}

test("navigation covers all 40 modules and 261 canonical screens exactly once, in EN and FR",()=>{
 assert.equal(modules.length,40);
 assert.equal(new Set(modules.map(m=>m.id)).size,40);
 assert.deepEqual(catalog.groups.map(g=>g.en),["Patient access","Clinical","Diagnostics and pharmacy","Support services","Revenue","Workforce","Platform"]);
 assert.deepEqual(screens.map(s=>s.id).sort(),canon.map(s=>s.id).sort());
 for(const s of [...screens,...modules,...catalog.groups]){assert.ok(s.en?.trim(),s.id);assert.ok(s.fr?.trim(),s.id);}
});

test("every navigation entry resolves to a route that exists",()=>{
 for(const s of screens){assert.equal(s.route,screenPath(s.id));assert.ok(routeExists(s.route.startsWith("/portal/")?"/portal/patient":"/workforce/clinical/"+s.id),s.id); }
 for(const id of ["M15-S01","M17-S01","M20-S01","M33-S01","M36-S01"])assert.ok(screens.find(s=>s.id===id).legacyRoute,id);
 for(const s of screens.filter(s=>s.legacyRoute)){assert.equal(s.route,screenPath(s.id),s.id);const [oldPath,oldQuery=""]=s.legacyRoute.split("?");assert.equal(canonicalRedirect(oldPath,oldQuery),s.route,s.legacyRoute);}
 assert.equal(screens.find(s=>s.id==="M19-S01").route,screenPath("M19-S01"));
 assert.equal(screens.find(s=>s.id==="M18-S01").route,screenPath("M18-S01"));
});

test("entry routes resolve to the real pages and sign-in lands on the workforce home",()=>{
 assert.match(read("apps/web/app/workforce/revenue/page.tsx"),/redirect\(screenPath\("M19-S01"\)\)/);
 assert.match(read("apps/web/app/patient/page.tsx"),/redirect\("\/portal\/patient"\)/);
 assert.match(read("apps/web/app/workforce/patients/page.tsx"),/redirect\(screenPath\("M01-S01"\)\)/);
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/demo\?\.home\?\?"\/workforce"/);
 for(const layout of ["workforce","platform"])assert.ok(read(`apps/web/app/${layout}/layout.tsx`).includes("AppShell"));
});

const gated={id:"M19",gated:true,originEnv:"O",service:"operations",permissionPrefixes:["m19:"]};
const open={id:"M21",gated:false,originEnv:"O",service:"operations",permissionPrefixes:["m21:"]};
const signed={signedIn:true,identityReady:true};
const env={O:"https://x.test"};
const ok=permissions=>({operations:{ok:true,permissions}});

test("a gated module is switched off even for a session holding its permission",()=>{
 const dark={id:"M14",gated:true,originEnv:"O",service:"operations",permissionPrefixes:["m14:"]};
 assert.equal(moduleStatus(dark,env,signed,ok(["m14:read"])),"off");
 const enabled={...env,MEDICURIA_M14_ENABLED:"true",MEDICURIA_M14_AUTHORIZATION_REF:"REF-123456"};
 assert.equal(moduleStatus(dark,enabled,signed,ok(["m14:read"])),"available");
 assert.equal(moduleStatus(dark,{...env,MEDICURIA_M14_ENABLED:"true"},signed,ok(["m14:read"])),"off");
});
test("a module the owner switched on is available unless it is switched off",()=>{
 assert.equal(moduleStatus(gated,env,signed,ok(["m19:read"])),"available");
 assert.equal(moduleStatus(gated,{...env,MEDICURIA_M19_ENABLED:"false"},signed,ok(["m19:read"])),"off");
});

test("status is never available without a positive grant",()=>{
 assert.equal(moduleStatus(open,env,signed,ok(["m21:read"])),"available");
 assert.equal(moduleStatus(open,env,signed,ok(["m22:read"])),"role");
 assert.equal(moduleStatus(open,env,signed,ok(null)),"check");
 assert.equal(moduleStatus(open,env,signed,{}),"check");
 assert.equal(moduleStatus({...open,service:null},env,signed,{}),"check");
 assert.equal(moduleStatus(open,{},signed,ok(["m21:read"])),"setup");
 assert.equal(moduleStatus(open,env,{signedIn:false,identityReady:true},{}),"signin");
 assert.equal(moduleStatus(open,env,{signedIn:false,identityReady:false},{}),"setup");
 assert.equal(moduleStatus(open,env,signed,{operations:{ok:false,status:403,error:"service_access_denied"}}),"role");
 assert.equal(moduleStatus(open,env,signed,{operations:{ok:false,status:503,error:"service_token_unavailable"}}),"unreachable");
 assert.equal(moduleStatus(open,env,signed,{operations:{ok:false,status:503,error:"service_token_not_configured"}}),"setup");
});

test("own workday grants (m24:self_*) never open the HR module",()=>{
 const hr={...open,id:"M24",permissionPrefixes:["m24:"]};
 assert.equal(moduleStatus(hr,env,signed,ok(["m24:self_gate_scan","m24:self_workday_read"])),"role");
 assert.equal(moduleStatus(hr,env,signed,ok(["m24:self_workday_read","m24:staff_read"])),"available");
 assert.equal(moduleStatus({...hr,permissionPrefixes:["m24:self_"]},env,signed,ok(["m24:self_workday_read"])),"available");
});

test("refusals are classified by true cause",()=>{
 assert.equal(refusalKind(503,"module_not_authorized"),"off");
 assert.equal(refusalKind(403,"service_access_denied"),"role");
 assert.equal(refusalKind(403,"workforce_shift_inactive"),"shift");
 assert.equal(refusalKind(401,"workforce_shift_inactive"),"signin");
 assert.ok(isRefusalCode("workforce_shift_inactive"));
 assert.equal(refusalKind(401,"identity_denied"),"signin");
 assert.equal(refusalKind(503,"cell_not_integrated"),"setup");
 assert.equal(refusalKind(503,"billing_not_configured"),"setup");
 assert.equal(refusalKind(0,"lab_unavailable"),"unreachable");
 assert.ok(isRefusalCode("module_not_authorized"));
 assert.ok(!isRefusalCode("stale_version"));
 const ops=read("apps/web/components/OperationsWorkbench.tsx");
 assert.ok(ops.includes("<RefusalState status={refusal.status} code={refusal.code}>"));
 // The identity-provider prerequisites are shown only for a genuine setup failure, never for a role denial.
 assert.ok(ops.includes('refusalKind(refusal.status,refusal.code)==="setup"&&<p><strong>{t("wb.unavailableTitle")}'));
});

test("claims are only returned for a token signed by the pinned issuer key",()=>{
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const other=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey;
 const b=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
 const mint=(claims,key=privateKey)=>{
  const body=b({alg:"RS256",kid:"k"})+"."+b(claims);
  return body+"."+createSign("RSA-SHA256").update(body).sign(key).toString("base64url");
 };
 const jwk=publicKey.export({format:"jwk"});
 const jwks={keys:[{...jwk,kid:"k",use:"sig"}]};
 const now=1800000000000,exp=now/1000+300,opts={issuer:"https://i.test",audience:"web",jwks,now};
 const good={iss:"https://i.test",aud:"web",sub:"abc",exp};
 assert.equal(verifiedClaims(mint(good),opts)?.sub,"abc");
 assert.equal(verifiedClaims(mint(good,other),opts),null);
 assert.equal(verifiedClaims(mint({...good,aud:"other"}),opts),null);
 assert.equal(verifiedClaims(mint({...good,iss:"https://evil.test"}),opts),null);
 assert.equal(verifiedClaims(mint({...good,exp:now/1000-1}),opts),null);
});

test("the shell receives statuses only, never tokens or grants",()=>{
 const load=read("apps/web/lib/app-shell/load-shell-state.ts");
 assert.match(load,/return \{signedIn,identityReady,user:claims\?displayName\(claims\):null,facility,statuses,scopeKey,sessionTag:sessionTag\(claims\?\.sub,claims\?\.auth_time\?\?claims\?\.iat\),roleProfile,severalJobs:signedIn&&holdsSecondJob\(dashboardProfile\(roleProfile\),Object\.values\(known\)\.flatMap\(list=>list\?\?\[\]\)\),homePage:ownHomePage\(roleProfile,statuses\),rightsLate:signedIn&&rightsLate\(exchanges\),hiddenMenu:signedIn\?hiddenMenuEntries\(known\):\[\],staffId:signedIn&&typeof claims\?\.sub==="string"\?claims\.sub:null,pharmacyDispenser:!signedIn\|\|!known\.pharmacy\?\.includes\("pharmacy\.dispense"\)\?null:known\.pharmacy\.includes\("pharmacy\.exception\.resolve"\)\?"pharmacist":"technician",pharmacyRecords:signedIn&&\(known\.pharmacy\?\.includes\("pharmacy\.stock\.propose"\)\?\?false\),pharmacyRules:signedIn&&\(known\.pharmacy\?\.includes\("pharmacy\.config\.propose"\)\?\?false\),pharmacyAccounts:signedIn&&Object\.values\(known\)\.some\(l=>l\?\.includes\("pharmacy\.stock\.approve"\)\),stockAccounts:signedIn&&\(known\.operations\?\.includes\("m21:match"\)\?\?false\),reviewer\}/);
 // severalJobs is a yes/no that only offers "All my pages"; which rights it was worked out from stays on the server.
 // pharmacyDispenser is one of two words (pharmacist or technician) that picks the drawn page; the pharmacy service decides each act.
 // pharmacyAccounts and stockAccounts are yes/no flags (stockAccounts from m21:match) that only show or hide drawn tabs; the service still checks the grant on every read.
 // The role menu profile and the hidden menu entries are names of menus and screens only, never a grant or a token.
 assert.doesNotMatch(load,/hiddenMenu:[^,]*permissions/);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.ok(!shell.includes("medicuria_permissions"));
 assert.ok(shell.includes("csrfHeader()"));
});

// Owner 2026-12-12: personal settings and accessibility belong under the user profile. They are reached from the profile menu,
// never from a sidebar, and the account menu holds them. The registered addresses do not change.
test("personal settings and help sit under My profile, not in any sidebar",()=>{
 const nav=JSON.parse(readFileSync(new URL("../apps/web/lib/app-shell/role-nav.json",import.meta.url),"utf8"));
 const jobs=JSON.parse(readFileSync(new URL("../apps/web/lib/app-shell/job-nav.json",import.meta.url),"utf8"));
 const listed=[...Object.values(nav.roles),...Object.values(jobs.roles)].flatMap(r=>r.groups.flatMap(g=>g.ids)).filter(id=>id==="G-S06"||id==="G-S11");
 assert.deepEqual(listed,[],"no role menu lists Preferences or Help");
 const shell=readFileSync(new URL("../apps/web/components/app-shell/AppShell.tsx",import.meta.url),"utf8");
 assert.match(shell,/const ACCOUNT_SCREENS=\["G-S06","G-S11"\]/);
 assert.match(shell,/!ACCOUNT_SCREENS\.includes\(x\.id\)/,"a sidebar never shows them, whatever a menu file says");
 for(const word of ["myProfile","preferences","help"])assert.match(shell,new RegExp("<li><Link href=[^\\n]*\\{t\\."+word+"\\}</Link></li>"),"account menu: "+word);
 assert.doesNotMatch(shell,/workspaceTabs|crumbs/,"no second navigation over the page");
});

// 22 December 2026: with ?lang=fr in the address the nurse menu marked "Mon travail" on the vital signs page.
test("the menu marks the open page whatever the language in the address",async()=>{
 const {sameView,canonicalRedirect}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 assert.equal(sameView("?view=vitals","?view=vitals&lang=fr"),true);
 assert.equal(sameView("?view=vitals","?lang=fr&view=vitals"),true);
 assert.equal(sameView("?view=vitals","?view=tasks&lang=fr"),false);
 assert.equal(sameView("?view=vitals","?lang=fr"),false);
 const shell=readFileSync(new URL("../apps/web/components/app-shell/AppShell.tsx",import.meta.url),"utf8");
 assert.match(shell,/sameView\(target\.search,here\.search\)/);
 // The address without its last "s" opens the registered page and keeps what else it carried.
 assert.equal(canonicalRedirect("/workforce/integrations/developer-application-and-credential","?lang=fr"),"/workforce/integrations/developer-application-and-credentials?lang=fr");
 assert.equal(canonicalRedirect("/workforce/integrations/developer-application-and-credentials",""),null);
});
