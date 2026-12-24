/**
 * A command sent again after a failure keeps its number, so the service does it once. After success it is a new command.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {intentCall,intentKey} from "./intent-call.mjs";

const recorder=(fail=0)=>{const seen=[];let left=fail;return {seen,call:async(path,init)=>{seen.push({path,init});if(left>0){left--;throw Object.assign(Error("network"),{status:0});}return {ok:true};}};};

test("a retry of the same command after a failure reuses its command id",async()=>{
 const r=recorder(1),store=new Map(),send=intentCall(r.call,store,()=>"id-"+store.size);
 await assert.rejects(send("M21/items/a/quotations",{method:"POST",body:{commandId:"ignored",supplierRef:"S1"}}));
 await send("M21/items/a/quotations",{method:"POST",body:{commandId:"other",supplierRef:"S1"}});
 assert.equal(r.seen[0].init.body.commandId,r.seen[1].init.body.commandId);
 assert.equal(r.seen[1].init.body.supplierRef,"S1");
});
test("after success the same content is a new intent with a new id; different content never shares an id",async()=>{
 let n=0;const r=recorder(),store=new Map(),send=intentCall(r.call,store,()=>"id-"+(++n));
 await send("p",{method:"POST",body:{commandId:"x",a:1}});
 await send("p",{method:"POST",body:{commandId:"x",a:1}});
 await send("p",{method:"POST",body:{commandId:"x",a:2}});
 assert.deepEqual(r.seen.map(s=>s.init.body.commandId),["id-1","id-2","id-3"]);
 assert.equal(store.size,0);
});
test("reads and bodies without a command id pass through untouched",async()=>{
 const r=recorder(),send=intentCall(r.call,new Map(),()=>"new");
 await send("p");await send("p",{method:"POST",body:{a:1}});
 assert.equal(r.seen[0].init,undefined);assert.deepEqual(r.seen[1].init.body,{a:1});
});
test("the intent ignores the command id and key order",()=>{
 assert.equal(intentKey("p",{commandId:"a",x:1,y:2}),intentKey("p",{y:2,commandId:"b",x:1}));
 assert.notEqual(intentKey("p",{x:1}),intentKey("q",{x:1}));
});
