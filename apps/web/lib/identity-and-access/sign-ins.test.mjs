import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSignIns} from "./sign-ins.mjs";

test("sign-in rows pass through checked, at most 30",()=>{
 const row={at:"2026-12-19T08:00:00Z",succeeded:true,device:"Chrome on Android",address:"10.0.0.5"};
 assert.deepEqual(parseSignIns({items:[row,{...row,succeeded:false,address:null}]}),[row,{...row,succeeded:false,address:null}]);
 assert.equal(parseSignIns({items:Array(40).fill(row)}).length,30);
 assert.deepEqual(parseSignIns({items:[]}),[]);
});
test("anything else fails closed",()=>{
 const row={at:"2026-12-19T08:00:00Z",succeeded:true,device:"Chrome on Android",address:"10.0.0.5"};
 assert.equal(parseSignIns(null),null);
 assert.equal(parseSignIns({}),null);
 assert.equal(parseSignIns({items:[{...row,at:"yesterday"}]}),null);
 assert.equal(parseSignIns({items:[{...row,address:"<script>"}]}),null);
 assert.equal(parseSignIns({items:[{...row,device:"x".repeat(61)}]}),null);
});
