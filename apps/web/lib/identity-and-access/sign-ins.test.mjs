/**
 * The list of a person's own sign-ins is checked row by row and refused when it has another shape.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {parseOwnStaffId,parseSignIns} from "./sign-ins.mjs";

test("sign-in rows pass through checked, at most 30",()=>{
 const row={at:"2026-12-19T08:00:00Z",succeeded:true,device:"Chrome on Android",address:"10.0.0.5"};
 assert.deepEqual(parseSignIns({items:[row,{...row,succeeded:false,address:null}]}),[row,{...row,succeeded:false,address:null}]);
 assert.equal(parseSignIns({items:Array(40).fill(row)}).length,30);
 assert.deepEqual(parseSignIns({items:[]}),[]);
});
test("the person's own staff ID is read from the same answer, and only when it is one",()=>{
 assert.equal(parseOwnStaffId({staffId:"STF-000127-5",items:[]}),"STF-000127-5");
 for(const bad of [null,{},{staffId:null},{staffId:"<b>"},{staffId:"STF-1"}])assert.equal(parseOwnStaffId(bad),null);
});
test("anything else fails closed",()=>{
 const row={at:"2026-12-19T08:00:00Z",succeeded:true,device:"Chrome on Android",address:"10.0.0.5"};
 assert.equal(parseSignIns(null),null);
 assert.equal(parseSignIns({}),null);
 assert.equal(parseSignIns({items:[{...row,at:"yesterday"}]}),null);
 assert.equal(parseSignIns({items:[{...row,address:"<script>"}]}),null);
 assert.equal(parseSignIns({items:[{...row,device:"x".repeat(61)}]}),null);
});
