/** Ward record and maternity: Save pressed again after a lost answer, a decision whose note fails, a tag check that is not complete. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sendCommands} from "../apps/web/components/wards-maternity/send-again.ts";
const src=f=>readFileSync(new URL("../apps/web/components/wards-maternity/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const rec=src("InpatientRecord.tsx"),mat=src("MaternityDrawn.tsx"),child=src("ChildHealth.tsx");

/** The rule of the clinical service: an id is replayed only with the revision it was first sent with; a new one needs the revision of now. */
function service(){
 const s={revision:5,saved:new Map(),lose:"",drop:""};
 s.post=async(c,revision)=>{
  if(s.drop===c.commandId){s.drop="";return {status:0};}
  const was=s.saved.get(c.commandId);
  if(was)return was.at===revision?{status:200,next:was.next}:{status:404};
  if(revision!==s.revision)return {status:409};
  s.saved.set(c.commandId,{at:revision,next:++s.revision});
  if(s.lose===c.commandId){s.lose="";return {status:0};}
  return {status:200,next:s.revision};
 };
 return s;
}
const three=["a","b","c"].map(commandId=>({commandId}));

test("a lost answer: the second press saves the rest and nothing twice",async()=>{
 const s=service(),sent={};s.lose="b";
 assert.equal(await sendCommands(three,s.revision,sent,s.post),0);
 assert.equal(await sendCommands(three,s.revision,sent,s.post),200);
 assert.deepEqual([...s.saved.keys()],["a","b","c"]);assert.equal(s.revision,8);
});
test("a command that never arrived is sent with the revision of now when the stay changed meanwhile",async()=>{
 const s=service(),sent={};s.drop="b";
 assert.equal(await sendCommands(three,s.revision,sent,s.post),0);
 s.revision+=2; // somebody else wrote on this stay
 assert.equal(await sendCommands(three,s.revision,sent,s.post),200);
 assert.deepEqual([...s.saved.keys()],["a","b","c"]);
});
test("a refusal is given back, and the command may be tried again",async()=>{
 const s=service(),sent={};
 assert.equal(await sendCommands(three,4,sent,s.post),409);
 assert.equal(await sendCommands(three,s.revision,sent,s.post),200);
});
test("the record keeps the time of the first press for vital signs and fluids",()=>{
 assert.match(rec,/:tryOf\(v\)\.at;/);assert.match(rec,/commandId:cmd,direction:[^\n]*measuredAt:t\.at/);
});
test("discharge: the form stays open while the note after the decision has not been sent, and sending back passes the reason on",()=>{
 const settle=rec.slice(rec.indexOf("const settle="),rec.indexOf("// V822 plan lines first"));
 assert.doesNotMatch(settle,/done\(\)/,"closing the form here hid the warning that follows");
 const back=rec.slice(rec.indexOf('if(k==="dcback")'),rec.indexOf("// Request a transfer"));
 assert.match(back,/handover-notes/);assert.match(back,/toUserId:t\.to/);assert.match(back,/NOT told why/);
});
test("the result written for a task that was done is saved",()=>{
 assert.match(rec,/"\/perform",\{commandId:cmd,expectedVersion:t\.version,\.\.\.\(\(v\.n/);
});
test("a tag check that is not complete is never shown as done, and its button stays",()=>{
 assert.match(mat,/!b\.confirmedAt&&!\(b\.motherChecked&&b\.tagApplied\)&&<button/);assert.match(mat,/Mother not checked","Mère non vérifiée/);
 assert.match(mat,/case "tag":if\(v\.motherChecked!=="1"&&v\.tagApplied!=="1"\)return why\(/);
});
test("a labour that ended meanwhile is asked for again; the vaccines due are read again after a dose",()=>{
 assert.match(mat,/labourOpen=labourSelected\?\.state==="ACTIVE"\?labourSel:null/);assert.match(child,/\[lang,child,saved\]/);
});
