/** What the web server and the browser keep of a failure: never a message, a name, a number or an address with a record in it. */
import test from "node:test";
import assert from "node:assert/strict";
import {createErrorLog,errorPlace,errorRecord} from "./error-report.mjs";

const MESSAGE="Jean Dupont P-00041234 677123456 j.dupont@example.org";
const clean=(s)=>{for(const x of ["Dupont","41234","677123456","example.org","secret"])assert.ok(!s.includes(x),x+" in "+s);};

test("a failure of the server keeps its class, place and page",()=>{
  const stack="TypeError: "+MESSAGE+"\n    at q (/app/apps/web/.next/server/chunks/ssr/_0a1b.js:1:2345)\n    at r (b.js:1:1)";
  const r=errorRecord({where:"server",name:"TypeError",stack,path:"/workforce/patients/[id]"});
  assert.deepEqual(r,{where:"server",type:"TypeError",route:"/workforce/patients/[id]",at:"_0a1b.js:1:2345"});
});
test("an address of the browser loses its numbers, names and query",()=>{
  const r=errorRecord({where:"browser",name:MESSAGE,stack:MESSAGE+"\nDupont@secret",path:"/workforce/patients/P-00041234/Dupont?q=secret"});
  assert.deepEqual(r,{where:"browser",type:"Error",route:"/workforce/patients/:id/:id"});clean(JSON.stringify(r));
  assert.equal(errorPlace("go@https://h/_next/static/chunks/ab.js:3:4"),"ab.js:3:4");
});
test("many failures do not fill the log, those of browsers do not hide the server's, and a log that fails breaks nothing",()=>{
  const lines=[],log=createErrorLog({now:()=>0,write:(l)=>lines.push(l)});
  for(let i=0;i<500;i++)log({where:"browser",name:"Error"});
  assert.equal(lines.length,60);assert.equal(log({where:"server",name:"Error"}),true);
  assert.equal(createErrorLog({write:()=>{throw new Error();}})({where:"server"}),false);
});
test("the browser tells each failure once, without its message, and is silent about what is no fault",async()=>{
  const sent=[];
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{sendBeacon:(u,b)=>{sent.push([u,b]);return true;}}});
  globalThis.location={pathname:"/workforce"};
  const {reportBrowserError}=await import("./browser-errors.mjs");
  const e=new RangeError(MESSAGE);
  assert.equal(reportBrowserError(e),true);assert.equal(reportBrowserError(e),false);
  assert.equal(sent[0][0],"/api/health/browser-error");clean(sent[0][1]);assert.equal(JSON.parse(sent[0][1]).name,"RangeError");
  for(const x of [null,"text",new TypeError("Failed to fetch"),Object.assign(new Error("x"),{digest:"1"}),Object.assign(new Error("x"),{name:"AbortError"})])assert.equal(reportBrowserError(x),false);
  for(let i=0;i<20;i++){const m=new Error("n");m.name="N"+i;reportBrowserError(m);}
  assert.equal(sent.length,5);
});
