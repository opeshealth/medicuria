// What every dashboard shares, on a new hospital whose services answer slowly the first time: nothing may look like a refusal when it is only late.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rightsLate} from "../apps/web/lib/app-shell/rights-late.mjs";
import {isOldPage,mayLoadAfresh} from "../apps/web/lib/app-shell/old-page.mjs";
const read=file=>readFileSync(new URL("../apps/web/"+file,import.meta.url),"utf8");

test("rights that came late are told apart from rights that were refused",()=>{
 const held={ok:true,permissions:["m22:read"]};
 assert.equal(rightsLate({operations:held,hr:{ok:true,permissions:[]}}),false,"no right is an answer");
 assert.equal(rightsLate({operations:held,hr:{ok:false,status:403,error:"service_access_denied"}}),false);
 assert.equal(rightsLate({hr:{ok:false,status:401,error:"identity_denied"}}),false);
 assert.equal(rightsLate({fleet:{ok:false,status:503,error:"service_token_not_configured"}}),false,"not set up is an answer");
 assert.equal(rightsLate({operations:held,hr:{ok:false,status:503,error:"service_token_unavailable"}}),true);
 assert.equal(rightsLate({clinical:{ok:true,permissions:null}}),true,"the clinical service did not name the rights");
 assert.equal(rightsLate(null),false);
});
test("the shell says that rights are late, asks again by itself and never over unsaved words or behind the lock",()=>{
 const note=read("components/app-shell/RightsLate.tsx");
 assert.match(note,/navigator\.onLine&&!lockMarkerPresent\(document\.cookie\)&&!hasUnsavedText\(\)\)router\.refresh\(\)/);
 assert.match(read("components/app-shell/AppShell.tsx"),/state\.signedIn&&state\.rightsLate&&!locked&&<RightsLate/);
 assert.match(read("components/app-shell/ModuleHome.tsx"),/refused&&!state\.rightsLate&&<p/,"a page is not called refused while the rights are unknown");
});
test("a page from before an update is loaded afresh once, and another fault is not",()=>{
 assert.ok(isOldPage(Object.assign(new Error("x"),{name:"ChunkLoadError"})));
 assert.ok(isOldPage(new Error("Failed to fetch dynamically imported module: /a.js")));
 assert.ok(!isOldPage(new TypeError("x is undefined")));assert.ok(!isOldPage(undefined));
 const kept=new Map(),store={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v)},now=1_800_000_000_000;
 assert.equal(mayLoadAfresh(store,now),true);assert.equal(mayLoadAfresh(store,now+5000),false,"never in a circle");
 assert.equal(mayLoadAfresh(store,now+61_000),true);assert.equal(mayLoadAfresh(null,now),false);
 for(const page of ["app/error.tsx","app/global-error.tsx","app/workforce/error.tsx"])assert.match(read(page),/error=\{error\}/,page);
});
