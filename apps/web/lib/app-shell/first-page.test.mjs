/** The first page read again never drops the pages added by hand, and never keeps a row that has left the list. */
import test from "node:test";
import assert from "node:assert/strict";
import {joinFirstPage} from "./first-page.mjs";
const join=(fresh,shown)=>joinFirstPage([...fresh],[...shown],3,x=>x);
test("a new row comes first and the older pages stay",()=>{
 assert.deepEqual(join("nab","abcdef"),{rows:[..."nabcdef"],joined:true});
});
test("a row that left the first page is gone",()=>{
 assert.deepEqual(join("acd","abcdef"),{rows:[..."acdef"],joined:true});
});
test("one page is simply replaced, and a page that is not full is the whole list",()=>{
 assert.deepEqual(join("xyz","abc"),{rows:[..."xyz"],joined:false});
 assert.deepEqual(join("ab","abcdef"),{rows:[..."ab"],joined:false});
});
test("a list that moved by more than a page starts again instead of hiding a gap",()=>{
 assert.deepEqual(join("xyz","abcdef"),{rows:[..."xyz"],joined:false});
});
