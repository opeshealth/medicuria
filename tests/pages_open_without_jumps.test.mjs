/** Names and lists are drawn with what the page already knows, asked for once, and the room of what is still coming is kept. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const events=new EventTarget();
globalThis.window={addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)};
const {readNamesTogether,rememberedName,REMEMBER_MS}=await import("../apps/web/lib/registry/names-together.ts");
const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
const ID="00000000-0000-4000-8000-00000000000a";
const answer=(status,items)=>async()=>({status,body:status===200?{items}:null});
const read=get=>new Promise(done=>void readNamesTogether([ID],done,{get}));

test("a name is remembered for a few minutes, a failed read keeps it and a refusal removes it",async()=>{
 assert.equal(rememberedName(ID),null);
 await read(answer(200,[{patientId:ID,legalName:"Test Person"}]));
 assert.equal(rememberedName(ID.toUpperCase()).legalName,"Test Person");
 assert.equal(rememberedName(ID,Date.now()+REMEMBER_MS),null,"an old name is not shown");
 await read(answer(503));
 assert.equal(rememberedName(ID).legalName,"Test Person","a failed read says nothing about the patient");
 await read(answer(403));
 assert.equal(rememberedName(ID),null,"a refused name is not shown again");
});
test("names are forgotten when another session takes over the page",async()=>{
 await read(answer(200,[{patientId:ID,legalName:"Test Person"}]));
 events.dispatchEvent(new Event("medicuria:session-reset"));
 assert.equal(rememberedName(ID),null);
});
test("the bell and the home share one read of the inbox, and a change asks again",()=>{
 const bell=web("components/app-shell/NotificationBell.tsx"),client=web("lib/m37-client.ts");
 assert.match(bell,/await readInbox\(\)/);
 assert.doesNotMatch(bell,/fetch\("\/api\/operations\/proxy\/connectors\/M37\/inbox"/);
 assert.equal((bell.match(/inboxChanged\(\);\s*void load\(\);/g)??[]).length,3);
 assert.match(client,/void readInbox\(ctl\.signal\)/);
 assert.match(client,/cachedGetJson\(INBOX,\{ttlMs:0,signal\}\)/);
});
test("areas that load later keep their room",()=>{
 const css=web("components/dashboards/office/reception-overrides.css");
 for(const name of ["desk","appts","points"])assert.match(css,new RegExp('\\[data-min="'+name+'"\\]'));
 assert.match(web("components/dashboards/cashier/FinanceHomeParts.tsx"),/phase==="loading"\?\{minBlockSize:room\}/);
 assert.match(web("components/hr/people/Decisions.tsx"),/steps===null\|\|plans===null/);
});
test("reads that do not depend on each other go out together",()=>{
 assert.match(web("components/lab/lab-drawn-bits.tsx"),/Promise\.all\(\[\s*readLabSettings\(\),/);
 assert.match(web("components/wards-maternity/WardScreens.tsx"),/Promise\.all\(units\.slice\(0,20\)\.map/);
 assert.match(web("components/nursing/NurseSamples.tsx"),/Promise\.all\(\[work\(\),work\(\),work\(\),work\(\)\]\)/);
});
