import test from "node:test";import assert from "node:assert/strict";import {once} from "node:events";
import {LIMIT_MS,workerHealth} from "./worker-health.mjs";
test("a renewer that no longer renews answers 503 until the next good renewal",async()=>{
 let now=0;const h=workerHealth(0,()=>now);await once(h.server,"listening");
 const ask=async()=>(await fetch("http://127.0.0.1:"+h.server.address().port+"/health")).status;
 assert.equal(await ask(),200);
 now=LIMIT_MS+1;assert.equal(await ask(),503);
 h.renewed();assert.equal(await ask(),200);
 h.server.close();
});
test("without a port nothing listens",()=>{assert.equal(workerHealth("").server,null);});
