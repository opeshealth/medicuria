import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=file=>readFileSync(path.join(root,file),"utf8");
const route=read("apps/web/app/api/m18/patient-logout/route.ts");
const ui=read("apps/web/components/m18/PatientPortal.tsx");
const words=read("apps/web/lib/m18/patient-i18n.ts");
const css=read("apps/web/components/m18/patient-portal.module.css");

test("patient sign-out is a POST from this site only and expires only the patient cookie",()=>{
 assert.match(route,/export async function POST\(/);
 assert.ok(!/export async function (GET|PUT|DELETE|PATCH)\(/.test(route),"no other method signs a patient out");
 // Refusal comes before any cookie is touched.
 const refuse=route.indexOf('send({error:"csrf_denied"},403)'),clear=route.indexOf("response.cookies.set(");
 assert.ok(refuse>0&&clear>refuse);
 assert.match(route,/!opsCheckOrigin\(request,config\)\|\|request\.headers\.get\("x-requested-with"\)!=="synq-m18-patient"/);
 assert.match(route,/response\.cookies\.set\(cookieName,"",\{\.\.\.opsCookieDefaults,maxAge:0\}\)/);
 assert.equal(route.match(/cookies\.set\(/g).length,1,"staff cookies are not touched");
 assert.match(route,/patientCookieName\(\)/);
 assert.match(route,/"Cache-Control":"no-store"/);
 assert.ok(!/redirect|searchParams|fetch\(/.test(route),"no redirect target, no query input, no outbound call");
 // The cookie is expired with the same attributes it was set with.
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/landing\.cookies\.set\(cookieName,portal\.token,\{\.\.\.opsCookieDefaults,maxAge\}\)/);
 // The same header the patient routes demand for every change.
 assert.match(read("apps/web/app/api/m18/patient/[...segments]/route.ts"),/"x-requested-with"\)!=="synq-m18-patient"/);
});

test("the portal brand bar has a Sign out button in both languages",()=>{
 assert.match(words,/signOut:"Sign out"/);
 assert.match(words,/signOut:"Se déconnecter"/);
 assert.equal(words.match(/signOutFailed:"/g).length,2);
 assert.match(ui,/<button type="button" className=\{styles\.signOut\} data-action="patient-sign-out" disabled=\{busy\|\|leaving\} onClick=\{\(\)=>\{void signOut\(\);\}\}>\{t\.signOut\}<\/button>\s*<\/div>\s*<\/div>\s*<nav/,"last control of the brand bar, after the language list");
 assert.match(ui,/fetch\("\/api\/m18\/patient-logout",\{method:"POST",cache:"no-store",credentials:"same-origin",\s*headers:\{"Accept":"application\/json","X-Requested-With":"synq-m18-patient"\}\}\)/);
 // Unsent work is asked about before signing out; the page leaves only after the server confirmed.
 const body=ui.slice(ui.indexOf("const signOut=async"),ui.indexOf("const contextTicket"));
 assert.match(body,/if\(leaving\|\|!confirmLeave\(\)\)return;/);
 assert.ok(body.indexOf("if(!done)")<body.indexOf('window.location.assign("/login")'));
 assert.match(body,/setMessage\(t\.signOutFailed\)/);
 assert.match(css,/\.workbench \.tools button\.signOut\{min-height:44px;[^}]*border:1px solid[^}]*background:var\(--surface,#fff\)/,"44px, outlined");
});
