/**
 * The form designer: which mistakes it names, that approval needs a saved template and all previews, and the same steps as the service.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const lib=await import(pathToFileURL(resolve("apps/web/lib/forms-and-documents/template-designer.ts")).href);
const label={en:"E",fr:"F"};
const def=(fields=[{key:"a",type:"text",label}])=>({schemaVersion:"1",sections:[{key:"s",title:label,fields}]});
const stored=d=>({itemId:"i",definitionVersion:2,definition:d,contentDigest:"x",fieldSchemaDigest:"y",renderVersion:"r",storageRef:"s"});

test("a valid definition has no problems",()=>{assert.deepEqual(lib.problems(def()),[]);});
test("problems name the failing rule",()=>{
 assert.ok(lib.problems({...def(),schemaVersion:"bad version"}).includes("schema"));
 assert.ok(lib.problems(def([{key:"Bad",type:"text",label}])).some(x=>x.endsWith(":key")));
 assert.ok(lib.problems(def([{key:"a",type:"text",label:{en:"E",fr:""}}])).some(x=>x.endsWith(":label")));
 assert.ok(lib.problems(def([{key:"a",type:"text",label},{key:"a",type:"text",label}])).some(x=>x.endsWith(":key")));
 assert.ok(lib.problems(def([{key:"a",type:"select",label,options:[]}])).some(x=>x.endsWith(":options")));
 assert.ok(lib.problems(def([{key:"a",type:"text",label,binding:"1bad"}])).some(x=>x.endsWith(":binding")));
 assert.ok(lib.problems({schemaVersion:"1",sections:[]}).includes("no_sections"));
});
test("normalise drops empty optional fields and options on non-lists",()=>{
 const n=lib.normalise(def([{key:"a",type:"text",label,binding:"",validation:{pattern:""},options:[{value:"x",label}]}]));
 assert.deepEqual(n.sections[0].fields[0],{key:"a",type:"text",label,required:false});
 const sel=lib.normalise(def([{key:"b",type:"select",label,options:[{value:"x",label}]}]));
 assert.equal(sel.sections[0].fields[0].options.length,1);
});
test("approval requires a saved definition, passing checks and all three previews",()=>{
 const all=new Set(["desktop","mobile","print"]);
 assert.equal(lib.canApprove(null,all),false);
 assert.equal(lib.canApprove(stored(def()),new Set(["desktop","mobile"])),false);
 assert.equal(lib.canApprove(stored(def()),all),true);
 assert.equal(lib.canApprove(stored(def([{key:"a",type:"text",label:{en:"E",fr:""}}])),all),false);
});
test("lifecycle actions match the backend catalogue",()=>{
 assert.equal(lib.nextAction("DRAFT"),"APPROVE");assert.equal(lib.nextAction("APPROVED"),"PUBLISH");
 assert.equal(lib.nextAction("PUBLISHED"),"RETIRE");assert.equal(lib.nextAction("RETIRED"),null);
 const catalog=readFileSync("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java","utf8");
 for(const [f,a] of [["DRAFT","APPROVE"],["APPROVED","PUBLISH"],["PUBLISHED","RETIRE"]])assert.match(catalog,new RegExp(`"${f}","${a}"`));
});
test("line editors round trip and option labels parse",()=>{
 assert.deepEqual(lib.parseLines(lib.linesOf({a:"1",b:"x=y"})),{a:"1",b:"x=y"});
 assert.deepEqual(lib.parseOptions("v=Yes|Oui"),[{value:"v",label:{en:"Yes",fr:"Oui"}}]);
 assert.equal(lib.optionLines([{value:"v",label:{en:"Yes",fr:"Oui"}}]),"v=Yes|Oui");
});
test("EN and FR strings have identical keys",()=>{
 assert.deepEqual(Object.keys(lib.STRINGS.fr).sort(),Object.keys(lib.STRINGS.en).sort());
});
test("designer and preview never submit client-chosen digests or storage references",()=>{
 for(const f of ["TemplateDesigner.tsx","TemplatePreview.tsx"]){
  const src=readFileSync("apps/web/components/forms-and-documents/"+f,"utf8");
  assert.doesNotMatch(src,/contentDigest:|storageRef:|fieldSchemaDigest:|renderVersion:/);
 }
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 assert.match(page,/screenId==="M31-S02"\)return <TemplateDesigner/);
 assert.match(page,/screenId==="M31-S03"\)return <TemplatePreview/);
 assert.doesNotMatch(readFileSync("services/operations-core/db/migration/V073__m31_template_definitions.sql","utf8"),/GRANT[^;]*(UPDATE|DELETE)/);
});
test("no e-signature provider ships",()=>{
 const src=readFileSync("services/operations-core/src/main/java/org/medicuria/operations/ESignatureProvider.java","utf8");
 assert.match(src,/esignature_provider_not_configured/);
});

test("M31 document print: French text is written with its accents (no unaccented forms of common words)",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/lib/forms-and-documents/document-print.ts",import.meta.url),"utf8");
 const start=src.search(/\bfr:\{/);
 const block=src.slice(start,src.indexOf("\n}",start));
 const fr=[...block.matchAll(/:"([^"]*)"/g)].map(m=>m[1]).join(" ");
 assert.ok(fr.length>200,"the French text was found");
 for(const wrong of ["evenement","derniere","signee","precedentes","enregistree","details","schema","Verifier","numero","Reessayez","Reessayer","annule"])assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(fr),"unaccented French word: "+wrong);
 for(const right of ["événement","dernière","signée","précédentes","enregistrée","détails","Réessayez","Réessayer"])assert.ok(fr.includes(right),"accented French present: "+right);
});

test("the template screens leave navigation to the shell and use the shared state messages",()=>{
 const frame=readFileSync(resolve("apps/web/components/forms-and-documents/TemplateFrame.tsx"),"utf8");
 assert.ok(!frame.includes("opsBack")&&!frame.includes("/workforce#app-content"),"no link back to the workspace: the shell breadcrumb does that");
 for(const kind of ["loading","login","denied","error"])assert.ok(frame.includes('<StateMessage kind="'+kind+'"'),kind);
});

const print=await import(pathToFileURL(resolve("apps/web/lib/forms-and-documents/document-print.ts")).href);
test("M31-S06 opens the document archive, which mounts the print panel; M31-S04 stores document content",()=>{
 const read=f=>readFileSync(resolve(f),"utf8");
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/screenId==="M31-S06"\)return <DocumentArchive name=/);
 // M31-S04 now shows the workbench and the content panel as two tabs instead of stacking them.
 assert.match(page,/screenId==="M31-S04"\)return <TabbedScreenStack tabs=\{\[\s*\{id:"patient"[^\n]*content:<ClinicalDocuments(?: role=\{[^}]*\})?\/>\},\s*\{id:"records"[^\n]*content:workbench\},\s*\{id:"content"[^\n]*content:<DocumentContentPanel\/>\}/);
 assert.ok(page.indexOf('screenId==="M31-S06"')<page.indexOf("const workbench=<OperationsWorkbench"),"the generic workbench is not used for M31-S06");
 assert.match(read("apps/web/components/forms-and-documents/DocumentArchive.tsx"),/<DocumentPrintPanel key=\{selected\}/);
 const panel=read("apps/web/components/forms-and-documents/DocumentPrintPanel.tsx");
 assert.match(panel,/\/print-releases"/);
 assert.doesNotMatch(panel,/\/transitions/,"no print event without its rendition");
 assert.match(panel,/sandbox="allow-same-origin allow-modals"/,"released content never runs scripts");
 assert.doesNotMatch(panel,/onClick=\{openPrint\}/,"no control reopens the print window without a new recorded copy");
});
test("M31-S06 print wording is complete in English and French and covers every server refusal",()=>{
 assert.deepEqual(Object.keys(print.STRINGS.fr).sort(),Object.keys(print.STRINGS.en).sort());
 assert.equal(print.STRINGS.en.action,"Print authorized document");
 const service=["DocumentPrintService","DocumentSigningService"].map(f=>readFileSync(resolve("services/operations-core/src/main/java/org/medicuria/operations/"+f+".java"),"utf8")).join("");
 const codes=new Set([...service.matchAll(/"(document_[a-z_]+)"/g)].map(m=>m[1]).filter(c=>/not_|superseded|revoked|unverified|invalid|frozen|missing|changed|mismatch/.test(c)));
 assert.ok(codes.size>=12);
 for(const c of codes)for(const l of ["en","fr"])assert.ok(print.STRINGS[l][c],l+" "+c);
});
test("M31-S06 labels first prints, copies and reprints, and only trusts the answer it asked for",()=>{
 assert.deepEqual(print.printKinds(false),["ORIGINAL"]);assert.deepEqual(print.printKinds(true),["COPY","REPRINT"]);
 assert.deepEqual([undefined,0,200,503,400,403,409].map(print.uncertainOutcome),[true,true,true,true,false,false,false]);
 const body={documentVersion:3,expectedVersion:3,printPurpose:"x",printKind:"ORIGINAL",commandId:"c"};
 const ok={itemId:"i",documentVersion:3,printKind:"ORIGINAL",printId:"p",contentDigest:"d",printSequence:1,html:'<body data-print-release="p">'};
 assert.equal(print.isRelease(ok,"i",body,"d"),true);
 for(const bad of [null,{...ok,itemId:"j"},{...ok,documentVersion:2},{...ok,printKind:"COPY"},{...ok,contentDigest:"e"},{...ok,html:"<body>"}])assert.equal(print.isRelease(bad,"i",body,"d"),false);
});
test("M31-S05 signs and amends only from the stored document; no digest is typed and the generic form offers neither action",async()=>{
 const read=f=>readFileSync(resolve(f),"utf8");
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 // M31-S05 now shows the workbench and the signing panel as two tabs instead of stacking them.
 assert.match(page,/screenId==="M31-S05"\)return <TabbedScreenStack tabs=\{\[\s*\{id:"records"[^\n]*content:workbench\},\s*\{id:"signing"[^\n]*content:<DocumentSigningPanel\/>\}/);
 assert.deepEqual(JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows["M31-S05"].actions,[]);
 const panel=read("apps/web/components/forms-and-documents/DocumentSigningPanel.tsx");
 assert.match(panel,/src=\{renditionSrc\(stored\.itemId,stored\.contentDigest\)\} sandbox=""/,"the stored bytes are displayed unchanged and cannot run scripts");
 assert.match(panel,/ready=!!stored&&verified&&shown&&read/);
 assert.doesNotMatch(panel,/<input[^>]*igest/);
 assert.match(panel,/"\/amendments",\{expectedVersion:stored\.itemVersion,amendmentReason:why\.trim\(\),previousRef:reference\.trim\(\)\}/);
 assert.equal(await print.sha256Hex("é"),"4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c");
});
