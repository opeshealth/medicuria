/**
 * Request bodies are counted while they are read, so an upload that is too large is stopped even when it hides its length. Every proxy
 * that takes a body uses this reader.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readBoundedBody} from "../apps/web/lib/bounded-body.ts";
import {readBoundedBytes,readBoundedForm} from "../apps/web/lib/bounded-bytes.mjs";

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
test("a file or a phone upload is counted while it is read, also without a declared length",async()=>{
 let pulled=0;
 const endless=new ReadableStream({pull(c){pulled++;c.enqueue(new Uint8Array(1024));if(pulled>1000)c.close();}});
 assert.deepEqual(await readBoundedBytes(req(endless),4096),{ok:false,status:413});assert.ok(pulled<20,"pulled="+pulled);
 assert.deepEqual(await readBoundedBytes(req(stream([Uint8Array.of(0,255),Uint8Array.of(7)])),3),{ok:true,bytes:Uint8Array.of(0,255,7)});
 const form=new FormData();form.set("file",new File([new Uint8Array(500)],"scan.pdf"));
 const sent=()=>new Request("https://web.test",{method:"POST",body:form});
 assert.equal((await readBoundedForm(sent(),4096)).form.get("file").size,500);
 assert.deepEqual(await readBoundedForm(sent(),100),{ok:false,status:413});
 assert.deepEqual(await readBoundedForm(new Request("https://web.test",{method:"POST",body:"x",headers:{"content-type":"multipart/form-data"}}),100),{ok:false,status:400});
});
test("no address of the web server reads a whole body before it knows its size",()=>{
 const unread=/(?:request|req)\.(?:text|arrayBuffer|formData|blob)\(\)/;
 for(const f of ["app/api/evidence/digest","app/api/insurance/evidence-digest","app/api/operations/auth/demo-start","app/api/identity-and-access/grant-admin/[...segments]",
  "app/api/identity-and-access/screens/[...segments]","app/api/identity-and-access/workforce/[...segments]"])assert.doesNotMatch(readFileSync("apps/web/"+f+"/route.ts","utf8"),unread,f);
 assert.doesNotMatch(readFileSync("apps/web/lib/mobile-gateway.mjs","utf8"),unread);
});
