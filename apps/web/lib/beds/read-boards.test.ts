/**
 * Reading several ward boards: a few at a time, in the order of the wards, and an unread board is never an empty ward.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readBoards} from "./read-boards.ts";

test("boards are read together, a few at a time, and keep the order of the wards",async()=>{
 let running=0,most=0;
 const boards=await readBoards(["a","b","c","d","e"],async id=>{
  most=Math.max(most,++running);
  await new Promise(done=>setTimeout(done,id==="a"?15:3));
  running--;
  return {ok:true as const,data:{beds:[id]}};
 },3);
 assert.deepEqual(boards,[["a"],["b"],["c"],["d"],["e"]]);
 assert.equal(most,3);
});

test("a board that could not be read is null, never an empty ward",async()=>{
 const boards=await readBoards(["ok","refused","broken","odd"],async id=>{
  if(id==="refused")return {ok:false as const};
  if(id==="broken")throw new Error("network");
  return {ok:true as const,data:id==="odd"?null:{beds:[] as string[]}};
 });
 assert.deepEqual(boards,[[],null,null,null]);
});
