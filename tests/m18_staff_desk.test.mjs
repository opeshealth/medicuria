/**
 * The staff desk for patient messages, booking requests, corrections and portal accounts: only staff actions, risky steps confirmed, one
 * key per command.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

test("W9-01: staff proxy reaches patient messages and booking requests, and only their staff actions",async()=>{
 const p=await import("../apps/web/lib/patient-portal/proxy-policy.ts");
 assert.ok(p.isAllowed("GET","threads"));
 assert.ok(p.isAllowed("GET","threads/"+id));
 assert.ok(p.isAllowed("GET","appointments"));
 assert.ok(p.isAllowed("POST","threads/"+id+"/reply"));
 assert.ok(p.isAllowed("POST","appointments/"+id+"/decide"));
 // Patients open threads and booking requests; staff never create them through this proxy.
 assert.ok(!p.isAllowed("POST","threads"));
 assert.ok(!p.isAllowed("POST","appointments"));
 assert.ok(!p.isAllowed("POST","threads/"+id+"/messages"));
 assert.ok(!p.isAllowed("POST","appointments/"+id+"/cancel"));
 assert.ok(!p.isAllowed("GET","appointments/"+id));
 assert.ok(!p.isAllowed("GET","threads/not-an-id"));
 assert.ok(!p.isAllowed("GET","access/evaluate"));
 // Existing administration stays as it was.
 for(const r of ["config","accounts","proxy-grants","releases","corrections"]){assert.ok(p.isAllowed("GET",r));assert.ok(p.isAllowed("POST",r));}
 assert.ok(p.isAllowed("POST","releases/"+id+"/approve"));
 assert.ok(p.isAllowed("POST","corrections/"+id+"/resolve"));
 assert.equal(p.safeQuery("threads",new URLSearchParams("limit=100")).get("limit"),"100");
 assert.equal(p.safeQuery("threads/"+id,new URLSearchParams("limit=1")),null);
 assert.equal(p.safeQuery("appointments",new URLSearchParams("status=X")),null);
});

test("W9-01/W9-02: the care-team desk reads and answers every staff list, confirms risky steps, and keeps one key per intent",()=>{
 const ui=read(root+"components/patient-portal/PortalStaffDesk.tsx");
 for(const x of ['"threads"','"threads/"+id','"/reply"','"appointments"','"/decide"','"releases"','"/approve"','"/withdraw"','"corrections"','"/resolve"',
   "ConfirmDialog","useIntentKey","intent.key(","en:{","fr:{","forbidden","unavailable","StateMessage","appointments/page"])assert.ok(ui.includes(x),x);
 // Confirming a request uses an appointment booked in Scheduling for this patient; no typed reference or id.
 assert.ok(ui.includes("i.patient_ref===row.subject_ref"));
 assert.ok(!/<input[^>]*appointmentRef/.test(ui));
 for(const bad of ["mockData","Math.random","localStorage","M18-S"])assert.ok(!ui.includes(bad),bad);
 const wb=read(root+"components/patient-portal/ProxyAccessWorkbench.tsx");
 assert.ok(wb.includes("PortalStaffDesk")&&wb.includes('"MESSAGES"')&&wb.includes('"CORRECTIONS"'));
});

test("W9-03/W9-05/W9-06: patient corrections start from a record item, no typed person reference, no premature receipt",()=>{
 const ui=read(root+"components/patient-portal/PatientPortal.tsx");
 assert.ok(ui.includes("statementText:g.statement.trim()"));
 assert.ok(!ui.includes("statementRef"));
 assert.ok(ui.includes("c.setCorrectionTarget(i.resourceRef)"));
 assert.ok(!ui.includes("t.actingLabel"),"the free-text person reference field is gone");
 assert.ok(ui.includes("proxyList.some(p=>p.patientId"));
 assert.ok(!ui.includes("printReceipt"),"no receipt is printed when a payment has only started");
 assert.equal((ui.match(/window\.print\(\)/g)||[]).length,0,"printing goes through the one print preview with the hospital letterhead, never the whole page");assert.ok(ui.includes('printRegister({...x,record:"none"}'),"a patient has no staff account: the print is not recorded as a staff print");
});

test("W9-03: the portal service stores the patient's own words and checks the item was released",()=>{
 const java=read("services/portal-core/src/main/java/org/medicuria/portal/PatientStore.java");
 assert.ok(java.includes("record Correction(UUID subject,String targetRef,String statementText)"));
 assert.ok(java.includes("store.decide(a,s.accountId(),sub,SCOPE_CORRECTIONS,c.targetRef())"));
 const sql=read("services/portal-core/db/migration/V117__m18_correction_statement_text.sql");
 assert.ok(sql.includes("statement_text")&&sql.includes("correction_statement_present")&&sql.includes("NEW.statement_text"));
 const api=read("services/portal-core/src/main/java/org/medicuria/portal/PatientApi.java");
 assert.ok(api.includes('@GetMapping("/threads/{id}")'));
 assert.ok(java.includes('staff.require("m18:read");staff.require("m18:message_reply");'));
});

test("PA-06: portal accounts can be invited, checked, opened, suspended, reinstated and closed from M18-S07",async()=>{
 const p=await import("../apps/web/lib/patient-portal/proxy-policy.ts");
 for(const a of ["verify","activate","suspend","reinstate","close"])assert.ok(p.isAllowed("POST","accounts/"+id+"/"+a),a);
 assert.ok(!p.isAllowed("POST","accounts/"+id+"/delete"));
 const ui=read(root+"components/patient-portal/PortalStaffDesk.tsx");
 for(const x of ['"accounts"','"accounts/"+selected.id+"/"+action','"suspend"','"reinstate"','"close"','"ACCOUNTS"','AccountsDesk',
   "suspendMessage","reinstateMessage","closeMessage","stepIntent.key(","inviteIntent.key(","PatientPicker"])assert.ok(ui.includes(x),x);
 // Suspend and close need a reason and confirmation; reinstate is confirmed; each step is offered only in the state that allows it.
 assert.ok(ui.includes('if(what!=="REINSTATE"&&!CODE.test(toCode(reason)))'));
 assert.ok(ui.includes('{st==="ACTIVE"&&<Button variant="danger" icon={Pause}')&&ui.includes('{st==="SUSPENDED"&&<div className="form-actions"><Button variant="primary" icon={Play}'));
 // The three-person opening and the different-person reinstatement are stated; the server enforces them (independent_checker_required).
 assert.ok(ui.includes("A suspended account can be reinstated only by someone other than the person who suspended it."));
 const java=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java");
 assert.ok(java.includes('boolean alone=actor.id().equals(a.get("suspended_by"));'));
 const wb=read(root+"components/patient-portal/ProxyAccessWorkbench.tsx");
 assert.ok(wb.includes('{key:"ACCOUNTS" as const,label:t.accounts}')&&wb.includes('{key:"SETTINGS" as const,label:t.settings}'));
});

test("R-W9-02: the portal administrator sets the portal code lists on M18-S07, without the M29 register",()=>{
 const ui=read(root+"components/patient-portal/PortalStaffDesk.tsx");
 assert.ok(ui.includes('const KINDS=["RELATIONSHIP","SCOPE","SERVICE","TEAM"] as const;'));
 assert.ok(ui.includes('command(s,"config",body,intent.key(JSON.stringify(body)))'));
 assert.ok(ui.includes("turnOff")&&ui.includes("needEntry"));
});

test("I18N-02/I18N-10/SY-12: portal refusals use the bilingual sentences, money shows the hospital currency name or the ISO code, one key per intent",async()=>{
 for(const f of ["components/patient-portal/PatientPortal.tsx","components/patient-portal/ProxyAccessWorkbench.tsx","components/patient-portal/PortalStaffDesk.tsx"]){
  const ui=read(root+f);
  assert.ok(!/code\.replaceAll\("_"," "\)/.test(ui),f+": no server code turned into English words");
  assert.ok(ui.includes("serverMessage("),f);
 }
 const portal=read(root+"components/patient-portal/PatientPortal.tsx");
 assert.ok(portal.includes("key:intent.current.key")&&portal.includes("intent.current=null;setMessage(t.ok)"));
 assert.ok(read(root+"components/patient-portal/ProxyAccessWorkbench.tsx").includes('key:intent.key(route+"|"+JSON.stringify(body))'));
 const w=await import("../apps/web/lib/patient-portal/words.ts");
 assert.equal(w.portalMoney("1000","XAF","fr").replace(/\s/g," "),"1 000 XAF");
 assert.equal(w.portalMoney("1000","XAF","fr",[{code:"XAF",en:"CFA francs",fr:"francs CFA"}]).replace(/\s/g," "),"1 000 francs CFA");
 assert.equal(w.portalMoney("5","XAF","en",[{code:"XAF",en:"",fr:"x"}]),"5 XAF");
 assert.ok(!/FCFA/.test(readFileSync(new URL("../apps/web/lib/patient-portal/words.ts",import.meta.url),"utf8")),"no currency name fixed in code");
 assert.equal(w.portalMoney("1250000.50","XAF","en"),"1\u202f250\u202f000.50 XAF");
 assert.equal(w.portalMoney("abc","EUR","en"),"abc EUR");
 assert.equal(w.portalMoney(undefined,"XAF","en"),"");
});

test("I18N-10: portal bills read the hospital currency names through a patient-scoped, read-only route; codes otherwise",async()=>{
 const pol=await import("../apps/web/lib/patient-portal/patient-policy.ts");
 assert.ok(pol.isAllowed("GET","bills/currency-names"));
 assert.ok(!pol.isAllowed("POST","bills/currency-names"),"read-only");
 const ui=read(root+"components/patient-portal/PatientPortal.tsx");
 assert.ok(ui.includes('pcall<CurrencyNames>("GET","bills/currency-names"')&&ui.includes("portalMoney(amount,currency,lang,names)"));
 assert.ok(!/useLoad<CurrencyNames>/.test(ui),"a failed names read never signs the patient out");
 const w=await import("../apps/web/lib/patient-portal/words.ts");
 assert.equal(w.portalMoney("7","XAF","en",[{code:"XAF",en:42}]),"7 XAF","a malformed label falls back to the code");
 assert.equal(w.portalMoney("7","XAF","en",[{code:"XAF",en:"x".repeat(81)}]),"7 XAF");
 const java=p=>readFileSync(new URL("../services/portal-core/src/main/java/org/medicuria/portal/"+p,import.meta.url),"utf8");
 assert.ok(java("PatientApi.java").includes('@GetMapping("/me/bills/currency-names")'));
 const store=java("PatientStore.java");
 assert.match(store,/currencyDisplayNames\(PatientSession s,UUID requested\)\{[\s\S]{0,200}authorize\(s,a,requested,SCOPE_BILLING,null,false\)/);
 assert.ok(store.includes('code.matches("[A-Z]{3}")')&&store.includes("v.strip().length()<=80"));
 assert.ok(java("PatientPorts.java").includes("CurrencyNamesSource noCurrencyNames(){return (c,f)->List.of();}"),"default: no names, codes shown");
});
