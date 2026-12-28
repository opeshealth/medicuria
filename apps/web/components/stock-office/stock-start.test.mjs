/** A page of the stores never opens as a fault when one reading is late, refused or simply still empty. */
import test from "node:test";
import assert from "node:assert/strict";
import {gapWords,keepShown,startWords} from "./stock-start.ts";
import {readAgain} from "../../lib/facility-configuration/api.ts";

test("one late reading keeps the list on screen; a refusal does not",()=>{
 const good={state:"ok",rows:[{a:1}]};
 assert.deepEqual(keepShown(good,{state:"failed",kind:"unavailable"}),{...good,stale:true});
 assert.deepEqual(keepShown(good,{state:"failed",status:503}),{...good,stale:true});
 for(const no of [{state:"failed",kind:"denied"},{state:"failed",kind:"login"},{state:"failed",status:403},{state:"failed",status:401}])assert.equal(keepShown(good,no),no);
 const failed={state:"failed",kind:"unavailable"};
 assert.equal(keepShown({state:"loading"},failed),failed);
 const fresh={state:"ok",rows:[]};assert.equal(keepShown({...good,stale:true},fresh),fresh);
});

test("a reading is asked again once when it came too late, never after a decision",async()=>{
 let n=0;
 assert.equal(await readAgain(async()=>{if(++n===1)throw new Error("late");return "read";},()=>true),"read");assert.equal(n,2);
 n=0;await assert.rejects(readAgain(async()=>{n++;throw new Error("late");},()=>true));assert.equal(n,2);
 n=0;await assert.rejects(readAgain(async()=>{n++;throw new Error("denied");},()=>false));assert.equal(n,1);
});

test("an empty choice says what to set up, an unread one is never called empty, in both languages",()=>{
 for(const list of ["items","batch","bins","stores","units","suppliers","orders","open-orders"]){
  const en=gapWords(list,"empty",false),fr=gapWords(list,"empty",true);
  assert.ok(en.text&&fr.text&&en.text!==fr.text,list);
  assert.match(gapWords(list,"failed",false).text,/could not be read/);assert.equal(gapWords(list,"failed",true).href,"");
 }
 assert.notEqual(startWords("items",false),startWords("items",true));assert.equal(startWords("no-such-page",false),null);
});
