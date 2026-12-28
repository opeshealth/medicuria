import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Under light load the demo answered 503: a board locked every open case to read it, a lock is a write, and each write waits for the disk of both databases.
const read=p=>readFileSync(new URL("../services/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const triage=f=>read("clinical-core/src/main/java/org/medicuria/triage/"+f);

test("a triage board reads a case in a transaction that cannot write, so it never waits for the disk",()=>{
 const jdbc=triage("TriageJdbcPersistence.java");
 assert.match(jdbc,/reading\(Function<Unit,T> work\)\{return run\(true,/);
 assert.match(jdbc,/transactionWithConnection\([^)]*\)\{return run\(false,work\);\}/,"commands keep their ordinary transaction");
 assert.match(jdbc,/onlyReads\?"SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY; ":""/,"one snapshot keeps the case and its ledger together");
 assert.match(jdbc,/loadShared\([^)]*\)\{return load\(sc,onlyReads\?"":"FOR SHARE"\);\}/);
 assert.match(jdbc,/loadLocked\([^)]*\)\{return load\(sc,"FOR UPDATE"\);\}/,"a change still locks the case");
});
test("every read of a case for a list or a page uses it",()=>{
 for(const f of ["TriageAuthenticatedReadGateway.java","ConsultationEligibility.java","ConsultationHttpHandler.java"]){
  const s=triage(f);
  assert.match(s,/\.reading\(tx->/,f);
  if(f!=="ConsultationEligibility.java")assert.doesNotMatch(s,/\.transaction\(tx->/,f);
 }
 // The one exception: a decision that places a ticket or writes a held request waits for a signature or an escalation that is being saved.
 const gate=triage("ConsultationEligibility.java");
 assert.equal(gate.match(/\.transaction\(tx->/g)?.length,1);
 assert.match(gate,/return waitForWriters\?cases\.transaction\(tx->tx\.loadShared\(scope\)\):cases\.reading\(tx->tx\.loadShared\(scope\)\);/);
 assert.match(gate,/TriageCase load\(TrustedAccessContext a,UUID patient,UUID caseId\)\{return load\(a,patient,caseId,false\);\}/);
 assert.equal(gate.match(/c=loadToDecide\(a,e\.patient\(\),e\.triageCaseId\(\)\)/g)?.length,2,"admitting and holding both wait");
});
test("the audit relay renews its lease when half of it is gone, not for every audit record",()=>{
 const relay=read("audit-relay/src/main/java/org/medicuria/auditrelay/Relay.java");
 assert.match(relay,/if\(!now\.isBefore\(taken\.plusSeconds\(policy\.leaseSeconds\(\)\/2\)\)\)\{\n\s+if\(lease\(scope,stream,fence\)==null\)break;/);
 assert.match(relay,/s\.lease_owner=\? AND s\.fence=\?/,"a worker that lost its lease still writes nothing");
});
test("the sign-in service reads the issuer's keys ahead of their end, and refuses once they are too old",()=>{
 const keys=read("staff-signin/src/main/java/org/medicuria/signin/StaffTokenVerifier.java");
 assert.match(keys,/KEEP = Duration\.ofMinutes\(5\), REFRESH = Duration\.ofMinutes\(2\)/);
 assert.match(keys,/good\(Instant now\) \{ return !now\.isBefore\(readAt\) && !now\.isAfter\(readAt\.plus\(KEEP\)\); \}/,"a key in hand counts for KEEP only");
 assert.match(keys,/PublicKey known = h\.good\(now\) \? h\.keys\(\)\.get\(kid\) : null;/);
 assert.match(keys,/failure = e; failures\+\+;\n\s+throw new KeysUnavailable\(e\);/,"a failed reading is a refusal, never an old key");
});
