// Drawn stock-office forms wired to existing M21/M22 commands (stock-form-wiring.ts).
// Run: node --test apps/web/components/stock-office/stock-form-wiring.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {FORM_FIELDS,STOCK_WIRES,wireFor,wireId,wireRequest} from "./stock-form-wiring.ts";

const ID="33333333-3333-4333-8333-333333333333",CMD="44444444-4444-4444-8444-444444444444";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const generated=read("./stock-forms-generated.ts");
const route=read("../../app/api/operations/proxy/[...segments]/route.ts");

// Forms made on the page from a drawn form: the drawn form they come from must exist.
const MADE_FROM={"suppliers/listedsup":"newsup"};
test("every wired form exists in the drawing's generated forms",()=>{
 for(const k of Object.keys(STOCK_WIRES)){const [page,id]=k.split("/");
  assert.ok(generated.includes(`"${page}"`),page);assert.ok(generated.includes(`"id": "${MADE_FROM[k]??id}"`),k);}
});

test("a record form needs the record id from the service, never a typed one",()=>{
 const w=wireFor("loans-and-consignment","loanok");
 assert.equal(wireId(w,{loanId:ID}),ID);
 assert.equal(wireId(w,{loanId:"LN-1"}),null);
 assert.equal(wireId(w,undefined),null);
});

test("the command id is the dialog's, so a retry is the same command",()=>{
 const w=wireFor("quality-complaints","cmprep");
 const a=wireRequest(w,ID,{auth:"ANRP",ref:"R-1"},{},CMD),b=wireRequest(w,ID,{auth:"ANRP",ref:"R-1"},{},CMD);
 assert.deepEqual(a,b);
 assert.equal(a.path,"M22/stores/office/complaints/"+ID+"/report");
 assert.deepEqual(a.body,{reportedTo:"ANRP — R-1",commandId:CMD});
});

test("bad input is refused before sending",()=>{
 assert.equal(wireRequest(wireFor("loans-and-consignment","loanok"),ID,{},{},CMD),"confirm_required");
 assert.equal(wireRequest(wireFor("quality-complaints","cmprep"),ID,{auth:" "},{},CMD),"reported_to_required");
 assert.equal(wireRequest(wireFor("purchase-requisitions","prno"),ID,{note:""},{},CMD),"reason_required");
});

test("a transition carries the item's current version and refuses without one",()=>{
 const w=wireFor("purchase-requisitions","prok");
 assert.equal(wireRequest(w,ID,{note:""},{},CMD),"invalid_transition");
 const r=wireRequest(w,ID,{note:"ok"},{},CMD,3);
 assert.deepEqual(r,{path:"M21/items/"+ID+"/transitions",body:{action:"APPROVE",expectedVersion:3,fields:{description:"ok"},commandId:CMD}});
});

test("the web proxy lets every wired path through and nothing wider",()=>{
 assert.match(route,/loans\/"\+uuid\+"\/\(\?:approve\|return\|cancel\)/);
 assert.match(route,/complaints\/"\+uuid\+"\/\(\?:report\|close\)/);
 assert.match(route,/transfers\/"\+uuid\+"\/\(\?:receive\|return\)\)\$/);
});

test("a count is signed off by the count id from the service, with the reason code",()=>{
 const w=wireFor("stock-counts","countok");
 assert.equal(wireId(w,{countId:ID}),ID);
 assert.equal(wireRequest(w,ID,{code:""},{},CMD),"reason_required");
 const r=wireRequest(w,ID,{code:"DAMAGE",why:"broken box"},{},CMD);
 assert.equal(r.path,"M22/stores/office/counts/"+ID+"/sign");
 assert.deepEqual(r.body,{reasonCode:"DAMAGE",reason:"broken box",commandId:CMD});
});

test("register forms send the picked reference, the witness apart, and the drawn fields",()=>{
 const w=wireFor("disposal","dspdone");
 assert.equal(wireId(w,undefined),"");
 assert.equal(wireRequest(w,"",{wit:"",place:"incinerator"},{disposalId:ID},CMD),"witness_required");
 assert.equal(wireRequest(w,"",{wit:ID,place:"incinerator"},{},CMD),"select_row_first");
 const r=wireRequest(w,"",{wit:ID,place:"incinerator","$currency":"XAF"},{disposalId:ID},CMD);
 assert.equal(r.path,"M22/stores/office/forms");
 assert.deepEqual(r.body,{kind:"DESTRUCTION",page:"disposal",subjectRef:null,subjectId:ID,witnessId:ID,fields:{place:"incinerator"},commandId:CMD});
 assert.equal(wireRequest(wireFor("returns","newret"),"",{dept:"WARD_A",lot:"",why:"Damaged",q:"2"},{},CMD),"subject_required");
 assert.equal(wireRequest(wireFor("returns","newret"),"",{dept:"WARD_A",lot:"L 1",why:"Damaged",q:"2"},{},CMD),"subject_required","a typed free text is not a reference");
 const ret=wireRequest(wireFor("returns","newret"),"",{dept:"WARD_A",lot:ID+"|B1|L1",why:"Damaged",q:"2"},{},CMD).body;
 assert.equal(ret.subjectRef,"L1");assert.equal(ret.fields.itemId,ID);assert.equal(ret.fields.bin,"B1");
 assert.equal(wireRequest(wireFor("count-reconciliation","rcprep"),"",{ok:""},{sku:"S1"},CMD),"confirm_required");
 assert.equal(wireRequest(wireFor("count-reconciliation","rcprep"),"",{ok:"1"},{sku:"S1"},CMD).body.subjectRef,"S1");
});

test("adjustments use the existing maker and checker steps, so approval posts the stock movement",()=>{
 const n=wireFor("adjustments","newadj");
 assert.equal(wireRequest(n,"",{lot:"L1",why:"Lost",q:"2",note:"box fell"},{},CMD),"subject_required");
 assert.deepEqual(wireRequest(n,"",{lot:ID+"|B1|L1",why:"Found",q:"2",note:"under shelf"},{},CMD),
  {path:"M22/stores/items/"+ID+"/adjustments",body:{lot:"L1",bin:"B1",direction:"INCREASE",quantity:2,reasonCode:"FOUND",narrative:"under shelf",commandId:CMD}});
 const ok=wireFor("adjustments","adjok"),no=wireFor("adjustments","adjno");
 assert.equal(wireId(ok,{adjustmentId:ID}),ID);
 assert.deepEqual(wireRequest(ok,ID,{note:""},{},CMD),{path:"M22/stores/adjustments/"+ID+"/decision",body:{accept:true,commandId:CMD}});
 assert.equal(wireRequest(no,ID,{note:""},{},CMD),"reason_required");
});

test("a second person signs a pending register form by its service id",()=>{
 const w=wireFor("issue-notes","regular");
 assert.deepEqual(wireRequest(w,ID,{n:"paper slip filed"},{},CMD),{path:"M22/stores/office/forms/"+ID+"/sign",body:{accept:true,note:"paper slip filed",commandId:CMD}});
 assert.equal(wireRequest(w,ID,{n:""},{},CMD),"reason_required");
});

test("item edit sends the whole profile: unchanged values from the row, never cleared",()=>{
 const w=wireFor("items","edititem");
 const row={itemId:ID,titleFr:"Gants",barcode:"123",sterile:true,hazardous:false,lotTracked:true,defaultBin:"B1",safetyStock:4};
 assert.equal(w.prefill(row).sterile,"1");
 const r=wireRequest(w,ID,{fr:"",min:"7",sterile:"1",lots:"1",haz:"",asset:""},row,CMD);
 assert.equal(r.path,"M22/stores/office/items/"+ID+"/profile");
 assert.equal(r.body.barcode,"123");assert.equal(r.body.titleFr,"Gants");assert.equal(r.body.minimumLevel,7);assert.equal(r.body.safetyStock,4);
 assert.equal(r.body.defaultBin,"B1");assert.equal(r.body.sterile,true);
});

test("par level uses the selected row, never a typed unit or item",()=>{
 const w=wireFor("ward-par-levels","wpar");
 assert.equal(wireRequest(w,"",{q:"10"},{},CMD),"select_row_first");
 assert.deepEqual(wireRequest(w,"",{q:"10"},{unitCode:"WARD-A",itemId:ID},CMD).body,{unitCode:"WARD-A",itemId:ID,parQuantity:10,topupDay:null,commandId:CMD});
});

test("count sign-off sends the reason as a code plus the words",()=>{
 const r=wireRequest(wireFor("stock-counts","countok"),ID,{code:"Counting error",why:"recount done"},{},CMD);
 assert.deepEqual(r.body,{reasonCode:"COUNTING_ERROR",reason:"recount done",commandId:CMD});
});

// ---- M21 drawn procurement forms (V980, M21/procurement/forms)
const SUP="55555555-5555-4555-8555-555555555555";
test("M21: every procurement form of the list is wired to the forms API or an existing M21 command",()=>{
 for(const k of ["suppliers/newsup","suppliers/supedit","suppliers/supdoc","suppliers/supapp","suppliers/supok","suppliers/supno","suppliers/rcenter",
  "supplier-categories/scedit","contracts/ctext","contracts/ctend","invoice-matching/match","quotations/addq","quotations/choose",
  "purchase-orders/pocancel","purchase-orders/pook","purchase-orders/pono","purchase-requisitions/newpr"])assert.ok(STOCK_WIRES[k],k);
 const src=read("./stock-form-wiring.ts");
 for(const p of ["suppliers","suppliers/\"+id+\"/edit","/approve","/change-decision","/statement-totals","/extend","/end","/match","/decision","/cancel","requisitions","/quotations","/choice"])
  assert.ok(src.includes(p),p);
});
test("M21: register supplier needs the legal name and sends the picked category id, never a typed one",()=>{
 const w=wireFor("suppliers","newsup");
 assert.equal(wireId(w,undefined),"");
 assert.equal(wireRequest(w,"",{n:" "},{},CMD),"fields_required");
 const r=wireRequest(w,"",{n:"Pharma SA",scat:"Drugs",tel:"699",docs:"2027-01-01"},{},CMD);
 assert.equal(r.path,"M21/procurement/forms/suppliers");
 assert.equal(r.body.categoryId,null);assert.equal(r.body.registrationValidUntil,"2027-01-01");assert.equal(r.body.commandId,CMD);
 assert.equal(wireRequest(w,"",{n:"Pharma SA",scat:SUP},{},CMD).body.categoryId,SUP);
});
test("M21: a supplier already in the list is registered on its own record, without a name and without a second supplier",()=>{
 const w=wireFor("suppliers","listedsup"),row={supplierId:SUP,title:"Pharma SA",phone:"699",email:null};
 assert.equal(wireId(w,row),SUP);assert.equal(wireId(w,{}),null);
 assert.deepEqual(w.prefill(row),{tel:"699",email:""});
 const r=wireRequest(w,SUP,{tel:"699",docs:"2027-01-01"},row,CMD);
 assert.equal(r.path,"M21/procurement/forms/suppliers/"+SUP+"/registration");
 assert.equal("name" in r.body,false);assert.equal(r.body.phone,"699");assert.equal(r.body.registrationValidUntil,"2027-01-01");assert.equal(r.body.commandId,CMD);
 const page=read("./StockDrawnForms.tsx");
 assert.ok(page.includes('id="listedsup"')&&page.includes("supplierNeedsRegistration(row)"),"offered on the supplier");
 assert.ok(read("../../app/api/operations/proxy/[...segments]/route.ts").includes("edit|registration|approve"),"the web lets it through");
});
test("a lost reply is never told as \"Nothing was saved\", and the second press repeats the same command",()=>{
 const page=read("./StockDrawnForms.tsx"),submit=page.slice(page.indexOf("let sent=false"),page.indexOf("return <Dw7 className={narrow.sheet}><FormDialog lang={lang} title={title??"));
 // Only what was really sent may be saved; the reading of the version before it saves nothing.
 assert.ok(submit.indexOf("sent=true")>submit.indexOf("version=typeof item.version"));
 assert.match(submit,/sent=true;const answer=await call/);
 assert.match(submit,/if\(sent&&NO_ANSWER\.has\(code\)\)\{unanswered\.current=version;return wireSay\("answer_unread",fr\);\}/);
 // A step repeated with a newer version is another command for the service: the version of the first press is kept.
 assert.match(submit,/if\(wire\.transition&&version===undefined\)/);
 const proxy=read("../../app/api/operations/proxy/[...segments]/route.ts");
 for(const code of ["operations_unavailable","operations_upstream_unavailable","operations_protocol_error","response_too_large"]){
  assert.ok(new RegExp("NO_ANSWER[^\\n]*\""+code+"\"").test(page),code);assert.ok(proxy.includes('send("'+code+'",503)'),code);}
 assert.match(page,/answer_unread:\["We could not read the answer\. Press again, it is saved once\.","[^"]*Appuyez à nouveau/);
});
test("M21: approvals, confirmations and refusals; a refusal needs its reason",()=>{
 assert.equal(wireRequest(wireFor("suppliers","supapp"),ID,{ok:""},{},CMD),"confirm_required");
 assert.deepEqual(wireRequest(wireFor("suppliers","supapp"),ID,{ok:"true"},{},CMD).body,{checked:true,commandId:CMD});
 assert.equal(wireRequest(wireFor("suppliers","supno"),ID,{note:""},{},CMD),"reason_required");
 assert.deepEqual(wireRequest(wireFor("suppliers","supok"),ID,{note:""},{},CMD).body,{accept:true,note:null,commandId:CMD});
 assert.equal(wireRequest(wireFor("purchase-orders","pono"),ID,{note:""},{},CMD),"reason_required");
 assert.equal(wireRequest(wireFor("purchase-orders","pocancel"),ID,{note:""},{},CMD),"reason_required");
 assert.equal(wireRequest(wireFor("purchase-orders","pook"),ID,{},{},CMD).path,"M21/procurement/forms/orders/"+ID+"/decision");
 assert.equal(wireRequest(wireFor("contracts","ctend"),ID,{why:""},{},CMD),"reason_required");
 assert.equal(wireRequest(wireFor("contracts","ctext"),ID,{to:"",why:"x"},{},CMD),"fields_required");
});
// Synthetic values only: the currency code and amounts are test inputs, the real ones come from the hospital profile.
const CUR=["X","Y","Z"].join(""),DAYS=String(4+1),PRICE=String(25*2);
test("the total of a supplier statement names its line, or it is not sent",()=>{
 const w=wireFor("supplier-statements","rcenter"),line=ID+":"+CUR;
 assert.equal(wireRequest(w,"",{v:"1200"},{},CMD),"subject_required");
 assert.equal(wireRequest(w,"",{v:"1200"},{lineKey:line,supplierId:ID},CMD).body.subjectRef,line);
});
test("M21: money forms carry the hospital currency and whole amounts, and refuse without them",()=>{
 const rc=wireFor("suppliers","rcenter");
 assert.equal(wireRequest(rc,ID,{v:"12.5","$currency":CUR},{},CMD),"fields_required");
 assert.equal(wireRequest(rc,ID,{v:"1200","$currency":""},{},CMD),"currency_missing");
 assert.deepEqual(wireRequest(rc,ID,{v:"1200","$currency":CUR},{},CMD).body,{totalMinor:1200,currency:CUR,commandId:CMD});
 const q=wireFor("quotations","addq");
 assert.equal(wireRequest(q,ID,{sup:SUP,total:"100",days:DAYS,"$currency":CUR},{},CMD),"confirm_required");
 assert.deepEqual(wireRequest(q,ID,{sup:SUP,total:"100",days:DAYS,coi:"true","$currency":CUR},{},CMD).body,
  {supplierId:SUP,totalMinor:100,currency:CUR,deliveryDays:Number(DAYS),noInterest:true,commandId:CMD});
 const pr=wireFor("purchase-requisitions","newpr");
 assert.equal(wireRequest(pr,"",{item:ID,packs:"2",price:PRICE,why:"low","$currency":CUR,packs2:"3"},{},CMD),"fields_required");
 const ask=more=>wireRequest(pr,"",{item:ID,packs:"2",price:PRICE,why:"low","$currency":CUR,...more},{},CMD);
 for(const x of ["5.000","5,000"])assert.equal(ask({price:x}),"unread:price",x);
 assert.equal(ask({item2:SUP,packs2:"1",price2:"5.000"}),"unread:price2");assert.equal(ask({price:""}),"fields_required");
 assert.equal(ask({price:"5 000"}).body.pricePerPackMinor,5000);
 assert.deepEqual(wireRequest(pr,"",{item:ID,packs:"2",price:PRICE,why:"low","$currency":CUR},{},CMD).body,
  {stockItemId:ID,packs:2,pricePerPackMinor:Number(PRICE),stockItemId2:null,packs2:null,pricePerPack2Minor:null,reason:"low",currency:CUR,commandId:CMD});
});
test("M21: choosing a quotation needs the quotation's supplier from the service row, else it stays Not connected",()=>{
 const w=wireFor("quotations","choose");
 assert.equal(wireId(w,{itemId:ID}),null);
 assert.equal(wireId(w,{itemId:ID,supplierId:SUP}),ID);
 assert.equal(wireRequest(w,ID,{why:"lowest",terms:"On delivery",tax:"19.25"},{supplierId:SUP},CMD),"fields_required");
 assert.deepEqual(wireRequest(w,ID,{why:"lowest",terms:"On delivery",tax:"19"},{supplierId:SUP},CMD).body,
  {supplierId:SUP,reason:"lowest",paymentTerms:"On delivery",taxPercent:19,commandId:CMD});
});
test("M21: supplier document maps the drawn choice to the register kind with a stable reference (a retry is the same document)",()=>{
 const w=wireFor("suppliers","supdoc");
 assert.equal(wireRequest(w,SUP,{d:"Other",x:"2027-01-01"},{supplierId:SUP},CMD),"fields_required");
 const r=wireRequest(w,SUP,{d:"Tax clearance",x:"2027-01-01"},{supplierId:SUP},CMD);
 assert.equal(r.path,"M21/procurement/office/supplier-documents");
 assert.deepEqual(r.body,{supplierRef:SUP,kind:"TAX_CERTIFICATE",title:"Tax clearance",documentRef:"TAX_CERTIFICATE-2027-01-01",validUntil:"2027-01-01",commandId:CMD});
});
test("M21: the web proxy lets the procurement form paths through and nothing wider",()=>{
 const m=route.match(/const m21FormsPost=new RegExp\(([\s\S]*?)\);\n/);assert.ok(m,"m21FormsPost rule");
 const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
 const re=new RegExp(Function("uuid","return "+m[1])(uuid));
 for(const k of Object.keys(STOCK_WIRES).filter(k=>wireFor(...k.split("/")).path(ID).startsWith("M21/procurement/forms/")))
  assert.ok(re.test(wireFor(...k.split("/")).path(ID)),k);
 assert.ok(!re.test("M21/procurement/forms/orders/"+ID+"/delete"));
 assert.ok(!re.test("M21/procurement/forms/suppliers/x/edit"));
});
test("M21: supplier category coverage is stored by the picked category's name",()=>{
 const w=wireFor("supplier-categories","scedit");
 assert.equal(wireRequest(w,ID,{covers:ID},{},CMD),"fields_required");
 assert.deepEqual(wireRequest(w,ID,{covers:ID,"$label:covers":"Dressings"},{},CMD).body,{name:null,covers:"Dressings",commandId:CMD});
});
test("M21: the purchase-requisitions page has one New requisition button, the drawn form",()=>{
 const forms=read("./StockDrawnForms.tsx");
 assert.ok(!/"purchase-requisitions":\[\["New requisition"/.test(forms));
 assert.ok(forms.includes("QuoteRows"));
});

test("a count sends the quantity on the shelf to the real count step, not a remark to a register",()=>{
 const w=wireFor("stock-counts","docount"),r=wireRequest(w,"",{lot:ID+"|B1|L1",q:"0"},{},CMD);
 assert.equal(r.path,"integrations/M22/stock-counts/"+ID);assert.deepEqual(r.body,{lot:"L1",bin:"B1",countedOnHand:0,commandId:CMD});
 assert.equal(wireRequest(w,"",{lot:ID+"|B1|L1",q:""},{},CMD),"fields_required");assert.equal(wireRequest(w,"",{lot:"",q:"3"},{},CMD),"subject_required");
 assert.deepEqual(FORM_FIELDS["stock-counts/docount"].replace.map(f=>f.k),["lot","q"]);
});
test("a failed inspection holds the batch; a return names its department",()=>{
 const body=wireRequest(wireFor("receiving-queue","grnno"),"",{lot:ID+"|B1|L1",why:"Broken seal"},{},CMD).body;
 assert.equal(body.kind,"QUARANTINE");assert.equal(body.subjectRef,"L1");assert.equal(body.fields.why,"Broken seal");
 assert.equal(wireRequest(wireFor("receiving-queue","grnno"),"",{lot:"",why:"Broken seal"},{},CMD),"subject_required");
 assert.equal(wireRequest(wireFor("returns","newret"),"",{lot:ID+"|B1|L1",why:"Damaged",q:"2"},{},CMD),"fields_required");
});
test("a batch going back to its supplier is held; a refused adjustment keeps its reason",()=>{
 const w=wireFor("supplier-returns","newsret"),b=wireRequest(w,"",{lot:ID+"|B1|L1",sup:ID,q:"4",why:"Broken"},{},CMD).body;
 assert.equal(b.kind,"SUPPLIER_RETURN");assert.equal(b.subjectRef,"L1");assert.deepEqual(b.fields,{lot:ID+"|B1|L1",sup:ID,q:"4",why:"Broken",itemId:ID,bin:"B1"});
 assert.equal(w.after({batchHeld:true,purchaseReturnRecorded:true}),null);assert.match(w.after({batchHeld:true,purchaseReturnRecorded:false})[0],/still has to be recorded on the order/);
 assert.match(w.after({batchHeld:false,purchaseReturnRecorded:true})[0],/not held/);
 const twice=w.after({batchHeld:true,purchaseReturnRecorded:true,removalRequested:false});assert.match(twice[0],/already open/);assert.match(twice[1],/déjà en cours/);
 assert.equal(w.after({batchHeld:true,purchaseReturnRecorded:true,removalRequested:true}),null);
 for(const k of ["supplier-returns/newsret","batches-and-expiry/newsret","returns/newret"])assert.equal(FORM_FIELDS[k].note.length,2);
 assert.deepEqual(wireRequest(wireFor("adjustments","adjno"),ID,{note:"Counted twice"},{},CMD).body,{accept:false,note:"Counted twice",commandId:CMD});
});
test("a department's return is received with its own reference, then its condition is recorded",()=>{
 const page=read("./StockDrawnPages.tsx"),form=page.slice(page.indexOf("function ReceiveReturn"),page.indexOf("function ReturnActions"));
 assert.match(form,/movement: "RETURN"/);assert.match(form,/referenceCode: ref/);assert.match(form,/\/custody/);assert.match(form,/return_provenance_required/);
 assert.match(page,/sel\.waiting === true && <ReceiveReturn/);
});
test("Issue notes opens the issue that moves the stock, and lists the urgent issues to regularise",()=>{
 const page=read("./StockDrawnPages.tsx");
 assert.match(page,/<UrgentIssue lang=\{lang\} onDone=/);assert.match(page,/omit=\{page === "issue-notes" \? \["urgissue"\]/);
 assert.match(page,/forms\?kind=URGENT_ISSUE&state=PENDING/);assert.match(page,/formId: r\.formId/);
});

test("a return sends the chosen reason, a paper the hospital's kind, and a match says when it does not open the payment",()=>{
 const back=wireRequest(wireFor("supplier-returns","newsret"),"",{lot:ID+"|B1|L1",sup:ID,q:"4",why:"Broken",reasonCode:"DAMAGED"},{},CMD).body;
 assert.equal(back.fields.reasonCode,"DAMAGED");assert.equal(FORM_FIELDS["supplier-returns/newsret"].last[0].source,"return-reasons");
 const paper=wireRequest(wireFor("suppliers","supdoc"),SUP,{d:"HYGIENE","$label:d":"Hygiene paper",x:"2027-01-01"},{supplierId:SUP},CMD).body;
 assert.equal(paper.kind,"HYGIENE");assert.equal(paper.title,"Hygiene paper");
 const m=wireFor("invoice-matching","match");
 assert.equal(m.after({}),null);assert.equal(m.after({paymentMayFollow:true}),null);assert.match(m.after({paymentMayFollow:false})[0],/another person/);
});
