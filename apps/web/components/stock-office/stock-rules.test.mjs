// Run: node --test apps/web/components/stock-office/stock-rules.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {RULE_SETTINGS,ruleChanges} from "./stock-rules.ts";

const cur={"M22:expiry_warning_days":{module:"M22",key:"expiry_warning_days",value:30,version:3},
 "M22:adjustment_needs_second_person":{module:"M22",key:"adjustment_needs_second_person",value:1,version:1},
 "M22:stock_forms_single_person_allowed":{module:"M22",key:"stock_forms_single_person_allowed",value:0,version:1},
 "M21:match_tolerance_percent":{module:"M21",key:"match_tolerance_percent",value:2,version:5}};

test("only changed settings are written, each with the version read",()=>{
 assert.deepEqual(ruleChanges({expiryDays:"30",tolerance:"5",secondCount:"1"},cur),[{module:"M21",key:"match_tolerance_percent",value:5,version:5}]);
});
test("unticking 'Count differences need a second person' changes that setting and no other; bad numbers refuse",()=>{
 assert.deepEqual(ruleChanges({secondCount:""},cur),[{module:"M22",key:"adjustment_needs_second_person",value:0,version:1}]);
 assert.equal(ruleChanges({expiryDays:"ten"},cur),"fields_required");
});
test("prefill shows the current value",()=>{
 const r=RULE_SETTINGS.find(x=>x.field==="secondCount");assert.equal(r.toField(1),"1");assert.equal(r.toField(0),"");
});
