import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readBoundedBody} from "../apps/web/lib/bounded-body.ts";

const stream=(chunks)=>new ReadableStream({start(c){for(const x of chunks)c.enqueue(x);c.close();}});
const req=(body)=>({body});
const enc=new TextEncoder();

test("accepts a body within the limit and decodes UTF-8",async()=>{
 const r=await readBoundedBody(req(stream([enc.encode('{"a":"é'),enc.encode('"}')])),64);
 assert.deepEqual(r,{ok:true,text:'{"a":"é"}'});
});
test("refuses a chunked body that crosses the limit without any content-length hint (CWE-400)",async()=>{
 let pulled=0;
 const body=new ReadableStream({pull(c){pulled++;c.enqueue(new Uint8Array(1024));if(pulled>1000)c.close();}});
 const r=await readBoundedBody(req(body),4096);
 assert.deepEqual(r,{ok:false,status:413});
 assert.ok(pulled<20,"stream must be cancelled early, pulled="+pulled);
});
test("refuses malformed UTF-8 instead of substituting U+FFFD (CWE-176)",async()=>{
 const r=await readBoundedBody(req(stream([new Uint8Array([0x7b,0xff,0x7d])])),64);
 assert.deepEqual(r,{ok:false,status:400});
});
test("refuses a stream that errors",async()=>{
 const body=new ReadableStream({start(c){c.error(new Error("x"));}});
 assert.deepEqual(await readBoundedBody(req(body),64),{ok:false,status:400});
});
test("every module proxy that reads a JSON write body uses the bounded reader",()=>{
 for(const m of ["registry","beds","diagnoses","referrals","scheduling","nutrition","hr","operations"]){
  const src=readFileSync(`apps/web/app/api/${m}/proxy/[...segments]/route.ts`,"utf8");
  assert.ok(src.includes("readBoundedBody("),m+" must use the streaming bound");
  assert.ok(!/body=await request\.text\(\)/.test(src),m+" must not buffer the unbounded request body");
 }
});
