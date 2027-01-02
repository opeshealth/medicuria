// 23 December 2026 (owner): every billing list prints on the letterhead. The rows are made here from answers shaped as the services give them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as L from "../apps/web/lib/print-lists/billing.ts";
import {isAllowed,safeQuery} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
import {policy,scopedQuery} from "../apps/web/lib/insurance/proxy-policy.ts";
const currencies=[{code:"XAF",minor_digits:0,status:"ACTIVE"},{code:"EUR",minor_digits:2,status:"ACTIVE"}];
const settings={settings:[{key:"currency_display_names",value:[{code:"XAF",en:"FCFA",fr:"FCFA"}]}]};
const day=v=>v?new Date(Date.parse(v)+3600000).toISOString().slice(0,10):"";
const when={day,date:v=>v?day(v).split("-").reverse().join("/"):null,time:v=>v?new Date(Date.parse(v)+3600000).toISOString().slice(11,16):null};
const ctx=lang=>({lang,when,money:L.moneyOf(currencies,settings,lang)}),en=ctx("en"),fr=ctx("fr");
const text=c=>c&&typeof c==="object"?c.text:c,plain=x=>typeof x==="string"?x.replace(/[\u00a0\u202f\u2009]/g," "):x;
const rows=s=>s.sections.map(x=>[plain(x.title),x.rows.map(r=>r.map(c=>plain(text(c))))]);
const fact=(s,k)=>plain(s.facts.find(f=>f[0]===k)?.[1]);
/** Every row has one value for each column, and neither a UUID nor a raw code is printed. */
const sound=s=>{for(const x of s.sections)for(const r of x.rows){assert.equal(r.length,s.cols.length);for(const c of r){assert.doesNotMatch(String(text(c)),/[0-9a-f]{8}-[0-9a-f]{4}-|undefined|NaN|\[object|_/);}}return s;};
const ID=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("price list: by department in the drawn order, accents in order, tax, one currency in the heading, the latest price only",()=>{
 const p=(o)=>({priceId:ID(1),chargeCode:"LAB-1",description:"X",descriptionFr:null,group:"LABORATORY",unit:"EACH",taxCode:null,taxRateBp:null,currency:"XAF",unitPriceMinor:5000,status:"ACTIVE",effectiveFrom:"2026-01-01T00:00:00Z",...o});
 const all=[p({chargeCode:"LAB-2",description:"Zinc",descriptionFr:"Zinc"}),p({chargeCode:"LAB-3",description:"Electrolytes",descriptionFr:"Électrolytes",taxCode:"TVA",taxRateBp:1925,unitPriceMinor:12500}),
  p({chargeCode:"WAR-1",group:"WARD",description:"Bed",descriptionFr:"Lit",unit:"PER_DAY"}),p({chargeCode:"LAB-2",description:"Zinc",descriptionFr:"Zinc",unitPriceMinor:6000,effectiveFrom:"2026-06-01T00:00:00Z"})];
 const s=sound(L.priceSheet(all,fr,"ALL"));
 assert.deepEqual(rows(s),[["Laboratoire",[["LAB-3","Électrolytes","l’unité","19,25 %","12 500","01/01/2026"],["LAB-2","Zinc","l’unité","aucune","6 000","01/06/2026"]]],["Hospitalisation",[["WAR-1","Lit","par jour","aucune","5 000","01/01/2026"]]]]);
 assert.equal(s.cols[4].label[1],"Prix (FCFA)");assert.equal(fact(s,"Prix en vigueur"),"3");
 assert.equal(rows(L.priceSheet(all,en,"ALL"))[0][0],"Laboratory");
 // Two currencies: each amount names its own.
 const two=rows(L.priceSheet([p({}),p({chargeCode:"LAB-9",description:"Y",currency:"EUR",unitPriceMinor:1050})],en,"LABORATORY"));
 assert.deepEqual(two[0][1].map(r=>r[4]),["5 000 FCFA","10.50 EUR"]);
 // The director's narrower read has no department, unit or tax: these columns are left out.
 const n=sound(L.priceSheet([{chargeCode:"A",description:"Card",amountMinor:500,currency:"XAF",effectiveFrom:"2026-01-01T00:00:00Z"}],en,"ALL",true));
 assert.equal(n.cols.length,4);assert.equal(rows(n)[0][1][0][2],"500");assert.ok(n.notes.length);
});
test("a price list of 2,641 lines is made quickly",()=>{
 const t=performance.now(),s=L.priceSheet(Array.from({length:2641},(_,i)=>({chargeCode:"PHA-"+i,description:"Drug "+i,group:"PHARMACY",currency:"XAF",unitPriceMinor:i,effectiveFrom:"2026-01-01T00:00:00Z"})),en,"ALL");
 assert.equal(s.sections[0].rows.length,2641);assert.ok(performance.now()-t<3000);
});
test("services without a price: active codes only, and what was already given, without a patient's name",()=>{
 const codes=[{code:"LAB-101",description:"Urea",description_fr:"Urée",status:"ACTIVE",category:null},{code:"X1",description:"Scan",status:"ACTIVE",category:null},{code:"LAB-102",description:"Priced",status:"ACTIVE"},{code:"OLD",description:"Old",status:"RETIRED"}];
 const maps=[{charge_code:"X1",source_kind:"IMAGING",status:"ACTIVE"}],given=[{sourceKind:"DISPENSE",sourceCode:ID(7),sourceLabel:"Paracetamol",patientName:"SECRET",occurredAt:"2026-12-01T10:00:00Z"},{sourceKind:"DISPENSE",sourceCode:ID(7),sourceLabel:"Paracetamol",patientName:"SECRET",occurredAt:"2026-12-03T10:00:00Z"}];
 const s=sound(L.unpricedSheet(codes,[{chargeCode:"LAB-102"}],maps,given,fr));
 assert.deepEqual(rows(s).slice(1),[["Laboratoire",[["LAB-101","Urée",null,null,"Sans prix"]]],["Imagerie",[["X1","Scan",null,null,"Sans prix"]]]]);
 assert.deepEqual(rows(s)[0][1],[[null,"Paracetamol",2,"03/12/2026","Sans prix"]]);assert.doesNotMatch(JSON.stringify(s),/SECRET/);
 const refused=L.unpricedSheet(codes,[],maps,null,en);assert.equal(refused.notes.length,1);assert.equal(fact(refused,"Given without a price"),"");
});
test("ways to pay: plain words, the account, retired left out",()=>{
 const t=[{code:"ORANGE_MONEY",kind:"MOBILE_MONEY",requires_gateway:false,ledger_account_code:"552",status:"DRAFT"},{code:"CASH",kind:"CASH",requires_gateway:false,ledger_account_code:"571",status:"ACTIVE"},{code:"CHQ",kind:"OTHER",ledger_account_code:"1",status:"RETIRED"}];
 const s=sound(L.waysSheet(t,[{code:"571",name:"Caisse"}],fr));
 assert.deepEqual(rows(s)[0][1],[["Espèces","Espèces","Comptées à la fin du poste","571 Caisse","En service"],["Mobile money (Orange money)","Mobile money","Vérifié par une deuxième personne","552","À approuver"]]);
});
test("insurers and the rules of one insurer; missing terms stay empty",()=>{
 const p=[{id:ID(1),name:"Zenith",status:"ACTIVE",patient_share_percent:20,claim_days:30,plan_name:"Gold",covers:"All care",exclusions:null,payer_code:null,needs_authorization_note:null},{id:ID(2),name:"Activa",status:"ACTIVE",patient_share_percent:null,claim_days:null},{id:ID(3),name:"No",status:"REFUSED"}];
 const s=sound(L.payersSheet(p,en));
 assert.deepEqual(rows(s),[["In use",[["Activa",null,null,null,null,null,null,null],["Zenith",null,"Gold","All care","20%","30 days",null,null]]]]);assert.equal(s.notes.length,1);
 assert.match(L.payersSheet(Array.from({length:100},(_,i)=>({name:"I"+i,status:"ACTIVE"})),en).alerts[0],/100/);
 const r=(o)=>({rule_kind:"CODE",code_system:"ICD-10",code:"B50",description:"Malaria",requires_authorization:null,retired_at:null,review_status:"APPROVED",created_at:"2026-12-01T10:00:00Z",...o});
 const q=sound(L.rulesSheet(p[0],[r({rule_kind:"AUTH_REQUIRED",code:"MRI",requires_authorization:true,review_status:"PROPOSED"}),r({}),r({code:"OLD",retired_at:"2026-12-02T00:00:00Z"}),r({code:"NO",review_status:"REFUSED"})],fr));
 assert.deepEqual(rows(q),[["Prestations acceptées par l’assureur",[["B50","Malaria","ICD-10",null,"01/12/2026","Approuvé"]]],["Accord avant la prestation",[["MRI","Malaria","ICD-10","Nécessaire","01/12/2026","À approuver"]]]]);
 assert.equal(fact(q,"Part du patient"),"20 %");assert.equal(L.rulesSheet(undefined,[],en).sections.length,0);
});
const tenders=[{code:"CASH",kind:"CASH",ledger_account_code:"571",status:"ACTIVE"},{code:"MTN",kind:"MOBILE_MONEY",ledger_account_code:"552",status:"ACTIVE"},{code:"ORANGE",kind:"MOBILE_MONEY",ledger_account_code:"552",status:"ACTIVE"}];
const journal=(n,at,account,amount,currency="XAF")=>({journalId:ID(900+n),kind:"PAYMENT",sourceId:ID(n),currency,postedAt:at,lines:[{lineNo:1,accountCode:account,debitMinor:amount,creditMinor:0},{lineNo:2,accountCode:"411",debitMinor:0,creditMinor:amount}]});
const js=[journal(3,"2026-12-02T09:00:00Z","552",700),journal(2,"2026-12-01T10:00:00Z","571",2000),journal(1,"2026-12-01T09:00:00Z","571",1000),journal(1,"2026-12-01T09:00:00Z","571",1000)];
test("payments of a day: totals for each way to pay, a page read twice counts once, an older payment keeps its amount",()=>{
 const paid=L.paymentsOf(js,[{paymentId:ID(3),tenderCode:"MTN",receiptNumber:12,patientName:"Ngo Marie",verified:false,categories:[{category:"LAB_TEST",amountMinor:700}]}]);
 const s=sound(L.dayPaymentsSheet(paid,tenders,fr,"2026-12-01"));
 assert.deepEqual(rows(s),[["Espèces · 3 000 FCFA",[["10:00",null,null,null,"1 000",null],["11:00",null,null,null,"2 000",null]]],["Mobile money (MTN) · 700 FCFA",[["10:00","12","Ngo Marie","Laboratoire","700","À vérifier"]]]]);
 assert.equal(fact(s,"Total reçu"),"3 700 FCFA");assert.equal(fact(s,"Espèces"),"3 000 FCFA");assert.match(s.notes[1],/2 paiement/);
});
test("payments of a month: one line a day, two ways of one account are named together, currencies never added",()=>{
 const s=sound(L.monthPaymentsSheet(L.paymentsOf([...js,journal(4,"2026-12-02T23:30:00Z","571",1050,"EUR")],null),tenders,en,"2026-12"));
 assert.deepEqual(s.cols.map(c=>c.label[0]),["Day","Payments","Cash","Mobile money (MTN) or Mobile money (ORANGE)".replace("ORANGE","Orange"),"Total"]);
 assert.deepEqual(rows(s),[["EUR",[["03/12/2026",1,"10.50 EUR",null,"10.50 EUR"]]],["FCFA",[["01/12/2026",2,"3 000 FCFA",null,"3 000 FCFA"],["02/12/2026",1,null,"700 FCFA","700 FCFA"]]]]);
 assert.equal(fact(s,"Received in all"),"10.50 EUR · 3 700 FCFA");
});
test("shifts of a month: difference with a word, an uncounted shift is not 0, the service's limit is said",()=>{
 const x=(o)=>({shiftId:ID(1),cashierId:ID(50),currency:"XAF",openingFloatMinor:10000,status:"CLOSED",openedAt:"2026-12-01T07:00:00Z",countedCashMinor:9500,expectedCashMinor:10000,varianceMinor:-500,closedAt:"2026-12-01T15:00:00Z",shiftNumber:"SH-0001",paidOutMinor:0,...o});
 const reads=[{state:"CLOSED",rows:[x({}),x({shiftId:ID(2),openedAt:"2026-11-30T22:00:00Z"})]},{state:"OPEN",rows:[x({shiftId:ID(3),status:"OPEN",openedAt:"2026-12-02T07:00:00Z",countedCashMinor:null,varianceMinor:null,closedAt:null,shiftNumber:"SH-0003",cashierId:ID(51)})]},{state:"SUBMITTED",rows:null}];
 const s=sound(L.shiftsSheet(reads,id=>id===ID(50)?"Awa Ndi":null,en,"2026-12"));
 assert.deepEqual(rows(s)[0][1],[["SH-0001","Awa Ndi","01/12/2026 08:00","01/12/2026 16:00","10 000","0","10 000","9 500","-500 short","Closed"],["SH-0003",null,"02/12/2026 08:00",null,"10 000","0","10 000",null,null,"Open"]]);
 assert.equal(s.notes.length,2);assert.equal(fact(s,"Short in all"),"-500 FCFA");
 const full=[{state:"CLOSED",rows:Array.from({length:100},(_,i)=>x({shiftId:ID(i)}))}];
 assert.match(L.shiftsSheet(full,()=>"A",fr,"2026-12").alerts[0],/100/);assert.equal(L.shiftsSheet(full,()=>"A",fr,"2027-01").alerts.length,0);
});
test("unpaid bills: issued first, the rest apart, a missing name is empty",()=>{
 const x=(o)=>({rowId:ID(1),billState:"ISSUED",patientName:"Eto Paul",invoiceNumber:44,currency:"XAF",totalMinor:9000,patientDueMinor:4000,createdAt:"2026-12-01T10:00:00Z",visitKind:"INPATIENT",wardName:"Maternity",categories:[{category:"WARD",amountMinor:9000}],...o});
 const s=sound(L.unpaidSheet([x({billState:"TO_ISSUE",invoiceNumber:null,patientName:null,visitKind:null}),x({})],fr));
 assert.deepEqual(rows(s),[["Factures émises",[["Eto Paul","44","01/12/2026","Hospitalisé · Maternity","Hospitalisation","9 000","4 000"]]],["Prestations pas encore facturées",[[null,null,"01/12/2026",null,"Hospitalisation","9 000","4 000"]]]]);
 assert.equal(fact(s,"Reste à payer par les patients"),"8 000 FCFA");
});
test("left unpaid at night: owed then and now to the franc, who allowed it and why; other departures are not on it",()=>{
 const x=(o)=>({ground:"NIGHT_RELEASE",encounterRef:ID(1),patientRef:ID(2),patientName:"Eto Paul",wardCode:"MED",wardName:"Medicine",bedCode:"B1",leftAt:"2026-12-22T22:30:00Z",state:"PARTIAL",owedMinor:150001,currency:"XAF",owedAtLeavingMinor:220001,currencyAtLeaving:"XAF",allowedBy:ID(50),reason:"No money until Monday",...o});
 const list=[x({}),x({ground:"ABSCONDED",patientName:"Other"}),x({leftAt:"2026-12-20T22:00:00Z",patientName:null,owedAtLeavingMinor:null,currencyAtLeaving:null,owedMinor:5000,state:"UNPAID",allowedBy:ID(51)})];
 const words=(st,lang)=>st==="PARTIAL"?(lang==="fr"?"Payé en partie":"Partly paid"):"Not paid",who=id=>id===ID(50)?"Awa Ndi":null;
 const s=sound(L.leftAtNightSheet(list,false,who,words,en,null));
 assert.deepEqual(rows(s)[0][1],[[null,"Medicine · B1","20/12/2026 23:00",null,"5 000","Not paid",null,"No money until Monday"],["Eto Paul","Medicine · B1","22/12/2026 23:30","220 001","150 001","Partly paid","Awa Ndi","No money until Monday"]]);
 assert.equal(fact(s,"Owed now in all"),"155 001 FCFA");assert.equal(fact(s,"Owed at leaving in all"),"220 001 FCFA");assert.equal(s.notes.length,3);
 const f=sound(L.leftAtNightSheet([x({owedMinor:0})],true,who,words,fr,"2026-12"));
 assert.match(fact(f,"Affichage"),/décembre 2026/);assert.equal(fact(f,"Total dû maintenant"),"0 FCFA");assert.match(f.alerts[0],/200/);
});
test("refunds, discounts and write-offs of a month: a refused one is not in the total, a refused part is said",()=>{
 const r=(o)=>({refundId:ID(1),amountMinor:1000,currency:"XAF",reason:"Paid twice",status:"SETTLED",requestedAt:"2026-12-05T10:00:00Z",settledAt:"2026-12-06T10:00:00Z",...o});
 const s=sound(L.givenSheet({refunds:[r({}),r({status:"REJECTED",settledAt:null,amountMinor:300}),r({requestedAt:"2026-11-05T10:00:00Z"})],deposits:[],credits:[{creditNoteNumber:7,amountMinor:200,currency:"XAF",reason:"Error",creditedAt:"2026-12-07T10:00:00Z"}],
  discounts:[{description:"Scan",discountRequestedMinor:null,discountRequestBasis:"Staff",currency:"XAF",requestedAt:"2026-12-08T10:00:00Z"}],writeOffs:null,payers:null},en,"2026-12"));
 assert.deepEqual(rows(s),[["Refunds of payments",[["05/12/2026",null,"Paid twice","1 000","Paid back","06/12/2026"],["05/12/2026",null,"Paid twice","300","Refused",null]]],["Credit notes (bills reduced)",[["07/12/2026","7","Error","200","Issued","07/12/2026"]]],["Discounts waiting for a decision",[["08/12/2026","Scan","Staff",null,"Waiting",null]]]]);
 assert.equal(fact(s,"Refunds of payments"),"1 · 1 000 FCFA");assert.match(s.notes.at(-1),/Insurance claims given up/);
});
test("charge codes and budgets",()=>{
 const s=sound(L.chargeCodeSheet([{code:"IMA-101",description:"Chest X-ray",description_fr:"Radio du thorax",unit:null,tax_code:"TVA",revenue_account_code:"706",status:"ACTIVE",category:null}],null,[{code:"TVA",rate_bp:1925}],[{code:"706",name:"Services"}],"ACTIVE",fr));
 assert.deepEqual(rows(s),[["Imagerie",[["IMA-101","Radio du thorax",null,"19,25 %","706 Services"]]]]);assert.equal(fact(s,"État"),"En service");
 // A buyer may not read the billing currencies: the ISO number of decimals is used, and an unknown currency prints no amount.
 const b=sound(L.budgetsSheet([{costCentre:"LABORATORY",currency:"XAF",limitMinor:1000,committedMinor:950,releasedMinor:100,remainingMinor:150},{costCentre:"Kitchen",currency:"QQQ",limitMinor:0,committedMinor:0,releasedMinor:0,remainingMinor:0}],{...en,money:L.moneyOf(null,null,"en")}));
 assert.deepEqual(rows(b)[0][1],[["Kitchen",null,null,null,null],["Laboratory","1 000 XAF","850 XAF","150 XAF","85% nearly full"]]);
});
test("months, and sums beyond what a floating number holds",()=>{
 assert.deepEqual(L.monthDays("2028-02"),["2028-02-01","2028-02-29"]);assert.equal(L.monthName("2026-12","fr"),"décembre 2026");
 assert.equal(plain(new L.Sums().add("XAF",9007199254740991).add("XAF",2).text(en.money)),"9 007 199 254 740 993 FCFA");
});
test("every address read is allowed by the proxies, with its query",()=>{
 const src=readFileSync(new URL("../apps/web/components/print-lists/lists/billing.ts",import.meta.url),"utf8");
 for(const p of ["price-list","tariff-prices","config/charge-codes/page","config/service-tariffs","worklists/unpriced","config/tender-types","config/ledger-accounts","config/tax-rates","config/currencies","settings","ledger/journals","payments","shifts","worklists/unpaid","refunds","deposit-refunds","credit-notes","worklists/discount-requests","discharges/waiting"]){assert.ok(src.includes(p),p);assert.ok(isAllowed("GET",p),p);}
 for(const q of ["inForce=true&group=WARD&sort=name&limit=200&after=x","kind=PAYMENT&from=2026-12-01&to=2026-12-31&limit=200&offset=0","status=ACTIVE&limit=200&after=LAB-1","from=2026-12-01&to=2026-12-31"])assert.ok(safeQuery(new URLSearchParams(q)),q);
 for(const p of ["payers","claim-writeoffs","rules/"+ID(1)])assert.ok(policy("GET",p),p);
 assert.ok(scopedQuery("GET",new URLSearchParams("limit=100")));
});
