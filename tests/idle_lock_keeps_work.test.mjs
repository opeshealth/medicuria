// The idle lock warns before it covers the screen, keeps what was typed for the same person only, and a sign-in that ran out is said and leads
// back to the same page. Rules, server parts and wiring; the click-through in a browser is not part of this file.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {coverAfter,warningLength} from "../apps/web/components/app-shell/screen-lock.mjs";
import {createKeeper} from "../apps/web/components/app-shell/session-keeper.mjs";
import * as back from "../apps/web/lib/app-shell/return-page.mjs";
import {personMark} from "../apps/web/lib/app-shell/person-mark.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=app("typescript");
const load=(file,find,globals={})=>{
 const js=ts.transpileModule(read(file),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};new Function("require","module","exports",...Object.keys(globals),js)(find,mod,mod.exports,...Object.values(globals));return mod.exports;
};

test("the warning starts one minute before the lock and never moves it; a very short idle time warns at half",()=>{
 assert.equal(warningLength(5*60_000),60_000);assert.equal(warningLength(15*60_000),60_000);assert.equal(warningLength(60_000),30_000);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/const wait=left\(\);if\(wait<=0\)\{setLocksAt\(null\);void lockRef\.current\(\);return;\}/);
 assert.match(shell,/last=Date\.now\(\);setLocksAt\(null\);/,"any use ends the warning");
});

test("the warning in English and French: announced once, seconds for the eyes only, nothing takes the focus",()=>{
 const React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
 const {IdleWarning}=load("apps/web/components/app-shell/IdleWarning.tsx",n=>n.endsWith(".css")?{__esModule:true,default:{}}:app(n));
 for(const [lang,words,left] of [["en","The screen is about to lock",/Locks in \d+ s/],["fr","L’écran va se verrouiller",/Verrouillage dans \d+ s/]]){
  const html=renderToStaticMarkup(React.createElement(IdleWarning,{lang,locksAt:Date.now()+42_000}));
  assert.ok(html.includes(words));assert.match(html,left);assert.match(html,/popover="manual"/);
  assert.match(html,/<div role="alert"><strong>[^<]*<\/strong><p>[^<]*<\/p><\/div><b aria-hidden="true"/);assert.doesNotMatch(html,/autofocus/i);
 }
});

test("a sign-in nobody uses is not prolonged, but it never ends without a word; back from signing in again the page asks at once",async()=>{
 let time=0,used=true,asked=0,answer={state:"active",person:"a",expiresIn:900};const shown=[];
 const keeper=createKeeper({now:()=>time,inUse:()=>used,show:a=>shown.push(a),ask:async()=>{asked++;return answer;}});
 await keeper.look();used=false;
 time=600_000;await keeper.look();assert.equal(shown.length,1);
 time=700_000;await keeper.look();assert.equal(shown.at(-1).state,"waiting");assert.equal(shown.at(-1).expiresIn,200);
 time=900_000;await keeper.look();assert.equal(shown.at(-1).state,"ended");assert.equal(asked,1,"nothing was renewed for an unused screen");
 await keeper.look();assert.equal(asked,1);
 answer={state:"active",person:"a",expiresIn:890};await keeper.look(true);assert.equal(asked,2);assert.equal(shown.at(-1).state,"active");
});

test("the covered page opens again only for the same person",()=>{
 assert.equal(coverAfter({state:"active",person:"a"},"a"),"open");
 assert.equal(coverAfter({state:"active",person:"b"},"a"),"reload","another person starts clean");
 assert.equal(coverAfter({state:"active",person:"b"},null),"reload");assert.equal(coverAfter({state:"active"},undefined),"reload","unknown is not the same person");
 assert.equal(coverAfter({state:"ended"},"a"),"ended");assert.equal(coverAfter(null,"a"),"stay","without an answer the cover stays");
});

test("an unlock does not draw the page again, reads wait behind the lock, and no typed text goes to browser storage",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx"),lock=read("apps/web/components/app-shell/ScreenLock.tsx");
 assert.match(shell,/if\(state\.signedIn\)window\.dispatchEvent\(new Event\(READS_BACK\)\);else router\.refresh\(\);/);
 assert.match(shell,/onUnlocked=\{\(\)=>\{uncover\(\);tellTabs\("unlocked"\);\}\}/);
 assert.match(read("apps/web/lib/app-shell/auto-refresh.ts"),/if\(lockMarkerPresent\(document\.cookie\)\)return;/);
 assert.match(lock,/data-screen-lock-signin/);assert.match(lock,/target="_blank" rel="noopener"/);
 for(const file of ["IdleWarning.tsx","ScreenLock.tsx"])assert.doesNotMatch(read("apps/web/components/app-shell/"+file),/localStorage|sessionStorage/);
});

test("the address to return to: staff pages only, no search words, and only for the same person",()=>{
 const at=(path,q="")=>back.returnAddress(path,new URLSearchParams(q));
 assert.equal(at("/workforce/patients","q=Ngono&lang=fr"),"/workforce/patients");assert.equal(at("/workforce","desk=patients&q=Ngono"),"/workforce?desk=patients");
 for(const bad of ["//evil.test","/login","/workforce/../login","/workforce//x","/workforce/a\\b","https://x.test/workforce","/portal/patient"])assert.equal(at(bad),null,bad);
 const a=personMark("s".repeat(32),"a"),b=personMark("s".repeat(32),"b");
 assert.notEqual(a,b);assert.equal(personMark("","a"),null);assert.equal(personMark("s",undefined),null);
 assert.equal(back.returnFor("/workforce?desk=patients",a,a),"/workforce?desk=patients");
 assert.equal(back.returnFor("/workforce/patients",a,b),null);assert.equal(back.returnFor("/workforce/patients",undefined,null),null);
 for(const bad of ["//evil.test","/workforce?next=//evil.test","https://evil.test/workforce","/workforce/x#y"])assert.equal(back.returnFor(bad,a,a),null,bad);
});

test("the server: a sign-in that ran out leads to the sign-in page with words and remembers the address; without one, nothing is remembered",async()=>{
 class Reply{constructor(body,init){this.status=init.status;this.headers=new Headers(init.headers);this.set={};this.cookies={set:(n,v,o)=>{this.set[n]={value:v,...o};}};}}
 const {proxy}=load("apps/web/proxy.ts",name=>{
  if(name==="next/server")return {NextResponse:Reply};
  if(name.endsWith("return-page.mjs"))return back;
  if(name.endsWith("workforce-routes.mjs"))return {canonicalRedirect:()=>null};
  if(name.endsWith("public-page-routes.mjs"))return {publicPageRedirect:()=>null};
  if(name.endsWith("operations-auth"))return {OPS_COOKIE:{token:"token"},opsConfig:()=>({issuer:"i",clientId:"c",clientSecret:"s"})};
  if(name.endsWith("screen-lock.mjs"))return {LOCKED_MARKER:"locked"};
  return {queryLanguage:()=>null,LANGUAGE_HEADER:"x",fetchIssuerJwks:async()=>({}),verifiedClaims:()=>null};
 });
 const ask=(address,cookies)=>proxy({method:"GET",url:"https://h.test"+address,headers:new Headers(),nextUrl:new URL("https://h.test"+address),cookies:{get:n=>n in cookies?{value:cookies[n]}:undefined}});
 const ran=await ask("/workforce/patients?q=Ngono",{[back.LAST_PERSON_COOKIE]:"mark"});
 assert.equal(ran.headers.get("Location"),"https://h.test/login?ended=1");
 const kept=ran.set[back.RETURN_PAGE_COOKIE];assert.equal(kept.value,"/workforce/patients");assert.ok(kept.httpOnly&&kept.secure);
 const first=await ask("/workforce/patients",{});assert.equal(first.headers.get("Location"),"https://h.test/login");assert.deepEqual(first.set,{});
 const callback=read("apps/web/app/api/operations/auth/callback/route.ts");
 assert.match(callback,/redirectBase\+\(back\?\?kept\?\?demo\?\.home/);assert.match(callback,/target\.cookies\.set\(RETURN_PAGE_COOKIE,""/);
 for(const file of ["logout","screen-lock"])assert.match(read("apps/web/app/api/operations/auth/"+file+"/route.ts"),/clearReturnPage\(response/,"a sign-out leaves nothing behind");
 const words=read("apps/web/app/login/login-text.ts");assert.match(words,/not saved could not be kept/);assert.match(words,/n’a pas pu être conservé/);
});

test("Discard and continue follows the link inside the app, so the chosen patient is kept; Keep editing goes nowhere",async()=>{
 let say,assigned=0;const listeners={},effects=[];
 class El{constructor(){this.dataset={};this.href="https://h.test/workforce/vitals";this.target="";this.isConnected=true;this.followed=[];}
  closest(){return this;}hasAttribute(){return false;}getAttribute(){return "/workforce/vitals";}
  click(){const e=event(this);listeners.click(e);if(!e.stopped)this.followed.push(this.dataset.leaveApproved);}}
 const event=target=>({target,button:0,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;}});
 const location={href:"https://h.test/workforce/note",origin:"https://h.test",pathname:"/workforce/note",search:"",hash:"",assign(){assigned++;}};
 const add=(n,f)=>{listeners[n]=f;},window={addEventListener:add,removeEventListener(){},setTimeout:()=>1,clearTimeout(){},location};
 const {useUnsavedNavigation}=load("apps/web/components/notes/use-unsaved-navigation.ts",name=>name==="react"?{useEffect:f=>effects.push(f),useRef:v=>({current:v})}
  :name.includes("plain-address")?load("apps/web/lib/patient-context/plain-address.ts",()=>({}),{window,location,URL}):name.includes("M05TaskLinks")?{M05_LEAVE_PROMPT:{en:"?",fr:"?"}}:{confirmAccessible:()=>new Promise(r=>{say=r;})},{window,document:{addEventListener:add,removeEventListener(){}},location,Element:El});
 useUnsavedNavigation({dirty:true,pending:{current:false},lang:"en"});effects[0]();
 const link=new El();
 link.click();assert.deepEqual(link.followed,[]);say(false);await new Promise(r=>setImmediate(r));assert.deepEqual(link.followed,[]);
 link.click();say(true);await new Promise(r=>setImmediate(r));
 assert.deepEqual(link.followed,["1"]);assert.equal(assigned,0,"no full page load");assert.equal(link.dataset.leaveApproved,undefined);
 link.click();assert.equal(link.followed.length,1,"the next click asks again");
 assert.match(read("apps/web/components/notes/M05TaskLinks.tsx"),/dataset\.leaveApproved\)\{send\(\);return;\}/);
});
