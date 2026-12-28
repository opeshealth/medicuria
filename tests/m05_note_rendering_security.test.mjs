import {validateLongitudinalSource} from "../apps/web/lib/longitudinal-cell.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {join} from "node:path";
import {keepsAttribute} from "../apps/web/components/print/print-markup.ts";

// M05 template / XSS review (engineering evidence, not a penetration test). Static review of every web path that can render clinical note text,
// diagnosis text, or the DOC-M05 printable templates. Note text is untrusted free text entered by clinicians (and possibly pasted from elsewhere).
const roots=["apps/web/app","apps/web/components","apps/web/lib"];
function walk(dir,out=[]){
 for(const name of readdirSync(dir)){
  if(name==="node_modules"||name===".next")continue;
  const p=join(dir,name),s=statSync(p);
  if(s.isDirectory())walk(p,out);else if(/\.(tsx?|mjs|js|jsx)$/.test(name)&&!/\.test\.(mjs|ts)$/.test(name)&&!/\.d\.(m?ts)$/.test(name))out.push(p);
 }
 return out;
}
const files=roots.flatMap(r=>walk(r));
// Sinks that interpret a string as markup or code. None may exist anywhere in the web app; there is no allow-list.
const sinks=[/dangerouslySetInnerHTML/,/\.innerHTML\s*=/,/\.outerHTML\s*=/,/insertAdjacentHTML/,/document\.write\s*\(/,/\beval\s*\(/,/new\s+Function\s*\(/,/\bsrcDoc\s*=/,/setAttribute\(\s*["']on/i,/createContextualFragment/];

test("no HTML/script injection sink exists anywhere in the web app",()=>{
 const hits=[];
 for(const f of files){
  // The one inline script is a constant of the code (lib/style-recovery.mjs): no data, no variable, only this exact text is let through.
  // The signed page a patient opens is shown in a frame with an EMPTY sandbox: no script, no form, no link, no access to the portal. Only this exact text.
  const at=f.replaceAll("\\","/"),known=at.endsWith("components/app-shell/StyleRecovery.tsx")?"dangerouslySetInnerHTML={{__html:STYLE_WATCH_SCRIPT}}"
   :at.endsWith("components/patient-portal/PatientPortal.tsx")?'sandbox="" referrerPolicy="no-referrer" srcDoc={opened.page}/>'
   // The two frames of the print engine start from a constant empty page (it needs a standard page to measure on) and never run a script; checked below.
   :/components\/(?:print\/PrintPreview|facility-configuration\/control-panel\/PaperColours)\.tsx$/.test(at)?"sandbox={PRINT_FRAME_SANDBOX} srcDoc={SHELL}":"\0";
  const text=readFileSync(f,"utf8").replace(known,"");
  for(const re of sinks)if(re.test(text))hits.push(f+" :: "+re);
 }
 assert.deepEqual(hits,[]);
 assert.ok(files.length>50,"scan covered the app");
});

test("the print engine: a sandboxed frame without scripts, an empty constant page, every value escaped and all markup cleaned before it reaches a sheet",()=>{
 const read=f=>readFileSync("apps/web/components/"+f,"utf8").replaceAll("\r\n","\n");
 assert.match(read("consultation/print-document.ts"),/PRINT_FRAME_SANDBOX="allow-same-origin allow-modals"/,"the frame may never run a script");
 for(const f of ["print/PrintPreview.tsx","facility-configuration/control-panel/PaperColours.tsx"]){
  const shell=read(f).match(/^const SHELL='([^'\n]*)';$/m);assert.ok(shell,f+": a constant page, nothing put into it");
  assert.doesNotMatch(shell[1],/script|\son\w+=|javascript:/i);assert.equal(shell[1].replace(/<[^>]*>/g,""),"","an empty page");
  assert.equal(read(f).split("srcDoc=").length,2,f+": one frame");
 }
 // All markup of the engine goes through one cleaner; nothing else there turns text into elements.
 const engine=read("print/print-engine.ts"),cleaner=read("print/print-markup.ts");
 assert.match(engine,/import \{markupElement as element,markupNodes\} from "\.\/print-markup\.ts";/);assert.doesNotMatch(engine,/DOMParser|createElement\("template"\)/);
 for(const tag of ["script","iframe","object","embed","link","meta","base","foreignObject"])assert.ok(cleaner.includes(tag),tag+" is taken out");
 for(const [name,value] of [["onclick","x()"],["ONERROR","x"],["srcdoc","<p>"],["href","javascript:x"],["href"," java\tscript:x"],["xlink:href","JAVASCRIPT:x"],["src","data:text/html,x"],["action","vbscript:x"]])assert.equal(keepsAttribute(name,value),false,name+"="+value);
 for(const [name,value] of [["src","data:image/png;base64,AAAA"],["src","/seal.png"],["class","mp-t"],["style","width:10%"],["d","M0 0L1 1"]])assert.equal(keepsAttribute(name,value),true,name+"="+value);
});

test("M05 note, diagnosis and read-workspace components bind clinical text only as React text/value, never as href/src/style/handler",()=>{
 const m05=[
  "apps/web/components/notes/NoteWorkbench.tsx","apps/web/components/diagnoses/DiagnosisWorkbench.tsx",
  "apps/web/app/workforce/clinical/LongitudinalReadWorkspace.tsx"
 ];
 for(const f of m05){
  const text=readFileSync(f,"utf8");
  // data-bound URL / style / handler attributes would turn text into an injection vector
  assert.doesNotMatch(text,/\b(href|src|action|formAction|style|srcSet)=\{[^}]*(note|body|title|reason|comment|text|description|code)\b/i,f+" binds clinical text into a URL/style attribute");
  assert.doesNotMatch(text,/\bon[A-Z]\w*=\{\s*["'`]/,f+" has a string-valued event handler");
  assert.doesNotMatch(text,/\bjavascript:/i,f);
 }
 const wb=readFileSync(m05[0],"utf8");
 // the signed/ready note body is shown only inside a <pre> as an escaped React child
 assert.match(wb,/<pre className="syn-note-body">\{note\.body\}<\/pre>/);
 // the only hrefs are static in-app links
 for(const m of wb.matchAll(/href=(\{[^}]*\}|"[^"]*")/g))assert.match(m[1],/^"\/workforce\/clinical"$/,"unexpected href "+m[1]);
});

test("the note BFF re-validates and re-serialises upstream note JSON (no pass-through of unexpected fields or markup-bearing keys)",()=>{
 const cell=readFileSync("apps/web/lib/longitudinal-cell.mjs","utf8");
 // Two exact key sets and nothing else: the ten keys, or the ten keys and secondReviewRequired as a boolean (sent by clinical-core since the second review).
 assert.match(cell,/const NOTE_KEYS=\["id","status","author","title","body","confidential","signer","signedAt","cosignPending","sections"\];/);
 assert.match(cell,/const validNote=n=>\(keys\(n,NOTE_KEYS\)\|\|keys\(n,\[\.\.\.NOTE_KEYS,"secondReviewRequired"\]\)&&typeof n\.secondReviewRequired==="boolean"\)&&validSections\(n\.sections\)&&/);
 const id="11111111-1111-4111-8111-111111111111",author="22222222-2222-4222-8222-222222222222";
 const note={id,status:"DRAFT",author,title:"Synthetic",body:"Text",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{}};
 const accepted=n=>validateLongitudinalSource("note",n,{},{memberId:id});
 assert.equal(accepted(note),true);
 for(const flag of [true,false])assert.equal(accepted({...note,secondReviewRequired:flag}),true);
 for(const flag of ["true",1,null,{}])assert.equal(accepted({...note,secondReviewRequired:flag}),false,"secondReviewRequired is a boolean");
 for(const key of ["html","bodyHtml","markup","anything"]){
  assert.equal(accepted({...note,[key]:"<b>x</b>"}),false,key+" is refused");
  assert.equal(accepted({...note,secondReviewRequired:true,[key]:"<b>x</b>"}),false,key+" is refused next to secondReviewRequired");
 }
 for(const key of Object.keys(note)){const {[key]:_,...rest}=note;assert.equal(accepted(rest),false,key+" is required");
  assert.equal(accepted({...rest,secondReviewRequired:true}),false,key+" is not replaced by secondReviewRequired");}
 assert.match(cell,/noteStatuses=new Set\(\["DRAFT","REVIEW","READY","SIGNED","AMENDED","ENTERED_IN_ERROR"\]\)/);
});

test("DOC-M05 printable templates are inert specimens: no markup, script URLs or handlers in any catalog string, and the renderer has no sink",()=>{
 const catalog=JSON.parse(readFileSync("registers/hospital-document-template-catalog-v1.json","utf8"));
 const m05=catalog.templates.filter(t=>/^DOC-M05-/.test(t.id));
 assert.equal(m05.length,7);
 const text=JSON.stringify(m05);
 assert.doesNotMatch(text,/[<>]/);
 assert.doesNotMatch(text,/javascript:|data:text\/html|\bon\w+\s*=|<script/i);
 const renderer=readFileSync("apps/web/app/documents/DocumentRenderer.tsx","utf8");
 for(const re of sinks)assert.doesNotMatch(renderer,re);
 // the specimen carries no real patient data and says so (since 57e0bc362 the sample view fills synthetic values, so the ribbon says "NO REAL PATIENT DATA")
 assert.match(renderer,/NO REAL PATIENT DATA/);assert.match(renderer,/AUCUNE DONNÉE PATIENT RÉELLE/);
 assert.match(renderer,/NOT ISSUED OR VALID/);
});
