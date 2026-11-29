import test from "node:test";
import assert from "node:assert/strict";
import {handoffLabTask,takeLabTask,clearLabTask} from "../apps/web/components/lab/lab-workflow.ts";
const order="11111111-1111-4111-8111-111111111111",specimen="22222222-2222-4222-8222-222222222222";
test("workflow carries only validated order/specimen identifiers once",()=>{clearLabTask();assert.equal(handoffLabTask("M11-S06",{order,specimen},100),true);assert.deepEqual(takeLabTask("M11-S06",101),{order,specimen});assert.equal(takeLabTask("M11-S06",102),null);});
test("a different task cannot consume the selected order",()=>{handoffLabTask("M11-S03",{order},100);assert.equal(takeLabTask("M11-S07",101),null);assert.deepEqual(takeLabTask("M11-S03",101),{order});});
test("expired and malformed context fails closed",()=>{handoffLabTask("M11-S03",{order},100);assert.equal(takeLabTask("M11-S03",120101),null);assert.equal(handoffLabTask("M11-S03",{order:"not-a-record"}),false);assert.equal(handoffLabTask("M11-S06",{order,specimen:"not-a-specimen"}),false);assert.equal(takeLabTask("M11-S06"),null);});
test("handoff closes over a copy and explicit clear removes it",()=>{const context={order,specimen};handoffLabTask("M11-S06",context);context.order="invalid";assert.equal(takeLabTask("M11-S06").order,order);handoffLabTask("M11-S01",{order});clearLabTask();assert.equal(takeLabTask("M11-S01"),null);});
