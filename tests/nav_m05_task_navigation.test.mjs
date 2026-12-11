// M05 navigation contract tests (worker w5): task hand-off validation and source wiring. Synthetic UUIDs only.
// Not browser evidence; tests/nav_m05_browser.cjs is the click-through lane. No clinical acceptance is implied.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseContext,TTL_MS,M05_ROUTE,handOff,takeContext,dropContext,M05_CONTEXT_KEY,LEGACY_START_NOTE_KEY} from "../apps/web/lib/clinical-notes-and-diagnoses/task-context.ts";

const P="44444444-4444-4444-8444-444444444444",E="55555555-5555-4555-8555-555555555555",N="66666666-6666-4666-8666-666666666666";
const now=1_800_000_000_000;
const src=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const catalog=JSON.parse(src("apps/web/lib/app-shell/catalog.json"));

test("a fresh, well-formed hand-off is accepted and lower-cased",()=>{
 assert.deepEqual(parseContext(JSON.stringify({patient:P.toUpperCase(),encounter:E,note:N,at:now-1000}),now),{patient:P,encounter:E,note:N});
 assert.deepEqual(parseContext(JSON.stringify({patient:P,encounter:E,at:now}),now),{patient:P,encounter:E});
});
test("expired, future-dated, untimed or malformed hand-offs are refused",()=>{
 assert.equal(parseContext(JSON.stringify({patient:P,encounter:E,at:now-TTL_MS-1}),now),null);
 assert.equal(parseContext(JSON.stringify({patient:P,encounter:E,at:now+60000}),now),null);
 assert.equal(parseContext(JSON.stringify({patient:P,encounter:E}),now),null);
 for(const raw of [null,"","{","[]","null",JSON.stringify({patient:"x",encounter:E,at:now}),JSON.stringify({patient:P,encounter:"../"+E,at:now}),JSON.stringify({patient:P,at:now})])
  assert.equal(parseContext(raw,now),null,String(raw));
});
test("an invalid note id is dropped, never forwarded",()=>{
 assert.deepEqual(parseContext(JSON.stringify({patient:P,encounter:E,note:"not-a-uuid",at:now}),now),{patient:P,encounter:E});
});
test("the shape validator can validate a new in-memory hint without a stored timestamp",()=>{
 assert.deepEqual(parseContext(JSON.stringify({patient:P,encounter:E}),now,false),{patient:P,encounter:E});
});
test("every M05 task link target is the catalog route of a real M05 screen, with no query or fragment",()=>{
 const m05=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M05");
 assert.equal(m05.screens.length,5);
 for(const s of m05.screens){assert.equal(M05_ROUTE(s.id),s.route);assert.ok(!/[?#]/.test(s.route));}
});
test("identifiers travel only through one-use memory, never in an href or browser storage",()=>{
 const ctx=src("apps/web/lib/clinical-notes-and-diagnoses/task-context.ts"),links=src("apps/web/components/notes/M05TaskLinks.tsx");
 assert.match(ctx,/sessionStorage\.removeItem\(M05_CONTEXT_KEY\)/);
 assert.doesNotMatch(ctx,/sessionStorage\.(?:getItem|setItem)/);
 assert.doesNotMatch(links,/href=\{[^}]*(patient|encounter|note)/);
 assert.doesNotMatch(ctx,/localStorage|location\.|URLSearchParams/);
});
test("note screens and the diagnosis screen consume the hand-off and render next-task links only for a loaded record",()=>{
 const notes=src("apps/web/components/notes/NoteWorkbench.tsx"),dx=src("apps/web/components/diagnoses/DiagnosisWorkbench.tsx");
 for(const s of [notes,dx]){assert.match(s,/takeContext\(\)/);assert.match(s,/<M05TaskLinks /);}
 assert.match(notes,/loadedFor\.note===note\.id/);
 assert.match(dx,/state==="ready"/);
});
test("the note and diagnosis editors guard refresh, in-app links and cancellable history traversal",()=>{
 const notes=src("apps/web/components/notes/NoteWorkbench.tsx"),dx=src("apps/web/components/diagnoses/DiagnosisWorkbench.tsx"),links=src("apps/web/components/notes/M05TaskLinks.tsx"),guard=src("apps/web/components/notes/use-unsaved-navigation.ts");
 for(const host of [notes,dx])assert.match(host,/useUnsavedNavigation\(\{dirty,pending:/);
 for(const event of ["beforeunload","click","navigate"]){assert.ok(guard.includes(`addEventListener("${event}"`));assert.ok(guard.includes(`removeEventListener("${event}"`));}
 assert.ok(guard.includes("pending.current"));assert.ok(guard.includes("event.stopImmediatePropagation()"));
 // window.confirm was replaced by the design system's accessible dialog (confirmAccessible): with unsaved changes the link
 // still never navigates by itself, and it hands off and leaves only when the person confirms.
 assert.match(links,/if\(dirty\)\{\s*e\.preventDefault\(\);\s*const href=M05_ROUTE\(s\);\s*void confirmAccessible\(leave\[lang\],lang\)\.then\(ok=>\{if\(ok\)\{send\(\);window\.location\.assign\(href\);\}\}\);\s*return;\s*\}/);
 assert.doesNotMatch(links,/window\.confirm\(/);
});
test("M05 canonical routes still resolve to the existing M05 renderers",()=>{
 const page=src("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/const noteScreens=new Set\(\["M05-S02","M05-S04","M05-S05"\]\)/);
 assert.match(page,/if\(screenId==="M05-S03"\)return <DiagnosisWorkbench\/>/);
 assert.match(page,/"M05-S01"/);
});

test("shell intent uses registered destinations, not retired URL prefixes",async()=>{
 const {handoffScreenId,screenPath}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 const origin="https://medicuria.invalid";
 for(const id of ["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05","M06-S01"]){
  assert.equal(handoffScreenId(screenPath(id),origin),id);
  assert.equal(handoffScreenId("/workforce/clinical/"+id,origin),id);
  assert.equal(handoffScreenId(origin+screenPath(id),origin),id);
  for(const bad of ["https://foreign.invalid"+screenPath(id),"//foreign.invalid"+screenPath(id),screenPath(id)+"?patient=bad",screenPath(id)+"#bad","https://user:secret@medicuria.invalid"+screenPath(id)])assert.equal(handoffScreenId(bad,origin),null);
 }
 for(const bad of [null,{},42,"/workforce/doctor","/workforce/clinical/M05-S99"])assert.equal(handoffScreenId(bad,origin),null);
 const source=src("apps/web/components/notes/M05TaskLinks.tsx");
 assert.match(source,/handoffScreenId\(href,window\.location\.origin\)/);
 assert.match(source,/if\(context&&target&&\/\^M05-S0\[1-5\]\$\/\.test\(target\)\)send\(\)/);
});

test("memory handoff is one-use, expiry-bound, session-bound and purges old keys without reading them",()=>{
 const store=new Map([[M05_CONTEXT_KEY,"synthetic legacy"],[LEGACY_START_NOTE_KEY,"synthetic legacy"]]);
 let cookie="__Host-synq_ops_csrf=synthetic-session-a";
 const prevWindow=globalThis.window,prevDocument=globalThis.document;
 globalThis.window={sessionStorage:{removeItem:key=>store.delete(key),getItem(){throw Error("must not read legacy values")},setItem(){throw Error("must not persist context")}}};
 globalThis.document={get cookie(){return cookie;}};
 const a="synthetic-session-a",b="synthetic-session-b",ctx={patient:P,encounter:E,note:N};
 try{
  assert.equal(takeContext(now),null);assert.equal(store.size,0);
  assert.equal(handOff({...ctx,title:"not carried"},a,now),true);
  assert.deepEqual(takeContext(now+1),ctx);assert.equal(takeContext(now+1),null);
  assert.equal(handOff(ctx,a,now),true);assert.equal(takeContext(now+TTL_MS+1),null);
  assert.equal(handOff(ctx,a,now+6000),true);assert.equal(takeContext(now),null);
  assert.equal(handOff(ctx,a,now),true);cookie="__Host-synq_ops_csrf="+b;
  assert.equal(takeContext(now+1),null);assert.equal(handOff(ctx,a,now),false);
  assert.equal(handOff(ctx,b,now),true);dropContext();assert.equal(takeContext(now+1),null);
  assert.equal(handOff(ctx,b,now),true);assert.equal(handOff({patient:"bad",encounter:E},b,now),false);assert.equal(takeContext(now+1),null);
  cookie="";assert.equal(handOff(ctx,b,now),false);assert.equal(takeContext(now+1),null);
  assert.equal(store.size,0);
 }finally{dropContext();if(prevWindow===undefined)delete globalThis.window;else globalThis.window=prevWindow;if(prevDocument===undefined)delete globalThis.document;else globalThis.document=prevDocument;}
});
