// PIN screen lock (doctor and nurse drawings, gate "lock"): shared rules, the lock screen, the same-origin route, the sign-in contract
// and the two hospital settings. The PIN check itself is the staff sign-in service's (services/staff-signin, Java tests).
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {ACTIVITY_EVENTS,LOCKED_MARKER,SCREEN_LOCK_ROUTE,idleDelay,idleLeft,joinTabs,lastUsedEntry,leftUnused,lockChange,lockMarkerPresent,unlockAnswer} from "../apps/web/components/app-shell/screen-lock.mjs";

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
 assert.equal(idleDelay(600),36000000,"the longest time the sign-in service accepts");
 for(const bad of [0,601,2.5,"5",null,undefined])assert.equal(idleDelay(bad),null,"an unknown setting never locks on a made-up time");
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
  assert.ok(html.includes(unlock)&&html.includes(notMe)&&html.includes(idle));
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
 assert.match(route,/claimsWithKeptKeys\(token,\{issuer:config\.issuer,audience:config\.clientId\}\)/);
 assert.match(route,/user_ref:who\.sub,pin/,"the browser never names the person");
 assert.doesNotMatch(route,/body\.(user|user_ref|sub|staff)/);
 assert.match(route,/"\/internal\/unlock"/);assert.match(route,/"\/internal\/screen-lock-settings"/);
 assert.match(route,/Authorization:"Bearer "\+channel!?\.secret/);
 assert.match(route,/signinChannel\(\)/);assert.match(read("apps/web/lib/session-renewal.mjs"),/secret\.length<32/,"the address and secret rules are shared with the session renewal");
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
 assert.match(contract,/idleMinutes: \{type: integer, minimum: 1, maximum: 600, default: 5\}/);
 const sql=read("services/staff-signin/db/migration/V004__screen_lock.sql");
 assert.match(sql,/screen_unlock_tries[^,]*DEFAULT 3[^,]*BETWEEN 1 AND 10/);
 assert.match(sql,/idle_lock_minutes[^,]*DEFAULT 5[^,]*BETWEEN 1 AND 120/);
 // The owner's decision of 28 December 2026: a hospital may choose up to 10 hours (V446); the service and the table say the same.
 assert.match(read("services/staff-signin/db/migration/V446__screen_lock_up_to_ten_hours.sql"),/CHECK\(idle_lock_minutes BETWEEN 1 AND 600\)/);
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java"),/case "lock" -> range\(v, 1, 600\);/);
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/CredentialStore.java"),/idleLockMinutes > 600/);
 const settings=JSON.parse(read("registers/facility-settings.d/screen-lock.json"));
 const by=Object.fromEntries(settings.map(s=>[s.key,s]));
 assert.deepEqual([by["m33.screenLock.unlockTries"].default,by["m33.screenLock.unlockTries"].min,by["m33.screenLock.unlockTries"].max],[3,1,10]);
 assert.deepEqual([by["m33.screenLock.idleMinutes"].default,by["m33.screenLock.idleMinutes"].min,by["m33.screenLock.idleMinutes"].max],[5,1,600]);
 const generated=read("apps/web/lib/facility-configuration/facility-settings.json");
 assert.ok(generated.includes("m33.screenLock.unlockTries")&&generated.includes("m33.screenLock.idleMinutes"));
});

test("the idle clock belongs to one sign-in: a new sign-in on a shared computer never starts overdue",()=>{
 const now=1_000_000_000,five=300_000;
 assert.equal(idleLeft(now,five,now,lastUsedEntry("person-a",now-3_600_000),"person-b"),five,"the last person's clock is ignored");
 assert.equal(idleLeft(now,five,now-60_000,lastUsedEntry("a",now-1_000),"a"),299_000,"use in another tab counts");
 assert.equal(idleLeft(now,five,now-60_000,lastUsedEntry("b",now-1_000),"a"),240_000);
 assert.equal(idleLeft(now,five,now-five,lastUsedEntry("a",now+50_000),"a"),0,"a time in the future never keeps the screen open");
 assert.equal(idleLeft(now,five,now-five,"rubbish","a"),0);
 const clear=read("apps/web/lib/app-shell/screen-lock-cookies.ts");
 assert.match(clear,/set\(HELD_SESSION,"",opsCookieOptions\(\{path:SCREEN_LOCK_ROUTE,maxAge:0\}\)\)/);assert.match(clear,/set\(LOCKED_MARKER,""/);
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/clearScreenLock\(target\)/,"a new sign-in clears the old lock");
 assert.match(read("apps/web/app/api/operations/auth/logout/route.ts"),/clearScreenLock\(response\)/);
});

test("a page opened again after the idle time, with every page closed, locks at once; the right PIN and another person's sign-in do not",()=>{
 const now=1_000_000_000,five=300_000;
 assert.equal(leftUnused(now,five,lastUsedEntry("a",now-five),"a"),true);
 assert.equal(leftUnused(now,five,lastUsedEntry("a",now-five+1),"a"),false,"still inside the hospital's minutes");
 assert.equal(leftUnused(now,five,lastUsedEntry("b",now-3_600_000),"a"),false,"a new sign-in never starts locked");
 assert.equal(leftUnused(now,five,null,"a"),false);
 assert.equal(leftUnused(now,five,lastUsedEntry(null,now-3_600_000),null),false,"without a known sign-in nothing is judged");
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/if\(leftUnused\(Date\.now\(\),idleMs,before,signInTag\)\)void lockRef\.current\(\);else\{used\(\);check\(\);\}/);
 // Both ways out of the lock store the time of the PIN; without it the next page would lock again.
 assert.match(shell,/setLocked\(false\);setLockEnded\(false\);[\s\S]{0,400}setItem\(LAST_USED_STORE,lastUsedEntry\(signInTag,Date\.now\(\)\)\)/);
 assert.match(read("apps/web/app/locked/LockedPage.tsx"),/type==="unlocked"\)localStorage\.setItem\(LAST_USED_STORE,lastUsedEntry\(tag,Date\.now\(\)\)\)/);
});

test("other tabs follow the lock and open again only for the same sign-in",()=>{
 assert.equal(lockChange({marked:true,locked:false,message:null,tag:"a"}),"lock");
 assert.equal(lockChange({marked:true,locked:true,message:{type:"unlocked",tag:"a"},tag:"a"}),"none","a message alone opens nothing while the lock stands");
 assert.equal(lockChange({marked:false,locked:true,message:{type:"unlocked",tag:"a"},tag:"a"}),"open");
 assert.equal(lockChange({marked:false,locked:true,message:{type:"unlocked",tag:"b"},tag:"a"}),"reload","someone else's sign-in never shows this work");
 assert.equal(lockChange({marked:false,locked:true,message:null,tag:"a"}),"reload");
 assert.equal(lockChange({marked:false,locked:false,message:{type:"signedOut",tag:"a"},tag:"a"}),"reload","signed out in another tab: an open tab closes too");
 assert.equal(lockChange({marked:false,locked:false,message:{type:"signedOut",tag:"b"},tag:"a"}),"none","the sign-out of another sign-in changes nothing here");
 assert.equal(lockChange({marked:false,locked:true,message:{type:"unlocked",tag:null},tag:null}),"reload");
});

test("a tab that signs out tells the others and never itself, so it leaves the page once",async()=>{
 const own=[],other=[];let heard;const arrived=new Promise(go=>{heard=go;});
 const here=joinTabs(m=>own.push(m)),there=joinTabs(m=>{other.push(m);heard();});
 try{
  here.tell({type:"signedOut",tag:"a"});await arrived;await new Promise(go=>setTimeout(go,50));
  assert.deepEqual(other,[{type:"signedOut",tag:"a"}]);
  assert.deepEqual(own,[],"its own sign-out would read the page again while it goes to the sign-in page");
 }finally{here.leave();there.leave();}
 assert.doesNotThrow(()=>{const none=joinTabs(()=>{},null);none.tell({type:"locked"});none.leave();},"a browser without channels");
 for(const f of ["apps/web/components/app-shell/AppShell.tsx","apps/web/app/locked/LockedPage.tsx"]){
  const src=read(f);
  assert.doesNotMatch(src,/new BroadcastChannel/,f+": a second channel object would hear the first");
  assert.equal(src.match(/joinTabs\(/g).length,1,f);assert.match(src,/tabs\.current\?\.tell\(\{type,tag/,f);
 }
});

test("a refresh while locked shows the lock page alone and keeps the session; without the marker it is the sign-in page",async()=>{
 const file=path.join(root,"apps/web/proxy.ts");
 const js=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};let refused=false,secret="s";
 class Reply{constructor(body,init){this.kind="reply";this.status=init.status;this.headers=new Headers(init.headers);}
  static make(kind,to){return {kind,to:String(to??""),headers:new Headers()};}
  static rewrite(to){return Reply.make("rewrite",to);} static next(){return Reply.make("next");} static redirect(to){return Reply.make("redirect",to);}}
 new Function("require","module","exports",js)(name=>{
  if(name==="next/server")return {NextResponse:Reply};
  if(name.endsWith("workforce-routes.mjs"))return {canonicalRedirect:()=>null};
  if(name.endsWith("public-page-routes.mjs"))return {publicPageRedirect:()=>null};
  if(name.endsWith("display-language"))return {queryLanguage:()=>null,LANGUAGE_HEADER:"x"};
  if(name.endsWith("operations-auth"))return {OPS_COOKIE:{token:"token",csrf:"form"},opsConfig:()=>({issuer:"i",clientId:"c",clientSecret:secret})};
  if(name.endsWith("verified-oidc-session.mjs"))return {fetchIssuerJwks:async()=>({})};
  if(name.endsWith("verified-claims.mjs"))return {verifiedClaims:token=>token==="good"?{}:null};
  if(name.endsWith("screen-lock.mjs"))return {LOCKED_MARKER};
  if(name.endsWith("session-renewal.mjs"))return {sessionRefused:async token=>token==="good"&&refused};
  if(name.endsWith("resting-session.mjs"))return {RESUME_ROUTE:"/api/operations/auth/resume"};
  if(name.endsWith("modules-off.mjs"))return {modulesOff:async()=>({version:null,off:[]}),switchedOffModule:()=>null};
  if(name.endsWith("return-page.mjs"))return {LAST_PERSON_COOKIE:"person",RETURN_PAGE_COOKIE:"return",RETURN_PAGE_SECONDS:3600,returnAddress:()=>null};
  throw new Error("unexpected "+name);
 },mod,mod.exports);
 const ask=(address,cookies)=>mod.exports.proxy({method:"GET",url:"https://h.test"+address,headers:new Headers(),nextUrl:new URL("https://h.test"+address),cookies:{get:n=>n in cookies?{value:cookies[n]}:undefined}});
 // The device slept: a page opened by a person asks the issuer first and comes back to the same address.
 const rested=await ask("/workforce/patients?tab=all",{form:"f"});
 assert.equal(rested.status,307);assert.equal(rested.headers.get("Location"),"https://h.test/api/operations/auth/resume?to=%2Fworkforce%2Fpatients%3Ftab%3Dall");
 for(const address of ["/workforce/patients","/platform","/documents/x"]){
  const locked=await ask(address,{[LOCKED_MARKER]:"1",form:"f"});
  assert.equal(locked.kind,"rewrite");assert.equal(new URL(locked.to).pathname,"/locked");assert.match(locked.headers.get("Cache-Control"),/no-store/);
 }
 const out=await ask("/workforce",{});assert.equal(out.status,307);assert.match(out.headers.get("Location"),/\/login$/);
 assert.equal((await ask("/workforce",{token:"good"})).kind,"next");
 assert.equal((await ask("/workforce",{token:"bad",[LOCKED_MARKER]:"1"})).kind,"rewrite","a refused token never opens a page");
 refused=true;assert.equal((await ask("/workforce",{token:"good"})).status,307,"an ended session opens no page, although its token has not run out");
 refused=false;secret=undefined;assert.equal((await ask("/workforce",{token:"good"})).status,307,"without the server's own secret nobody is signed in");
 const page=read("apps/web/app/locked/page.tsx")+read("apps/web/app/locked/LockedPage.tsx");
 assert.doesNotMatch(page,/AppShell|loadShellState/,"nothing of a work page is rendered");
 assert.match(page,/res\.status===401/,"without a held session the marker alone leads to the sign-in page");
});

test("the cover hides everything else at every width, from print and from screen readers",()=>{
 const css=read("apps/web/components/app-shell/app-shell.module.css");
 assert.match(css,/html body dialog\.lockScreen:modal\{visibility:visible;position:fixed;inset:0;[^}]*width:var\(--window-w\);max-width:none;height:var\(--window-h\);max-height:none/);
 assert.match(css,/html:has\(dialog\.lockScreen\) body :not\(dialog\.lockScreen,dialog\.lockScreen \*\)\{visibility:hidden!important\}/);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.ok(shell.indexOf("setLockName(personName);setLocked(true);}")<shell.indexOf('body:JSON.stringify({action:"lock"})'),"the cover goes up before the server answers");
});

test("while locked nothing behind opens, takes a key, a click or the focus, and Escape twice does not open it",()=>{
 // The effect of ScreenLock runs against a small page: a window with listeners, the lock dialog and another dialog.
 const on={},page={},make=name=>({name,open:false,isConnected:true,events:{},shown:0,addEventListener(n,f){(this.events[n]??=[]).push(f);},removeEventListener(){},
  contains(x){return x===this||x===pinField;},showModal(){this.open=true;this.shown++;},close(){this.open=false;for(const f of this.events.close??[])f({});}});
 class NodeStub{} const pinField=Object.assign(new NodeStub(),{focused:0,focus(){this.focused++;}}),behind=new NodeStub();
 const lock=make("lock"),other=make("other");other.open=false;let raised=null;
 const effects=[],refs=[{current:lock},{current:pinField}];let made=0;
 const src=read("apps/web/components/app-shell/ScreenLock.tsx");
 const js=ts.transpileModule(src,{fileName:"ScreenLock.tsx",compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}},stub=new Proxy({},{get:(_,k)=>k==="__esModule"?false:k==="LOGIN_TEXT"?{en:{},fr:{}}:()=>null});
 const windowStub={addEventListener:(n,f)=>{(on[n]??=[]).push(f);},removeEventListener(){},setInterval:()=>1,clearInterval(){}};
 const documentStub={documentElement:{},querySelectorAll:()=>[lock,other].filter(d=>d.open)};
 new Function("require","module","exports","window","document","navigator","Node","MutationObserver",js)(n=>n==="react"
  ?{useEffect:f=>effects.push(f),useRef:v=>refs[made++]??{current:v},useState:v=>[v,()=>{}]}:n==="react/jsx-runtime"?{jsx:()=>null,jsxs:()=>null}:stub,
  mod,mod.exports,windowStub,documentStub,{onLine:true},NodeStub,class{constructor(f){raised=f;}observe(){}disconnect(){}});
 mod.exports.ScreenLock({lang:"en",personName:null,idleMinutes:null,onUnlocked(){},onSignedOut(){}});
 for(const f of effects)f();
 assert.equal(lock.open,true);
 const press=(key,target,more={})=>{const e={key,target,ctrlKey:false,metaKey:false,altKey:false,...more,stopped:false,prevented:false,getModifierState:()=>false,stopImmediatePropagation(){this.stopped=true;},preventDefault(){this.prevented=true;}};on.keydown[0](e);return e;};
 for(const target of [pinField,behind]){const e=press("k",target,{ctrlKey:true});assert.ok(e.stopped&&e.prevented,"Ctrl+K reaches nobody");}
 assert.ok(press("?",behind).stopped);assert.ok(press("Escape",pinField).prevented);
 assert.ok(!press("4",pinField).stopped,"the PIN can be typed");assert.ok(!press("Enter",pinField).stopped);assert.ok(!press("F5",behind).prevented,"a refresh is allowed and stays locked");
 const click=target=>{const e={target,stopped:false,stopImmediatePropagation(){this.stopped=true;},preventDefault(){}};on.click[0](e);return e.stopped;};
 assert.equal(click(behind),true);assert.equal(click(pinField),false);
 const before=pinField.focused;on.focusin[0]({target:behind,stopImmediatePropagation(){}});assert.equal(pinField.focused,before+1);
 lock.close();assert.equal(lock.open,true,"a second Escape cannot close it");
 const shown=lock.shown;other.open=true;raised();assert.ok(lock.open&&lock.shown>shown,"a window opened meanwhile does not stay on top");
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 for(const name of ["searchOpen","pagesOpen","shortcutsOpen"])assert.ok(shell.includes("open={"+name+"&&!locked}"),name);
});
