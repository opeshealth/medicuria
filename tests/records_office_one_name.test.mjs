// The records office has one French name, "bureau des dossiers", and its officer one title, "Agent des dossiers médicaux", so a paper or a message sends nobody to an office that has no such sign.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const web=new URL("../apps/web/",import.meta.url),other=/(service|département) des (dossiers|archives)|archiviste/i;
test("no page, form or message of the web app uses another French name for the records office",()=>{
 const found=[];
 for(const dir of ["app","components","lib"])for(const f of readdirSync(new URL(dir+"/",web),{recursive:true})){
  if(!/\.(tsx?|mjs|json)$/.test(f)||/\.test\./.test(f))continue;
  let text=readFileSync(new URL(dir+"/"+f.replaceAll("\\","/"),web),"utf8");
  // The demonstration's sign-in list also holds words a visitor may type to find a job; they are searched, never shown.
  if(f==="demo-signin-departments.json")text=JSON.stringify(JSON.parse(text),(k,v)=>k==="words"?undefined:v);
  if(other.test(text))found.push(dir+"/"+f);
 }
 assert.deepEqual(found,[]);
});
test("who may not open the laboratory gets no link to its settings on the first-day set-up",()=>{
 const line=readFileSync(new URL("components/facility-configuration/FirstDaySetup.tsx",web),"utf8").split("\n").find(l=>l.includes("{t.openLab}"));
 assert.match(line,/access\?\.M11!=="role"&&access\?\.M11!=="off"&&<div/);
});
