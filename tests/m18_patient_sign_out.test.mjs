/**
 * Patient sign-out works only from our own site and removes only the patient's cookie.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=file=>readFileSync(path.join(root,file),"utf8");
const route=read("apps/web/app/api/patient-portal/patient-logout/route.ts");
const ui=read("apps/web/components/patient-portal/PatientPortal.tsx");
const words=read("apps/web/lib/patient-portal/patient-i18n.ts");
const css=read("apps/web/components/patient-portal/patient-portal.module.css");

test("patient sign-out is a POST from this site only and expires only the patient cookie",()=>{
 assert.match(route,/export async function POST\(/);
 assert.ok(!/export async function (GET|PUT|DELETE|PATCH)\(/.test(route),"no other method signs a patient out");
 // Refusal comes before any cookie is touched.
 const refuse=route.indexOf('send({error:"csrf_denied"},403)'),clear=route.indexOf("response.cookies.set(");
 assert.ok(refuse>0&&clear>refuse);
 assert.match(route,/!opsCheckOrigin\(request,config\)\|\|request\.headers\.get\("x-requested-with"\)!=="synq-m18-patient"/);
 assert.match(route,/response\.cookies\.set\(cookieName,"",opsCookieOptions\(\{maxAge:0\}\)\)/);
 assert.equal(route.match(/cookies\.set\(/g).length,1,"staff cookies are not touched");
 assert.match(route,/patientCookieName\(\)/);
 assert.match(route,/"Cache-Control":"no-store"/);
 assert.ok(!/redirect|searchParams|fetch\(/.test(route),"no redirect target, no query input, no outbound call");
 // The cookie is expired with the same attributes it was set with.
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/landing\.cookies\.set\(cookieName,portal\.token,opsCookieOptions\(\{maxAge\}\)\)/);
 // The same header the patient routes demand for every change.
 assert.match(read("apps/web/app/api/patient-portal/patient/[...segments]/route.ts"),/"x-requested-with"\)!=="synq-m18-patient"/);
});

test("the portal brand bar has a Sign out button in both languages",()=>{
 assert.match(words,/signOut:"Sign out"/);
 assert.match(words,/signOut:"Se déconnecter"/);
 assert.equal(words.match(/signOutFailed:"/g).length,2);
 assert.match(ui,/<button type="button" data-action="patient-sign-out" disabled=\{busy\|\|leaving\} onClick=\{signOut\}><LogOut aria-hidden="true"\/>\{t\.signOut\}<\/button>\s*<\/div>\s*<\/div>/,"last control of the brand bar, after the language list, with its icon");
 assert.match(ui,/fetch\("\/api\/patient-portal\/patient-logout",\{method:"POST",cache:"no-store",credentials:"same-origin",\s*headers:\{"Accept":"application\/json","X-Requested-With":"synq-m18-patient"\}\}\)/);
 // Unsent work is asked about before signing out; the page leaves only after the server confirmed.
 const body=ui.slice(ui.indexOf("const executeSignOut=async"),ui.indexOf("const contextTicket"));
 assert.match(body,/const signOut=\(\)=>\{if\(!leaving\)guardLeave\(\(\)=>\{void executeSignOut\(\);\}\);\};/);
 assert.ok(body.indexOf("if(!done)")<body.indexOf('window.location.assign("/login")'));
 assert.match(body,/setMessage\(t\.signOutFailed\)/);
 assert.ok(!css.includes(".signOut"),"the button uses the shared button style, with no private class");
});
