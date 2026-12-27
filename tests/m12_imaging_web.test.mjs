/**
 * The imaging routes and screens: module switch first, the image viewer only at the configured address, and a report must be opened
 * before its receipt is confirmed.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as im from "../apps/web/lib/imaging/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const REF="SYNTH-AUTH-REF-0001";

test("M12 BFF is dark: it needs BOTH the explicit flag and a well-formed authorization reference", () => {
 assert.equal(im.moduleAuthorized({}),false);
 assert.equal(im.moduleAuthorized({MEDICURIA_M12_ENABLED:"true"}),false);
 assert.equal(im.moduleAuthorized({MEDICURIA_M12_AUTHORIZATION_REF:REF}),false);
 for (const flag of ["TRUE","1","yes","True","false",""]) assert.equal(im.moduleAuthorized({MEDICURIA_M12_ENABLED:flag,MEDICURIA_M12_AUTHORIZATION_REF:REF}),false,flag);
 for (const ref of ["","short","has spaces in it 12345","x".repeat(201)]) assert.equal(im.moduleAuthorized({MEDICURIA_M12_ENABLED:"true",MEDICURIA_M12_AUTHORIZATION_REF:ref}),false,ref);
 assert.equal(im.moduleAuthorized({MEDICURIA_M12_ENABLED:"true",MEDICURIA_M12_AUTHORIZATION_REF:REF}),true);
 assert.equal(im.REFUSAL,"module_not_authorized");assert.equal(im.NOT_INTEGRATED,"cell_not_integrated");
});

test("the M12 BFF allows exactly the documented routes and nothing else", () => {
 for (const r of ["worklists/requests","worklists/screening","worklists/schedule","worklists/acquisition","worklists/verification","worklists/results","requests/"+ID,"config/screening-protocols","config/report-templates","config/critical-finding-definitions","config/scheduling-resources"]) assert.ok(im.policy("GET",r),"GET "+r);
 for (const r of ["requests","requests/"+ID+"/screening-review","requests/"+ID+"/book","requests/"+ID+"/acquire","requests/"+ID+"/cancel","requests/"+ID+"/reports","requests/"+ID+"/viewer-launch",
   "reports/"+ID+"/edit","reports/"+ID+"/submit","reports/"+ID+"/verify","reports/"+ID+"/return","reports/"+ID+"/acknowledge","config","config/"+ID+"/approve","config/"+ID+"/retire"]) assert.ok(im.policy("POST",r),"POST "+r);
 for (const r of ["requests","worklists/everything","requests/not-a-uuid","requests/"+ID+"/book","config/other","../requests","requests/"+ID+"/delete","reports/"+ID]) assert.ok(!im.policy("GET",r),"GET "+r);
 for (const r of ["worklists/requests","requests/"+ID,"requests/"+ID+"/delete","reports/"+ID+"/publish","reports/"+ID+"/amend-verified","config/"+ID+"/activate","requests/"+ID+"/book/extra","pixeldata","studies/"+ID]) assert.ok(!im.policy("POST",r),"POST "+r);
 assert.equal(im.upstreamRoute("GET","requests/"+ID.toUpperCase()),"/api/v1/imaging/requests/"+ID);
 assert.equal(im.upstreamRoute("POST","reports/"+ID+"/verify"),"/api/v1/imaging/reports/"+ID+"/verify");
 assert.equal(im.upstreamRoute("POST","worklists/requests"),null);
 assert.ok(im.validSegments(["requests",ID,"book"])&&im.validSegments(["config"])&&!im.validSegments([])&&!im.validSegments(["a","b","c","d"])&&!im.validSegments(["..",ID]));
 assert.equal(im.scopedQuery("GET",new URLSearchParams("facilityId=1")),null);
 assert.equal(im.scopedQuery("POST",new URLSearchParams()).size,0);
});

test("the browser only receives a viewer address on the configured https origin, and always keeps the study metadata", () => {
 const study={studyInstanceUid:"2.25.1"},launch="https://viewer.render.invalid/IHEInvokeImageDisplay?requestType=STUDY&studyUID=2.25.1&access_token=a.b.c";
 const answer={pacs:{available:true,reason:"pacs_launch_ready",launchReference:launch},study};
 assert.deepEqual(im.pinnedViewer(answer,"https://viewer.render.invalid"),answer);
 for (const origin of [undefined,"","http://viewer.render.invalid","https://u@viewer.render.invalid","https://viewer.render.invalid/path"]) assert.deepEqual(im.pinnedViewer(answer,origin),{pacs:{available:false,reason:"viewer_origin_not_configured"},study},String(origin));
 for (const bad of ["https://other.render.invalid/x","http://viewer.render.invalid/x","https://viewer.render.invalid.other.invalid/","https://u@viewer.render.invalid/x","javascript:alert(1)","",null]) assert.deepEqual(im.pinnedViewer({pacs:{available:true,reason:"pacs_launch_ready",launchReference:bad},study},"https://viewer.render.invalid"),{pacs:{available:false,reason:"viewer_origin_mismatch"},study},String(bad));
 const outage={pacs:{available:false,reason:"pacs_unavailable"},study};
 assert.deepEqual(im.pinnedViewer(outage,undefined),outage);
 assert.deepEqual(im.pinnedViewer({error:"not_found"},undefined),{error:"not_found"});
 const proxy=read(root+"app/api/imaging/proxy/[...segments]/route.ts");
 assert.ok(proxy.includes("pinnedViewer(value,process.env.MEDICURIA_M12_PACS_VIEWER_ORIGIN)"));
 assert.ok(proxy.indexOf("pinnedViewer(value,")<proxy.lastIndexOf("NextResponse.json(value"));
});

test("a viewer launch keeps its command id until a definite answer and an already used launch is explained in both languages", () => {
 const ui=read(root+"components/imaging/ImagingWorkbench.tsx");
 const launch=ui.slice(ui.indexOf("const launch=async"),ui.indexOf("const reportBody="));
 // A retry after a lost or 5xx answer reuses the id; a confirmed or refused answer settles it, so the next click is a new launch.
 assert.ok(launch.includes('commandId=commands.current[key]??=uuidV4()')&&launch.includes('"/viewer-launch",{commandId}')&&launch.includes("if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[key]"));
 assert.ok(launch.includes('r.error==="viewer_launch_already_used"?t.launchUsed'));
 assert.equal([...ui.matchAll(/launchUsed:"/g)].length,2);
 assert.ok(ui.includes("already issued")&&ui.includes("déjà été émis"));
});

test("a verified or amended result needs the requester's receipt after the report was opened", () => {
 const ui=read(root+"components/imaging/ImagingWorkbench.tsx");
 for (const marker of ['"worklists/results"','"/acknowledge"','r.status==="VERIFIED"?results?.find(v=>v.versionId===r.versionId)','target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"']) assert.ok(ui.includes(marker),marker);
});

test("the idempotency key must be the command id of the body", () => {
 assert.ok(im.keyMatchesCommand(ID,{commandId:ID}));
 assert.ok(im.keyMatchesCommand(ID,{commandId:ID.toUpperCase()}));
 assert.ok(im.keyMatchesCommand(ID,{expectedRowVersion:1}));
 assert.ok(!im.keyMatchesCommand(ID,{commandId:"1b2c3d4e-0000-4000-8000-000000000000"}));
 assert.ok(!im.keyMatchesCommand(ID,{commandId:5}));
 assert.ok(!im.keyMatchesCommand(ID,[]));
 assert.ok(!im.keyMatchesCommand(ID,null));
});

test("the M12 proxy checks the gate FIRST, then is authenticated, CSRF protected, origin pinned and bounded", () => {
 const proxy=read(root+"app/api/imaging/proxy/[...segments]/route.ts");
 for (const required of ["moduleAuthorized(process.env)","REFUSAL","NOT_INTEGRATED","opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","keyMatchesCommand","Cache-Control",'redirect:"error"',"MEDICURIA_CLINICAL_API_ORIGIN","65536",'parsed.protocol!=="https:"',"lib/imaging/proxy-policy","readBoundedBody"]) assert.ok(proxy.includes(required), required);
 assert.ok(proxy.indexOf("moduleAuthorized(process.env)")<proxy.indexOf("opsConfig()"),"the gate precedes configuration, identity and body handling");
 assert.ok(proxy.indexOf("moduleAuthorized(process.env)")<proxy.indexOf("context.params"),"the gate precedes routing");
 assert.ok(proxy.includes('commandId!==undefined)headers["Idempotency-Key"]=key'),"actions without a body commandId (approve, retire, sync) are sent upstream without the header the service would refuse");
 assert.ok(!proxy.includes("localStorage")&&!proxy.includes("PASSWORD")&&!proxy.includes("pacs.example"));
 // no scope, vendor or credential material in the BFF or the client
 for (const f of [proxy,read(root+"lib/imaging/client.ts"),read(root+"lib/imaging/proxy-policy.ts")]) assert.ok(!/orthanc|dcm4che|dicomweb|wado|stow|clientSecret|apiKey/i.test(f),"no vendor or credential code");
});

test("M12 screens S01-S07 mount on their canonical routes only, bilingual and accessible", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/imaging/ImagingWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M12");
 assert.deepEqual(canon.map(s=>s.id),["M12-S01","M12-S02","M12-S03","M12-S04","M12-S05","M12-S06","M12-S07"]);
 assert.ok(page.includes('screen.module==="M12"')&&page.includes("<ImagingWorkbench"));
 for (const route of ["app/imaging","app/workforce/imaging","app/radiology"]) assert.throws(()=>read(root+route+"/page.tsx"),"no duplicate route "+route);
 for (const marker of ["Français",'aria-live="polite"','role="status"','role="alert"',"htmlFor=","lang={lang}","module_not_authorized","cell_not_integrated","makes no claim of certified image interpretation","empty by default"]) assert.ok(ui.includes(marker), marker);
 for (const id of ["M12-S01","M12-S02","M12-S03","M12-S04","M12-S05","M12-S06","M12-S07"]) assert.ok(ui.includes(`"${id}"`), id);
 for (const call of ['"worklists/"','"requests"','"/screening-review"','"/book"','"/acquire"','"/cancel"','"/reports"','"/viewer-launch"','"/submit"','"/verify"','"/return"','"config/screening-protocols"']) assert.ok(ui.includes(call), call);
 // no forged scope or state fields are sent; ids are generated per command; no image is rendered or stored in the browser
 const bodies=ui.slice(ui.indexOf("const submitRequest="),ui.indexOf("const requestTable="));
 assert.ok(!/tenantId|facilityId|actorId|requesterId|authorId|verifiedBy|lifecycleState|screeningState|accessionNumber\s*:/.test(bodies),"no forged scope, actor or state fields are sent");
 // one command id per intent (SY-01/SY-04), random even without crypto.randomUUID (plain http)
 assert.ok(ui.includes("commandId=commands.current[key]??=uuidV4()")&&ui.includes('import {uuidV4} from "../../lib/uuid"')&&!/crypto\.randomUUID/.test(ui)&&!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 assert.ok(!/<img|<canvas|<video|dangerouslySetInnerHTML|data:image/.test(ui),"the screens never render image data");
 // the PACS seam only reports availability and preserves metadata
 assert.ok(ui.includes("pacsUnavailable")&&ui.includes("viewer.pacs.available"));
 // the verifier is told it must be a different person; amendments only target verified versions
 assert.ok(ui.includes("sod:")&&ui.includes('r.status==="VERIFIED"'));
 // the client sends the command id as the idempotency key
 assert.ok(read(root+"lib/imaging/client.ts").includes('headers["Idempotency-Key"]=sent.command.key'));
});

test("EN and FR dictionaries of the M12 workbench have identical keys", () => {
 const ui=read(root+"components/imaging/ImagingWorkbench.tsx");
 const body=ui.slice(ui.indexOf("const dict={"),ui.indexOf("} as const;"));
 const fr=body.indexOf(" fr:{");
 const keys=s=>[...s.matchAll(/(?:^|[,{\s])([A-Za-z0-9]+):"/g)].map(m=>m[1]);
 const en=new Set(keys(body.slice(0,fr))),frk=new Set(keys(body.slice(fr)));
 assert.ok(en.size>60);
 assert.deepEqual([...en].filter(k=>!frk.has(k)),[]);
 assert.deepEqual([...frk].filter(k=>!en.has(k)),[]);
});

test("the scanner worklist stays on S03 and S04, the PACS settings open from the menu at ?view=settings on S05, with the documented routes, in both languages",async()=>{
 const p=await import("../apps/web/lib/imaging/proxy-policy.ts"),id="00000000-0000-4000-8000-000000000001";
 for(const r of ["worklists/modality-worklist","worklists/patient-identifiers"])assert.ok(p.policy("GET",r),r);
 for(const r of ["modality-worklist/sync","patient-identifiers","patient-identifiers/"+id+"/approve","patient-identifiers/"+id+"/retire"])assert.ok(p.policy("POST",r),r);
 for(const r of ["patient-identifiers/"+id+"/delete","modality-worklist","viewer-gate/redeem","viewer-gate/check"])assert.ok(!p.policy("POST",r)&&!p.policy("GET",r),r);
 const {readFileSync}=await import("node:fs");
 const part=readFileSync(new URL("../apps/web/components/imaging/ImagingCommissioning.tsx",import.meta.url),"utf8"),bench=readFileSync(new URL("../apps/web/components/imaging/ImagingWorkbench.tsx",import.meta.url),"utf8");
 assert.match(bench,/M12-S03"\|\|screen==="M12-S04"\)&&<ScannerWorklist/);assert.match(bench,/settingsView=screen==="M12-S05"&&address\?\.get\("view"\)==="settings"/);assert.match(bench,/settingsAllowed\?<ImagingSettings lang=\{lang\}\/>/);assert.match(part,/export function ImagingSettings\(\{lang\}:\{lang:Lang\}\)\{\s*return <div className=\{styles\.stack\}><PacsConnection lang=\{lang\}\/><PacsPatientNumbers lang=\{lang\}\/>/);assert.doesNotMatch(bench,/key:"settings"/,"settings are a menu entry (?view=settings), not a tab that repeats the sidebar");
 const block=part.slice(part.indexOf("const dict="),part.indexOf("} as const")),keys=s=>[...s.matchAll(/(?:^|[{,\s])([A-Za-z_]+):["{]/g)].map(x=>x[1]).sort();
 const cut=block.indexOf("\n fr:{");assert.deepEqual(keys(block.slice(block.indexOf("en:{")+4,cut)),keys(block.slice(cut+5)));
});

test("Imaging words come from the shared helpers, the worklist filters by modality, and a new request tells billing", () => {
 const part=read(root+"components/imaging/ImagingCommissioning.tsx"),bench=read(root+"components/imaging/ImagingWorkbench.tsx");
 for(const src of [part,bench])assert.doesNotMatch(src,/replaceAll\("_"," "\)/,"codes are shown through serverMessage or stateLabel, in the staff language");
 assert.match(part,/const reason=\(map:Record<string,string>,code:string,lang:Lang\)=>map\[code\]\?\?serverMessage\(code,lang\)/);
 assert.match(bench,/const reasonWords=\(code:string\|null\|undefined,lang:string\)=>code\?stateLabel\(code,lang\):"—"/);
 assert.match(bench,/<select id="im-modality" value=\{modalityFilter\}/,"modality is chosen from the modalities on the list, never typed");
 assert.match(bench,/modalityFilter:"Show modality",allModalities:"All modalities"/);assert.match(bench,/modalityFilter:"Afficher la modalité",allModalities:"Toutes les modalités"/);
 assert.match(bench,/setF\(initialForm\(\)\);announceQueueChanged\(\);/);
});

const drawnSource=name=>readFileSync(new URL("../apps/web/components/"+name,import.meta.url),"utf8").replace(/\r\n/g,"\n");
test("the reason to scan one patient unpaid never stays for the next patient",()=>{
 const src=drawnSource("imaging/ImagingWorkbench.tsx"),reset=src.slice(src.indexOf(" const resetTarget="),src.indexOf(" const choose="));
 assert.match(reset,/unpaidWhy:""/);
});
test("of two critical findings on one examination the open one decides",()=>{
 const src=drawnSource("imaging-drawn/ImagingDrawnPages.tsx"),line=src.split("\n").find(l=>l.startsWith("const withAlerts="));
 const withAlerts=new Function("critOf",line.replace("(rows:Ord[],l:Lists)","(rows,l)").replace("const withAlerts=","return ").replace(/;$/,""))(a=>a.status==="ACKNOWLEDGED"?"Acknowledged":"Not communicated");
 // The service lists the open finding first.
 const [row]=withAlerts([{id:"r1"}],{alerts:[{alertId:"new",requestId:"r1",status:"OPEN"},{alertId:"old",requestId:"r1",status:"ACKNOWLEDGED"}]});
 assert.deepEqual([row.alertId,row.crit],["new","Not communicated"]);
});
test("each critical finding of one examination has its own form",()=>{
 const src=drawnSource("imaging-drawn/ImagingDrawnPages.tsx");
 assert.match(src,/row:a\.alertId/);
 assert.match(src,/shown\.find\(o=>rowOf\(o\)===sel\)\?\?shown\.find\(o=>o\.id===sel\)/);
 assert.match(src,/onClick=\{\(\)=>choose\(rowOf\(o\)\)\}/);assert.match(src,/<Fragment key=\{rowOf\(o\)\}>\{form\}/);
});
