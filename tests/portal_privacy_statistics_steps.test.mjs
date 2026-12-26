// Pages of the privacy officer, the auditor, the statistician and the portal desk: no step that can only be refused, no list cut in silence.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const bindings=n=>read("lib/identity-and-access/admin-it/bindings/"+n+".ts");
const block=(text,from,to)=>{const i=text.indexOf(from);assert.ok(i>=0,from);const j=text.indexOf(to,i+from.length);return text.slice(i,j<0?undefined:j);};

test("a register whose real form is on the page opens that form instead of a drawn form nobody receives",()=>{
 const privacy=bindings("privacy"),audit=bindings("audit");
 for(const n of ["CONSENTS","DISCLOSURES","PRIVACY","ERASURE"])assert.match(block(privacy,"export const "+n+":Binding","\n};"),/forms:true/,n);
 for(const n of ["EXPORTS","RETENTION"])assert.match(block(audit,"export const "+n+":Binding","\n};"),/forms:true/,n);
 assert.match(read("components/identity-and-access/admin-it/Register.tsx"),/useOpenOlderForms/);
 assert.match(bindings("with-steps"),/forms/);
});
test("privacy and audit registers read every page of 100",()=>{
 assert.doesNotMatch(bindings("privacy"),/limit:\s*(50|100)\b/);
 assert.match(bindings("audit"),/auditPages\("exports"\)/);assert.match(bindings("audit"),/auditPages\("retention\/reviews"\)/);
 assert.match(bindings("shared"),/read\(100,n\*100\)/);
});
test("the audit search says it shows the latest 100 and leads to the whole log",()=>{
 assert.match(read("components/identity-and-access/admin-it/Register.tsx"),/page==="audit"[\s\S]{0,500}\/workforce\/activity-log/);
});
test("the statistician starts a report where its figures are read, and is offered no step of the director",()=>{
 const c=read("components/support-clinics/connections-18.ts");
 const reports=block(c,"const submissions:Conn=","const archive:Conn=");
 assert.match(reports,/createHref:screenPath\("M28-S24"\)/);assert.match(reports,/jobs:\{\}/);assert.doesNotMatch(reports,/JSON\.parse/);
 assert.match(block(c,"const areas:Conn=","const STAT_AREAS"),/jobs:\{a1:\["director"\]\}/);
 assert.match(read("components/support-clinics/register/Workspace.tsx"),/conn\.jobs\[a\.id\]\?\?a\.by\)\.includes\(role(\?\?"")?\)/);
});
test("an approved export can be fetched, a form version put in force, and a report run for chosen dates",()=>{
 const c=read("components/support-clinics/connections-18.ts");
 assert.match(block(c,"const history_:Conn=","type SRep="),/\/download"/);
 assert.match(block(c,"const reportforms:Conn=","/** A numerator"),/\/activation"/);
 assert.match(block(c,"const catalogue:Conn=","const history_:Conn="),/periodStart:v\.from,periodEnd:v\.to/);
});
test("the portal desk asks for this patient's bookings and says when a list is cut",()=>{
 const d=read("components/patient-portal/PortalStaffDesk.tsx");
 assert.match(d,/limit:100,patient:row\.subject_ref/);
 assert.equal(d.match(/list\.rows\.length>=100&&/g)?.length,4);
});
test("the statistician reads money as money, counts as counts, and is shown no code",()=>{
 const c=read("components/support-clinics/connections-18.ts"),figures=block(c,"function statConn(","type Rep=");
 // Sums come split by currency only: leaving every split out hid all the money.
 assert.match(figures,/split\.length===1&&currency/);
 assert.match(figures,/if\(currency&&ind\.get\(x\.indicator\)\?\.unit!=="AMOUNT"\)continue;/);
 assert.match(figures,/displayValue\(read,"fr"\)/);
 // A plain count has no denominator; its number must not become a dash.
 assert.match(figures,/x\.numerator\?\?\(x\.denominator==null\?val:""\)/);
 assert.match(figures,/ref:areaBi\(a\)/);
 for(const [from,to] of [["const catalogue:Conn=","const history_:Conn="],["const history_:Conn=","type SRep="],["const indicators:Conn=","type Sched="],["const schedules:Conn=","const EVERY"]])
  assert.doesNotMatch(block(c,from,to),/ref:x\.(?:reportKey|metricKey|indicatorKey)|f1:x\.requiredPermission/,from);
});
test("the statistician chooses figures, indicators and readers by name and never types a key",()=>{
 const c=read("components/support-clinics/connections-18.ts");
 assert.match(block(c,"const areas:Conn=","const STAT_AREAS"),/figureField\("indicator"/);
 const check=block(c,"const quality:Conn=","const reportforms:Conn=");
 assert.match(check,/figureField\("figure"/);assert.match(check,/indicatorKey:figure/);
 assert.match(block(c,"const catalogue:Conn=","const history_:Conn="),/"ticks"/);
});
test("what is in use is not counted as work that waits, and New report opens the form at once",()=>{
 const c=read("components/support-clinics/connections-18.ts");
 for(const n of ["catalogue","indicators","schedules"])assert.match(block(c,"const "+n+":Conn=","list:async"),/settled:\["ACTIVE","OFF"\]/,n);
 assert.match(c,/createHref:screenPath\("M28-S24"\)\+"\?do=new"/);
 assert.match(read("components/statistics/StatReports.tsx"),/get\("do"\)!==NEW/);
});
test("reports carry their names and dates as staff write them, and the service still gets plain dates",()=>{
 const c=read("components/support-clinics/connections-18.ts");
 assert.doesNotMatch(c,/ref:x\.reportType|f0:codeWords\(x\.reportType\)/);
 // What is sent keeps the year first; only what is read on the screen is turned round.
 assert.match(c,/periodStart:day\(x\.periodStart\),periodEnd:day\(x\.periodEnd\),/);
 assert.doesNotMatch(c,/body:\{[^}]*dayShown\(/);
});
test("an indicator is proposed by choosing: source, domain, unit and currency follow from the choice",async()=>{
 const {default:ts}=await import("typescript");
 const c=read("components/support-clinics/connections-18.ts");
 // The function itself is run, without the screens around it.
 const js=ts.transpileModule('const trim=v=>(v??"").trim();\n'+block(c,"export function indicatorFrom","/** A definition's numerator"),{compilerOptions:{target:99,module:99}}).outputText;
 const {indicatorFrom}=await import("data:text/javascript,"+encodeURIComponent(js));
 const src=new Map([["m19.billing",{key:"m19.billing",name:"Billing",domain:"FINANCIAL",fields:["event_type","amount","currency"]}],["m02.schedule",{key:"m02.schedule",name:"Visits",domain:"OPERATIONS",fields:["event_type","wait_minutes"]}]]);
 assert.deepEqual(indicatorFrom({f1:"m02.schedule|COUNT",f2:"NUMBER",f3:"MONTHLY"},src),{domain:"OPERATIONS",unit:"COUNT",definition:{schemaVersion:1,source:"m02.schedule",numerator:{agg:"COUNT"},frequency:"MONTHLY"}});
 // The service refuses money without its currency.
 const money=indicatorFrom({f1:"m19.billing|SUM|amount",f2:"NUMBER"},src);assert.equal(money.unit,"AMOUNT");assert.equal(money.definition.currencyField,"currency");
 assert.equal(indicatorFrom({f1:"m02.schedule|SUM|wait_minutes",f2:"NUMBER"},src).unit,"MINUTES");
 const share=indicatorFrom({f1:"m02.schedule|COUNT",only:"m02.schedule|event_type",value:"MISSED",f2:"ALL"},src);
 assert.equal(share.unit,"PERCENT");assert.deepEqual(share.definition.denominator,{agg:"COUNT"});assert.deepEqual(share.definition.numerator.where,[{field:"event_type",op:"eq",value:"MISSED"}]);
 // A percentage without a condition, a condition without its value or of another source, and an unknown source are refused.
 for(const v of [{f1:"m02.schedule|COUNT",f2:"ALL"},{f1:"m02.schedule|COUNT",only:"m02.schedule|event_type"},{f1:"m02.schedule|COUNT",only:"m19.billing|event_type",value:"X"},{f1:"x|COUNT"}])assert.equal(indicatorFrom(v,src),null);
});
test("a new version of a report form is read from its file, never typed",()=>{
 const f=block(read("components/support-clinics/connections-18.ts"),"const reportforms:Conn=","/** A source of figures");
 assert.match(f,/createHref:screenPath\("M28-S27"\)/);assert.doesNotMatch(f,/JSON\.parse/);
});
