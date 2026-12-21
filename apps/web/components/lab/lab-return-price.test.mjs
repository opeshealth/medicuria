// Laboratory gaps closed 19 Dec (drawing 6-laboratory.html): Return to doctor, analyser review decisions, test price read.
// Run: node --test apps/web/components/lab/lab-return-price.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {policy as labAllowed} from "../../lib/lab/proxy-policy.ts";
import {isAllowed as billingAllowed} from "../../lib/billing-and-cashier/proxy-policy.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const U="0b8f6a3c-1d2e-4f5a-8b9c-0d1e2f3a4b5c";

test("Return to doctor posts orders/{id}/return with a reason and no NotYet placeholder",()=>{
 const flow=read("./drawn/LabFlow.tsx");
 assert.match(flow,/post\("orders\/"\+s\(order\.orderId\)\+"\/return",\{reasonCode:why/);
 assert.doesNotMatch(flow,/<NotYet[^>]*>\{say\("Return to doctor"/);
});
test("the lab proxy lets the return through and nothing wider",()=>{
 assert.equal(labAllowed("POST","orders/"+U+"/return"),true);
 assert.equal(labAllowed("POST","orders/"+U+"/delete"),false);
});
test("analyser review records VERIFIED or RETURNED through result verifications",()=>{
 const an=read("./drawn/LabAnalyserSendout.tsx");
 assert.match(an,/post\("results\/"\+str\(cur\.resultId\)\+\(mode==="accept"\?"\/accept":"\/verifications"\)/);
 assert.match(an,/\{decision:"RETURNED"\}/);
 assert.doesNotMatch(an,/decision:mode==="accept"/);
 assert.equal(labAllowed("POST","results/"+U+"/accept"),true);
});
test("the laboratory reads test prices from its own billing read",()=>{
 assert.equal(billingAllowed("GET","lab-test-prices"),true);
 assert.equal(billingAllowed("POST","lab-test-prices"),false);
 assert.match(read("./LabDrawnPages.tsx"),/billingCall<Row\[\]>\("GET","lab-test-prices"\)/);
});
test("QC action taken, money report and team leave read their services",()=>{
 const qc=read("./drawn/LabQualityEquipment.tsx"),rep=read("./drawn/LabReagentsReports.tsx"),team=read("./drawn/LabTeamSettings.tsx");
 assert.match(qc,/actionTaken:form\.action\.trim\(\)/);
 assert.match(rep,/billingCall<Row\[\]>\("GET","lab-money",\{query:\{from,to\}\}\)/);
 assert.match(rep,/s\(r\.actionTaken\)\|\|"—"/);
 assert.equal(billingAllowed("GET","lab-money"),true);
 assert.match(team,/hrCall<\{items:Row\[\]\}>\("GET","leave-requests",\{query:\{status:"APPROVED"/);
});
