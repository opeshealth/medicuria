// PIN screen lock (doctor and nurse drawings, gate "lock"): shared rules, the lock screen, the same-origin route, the sign-in contract
// and the two hospital settings. The PIN check itself is the staff sign-in service's (services/staff-signin, Java tests).
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {ACTIVITY_EVENTS,LOCKED_MARKER,SCREEN_LOCK_ROUTE,idleDelay,lockMarkerPresent,unlockAnswer} from "../apps/web/components/app-shell/screen-lock.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server");
const ts=appRequire("typescript");
const route=read("apps/web/app/api/operations/auth/screen-lock/route.ts");

// The lock screen wears the drawing's gate (Dw2, Seal): components written in TypeScript are transpiled on the way in.
function loadTsx(file){
 const mod={exports:{}},req=createRequire(file);
 const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",js)(n=>{
  if(n.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(n==="react"||n.startsWith("react/")||n==="lucide-react")return appRequire(n);
  if(n.includes("clinical-bff"))return {csrfHeader:()=>({})};
  if(n.startsWith(".")&&!path.extname(n)){const base=path.resolve(path.dirname(file),n);for(const kind of [".tsx",".ts"])if(existsSync(base+kind))return loadTsx(base+kind);}
  return req(n);
 },mod,mod.exports);
 return mod.exports;
}
function lockScreen(props){
 const {ScreenLock}=loadTsx(path.join(root,"apps/web/components/app-shell/ScreenLock.tsx"));
 return renderToStaticMarkup(React.createElement(ScreenLock,{onUnlocked(){},onSignedOut(){},...props}));
}

test("the shared rules: marker, idle delay from the hospital setting, and the four answers of an unlock",()=>{
 assert.equal(SCREEN_LOCK_ROUTE,"/api/operations/auth/screen-lock");
 assert.ok(lockMarkerPresent("a=b; "+LOCKED_MARKER+"=1"));
 assert.ok(!lockMarkerPresent(LOCKED_MARKER+"=0")&&!lockMarkerPresent("")&&!lockMarkerPresent(undefined));
 assert.equal(idleDelay(5),300000);
 for(const bad of [0,121,2.5,"5",null,undefined])assert.equal(idleDelay(bad),null,"an unknown setting never locks on a made-up time");
 assert.equal(unlockAnswer(200,{result:"ok"}),"unlocked");
 assert.equal(unlockAnswer(403,{result:"refused",signOut:false}),"refused");
 assert.equal(unlockAnswer(403,{result:"refused",signOut:true}),"signOut");
 assert.equal(unlockAnswer(503,null),"unavailable");
 assert.equal(unlockAnswer(200,{}),"unavailable","only an explicit ok unlocks");
 assert.ok(ACTIVITY_EVENTS.includes("keydown")&&ACTIVITY_EVENTS.includes("pointerdown"));
});

test("the lock screen: modal, own PIN only, Not me signs out, English and French, no reason for a refusal",()=>{
 for(const [lang,title,unlock,notMe,idle] of [["en","Screen locked","Unlock","Not me: sign out","after 5 minutes"],["fr","Écran verrouillé","Déverrouiller","Ce n’est pas moi : se déconnecter","après 5 minutes"]]){
  const html=lockScreen({lang,personName:"Synthetic Clinician",idleMinutes:5});
  assert.match(html,/<dialog[^>]*aria-labelledby="screen-lock-title"[^>]*data-screen-lock/);
  assert.match(html,new RegExp('<h2 id="screen-lock-title">'+title+'</h2>'));
  assert.match(html,/<label for="screen-lock-pin">/);
  assert.match(html,/<input(?=[^>]*type="password")(?=[^>]*inputMode="numeric")(?=[^>]*autoComplete="off")[^>]*id="screen-lock-pin"/);
  assert.ok(html.includes(unlock)&&html.includes(notMe.replace("’","’"))&&html.includes(idle));
  assert.match(html,/data-screen-unlock/);assert.match(html,/data-screen-lock-signout/);
  assert.match(html,/Synthetic Clinician/);
  // The drawing's gate: brand panel with the seal, form panel with the clock, the person and the PIN field.
  assert.match(html,/<div id="gate" class="gx">/);
  assert.match(html,/<div class="gbrand">/);assert.match(html,/class="gseal"/);assert.match(html,/<div class="gform">/);assert.match(html,/class="gwho"/);
  assert.match(html,/<button type="submit" class="sm p"/);
 }
 assert.match(lockScreen({lang:"en",personName:null,idleMinutes:null,hospital:{name:"Test Hospital"}}),/<h1>Test Hospital<\/h1>/,"the hospital's own name");
 assert.match(lockScreen({lang:"en",personName:null,idleMinutes:null}),/<h1>Medicuria<\/h1>/,"no hospital name known: the product name");
 assert.doesNotMatch(lockScreen({lang:"en",personName:null,idleMinutes:null}),/minutes/,"no idle note without the hospital setting");
 const src=read("apps/web/components/app-shell/ScreenLock.tsx");
 assert.match(src,/addEventListener\("cancel",stay\)/,"Escape never closes it");
 assert.match(src,/action:"unlock",pin/);assert.match(src,/action:"signout"/);
 assert.doesNotMatch(src,/console\.|localStorage/,"the PIN is never logged or stored");
 assert.doesNotMatch(src,/#[0-9a-f]{3,6}\b|\d+px/i,"tokens only");
});

test("the route: same origin and CSRF, the person from the verified held token, PIN to the sign-in service only",()=>{
 assert.match(route,/opsCheckOrigin\(request,config\)\|\|!opsCheckCsrf\(request\)\)return json\(\{error:"csrf_denied"\},403\)/);
 assert.match(route,/verifiedClaims\(token,\{issuer:config\.issuer,audience:config\.clientId,jwks:/);
 assert.match(route,/user_ref:who\.sub,pin/,"the browser never names the person");
 assert.doesNotMatch(route,/body\.(user|user_ref|sub|staff)/);
 assert.match(route,/"\/internal\/unlock"/);assert.match(route,/"\/internal\/screen-lock-settings"/);
 assert.match(route,/Authorization:"Bearer "\+channel!?\.secret/);
 assert.match(route,/secret\.length<32/);
 assert.match(route,/path:SCREEN_LOCK_ROUTE,maxAge,sameSite:"strict"/,"the held session goes to this address only");
 assert.match(route,/response\.cookies\.set\(OPS_COOKIE\.token,"",opsCookieOptions\(\{maxAge:0\}\)\)/,"locking removes the session cookie");
 assert.match(route,/"Cache-Control":"no-store, private"/);
 assert.doesNotMatch(route,/console\./);
 // Only the service's answer unlocks; a refusal says refused and nothing else.
 assert.match(route,/if\(res\.status===200\)\{/);
 assert.doesNotMatch(route,/reason|locked_until|attempts/i);
});

test("the shell: lock button and phone menu lock the screen, idle lock from the hospital setting, fallback to the session-lock screen",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/onClick=\{\(\)=>void lockScreen\(\)\}[^>]*data-shell-lock\b/);
 assert.match(shell,/onClick=\{\(\)=>void lockScreen\(\)\}[^>]*data-shell-lock-menu/);
 assert.match(shell,/idleDelay\(lockSettings\.idleMinutes\)/);
 assert.match(shell,/if\(lockHref\)window\.location\.href=lockHref/,"no PIN lock here: the session-lock screen, never an open screen");
 assert.match(shell,/lockMarkerPresent\(document\.cookie\)/,"a reload while locked shows the lock screen again");
});

test("contract, migration and hospital settings agree on the two values",()=>{
 const contract=read("contracts/openapi/medicuria-staff-signin-v1.yaml");
 assert.match(contract,/\/internal\/unlock:/);assert.match(contract,/\/internal\/screen-lock-settings:/);
 assert.match(contract,/unlockTries: \{type: integer, minimum: 1, maximum: 10, default: 3\}/);
 assert.match(contract,/idleMinutes: \{type: integer, minimum: 1, maximum: 120, default: 5\}/);
 const sql=read("services/staff-signin/db/migration/V004__screen_lock.sql");
 assert.match(sql,/screen_unlock_tries[^,]*DEFAULT 3[^,]*BETWEEN 1 AND 10/);
 assert.match(sql,/idle_lock_minutes[^,]*DEFAULT 5[^,]*BETWEEN 1 AND 120/);
 const settings=JSON.parse(read("registers/facility-settings.d/screen-lock.json"));
 const by=Object.fromEntries(settings.map(s=>[s.key,s]));
 assert.deepEqual([by["m33.screenLock.unlockTries"].default,by["m33.screenLock.unlockTries"].min,by["m33.screenLock.unlockTries"].max],[3,1,10]);
 assert.deepEqual([by["m33.screenLock.idleMinutes"].default,by["m33.screenLock.idleMinutes"].min,by["m33.screenLock.idleMinutes"].max],[5,1,120]);
 const generated=read("apps/web/lib/facility-configuration/facility-settings.json");
 assert.ok(generated.includes("m33.screenLock.unlockTries")&&generated.includes("m33.screenLock.idleMinutes"));
});
