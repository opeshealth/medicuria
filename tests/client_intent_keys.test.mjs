// Audit SY-12/SY-13: module clients whose caller passes no key still send one key per intent.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clientIntents,requestIntent} from "../apps/web/lib/uuid.ts";

test("the same request reuses its key until a definite answer, then a new intent gets a new key",()=>{
 const a=requestIntent("POST","items/1/acknowledge",{note:"x"});
 assert.equal(a,requestIntent("POST","items/1/acknowledge",{note:"x"}));
 assert.notEqual(a,requestIntent("POST","items/1/acknowledge",{note:"y"}));
 const first=clientIntents.id(a);
 clientIntents.settle(a,0);assert.equal(clientIntents.id(a),first,"lost answer: retry with the same key");
 clientIntents.settle(a,503);assert.equal(clientIntents.id(a),first,"server error: retry with the same key");
 clientIntents.settle(a,201);assert.notEqual(clientIntents.id(a),first,"after a definite answer the next identical request is a new intent");
});

test("module clients use the shared per-intent keys when the caller gives none",()=>{
 for(const f of ["scheduling/client.ts","patient-portal/client.ts","patient-portal/patient-client.ts","privacy/client.ts","audit/client.ts","integrations/client.ts"]){
  const src=readFileSync(new URL("../apps/web/lib/"+f,import.meta.url),"utf8");
  assert.match(src,/clientIntents\.id\(requestIntent\(method,/,f);
  assert.match(src,/clientIntents\.settle\(requestIntent\(method,/,f);
  assert.ok(!/crypto\.randomUUID\(\)/.test(src),f);
 }
});
