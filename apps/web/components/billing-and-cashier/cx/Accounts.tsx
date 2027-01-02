"use client";
/**
 * Patient accounts, Charges and Invoices, as drawn (PAGES["Patient accounts"], ["Charges"], ["Invoices"] of 1-cashier-billing-finance.html).
 * Every figure and step is the billing service's: accounts and their folios, charges captured then posted, invoices drafted by one person and
 * issued by another. Nothing is edited: a mistake is reversed, cancelled or credited.
 */
import {belowZero} from "../../../lib/status-colours";
import {shownPatientNumber} from "../../../lib/registry/patient-number.mjs";
import {useEffect,useMemo,useRef,useState} from "react";
import {BedMark} from "../../ui/BedMark";
import {Coins,HeartHandshake,Hourglass,PiggyBank,ShieldCheck,Banknote,Bed,CheckCheck,ClipboardList,DoorOpen,FileText,FolderPlus,Lock,Link2,MessageSquareWarning,Pencil,Plus,Printer,Send,Split,Undo2,X,Clock,Percent,FileMinus} from "lucide-react";
import {call,newKey} from "../../../lib/billing-and-cashier/client";
import {moneyIntent} from "../../../lib/billing-and-cashier/money-intent";
import {itemName} from "../../../lib/billing-and-cashier/price-list";
import type {Page as Paged,PriceItem} from "../../../lib/billing-and-cashier/price-list";
import {api as insApi} from "../../../lib/insurance/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {minorToMajorInput} from "../../../lib/billing-and-cashier/format";
import {lastSecondOf} from "../../../lib/billing-and-cashier/hospital-day";
import {dischargeStatus} from "../../../lib/beds/discharge-payment.mjs";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {facilityToday} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow,useOptionLabel} from "../ui";
import {Actions,Amount,Badge,Card,Chart,Donut,Grid2,HBars,Head,KV,Kpis,Line,List,Note,Page,Row,Who,Btn} from "./Kit";
import type {Act,Col} from "./Kit";
import {SEARCH_ROWS,isToday,listOf,numv,receiptNo,sentOrSaved,stateWord,str,useAccountMissing,useEvery,useFmt,useGet,usePaged,useReferenceShort,useSeek,useStartView,useTenders} from "./data";
import {oneList} from "../../../lib/billing-and-cashier/receipt-state";
import type {Row as R} from "./data";
import {RecordLink} from "../../record-detail/RecordDetail";
import {FormerPayments} from "../../former-records/FormerPayments";
import {recordPath} from "../../record-detail/detail-routes.mjs";
import {moneyRefusal,refusal} from "./CashierDesk";
import {usePrint} from "./Preview";
import {Brand,Items} from "./Paper";
import {useToast} from "./Kit";
import {usePatientFind} from "./patient-find";
import {READS} from "./refusal-words";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {useW} from "./words";
import {frenchWords} from "./words-fr-number";
import {useSetting} from "./Books";
import {askDepositRefundAct,depositRefusal,depositToBillAct,dueBills,heldDeposits} from "./Deposits";
import {useIns} from "./Insurance";
import {QuantityMissing} from "./BillingGaps";
import {DischargesWaiting} from "../DischargesWaiting";
import {InsurerSharesToCheck} from "../InsurerSharesToCheck";
import {InsurerMoneyToClear} from "./FinanceHandOffs";
import {takeActivePatient} from "../../../lib/patient-context/active-patient";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";
import {isCounterSale,patientRefOf} from "../../../lib/billing-and-cashier/counter-sale";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES=["CONSULTATION","LAB_TEST","IMAGING","DISPENSE","BED","REGISTRATION","PROCEDURE","PHYSIOTHERAPY","BIRTH","ANTENATAL","TRANSFUSION","AMBULANCE","MORTUARY","SPECIALTY","OTHER"];
const short=(id:unknown)=>str(id).slice(0,8).toUpperCase();
/** The bill of a counter sale names its customer in the service's own label (patientName): no patient is looked up for it. */
const nameOf=(names:(id:unknown)=>string,r:R)=>str(r.patientName)||(isCounterSale(r)?str(r.customerName)||"—":names(r.patientRef));
/** The kind of visit in the drawn words. A hospital's own kind is shown by its code; an admitted patient is an inpatient even when no kind was recorded. */
const VISIT:Record<string,string>={OUTPATIENT:"Outpatient",INPATIENT:"Inpatient",EMERGENCY:"Emergency"};
const kindOf=(...from:(R|undefined)[])=>{const k=from.map(x=>str(x?.visitKind).toUpperCase()).find(Boolean)??(from.some(x=>x?.isAdmitted===true)?"INPATIENT":"");return VISIT[k]??k;};
/** A triage case or manual reference is a code, never a sentence about the patient. */
const TRIAGE_REF=/^[A-Za-z0-9_.\/:-]{1,80}$/;

/** The drawn balance: what is owed, less the deposits still held, never below nothing. The service's own debt keeps both apart until a deposit is used on a bill. */
const netOwed=(d:R)=>Math.max(0,numv(d.outstandingDebtMinor??numv(d.unbilledWipMinor)+numv(d.billedDueMinor))-numv(d.depositsHeldMinor));

/** The insurers of the insurance service, for the drawn payer lists; empty while they cannot be read. */
function usePayers(){
 const [payers,setPayers]=useState<R[]>([]);
 useEffect(()=>{let live=true;void insApi<R[]>("GET","payers",{query:{limit:100}}).then(r=>{if(live&&r.ok)setPayers(listOf(r.data));});return()=>{live=false;};},[]);
 /** The stored payer reference in words: the insurer's name, else the reference itself (shortened when it is an internal number). */
 const name=(ref:unknown)=>{const x=str(ref);return str(payers.find(p=>str(p.id)===x)?.name)||(UUID.test(x)?short(x):x);};
 /** What this insurer pays, in percent, as agreed in the insurance service; null while no share is agreed. */
 const agreed=(ref:unknown):number|null=>{const s=payers.find(p=>str(p.id)===str(ref))?.patient_share_percent;return s==null||str(s)===""?null:Math.round((100-Number(s))*100)/100;};
 return {agreed,active:payers.filter(p=>str(p.status)==="ACTIVE").map(p=>({v:str(p.id),l:str(p.name)})),name};
}

/* ------------------------------------------------------------------ Patient accounts */
export function PatientAccounts(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const toast=useToast();const setting=useSetting();const finder=usePatientFind();const {digits,lang}=useBilling();
 const [censusDay,setCensusDay]=useState("");
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);const [headOpen,setHeadOpen]=useState<string|null>(null);
 const accts=usePaged("accounts",{},[tick]);const seek=useSeek("accounts",[tick]);const seen=oneList(a=>str(a.accountId),accts.items,seek.items);
 // Every open account with its balance, read part by part until the service has no more (as the finance home does), so no row is left with a dash
 // and the totals under the list add up all of them. A part that did not answer is said: the figures are then only part of the truth.
 const debt=useEvery("worklists/patient-debt",{kind:"ALL"},"accountId",[tick]);const debtPartial=debt.data?.complete===false;
 // The patient chosen in the top search: their account opens once, when the list has it.
 const [asked,setAsked]=useState<string|null>(null);
 useEffect(()=>{const p=takeActivePatient();if(p)setAsked(p.patient);},[]);
 useEffect(()=>{const a=asked&&accts.items.find(x=>str(x.patientRef).toLowerCase()===asked);if(!a)return;setAsked(null);setSel(str(a.accountId));},[asked,accts.items]);
 const cur=useGet<R[]>("config/currencies");const active=listOf(cur.data).filter(x=>str(x.status)==="ACTIVE");
 const byAcct=useMemo(()=>new Map(listOf(debt.data).map(d=>[str(d.accountId),d])),[debt.data]);
 // The registry is asked only for the accounts the billing service names nowhere.
 const billedName=(a:R)=>str(a.patientName)||str(byAcct.get(str(a.accountId))?.patientName);
 const names=usePatientNames(seen.filter(a=>!billedName(a)).map(patientRefOf));
 const rowName=(a:R)=>billedName(a)||nameOf(names,a);
 const balance=(a:R)=>{const d=byAcct.get(str(a.accountId));return d?netOwed(d):null;};
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const cols:Col<R>[]=[{t:w("Patient"),f:a=><Who n={rowName(a)} sub={isCounterSale(a)?w("Counter sale"):shownPatientNumber(str(a.patientRef))}/>,sort:a=>rowName(a)},
  {t:w("Account"),f:a=><>{short(a.accountId)}<small>{str(byAcct.get(str(a.accountId))?.bedCode)?<BedMark/>:null}{[str(byAcct.get(str(a.accountId))?.wardCode),str(byAcct.get(str(a.accountId))?.bedCode)].filter(Boolean).join(" · ")||"—"}</small></>,sort:a=>str(a.accountId)},
  {t:w("Charges"),num:true,f:a=>f.money(a.chargedMinor,a.currency),sort:a=>numv(a.chargedMinor)},
  {t:w("Deposits"),num:true,f:a=>{const d=byAcct.get(str(a.accountId));return d?.depositsHeldMinor==null?"—":f.money(d.depositsHeldMinor,a.currency);},sort:a=>numv(byAcct.get(str(a.accountId))?.depositsHeldMinor)},
  {t:w("Balance"),num:true,f:a=>{const b=balance(a);return <b className={belowZero(b)}>{b===null?"—":f.money(b,a.currency)}</b>;},sort:a=>balance(a)??0},
  {t:w("State"),f:a=><Badge s={stateWord(a.status)}/>,sort:a=>str(a.status)}];
 // Kinds of visit the hospital opens accounts for (setting account_visit_kinds). While the service has no such setting it keeps no kind and no triage
 // reference: both stay drawn and disabled.
 const kindRows=setting("account_visit_kinds");const keepsKind=Array.isArray(kindRows);
 const kinds=keepsKind?(kindRows as unknown[]).map(x=>str(typeof x==="string"?x:(x as R)?.code)).filter(Boolean).map(k=>({v:k,l:w(VISIT[k]??k)})):[];
 const newac:Act={id:"newac",label:w("Open account"),icon:<FolderPlus aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:capture")?undefined:w("Your job does not open accounts."),
  form:{title:w("Open an account"),ok:w("Open account"),onChange:(key,v)=>{if(key==="p")finder.search(v);},
   fields:[...finder.fields,
   {k:"t",label:w("Kind"),type:"select",options:kinds,disabled:keepsKind?undefined:w("Not recorded yet: the billing service keeps no kind of visit on an account.")},
   {k:"enc",label:w("Visit"),type:"text",optional:true},{k:"tri",label:w("Triage case or manual reference"),type:"text",optional:true,disabled:keepsKind?undefined:w("Not recorded yet: an account keeps the visit only.")},
   {k:"cur",label:w("Currency"),type:"select",options:active.map(x=>({v:str(x.code),l:str(x.code)})),def:active.length===1?str(active[0].code):undefined}],
   live:()=>finder.note,
   run:async v=>{const patientRef=UUID.test(v.p.trim())?v.p.trim():str(v[finder.pick]);if(!UUID.test(patientRef))return w("Choose the patient from the list");if(v.enc.trim()&&!UUID.test(v.enc.trim()))return w("Use the visit number from the visit record");
    if(v.tri.trim()&&!TRIAGE_REF.test(v.tri.trim()))return w("Use letters, numbers and - _ . / : only");
    const r=await call<R>("POST","accounts",{body:{patientRef,visitRef:v.enc.trim()||undefined,currency:v.cur,...(keepsKind?{visitKind:v.t||undefined,triageRef:v.tri.trim()||undefined}:{})}});if(!r.ok)return refusal(w,r.code);finder.clear();setSel(str(r.data.accountId)||null);done(w("Saved"));return "";}}};
 // Ward days of an earlier day can be charged as far back as the hospital allows (setting ward_day_max_backdate_days); without that setting only today.
 const backDays=setting("ward_day_max_backdate_days");const dated=backDays!=null;const today=facilityToday();const dayWords=(d:string)=>f.day(d+"T12:00:00Z");
 const censusWhy:Record<string,string>={business_date_in_future:w("The date cannot be in the future"),business_date_too_old:w("That day is too long ago to be charged here"),business_date_before_billing_start:w("Ward days were not charged yet on that day")};
 const census:Act={id:"census",label:w("Charge ward days"),icon:<Bed aria-hidden="true"/>,disabled:flow.can("m19:capture")?undefined:w("Your job does not capture charges."),
  form:{title:w("Charge today's ward days"),ok:w("Charge bed days"),icon:<Bed aria-hidden="true"/>,info:w("Adds one day to every open ward account. It cannot be done twice for one day."),
   onChange:(key,v)=>{if(key==="d")setCensusDay(v);},
   fields:[...(dated?[{k:"d",label:w("Date"),type:"date" as const,def:today}]:[]),{k:"c",label:w("Charge all inpatients for")+" "+dayWords(dated&&censusDay?censusDay:today),type:"check"}],
   run:async v=>{const d=dated?v.d:"";if(d>today)return censusWhy.business_date_in_future;
    if(d&&d<new Date(Date.parse(today+"T00:00:00Z")-numv(backDays)*86400000).toISOString().slice(0,10))return censusWhy.business_date_too_old;
    const r=await call<R>("POST","folios/census-accrue",{body:d?{businessDate:d}:{}});if(!r.ok)return censusWhy[r.code]??refusal(w,r.code);setCensusDay("");done(w("Saved"));return "";}}};
 const visits=Object.entries(listOf(debt.data).reduce<Record<string,number>>((m,d)=>{const k=kindOf(d,accts.items.find(a=>str(a.accountId)===str(d.accountId)));const o=netOwed(d);if(o>0)m[k]=(m[k]??0)+o;return m;},{}));
 const debtCur=str(listOf(debt.data)[0]?.currency).trim();const oneCur=listOf(debt.data).every(d=>str(d.currency).trim()===debtCur);const knownKind=visits.some(([k])=>k);
 return <Page>
  <Head icon={<FolderPlus/>} title={w("Patient accounts")} sub={w("One running account for each visit or stay")}><Actions items={[newac,census]} open={headOpen} setOpen={setHeadOpen} onDone={done}/></Head>
  {accts.failure&&<Note tone="urg">{w(readFailed(accts.failure))}</Note>}
  {debt.failure&&<Note tone="urg">{w("The balances could not be read.")+" "+w(readFailed(debt.failure))}</Note>}
  {debtPartial&&<Note tone="warn">{w("Partial: not every balance could be read. The rows with a dash and the totals below are incomplete.")}</Note>}
  <List label={w("Patient accounts")} loading={accts.loading} rows={seen} seek={{onQ:seek.onQ,q:seek.q,hit:a=>seek.items.some(x=>x.accountId===a.accountId),busy:seek.busy,failed:!!seek.failure,more:seek.more}} total={accts.more.has?undefined:accts.total} cols={cols} rowKey={a=>str(a.accountId)} search={a=>rowName(a)+" "+str(a.accountId)+" "+str(a.patientRef)}
   chips={["Outpatient","Inpatient","Emergency"].map(k=>({key:k,label:w(k)}))} chipOf={a=>[kindOf(a,byAcct.get(str(a.accountId)))]} more={accts.more}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={a=><AccountPanel key={str(a.accountId)} a={a} kind={kindOf(a,byAcct.get(str(a.accountId)))} name={rowName(a)} open={open} setOpen={setOpen} done={done}/>}/>
  {/* Who waits for a release, and who is gone and still owes; draws nothing when there is nobody. */}
  <DischargesWaiting lang={lang==="fr"?"fr":"en"} digitsOf={c=>decimalsFor(digits,c)??undefined} onReleased={()=>setTick(x=>x+1)}/>
  {flow.can("m19:coverage_approve")&&<InsurerSharesToCheck lang={lang==="fr"?"fr":"en"} digitsOf={c=>decimalsFor(digits,c)??undefined}/>}
  {/* Payments of insurers recorded on a bill ("Settle or release"), until their money stands in a bank or cash account. For finance. */}
  {(flow.can("m19:payer")||flow.can("m19:post"))&&<InsurerMoneyToClear onDone={()=>setTick(x=>x+1)}/>}
  <FolioExtras accounts={seen} chosen={sel} debt={listOf(debt.data)} rowName={rowName} done={done}/>
  <Grid2 insight>
   <Chart title={w("Balance owed")} sub={w("By kind of visit")}><Donut rows={oneCur&&knownKind?visits.map(([k,v])=>[k?w(k):w("Not recorded"),v]):[]} label={w("Balance by visit")} fmt={n=>f.money(n,debtCur)} short={n=>f.short(n,debtCur)} unit={debtCur} none={visits.length&&!knownKind?w("Not available yet: an account keeps no kind of visit."):w("Nothing yet")}/></Chart>
   <Chart title={w("Largest balances")} sub={w("Name only")}><HBars rows={accts.items.map(a=>[rowName(a),balance(a)??0] as [string,number]).filter(x=>x[1]>0).sort((x,y)=>y[1]-x[1]).slice(0,5)} fmt={n=>f.money(n,str(accts.items[0]?.currency))} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
/** The visits of one patient that are in the triage queue now, read when they are asked for. */
function usePatientVisits(patientRef:string,wanted:boolean){
 const [s,setS]=useState<{state:"idle"|"busy"|"done"|"failed"|"closed";rows:R[]}>({state:"idle",rows:[]});
 // The queue belongs to triage: a job known not to open it (a cashier) is told so, and nothing is asked that can only be refused.
 const may=useMayRead("arrivals");
 useEffect(()=>{if(!wanted||!patientRef)return;if(!may){setS({state:"closed",rows:[]});return;}const ctl=new AbortController();setS({state:"busy",rows:[]});
  void fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:ctl.signal})
   .then(async r=>{if(r.status!==200)throw new Error("queue");const v=await r.json() as {items?:R[]};if(!Array.isArray(v.items))throw new Error("queue");
    if(!ctl.signal.aborted)setS({state:"done",rows:v.items.filter(x=>str(x.patientId)===patientRef&&UUID.test(str(x.caseId)))});})
   .catch(()=>{if(!ctl.signal.aborted)setS({state:"failed",rows:[]});});
  return()=>ctl.abort();},[patientRef,wanted,may]);
 return s;
}
/** The chosen patient account or invoice with its steps. Each button is shown with the reason when the job may not use it; the billing service checks
 * the permission, the version and the second person again. */
/** The draft invoice of one account, used on the account and in the list of charges not yet invoiced. The service refuses a second draft, so a repeat is safe. */
function interimAct({w,id,can,payers,second,done}:{w:(s:string)=>string;id:string;can:(p:string)=>boolean;payers:ReturnType<typeof usePayers>;second:boolean;done:(m:string)=>void}):Act{
 return {id:"interim",label:w("Interim bill"),icon:<FileText aria-hidden="true"/>,disabled:can("m19:invoice")?undefined:w("Your job does not draft invoices."),
  form:{title:w("Make an interim bill"),ok:w("Make draft invoice"),icon:<FileText aria-hidden="true"/>,info:w(second?"Posted charges not yet invoiced go on a draft. Another person issues it.":"Posted charges not yet invoiced go on a draft."),
   fields:[{k:"to",label:w("Bill to"),type:"select",options:[{v:"P",l:w("Patient")},...payers.active],def:"P"},
    {k:"due",label:w("Due date"),type:"date",optional:true}],
   run:async o=>{const r=await call("POST","folios/"+id+"/interim-bill",{body:{...(o.to&&o.to!=="P"?{billToPayerRef:o.to}:{}),...(o.due?{dueDate:o.due}:{})}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
}
function AccountPanel({a,kind,name,open,setOpen,done}:{a:R;kind:string;name:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const tenders=useTenders();const opt=useOptionLabel();const pr=usePrint();const setting=useSetting();
 const [tick,setTick]=useState(0);const id=str(a.accountId);
 const d=useGet<R>("accounts/"+id,undefined,[tick]).data??{};const stay=useGet<R>("folios/"+id,undefined,[tick]).data;
 // The folio's figures are in its "metrics" part, the bed of an admitted patient in "bedInfo".
 const folio=stay?.metrics as R|undefined;const refShort=useReferenceShort(w("Enter the transaction number"));const chargeKey=useRef(newKey());const twiceSaid=useRef("");
 const payers=usePayers();
 const cur=str(a.currency);const dec=decimalsFor(digits,cur);const charges=listOf(d.charges);
 const posted=charges.filter(x=>["POSTED","INVOICED"].includes(str(x.status)));
 const bal=folio?netOwed(folio):null;const owed=folio?numv(folio.outstandingDebtMinor):null;
 // Recorded charges that nobody posted yet are in the balance: the statement names them, or "Charges 0" would stand above a balance of 1 500.
 const waiting=charges.filter(x=>str(x.status)==="CALCULATED").reduce((n,x)=>n+numv(x.netMinor)+numv(x.taxMinor),0);
 // The statement adds up: charges before discount, then the discount, the insurers, the deposits held and what was paid on the invoices.
 const discount=posted.reduce((n,x)=>n+numv(x.discountMinor),0);const paid=d.invoices===undefined?null:listOf(d.invoices).filter(x=>str(x.status)!=="CANCELLED").reduce((n,x)=>n+numv(x.paidMinor),0);
 const closed=str(a.status)==="CLOSED";const ok=(m:string)=>{setTick(x=>x+1);done(m);};
 // The price list is searched on the service while typing (it has about 1,800 lines): prices that can be charged now, in the account's currency.
 const findItem=async(q:string)=>{const r=await call<Paged<PriceItem>>("GET","price-list",{query:{q:q||undefined,currency:cur,inForce:"true",sort:"name",limit:50}});
  return r.ok?{total:r.data.total,options:r.data.items.map(p=>({v:p.chargeCode,l:(itemName(p,lang)||p.chargeCode)+" · "+f.money(p.unitPriceMinor,p.currency)}))}:null;};
 const chg:Act={id:"chg",label:w("Add charge"),icon:<Plus aria-hidden="true"/>,disabled:flow.can("m19:capture")?undefined:w("Your job does not capture charges."),
  form:{title:w("Add a charge"),ok:w("Capture charge"),fields:[
   {k:"n",label:w("Item from the price list"),type:"find",find:findItem},
   {k:"q",label:w("How many"),type:"text",def:"1"},{k:"src",label:w("Source"),type:"select",options:SOURCES.map(s=>({v:s,l:opt(s)}))},
   {k:"sref",label:w("Source reference"),type:"text",optional:true},{k:"n2",label:w("Notes"),type:"area",optional:true}],
   run:async v=>{const q=Number(v.q);if(!Number.isInteger(q)||q<1)return w("Fill in:")+" "+w("How many");
    // The same item already on the account today: said once, a second press adds it all the same.
    if(v.n2.trim().length>240)return w("Notes: at most 240 characters");
    const same=charges.some(x=>str(x.chargeCode)===v.n&&str(x.status)!=="REVERSED"&&isToday(x.createdAt));
    if(same&&twiceSaid.current!==v.n){twiceSaid.current=v.n;return w("This item is already on the account today. Press again to add it a second time.");}
    const r=await call("POST","charges",{body:{accountId:id,chargeCode:v.n,quantity:q,sourceKind:v.src,sourceRef:v.sref.trim()||"DESK-"+chargeKey.current,notes:v.n2.trim()||undefined}});if(!r.ok)return refusal(w,r.code);chargeKey.current=newKey();twiceSaid.current="";ok(w("Captured. Post it under Charges."));return "";}}};
 // Said before any money is taken: without the account for deposits the service refuses the entry.
 const noDeposits=useAccountMissing("PATIENT_DEPOSITS");
 const dep:Act={id:"dep",label:w("Deposit"),icon:<Banknote aria-hidden="true"/>,disabled:flow.can("m19:cashier")?undefined:w("Your job does not take money at a till."),
  form:{title:w("Take a deposit"),ok:w("Record and print deposit receipt"),icon:<Printer aria-hidden="true"/>,disabled:noDeposits,info:noDeposits??w("Deposits are only added, never changed. Cash needs an open shift."),
   fields:[{k:"amt",label:w("Deposit"),type:"money"},{k:"how",label:w("Way to pay"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)}))},{k:"ref",label:w("Transaction number (not for cash)"),type:"text",optional:true}],
   run:async v=>{const m=toMinor(v.amt,dec);if(dec===null||!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Deposit");const cash=str(tenders.active.find(x=>str(x.code)===v.how)?.kind)==="CASH";
    if(!cash&&refShort(v.ref))return refShort(v.ref);
    const once=moneyIntent(["deposit",id,v.how,m.minor,cash?"":v.ref.trim()]);
    const r=await call<{deposit?:R}>("POST","folios/"+id+"/deposits",{body:{amountMinor:m.minor,tenderCode:v.how,externalRef:cash?undefined:v.ref.trim(),businessKey:once.key}});once.answered(r);if(!r.ok)return moneyRefusal(w,r,v.ref?.trim());
    const depId=str(r.data.deposit?.depositId);ok(w("Saved"));if(depId)void pr.print("print/deposits/"+depId,w("Deposit receipt"));return "";}}};
 const interim=interimAct({w,id,can:flow.can,payers,second:numv(setting("invoice_issue_needs_second_person"))===1,done:ok});
 const close:Act={id:"closeac",label:w("Close account"),icon:<Lock aria-hidden="true"/>,disabled:flow.can("m19:invoice")?undefined:w("Your job does not close accounts."),
  form:{title:w("Close the account"),ok:w("Close"),info:w("Only when nothing is owed and nothing is left to post."),fields:[{k:"c",label:w("I have checked the statement with the patient"),type:"check"}],
   run:async()=>{if(owed!==null&&owed>0)return bal===0?w("Use the deposit on the bill first"):w("Still owes")+" "+f.money(bal,cur);if(charges.some(x=>str(x.status)==="CALCULATED"))return w("Post or reverse the waiting charges first");const r=await call("POST","accounts/"+id+"/close",{body:{}});if(!r.ok)return depositRefusal(w,r.code);ok(w("Saved"));return "";}}};
 // The deposits that still hold money: use them on an issued bill, or ask for one to be given back.
 const held=heldDeposits(stay);const [giveBack,setGiveBack]=useState("");const chosen=held.find(x=>str(x.depositId)===giveBack)??held[0];
 const useDep=depositToBillAct({w,money:f.money,digits,can:flow.can,deposits:held,bills:dueBills(stay),done:()=>undefined});
 const refundDep=chosen?askDepositRefundAct({w,money:f.money,digits,can:flow.can,deposit:chosen,done:()=>undefined}):null;
 if(refundDep){refundDep.label=w("Refund a deposit");
  // With several deposits, the one to give back is chosen first; no more than what is left of that one is accepted.
  if(held.length>1&&refundDep.form){refundDep.form.fields=[{k:"dep",label:w("Deposit"),type:"select",options:held.map(x=>({v:str(x.depositId),l:receiptNo(x.receiptNumber,true)+" · "+w("left")+" "+f.money(x.availableMinor,x.currency)})),def:str(chosen.depositId)},...refundDep.form.fields];
   refundDep.form.onChange=(key,v)=>{if(key==="dep")setGiveBack(v);};}}
 // An account opened without a visit is tied to it here, once: the visit is chosen from the patient's own cases in the triage queue, or its number is typed.
 const linked=!!(str(d.visitRef)||str(a.visitRef));const visits=usePatientVisits(patientRefOf(a),open==="visit");
 const link:Act={id:"visit",label:w("Link to a visit"),icon:<Link2 aria-hidden="true"/>,disabled:flow.can("m19:capture")?undefined:w("Your job does not capture charges."),
  form:{title:w("Link this account to a visit"),ok:w("Link"),icon:<Link2 aria-hidden="true"/>,info:w("The payment is then known where the patient waits. The link cannot be changed later."),
   fields:[...(visits.rows.length?[{k:"v",label:w("Visit"),type:"select" as const,optional:true,options:visits.rows.map(x=>({v:str(x.caseId),l:w("Arrived")+" "+f.day(x.arrivedAt)+" "+f.time(x.arrivedAt)})),def:visits.rows.length===1?str(visits.rows[0].caseId):undefined}]:[]),
    {k:"no",label:w("Visit number, when the visit is not in the list"),type:"text",optional:true}],
   live:()=>visits.state==="busy"?<Note>{w("Searching…")}</Note>:visits.state==="closed"?<Note>{w(READS.visitsClosed[0])}</Note>:visits.state==="failed"?<Note tone="warn">{w("The list of visits could not be read. Type the visit number.")}</Note>:visits.state==="done"&&!visits.rows.length?<Note tone="warn">{w("No visit of this patient is waiting. Type the visit number.")}</Note>:null,
   run:async v=>{const ref=v.no.trim()||v.v||"";if(!ref)return w("Choose the visit or type its number");if(!UUID.test(ref))return w("Use the visit number from the visit record");
    const r=await call("POST","accounts/"+id+"/visit",{body:{visitRef:ref}});if(!r.ok)return refusal(w,r.code);ok(w("Saved"));return "";}}};
 const print=(path:string,title:string,body?:Record<string,unknown>)=>void pr.print(path,title,body).then(e=>{if(e)done(refusal(w,e));});
 return <>
  <Who n={name} sub={[isCounterSale(a)?w("Counter sale"):shownPatientNumber(str(a.patientRef)),short(id),kind?w(kind):""].filter(Boolean).join(" · ")}/>
  <Amount label={w("Balance")}><span className={belowZero(bal)}>{bal===null?"—":f.money(bal,cur)}</span></Amount>
  <div className="rsheet"><Brand title="RELEVÉ DE COMPTE · STATEMENT" no={short(id)} at={f.day(new Date().toISOString())}/>
   <Items rows={posted.map(x=>({key:str(x.chargeId),n:str(x.description)||str(x.chargeCode),q:str(x.quantity),p:f.bare(Math.round((numv(x.netMinor)+numv(x.discountMinor))/(numv(x.quantity)||1)),cur),amt:f.bare(numv(x.netMinor)+numv(x.discountMinor)+numv(x.taxMinor),cur)}))}/>
   <Line a={w("Charges")} b={f.money(numv(a.chargedMinor)+discount,cur)} t/>
   {waiting>0&&<Line a={w("Recorded, not yet posted")} b={f.money(waiting,cur)}/>}
   {numv(folio?.insuredMinor)>0&&<Line a={w("Insurance")} b={"− "+f.money(folio?.insuredMinor,cur)}/>}
   {discount>0&&<Line a={w("Discount")} b={"− "+f.money(discount,cur)}/>}
   <Line a={w("Deposits")} b={folio?"− "+f.money(folio.depositsHeldMinor,cur):"—"}/>
   <Line a={w("Paid")} b={paid===null?"—":"− "+f.money(paid,cur)}/>
  </div>
  {/* The account's own invoices, each opening its record. */}
  {listOf(d.invoices).length>0&&<table className="list-rows cx-tb"><caption className="sr">{w("Invoices")}</caption><thead><tr><th scope="col">{w("Invoice")}</th><th scope="col">{w("Amount")}</th><th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
   <tbody>{listOf(d.invoices).map(i=><tr key={str(i.invoiceId)}><td data-l={w("Invoice")}><b>{str(i.invoiceNumber)||short(i.invoiceId)}</b> <Badge s={invoiceState(i)}/></td><td data-l={w("Amount")}>{f.money(i.totalMinor,i.currency)}</td>
    <td><RecordLink href={recordPath("invoice",str(i.invoiceId))} label={w("Open record")}/></td></tr>)}</tbody></table>}
  {/* A counter sale is one bill of the pharmacy: no more charges, deposits or visit on it. */}
  <Actions items={closed||isCounterSale(a)?[]:[chg,dep,useDep,refundDep,interim,!linked&&link,close]} open={open} setOpen={setOpen} onDone={ok}/>
  <Row><Btn label={w("Statement")} icon={<Printer aria-hidden="true"/>} onClick={()=>print("print/statements",w("Account statement"),{accountId:id})}/>
   <Btn label={w("Interim bill")} icon={<FileText aria-hidden="true"/>} onClick={()=>print("print/accounts/"+id+"/preview-summary",w("Interim bill"))}/>
   {stay?.bedInfo!=null&&<Btn label={w("Discharge receipt")} icon={<DoorOpen aria-hidden="true"/>} onClick={()=>print("print/accounts/"+id+"/discharge-receipt",w("Discharge receipt"))}/>}
   <Btn label={w("Charge request")} icon={<ClipboardList aria-hidden="true"/>} onClick={()=>print("print/charge-requests",w("Service charge request"),{accountId:id})}/></Row>
  {/* What this patient paid in the former system: history, read only when asked for. */}
  {!isCounterSale(a)&&!!patientRefOf(a)&&<FormerPayments patientId={patientRefOf(a)} lang={lang}/>}
  {pr.node}
 </>;
}

/* ------------------------------------------------------------------ Charges */
export function Charges(){
 const w=useW();const f=useFmt();const toast=useToast();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);
 const list=usePaged("worklists/uninvoiced",{},[tick]);
 // Oldest first, 50 at a time: a new patient's charge is far down, so the words typed are also searched on the service.
 const seek=useSeek("charges",[tick]);const seen=oneList(r=>str(r.chargeId),list.items,seek.items);const names=usePatientNames(seen.filter(r=>!r.patientName).map(patientRefOf));
 const st=(r:R)=>str(r.status)==="CALCULATED"?"Captured":stateWord(r.status);
 // The department of the charged item, when the service gives one (hospital codes: shown as stored when the code has no words).
 const opt=useOptionLabel();const dept=(r:R)=>{const k=str(r.departmentCode)||str(r.category);return k?opt(k):"";};
 const cur=str(list.items[0]?.currency);const one=list.items.every(r=>str(r.currency)===cur);const withDept=list.items.some(r=>dept(r));
 const byDept=Object.entries(list.items.reduce<Record<string,number>>((m,r)=>{const k=dept(r)||w("No department");m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{})).sort((a,b)=>b[1]-a[1]);
 const cols:Col<R>[]=[{t:w("Patient"),f:r=><Who n={nameOf(names,r)} sub={short(r.accountId)}/>,sort:r=>nameOf(names,r)},{t:w("Item"),f:r=>str(r.description)||"—",sort:r=>str(r.description)},
  {t:w("Department"),f:r=>dept(r)||"—",sort:dept},{t:w("Qty"),num:true,f:r=>str(r.quantity)},{t:w("Amount"),num:true,f:r=>f.money(r.amountMinor,r.currency),sort:r=>numv(r.amountMinor)},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 return <Page>
  <Head icon={<ClipboardList/>} title={w("Charges")} sub={w("Captured by departments, then posted to the account")}/>
  {list.failure&&<Note tone="urg">{w(readFailed(list.failure))}</Note>}
  <List label={w("Charges")} loading={list.loading} rows={seen} seek={{onQ:seek.onQ,q:seek.q,hit:r=>seek.items.some(x=>x.chargeId===r.chargeId),busy:seek.busy,failed:!!seek.failure,more:seek.more}} total={Math.max(list.total,seen.length)} cols={cols} rowKey={r=>str(r.chargeId)} search={r=>nameOf(names,r)+" "+str(r.description)} more={list.more}
   chips={["Captured","Posted","Reversed"].map(k=>({key:k,label:w(k)}))} chipOf={r=>[st(r)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}}
   panel={r=><ChargePanel key={str(r.chargeId)} r={r} name={nameOf(names,r)} open={open} setOpen={setOpen} done={m=>{setTick(x=>x+1);toast.show(m);}}/>}/>
  <ChargeExtras rows={list.items} names={names} done={m=>{setTick(x=>x+1);toast.show(m);}}/>
  <Grid2 insight>
   <Chart title={w("Charges by department")} sub={w("Amount")}><HBars rows={one&&withDept?byDept:[]} fmt={n=>f.money(n,cur)} none={list.items.length&&!withDept?w("Not available yet: a charge keeps no department."):w("Nothing yet")}/></Chart>
   <Chart title={w("Charges by state")} sub={w("Number")}><HBars rows={Object.entries(list.items.reduce<Record<string,number>>((m,r)=>{const k=w(str(r.status)==="CALCULATED"?"Captured":stateWord(r.status));m[k]=(m[k]??0)+1;return m;},{}))} fmt={String} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
/** One captured charge: post it, reverse it with a reason, or ask for a discount. A charge is never edited, and one with a discount still waiting is
 * not posted. */
function ChargePanel({r,name,open,setOpen,done}:{r:R;name:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits}=useBilling();const flow=useBillingFlow();
 const acct=useGet<R>("accounts/"+str(r.accountId)).data;const ch=listOf(acct?.charges).find(x=>str(x.chargeId)===str(r.chargeId))??{};
 const st=str(r.status)==="CALCULATED"?"Captured":stateWord(r.status);const cur=str(r.currency);const q=numv(r.quantity)||1;
 // The version of the charge comes with its account. On a slow line a person can press before that is read: it is then read first, because a missing
 // version was refused as "A colleague has just changed this entry".
 const v=async()=>{if(ch.version!=null)return numv(ch.version);const now=await call<R>("GET","accounts/"+str(r.accountId));return numv(now.ok?listOf(now.data?.charges).find(x=>str(x.chargeId)===str(r.chargeId))?.version:0);};
 const post:Act={id:"post",label:w("Post"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:post")||flow.can("m19:capture")?undefined:w("Your job does not post charges."),
  form:{title:w("Post this charge"),ok:w("Post"),info:w("Once posted it counts on the account and in the books."),fields:[{k:"c",label:w("The service was given"),type:"check"}],
   run:async()=>{if(str(ch.discountRequestStatus)==="PENDING")return w("A discount is waiting on this charge");const x=await call("POST","charges/"+str(r.chargeId)+"/post",{body:{expectedVersion:await v()}});if(!x.ok)return refusal(w,x.code);done(w("Saved"));return "";}}};
 const rev:Act={id:"rev",label:st==="Captured"?w("Remove"):w("Reverse"),icon:<Undo2 aria-hidden="true"/>,disabled:flow.can("m19:reverse_charge")?undefined:w("Your job does not reverse charges."),
  form:{title:w("Reverse this charge"),ok:w("Reverse"),icon:<Undo2 aria-hidden="true"/>,info:w("It stays on record with your name and the reason."),
   // The service keeps the reason as written text: it is shown and sent in the language of the page, as the reason of a refund is.
   fields:[{k:"why",label:w("Why"),type:"select",options:["Entered by mistake","Service not done","Wrong patient"].map(x=>({v:x,l:w(x)}))}],
   run:async o=>{const x=await call("POST","charges/"+str(r.chargeId)+"/reverse",{body:{reason:w(o.why),expectedVersion:await v()}});if(!x.ok)return refusal(w,x.code);done(sentOrSaved(w,x.data));return "";}}};
 const disc:Act={id:"cdisc",label:w("Discount"),icon:<Percent aria-hidden="true"/>,disabled:flow.can("m19:capture")?undefined:w("Your job does not capture charges."),
  form:{title:w("Ask for a discount on this charge"),ok:w("Send"),icon:<Send aria-hidden="true"/>,fields:[{k:"amt",label:w("Amount"),type:"money"},{k:"why",label:w("Reason"),type:"area"}],
   run:async o=>{const m=toMinor(o.amt,decimalsFor(digits,cur));if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");if(m.minor>numv(r.amountMinor))return w("No more than the charge");
    const x=await call("POST","charges/"+str(r.chargeId)+"/discount",{body:{discountMinor:m.minor,basisRef:o.why.trim(),expectedVersion:await v()}});if(!x.ok)return refusal(w,x.code);done(w("Saved"));return "";}}};
 return <>
  <Who n={name} sub={short(r.accountId)}/>
  <KV rows={[[w("Item"),str(r.description)||"—"],[w("Quantity"),str(r.quantity)],[w("Unit price"),f.money(Math.round(numv(r.amountMinor)/q),cur)],[w("Total"),f.money(r.amountMinor,cur)],[w("State"),<Badge key="s" s={st}/>],[w("From"),f.day(r.createdAt)+" "+f.time(r.createdAt)],...(str(ch.notes)?[[w("Notes"),str(ch.notes)] as [string,string]]:[])]}/>
  <Actions items={[st==="Captured"&&post,st==="Captured"&&disc,st!=="Reversed"&&rev]} open={open} setOpen={setOpen} onDone={done}/>
 </>;
}

/* ------------------------------------------------------------------ Invoices */
export function Invoices(){
 const view=useStartView();
 const w=useW();const f=useFmt();const toast=useToast();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);
 const list=usePaged("invoices",{},[tick]);const seek=useSeek("invoices",[tick]);
 // The list is read 50 at a time. What still needs work (drafts, unpaid and disputed invoices) is read in full, so that the counts and the filters are right from the 51st invoice on.
 const drafts=usePaged("invoices",{status:"DRAFT"},[tick],200),unpaid=usePaged("invoices",{status:"ISSUED"},[tick],200);
 const dsp=useGet<R[]>("disputes",undefined,[tick]);const openIds=[...new Set(listOf(dsp.data).filter(x=>str(x.status)==="OPEN").map(x=>str(x.invoiceId)))];
 const read=oneList(i=>str(i.invoiceId),list.items,drafts.items,unpaid.items);const have=new Set(read.map(i=>str(i.invoiceId)));
 // A dispute can also be on a paid invoice further down: those few are read one by one.
 const far=list.loading||drafts.loading||unpaid.loading?"":openIds.filter(x=>!have.has(x)).slice(0,20).join(",");const [farRows,setFarRows]=useState<R[]>([]);
 useEffect(()=>{if(!far){setFarRows([]);return;}let live=true;void Promise.all(far.split(",").map(x=>call<R>("GET","invoices/"+x))).then(rs=>{if(live)setFarRows(rs.flatMap(r=>r.ok&&r.data?[r.data]:[]));});return()=>{live=false;};},[far,tick]);
 const seen=oneList(i=>str(i.invoiceId),read,farRows,seek.items);
 // Every invoice shown has its patient's name: only the first 100 were asked for, so a disputed invoice, read last, stayed without one.
 const names=usePatientNames(seen.filter(r=>!r.patientName).map(patientRefOf),SEARCH_ROWS);const payers=usePayers();
 const st=invoiceState;const rows=list.items;const cur=str(rows[0]?.currency);const one=rows.every(i=>str(i.currency)===cur);
 const oneCur=unpaid.items.every(i=>str(i.currency)===str(unpaid.items[0]?.currency));const plus=(p:typeof drafts)=>p.items.length+(p.more.has?"+":"");
 const cols:Col<R>[]=[{t:w("Invoice"),f:i=><b>{str(i.invoiceNumber)||short(i.invoiceId)}</b>,sort:i=>str(i.invoiceNumber)},{t:w("Patient"),f:i=><Who n={nameOf(names,i)}/>,sort:i=>nameOf(names,i)},
  {t:w("Billed to"),f:i=>str(i.billToPayerRef)?payers.name(i.billToPayerRef):numv(i.payerAllocatedMinor)>0?w("Patient and payers"):w("Patient")},{t:w("Amount"),num:true,f:i=>f.money(i.totalMinor,i.currency),sort:i=>numv(i.totalMinor)},{t:w("State"),f:i=><Badge s={st(i)}/>,sort:i=>st(i)}];
 return <Page>
  <Head icon={<FileText/>} title={w("Invoices")} sub={w("Draft, issue, dispute, cancel")}/>
  <Kpis items={[{t:w("Drafts"),v:drafts.loading||drafts.failure?"—":plus(drafts),icon:<Pencil/>},
   {t:w("Issued, unpaid"),v:unpaid.loading||unpaid.failure||unpaid.more.has||!oneCur?"—":f.money(unpaid.items.reduce((s,i)=>s+numv(i.patientDueMinor),0),str(unpaid.items[0]?.currency)||cur),icon:<Clock/>,tone:"warn"},
   {t:w("Disputed"),v:dsp.data===undefined?"—":String(openIds.length),icon:<MessageSquareWarning/>,tone:"urg"}]}/>
  {list.failure&&<Note tone="urg">{w(readFailed(list.failure))}</Note>}
  <List label={w("Invoices")} loading={list.loading} startChip={({draft:"Draft",disputed:"Disputed"} as Record<string,string>)[view]} rows={seen} seek={{onQ:seek.onQ,q:seek.q,hit:i=>seek.items.some(x=>x.invoiceId===i.invoiceId),busy:seek.busy,failed:!!seek.failure,more:seek.more}} total={Math.max(list.total,seen.length)} cols={cols} rowKey={i=>str(i.invoiceId)} search={i=>str(i.invoiceNumber)+" "+nameOf(names,i)} more={list.more}
   chips={["Draft","Issued","Disputed","Paid","Cancelled"].map(k=>({key:k,label:w(k)}))} chipOf={i=>[st(i)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}}
   panel={i=><InvoicePanel key={str(i.invoiceId)} i={i} payers={payers} name={nameOf(names,i)} open={open} setOpen={setOpen} done={m=>{setTick(x=>x+1);toast.show(m);}}/>}/>
  <Grid2 insight>
   <Chart title={w("Invoiced, by state")} sub={w("Amount")}><Donut rows={one?Object.entries(rows.reduce<Record<string,number>>((m,i)=>{const k=w(st(i));m[k]=(m[k]??0)+numv(i.totalMinor);return m;},{})):[]} label={w("Invoices by state")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart>
   <Chart title={w("By payer")} sub={w("Amount")}><HBars rows={one?([[w("Patient"),rows.reduce((s,i)=>s+numv(i.totalMinor)-numv(i.payerAllocatedMinor),0)],[w("Payers"),rows.reduce((s,i)=>s+numv(i.payerAllocatedMinor),0)]] as [string,number][]).filter(x=>x[1]>0):[]} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
/** The drawn invoice words: a settled invoice is Paid, and one with an open dispute is Disputed. */
function invoiceState(i:R){const s=str(i.status);return i.disputeOpen===true&&s!=="CANCELLED"?"Disputed":s==="SETTLED"?"Paid":stateWord(s);}
/** One invoice with its disputes and credit notes, and the steps its state allows. */
function InvoicePanel({i,payers,name,open,setOpen,done}:{i:R;payers:ReturnType<typeof usePayers>;name:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,currencyName}=useBilling();const flow=useBillingFlow();const pr=usePrint();const dir=useStaffDirectory();const setting=useSetting();const [tick,setTick]=useState(0);const settles=flow.can("m19:payer");const [chosenAction,setAllocAction]=useState("SETTLE");const [splitPayer,setSplitPayer]=useState("");const allocAction=settles||chosenAction!=="SETTLE"?chosenAction:"RELEASE";
 const id=str(i.invoiceId);const d=useGet<R>("invoices/"+id,undefined,[tick]).data??i;const disputes=listOf(useGet<R[]>("disputes",{invoiceId:id},[tick]).data);
 const systems=useGet<R[]>("config/system-accounts");
 const creditNotes=listOf(useGet<R[]>("invoices/"+id+"/credit-notes",undefined,[tick]).data);
 const openDispute=disputes.find(x=>str(x.status)==="OPEN");const st=stateWord(d.status);const cur=str(d.currency);const dec=decimalsFor(digits,cur);
 const ok=(m:string)=>{setTick(x=>x+1);done(m);};
 const post=async(path:string,body:Record<string,unknown>={})=>{const r=await call("POST",path,{body});if(!r.ok)return refusal(w,r.code);ok(sentOrSaved(w,r.data));return "";};
 // The payer comes from the insurers of the insurance service; its name can be typed only while that list cannot be read.
 const payerField=(label:string)=>payers.active.length?{k:"p",label,type:"select" as const,options:payers.active}:{k:"p",label,type:"text" as const};
 // The claim the share belongs to: picked from the patient's open claims, so the insurer's money or a write-off finds the share again. While no
 // claim can be shown, the reference is typed (its full number).
 const claims=useIns(patientRefOf(d)?"claims":null,{limit:100,patientRef:str(d.patientRef)}).rows.filter(x=>!["CANCELLED","SETTLED"].includes(str(x.status)));
 const claimField={k:"cl",label:w("Claim reference"),optional:true,...(claims.length?{type:"select" as const,options:claims.map(x=>({v:str(x.id),l:short(x.id)+" · "+payers.name(x.payer_id)+" · "+f.money(x.total_minor,x.currency)}))}:{type:"text" as const})};
 // A share without a claim is not counted as cover (PaymentClearance): the departments go on asking for the payment. Said before it is saved.
 const claimMissing=(v:Record<string,string>)=>v.cl?.trim()?null:<Note tone="warn">{w("Without a claim reference this share does not release the patient: the consultation, laboratory, imaging and pharmacy still wait for the payment. Give the claim reference to release them.")}</Note>;
 // One of the two is shown (setting invoice_cancellation_needs_request, default 0 as drawn): cancel now, or ask a second person on Approvals.
 const cancelByRequest=numv(setting("invoice_cancellation_needs_request"))===1;
 // A share other than the agreed one needs the right to approve credit and a reason; the service refuses it otherwise (AgreedShare).
 const whyField=flow.can("m19:coverage_approve")?[{k:"why",label:w("Reason, if the share is not the agreed one"),type:"area" as const,optional:true}]:[];
 // The service refuses a share from a job without the right (BillingService.requireShare): the button says so before the form is filled in.
 const alloc:Act={id:"alloc",label:w("Allocate to payer"),icon:<Split aria-hidden="true"/>,disabled:flow.can("m19:payer")||flow.can("m19:payer_share")?undefined:w("Your job does not allocate to payers."),
  form:{title:w("Allocate to a payer"),ok:w("Allocate"),fields:[payerField(w("Payer")),{k:"n",label:w("Amount"),type:"money"},claimField,...whyField],live:claimMissing,
   run:async o=>{const m=toMinor(o.n,dec);if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");if(m.minor>numv(d.patientDueMinor))return w("No more than")+" "+f.money(d.patientDueMinor,cur);return post("invoices/"+id+"/allocations",{payerRef:o.p.trim(),amountMinor:m.minor,claimRef:o.cl.trim()||undefined,reason:o.why?.trim()||undefined});}}};
 const allocRows=listOf(d.allocations).filter(x=>str(x.status)==="ALLOCATED");
 const release:Act={id:"release",label:w("Settle or release"),icon:<CheckCheck aria-hidden="true"/>,disabled:flow.can("m19:payer")||flow.can("m19:payer_share")?undefined:w("Your job does not allocate to payers."),
  form:{title:w("Settle or release an allocation"),ok:w("Save"),icon:<CheckCheck aria-hidden="true"/>,
   onChange:(key,v)=>{if(key==="act")setAllocAction(v);},
   fields:[{k:"al",label:w("Allocation"),type:"select",options:allocRows.map(x=>({v:str(x.allocationId),l:payers.name(x.payerRef)+" · "+f.money(x.amountMinor,cur)}))},
    {k:"act",label:w("What happened"),type:"select",options:[...(settles?[{v:"SETTLE",l:w("Payer paid")}]:[]),{v:"RELEASE",l:w("Release back to the patient")},...(settles?[{v:"WRITEOFF",l:w("Write off")}]:[])],def:settles?"SETTLE":"RELEASE"},
    ...(allocAction==="SETTLE"?[{k:"ref",label:w("Reference"),type:"text" as const}]:[{k:"why",label:w("Reason"),type:"area" as const}])],
   run:async o=>{const path=o.act==="SETTLE"?`invoices/${id}/allocations/${o.al}/settle`:o.act==="RELEASE"?`invoices/${id}/allocations/${o.al}/release`:`invoices/${id}/allocations/${o.al}/write-off`;
    const body=o.act==="SETTLE"?{settlementRef:o.ref.trim()}:{reason:o.why.trim()};
    const r=await call("POST",path,{body});if(!r.ok)return refusal(w,r.code);ok(w("Saved"));return "";}}};
 const issue:Act={id:"issue",label:w("Issue"),icon:<Send aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:issue")?undefined:w("Your job does not issue invoices. A billing officer or the finance manager issues this one."),
  form:{title:w("Issue this invoice"),ok:w("Issue"),info:w(d.ownDecisionAllowed!==true?"The person who drafted it cannot issue it.":d.draftedByMe===true?"You decide your own request: this hospital allows one person":"This hospital allows the person who drafted it to issue it."),fields:[{k:"c",label:w("I have checked the lines"),type:"check"}],run:async()=>post("invoices/"+id+"/issue")}};
 // The share comes from the agreement with the insurer; another figure can be typed, and the form then says that it differs.
 const agreedPct=payers.agreed(splitPayer);
 const split:Act={id:"payer",label:w("Payers"),icon:<Split aria-hidden="true"/>,disabled:!flow.can("m19:payer")&&!flow.can("m19:payer_share")?w("Your job does not allocate to payers."):str(d.status)==="DRAFT"?w("Issue the invoice first, then split it between payers."):undefined,
  form:{title:w("Split between payers"),ok:w("Save split"),icon:<Split aria-hidden="true"/>,
   info:w("The payer's share is a percentage of the invoice total. The rest stays with the patient."),
   fields:[payerField(w("Insurer")),{k:"pct",label:w("Insurer pays (%)"),type:"text",def:agreedPct===null?"":String(agreedPct)},claimField,...whyField],
   onChange:(key,v)=>{if(key==="p")setSplitPayer(v);},
   live:v=><>{claimMissing(v)}{!v.p||!payers.active.length?null:agreedPct===null?<Note tone="warn">{w("No share is agreed with this insurer yet. Check the contract before you type one.")}</Note>:v.pct&&Number(v.pct)!==agreedPct?<Note tone="warn">{w("This is not the share agreed with the insurer:")} {agreedPct}%</Note>:null}</>,
   run:async o=>{const pct=Number(o.pct);if(!Number.isFinite(pct)||pct<=0||pct>100)return w("Fill in:")+" "+w("Insurer pays (%)");
    const r=await call("POST",`invoices/${id}/allocations/percent`,{body:{payerRef:o.p.trim(),percentBp:Math.round(pct*100),claimRef:o.cl.trim()||undefined,reason:o.why?.trim()||undefined}});
    if(!r.ok)return refusal(w,r.code);ok(sentOrSaved(w,r.data));return "";}}};
 const dispute:Act={id:"dispute",label:w("Dispute"),icon:<MessageSquareWarning aria-hidden="true"/>,disabled:flow.can("m19:dispute")?undefined:w("Your job does not record disputes."),
  form:{title:w("Record a dispute"),ok:w("Record"),fields:[{k:"why",label:w("What the patient disputes"),type:"area"}],run:async o=>post("invoices/"+id+"/disputes",{reason:o.why.trim()})}};
 const resolve:Act={id:"resolve",label:w("Resolve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:dispute_resolve")?undefined:w("Your job does not resolve disputes."),
  form:{title:w("Resolve the dispute"),ok:w("Resolve"),info:w("Not by the person who raised it."),fields:[{k:"r",label:w("Outcome"),type:"select",options:[{v:"UPHELD",l:w("Upheld")},{v:"REJECTED",l:w("Rejected")}]},{k:"n",label:w("Resolution reference and note"),type:"area"}],
   run:async o=>post("disputes/"+str(openDispute?.disputeId)+"/resolve",{outcome:o.r,resolutionRef:o.n.trim()})}};
 const cancel:Act={id:"icancel",label:w("Cancel"),icon:<X aria-hidden="true"/>,disabled:flow.can("m19:cancel_invoice")?undefined:w("Your job does not cancel invoices."),
  form:{title:w("Cancel this invoice"),ok:w("Cancel invoice"),icon:<X aria-hidden="true"/>,fields:[{k:"why",label:w("Why"),type:"area"}],run:async o=>post("invoices/"+id+"/cancel",{reason:o.why.trim()})}};
 const credit:Act={id:"credit",label:w("Credit note"),icon:<FileMinus aria-hidden="true"/>,disabled:flow.can("m19:cancel_invoice")?undefined:w("Your job does not cancel invoices."),
  form:{title:w("Credit note"),ok:w("Issue credit note"),icon:<FileMinus aria-hidden="true"/>,
   info:w("Reduces what the patient owes. The invoice itself never changes."),
   fields:[{k:"amt",label:w("Amount"),type:"money",def:dec!==null?minorToMajorInput(numv(d.patientDueMinor),dec):undefined},{k:"why",label:w("Reason"),type:"area"}],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");if(m.minor>numv(d.patientDueMinor))return w("No more than")+" "+f.money(d.patientDueMinor,cur);
    const r=await call("POST",`invoices/${id}/credit-note`,{body:{amountMinor:m.minor,reason:o.why.trim()}});
    if(!r.ok)return refusal(w,r.code);ok(sentOrSaved(w,r.data));return "";}}};
 const cancelReq:Act={id:"cancelreq",label:w("Request cancellation"),icon:<X aria-hidden="true"/>,disabled:flow.can("m19:cancel_invoice")?undefined:w("Your job does not cancel invoices."),
  form:{title:w("Ask for this invoice to be cancelled"),ok:w("Send for approval"),icon:<X aria-hidden="true"/>,
   info:w("A second person decides on Approvals. Nothing changes until they approve."),
   fields:[{k:"why",label:w("Reason"),type:"area"}],
   run:async o=>{const r=await call("POST",`invoices/${id}/cancellation-requests`,{body:{reason:o.why.trim()}});
    if(!r.ok)return refusal(w,r.code);ok(w("Saved"));return "";}}};
 const lines=listOf(d.lines);
 // Who is billed, by name: the insurers with a share of the invoice, and the patient while something is left to the patient.
 const shares=[...new Set(listOf(d.allocations).filter(x=>["ALLOCATED","SETTLED"].includes(str(x.status))).map(x=>payers.name(x.payerRef)))];
 const billedTo=shares.length?[...shares,...(numv(d.patientDueMinor)>0?[w("Patient")]:[])].join(" · "):str(d.billToPayerRef)?payers.name(d.billToPayerRef):w("Patient");
 // The legal foot of the paper is French, as drawn; the account is the hospital's own patient account.
 const major=dec===null?null:numv(d.totalMinor)/Math.pow(10,dec);
 const receivable=str(listOf(systems.data).find(x=>str(x.role)==="PATIENT_RECEIVABLE"&&str(x.status)==="ACTIVE")?.account_code);
 return <>
  <Who n={name} sub={str(d.invoiceNumber)}/>
  <div className={"rsheet cx-receipt"}><Brand title="FACTURE · INVOICE" no={str(d.invoiceNumber)||short(id)} at={f.day(d.issuedAt??d.createdAt)}/>
   <div className="cx-meta"><span>Patient</span><b>{name}</b><span>Payeur</span><b>{billedTo}</b></div>
   <Items rows={lines.map(l=>({key:str(l.lineNo),n:str(l.description),q:str(l.quantity),p:f.bare(numv(l.quantity)?Math.round(numv(l.netMinor)/numv(l.quantity)):l.netMinor,cur),amt:f.bare(numv(l.netMinor)+numv(l.taxMinor),cur)}))}/>
   <div className="cx-total"><span>TOTAL ({cur})</span><b>{f.bare(d.totalMinor,cur)}</b></div>
   {major!==null&&Number.isInteger(major)&&<p className="cx-words">Arrêtée à la somme de <b>{frenchWords(major)} {currencyName(cur)||cur}</b>. TVA : {numv(d.taxMinor)>0?f.money(d.taxMinor,cur):"exonérée (soins médicaux)"}.{receivable?" Compte client "+receivable+".":""}</p>}</div>
  <Amount label={w("Patient")}>{f.money(d.patientDueMinor,cur)}</Amount>
  <KV rows={[[w("State"),<Badge key="s" s={invoiceState({...d,disputeOpen:!!openDispute||d.disputeOpen===true})}/>],[w("Drafted by"),dir.find(str(d.draftedBy))?.displayName||(d.draftedByMe===true?w("You"):"—")],...(openDispute?[[w("Note"),str(openDispute.reason)] as [string,string]]:[])]}/>
  {listOf(d.allocations).map(x=><Line key={str(x.allocationId)} a={payers.name(x.payerRef)+" · "+w(stateWord(x.status))} b={f.money(x.amountMinor,cur)}/>) }
  {creditNotes.map(x=><Line key={str(x.creditNoteId)} a={w("Credit note")+" "+str(x.creditNoteNumber)+" · "+str(x.reason)} b={"− "+f.money(x.amountMinor,cur)}/>)}
  <Actions items={[st==="Issued"&&alloc,listOf(d.allocations).some(x=>str(x.status)==="ALLOCATED")&&release,st==="Draft"&&issue,(st==="Draft"||st==="Issued")&&split,st==="Issued"&&!openDispute&&dispute,
   !!openDispute&&resolve,cancelByRequest?(st==="Draft"||st==="Issued")&&cancelReq:st!=="Cancelled"&&cancel,st==="Issued"&&numv(d.patientDueMinor)>0&&credit]} open={open} setOpen={setOpen} onDone={ok}/>
  <Row><Btn label={w("Print invoice")} icon={<Printer aria-hidden="true"/>} disabled={["DRAFT","CANCELLED"].includes(str(d.status))} reason={str(d.status)==="DRAFT"?w("Issue the invoice first, then print it."):w("A cancelled invoice is not printed.")} onClick={()=>void pr.print("print/invoices/"+id,w("Hospital invoice")).then(e=>{if(e)done(refusal(w,e));})}/>
   <RecordLink href={recordPath("invoice",id)} label={w("Open record")}/></Row>
  {pr.node}
 </>;
}

/** EXTRA["Patient accounts"]: the folio figures, "Folios and clearance" with its chips, Credit or exemption and Verify funds. */
function FolioExtras({accounts,chosen,debt,rowName,done}:{accounts:R[];chosen:string|null;debt:R[];rowName:(a:R)=>string;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const [chip,setChip]=useState("All");const [open,setOpen]=useState<string|null>(null);const [busy,setBusy]=useState("");
 const setting=useSetting();const keepsTriage=Array.isArray(setting("account_visit_kinds"));const tenders=useTenders();
 // Verify funds: the payments of the chosen account that nobody checked yet. An answer for an account chosen earlier is dropped.
 const [toCheck,setToCheck]=useState<{acct:string;rows:R[]}>({acct:"",rows:[]});const asked=useRef("");
 // Deposits received without cash wait for the same check as payments; each row says which of the two it is.
 const unverified=(x:R):R[]=>[...listOf(x.unverifiedPayments).map(p=>({...p,checkId:str(p.paymentId)})),
  ...listOf(x.unverifiedDeposits).map(d=>({...d,checkId:str(d.depositId),deposit:true}))];
 const readUnverified=async(acct:string)=>{asked.current=acct;setToCheck({acct,rows:[]});if(!acct)return;
  const x=await call<R>("GET","accounts/"+acct+"/clearance");if(x.ok&&asked.current===acct)setToCheck({acct,rows:unverified(x.data)});};
 const cur=str(debt[0]?.currency);const one=debt.every(d=>str(d.currency)===cur);const sum=(k:string)=>one?f.money(debt.reduce((s,d)=>s+numv(d[k]),0),cur):"—";
 const out=(d:R)=>numv(d.outstandingDebtMinor??numv(d.unbilledWipMinor)+numv(d.billedDueMinor));
 const open_=(d:R)=>numv(d.unbilledWipMinor)+numv(d.draftedMinor);// a draft bill is not issued yet: not billed, as at the cashier desk
 /** May leave, or owes nothing: for a patient in a bed it is the answer the ward and the desk get. */
 const stay=(d:R)=>dischargeStatus(d,lang),free=(d:R)=>stay(d)?.done??d.cleared===true;
 const shown=debt.filter(d=>chip==="All"||chip==="Inpatients"&&d.isAdmitted===true||chip==="Not cleared"&&!free(d)||chip==="Credit balance"&&out(d)<numv(d.depositsHeldMinor));
 // The accounts of the list above, with what a search there found, so an account beyond the first 50 can be chosen too; the opened one is already filled in.
 const acctOpts=accounts.filter(a=>str(a.status)==="OPEN").map(a=>({v:str(a.accountId),l:rowName(a)+" · "+short(a.accountId)}));const openAcct=acctOpts.find(o=>o.v===chosen)?.v;
 const clear:Act={id:"clear",label:w("Credit or exemption"),icon:<HeartHandshake aria-hidden="true"/>,disabled:flow.can("m19:coverage_request")?undefined:w("Your job does not ask for credit or exemption."),
  form:{title:w("Credit or exemption for routine clearance"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   info:w("It covers this account only. A patient with another open account needs a request for each."),
   fields:[{k:"p",label:w("Account"),type:"select",options:acctOpts,def:openAcct},{k:"t",label:w("Type"),type:"select",options:[{v:"CREDIT",l:w("Credit")},{v:"EXEMPTION",l:w("Exemption")}]},
    {k:"lim",label:w("Limit"),type:"money",optional:true},{k:"basis",label:w("Basis"),type:"area"},{k:"to",label:w("Valid until"),type:"date"}],
   run:async o=>{const a=accounts.find(x=>str(x.accountId)===o.p);const dec=decimalsFor(digits,str(a?.currency));let lim:number|undefined;
    if(o.t==="CREDIT"){const m=toMinor(o.lim,dec);if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Limit");lim=m.minor;}
    const r=await call("POST","accounts/"+o.p+"/coverages",{body:{kind:o.t,limitMinor:lim,basisRef:o.basis.trim(),validUntil:lastSecondOf(o.to)}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const funds:Act={id:"funds",label:w("Verify funds"),icon:<ShieldCheck aria-hidden="true"/>,disabled:flow.can("m19:payment_verify")?undefined:w("Your job does not check payments."),
  form:{title:w("Verify receipt of funds"),ok:w("Confirm funds received"),
   onChange:(key,v)=>{if(key==="p")void readUnverified(v);},
   fields:[{k:"p",label:w("Account"),type:"select",options:acctOpts},
    ...(toCheck.rows.length>1?[{k:"pay"+toCheck.acct,label:w("Payment"),type:"select" as const,options:toCheck.rows.map(x=>({v:str(x.checkId),
     l:[x.deposit===true?w("Deposit"):"",receiptNo(x.receiptNumber,x.deposit===true),tenders.name(x.tenderCode),f.money(x.amountMinor,accounts.find(a=>str(a.accountId)===toCheck.acct)?.currency),str(x.externalRef)].filter(Boolean).join(" · ")}))}]:[]),
    {k:"ev",label:w("Evidence reference"),type:"text"},
    {k:"tri",label:w("Triage case to link"),type:"text",optional:true,disabled:keepsTriage?undefined:w("Not recorded yet: the check keeps the evidence reference only.")}],
   run:async o=>{const tri=o.tri.trim();if(tri&&!TRIAGE_REF.test(tri))return w("Use letters, numbers and - _ . / : only");
    // Read again: another person may have checked one of them meanwhile.
    const x=await call<R>("GET","accounts/"+o.p+"/clearance");if(!x.ok)return refusal(w,x.code);const un=unverified(x.data);
    if(!un.length)return w("No payment on this account is waiting to be checked");
    const pay=un.length===1&&!o["pay"+o.p]?un[0]:un.find(p=>str(p.checkId)===o["pay"+o.p]);
    if(!pay){setToCheck({acct:o.p,rows:un});return w("Choose the payment to check");}
    const r=await call("POST",pay.deposit===true?"deposits/"+str(pay.checkId)+"/verification":"payments/"+str(pay.checkId)+"/verification",{body:{evidenceRef:o.ev.trim(),...(keepsTriage&&tri?{triageRef:tri}:{})}});if(!r.ok)return refusal(w,r.code);
    setToCheck({acct:"",rows:[]});done(w("Saved"));return "";}}};
 const bedday=async(d:R)=>{setBusy(str(d.accountId));const r=await call("POST","folios/"+str(d.accountId)+"/bed-accrual",{body:{quantity:1}});setBusy("");done(r.ok?w("Saved"):refusal(w,r.code));};
 return <>
  <Kpis items={[{t:w("Admitted"),v:String(debt.filter(d=>d.isAdmitted===true).length),icon:<Bed/>},{t:w("Not yet billed (4181)"),v:one?f.money(debt.reduce((s,d)=>s+open_(d),0),cur):"—",icon:<Hourglass/>},
   {t:w("Billed, due (4111)"),v:sum("billedDueMinor"),icon:<FileText/>,tone:"warn"},{t:w("Deposits held (4191)"),v:sum("depositsHeldMinor"),icon:<PiggyBank/>,tone:"ok"},
   {t:w("Net to collect"),v:one?f.money(debt.reduce((s,d)=>s+netOwed(d),0),cur):"—",icon:<Coins/>,tone:"warn"}]}/>
  <Card title={w("Folios and clearance")}>
   <div className={"cx-chips bare"} role="group" aria-label={w("Folios and clearance")}>{["All","Inpatients","Not cleared","Credit balance"].map(x=><button key={x} type="button" aria-pressed={chip===x} onClick={()=>setChip(x)}>{w(x)}</button>)}</div>
   {shown.length?<table className={"list-rows cx-tb"}><caption className="sr">{w("Folios and clearance")}</caption><thead><tr>{["Patient","Not yet billed","Billed due","Deposits","Cleared",""].map(h=><th key={h} scope="col">{h?w(h):<span className="sr">{w("Action")}</span>}</th>)}</tr></thead>
    <tbody>{shown.map(d=><tr key={str(d.accountId)}><td data-l={w("Patient")}><Who n={str(d.patientName)||"—"} sub={short(d.accountId)}/></td><td data-l={w("Not yet billed")}>{f.money(open_(d),d.currency)}</td>
     <td data-l={w("Billed due")}>{f.money(d.billedDueMinor,d.currency)}</td><td data-l={w("Deposits")}>{f.money(d.depositsHeldMinor,d.currency)}</td><td data-l={w("Cleared")}>{stay(d)?<span className={"pill "+(free(d)?"ok":"warn")}>{stay(d)!.text}</span>:<Badge s={free(d)?"Approved":"Waiting"}/>}</td>
     <td>{d.isAdmitted===true&&<Btn label={w("Post +1 bed day")} icon={<Plus aria-hidden="true"/>} disabled={busy===str(d.accountId)||!flow.can("m19:capture")} reason={flow.can("m19:capture")?w("Working…"):w("Your job does not capture charges.")} onClick={()=>void bedday(d)}/>}</td></tr>)}</tbody></table>
    :<p style={{color:"var(--muted)"}}>{w("No account matches")}</p>}
   <Actions items={[clear,funds]} open={open} setOpen={setOpen} onDone={done}/>
  </Card>
 </>;
}

/** EXTRA["Charges"]: Not yet invoiced (by account) and Could not be priced. */
function ChargeExtras({rows,names,done}:{rows:R[];names:(id:unknown)=>string;done:(m:string)=>void}){
 const flow=useBillingFlow();const payers=usePayers();const setting=useSetting();const [open,setOpen]=useState<string|null>(null);
 const w=useW();const f=useFmt();const unpriced=usePaged("worklists/unpriced");const un2=usePatientNames(unpriced.items.filter(r=>!r.patientName).map(patientRefOf));const opt=useOptionLabel();
 const byAcct=Object.values(rows.reduce<Record<string,{a:R;sum:number;toPost:boolean}>>((m,r)=>{const k=str(r.accountId);m[k]??={a:r,sum:0,toPost:false};m[k].sum+=numv(r.amountMinor);if(str(r.status)!=="POSTED")m[k].toPost=true;return m;},{}));
 // The next step of an account whose charges are all posted. A charge still captured is posted first, in the list above, with its own check.
 const draft=(acct:string):Act=>({...interimAct({w,id:acct,can:flow.can,payers,second:numv(setting("invoice_issue_needs_second_person"))===1,done}),id:"draft"+acct,label:w("Make draft invoice")});
 return <>
  <Card title={w("Not yet invoiced")}>{byAcct.length?<table className={"list-rows cx-tb"}><caption className="sr">{w("Not yet invoiced")}</caption><thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Account")}</th><th scope="col">{w("Amount")}</th>{flow.can("m19:invoice")&&<th scope="col"><span className="sr">{w("Action")}</span></th>}</tr></thead>
   <tbody>{byAcct.map(x=><tr key={str(x.a.accountId)}><td data-l={w("Patient")}><Who n={nameOf(names,x.a)}/></td><td data-l={w("Account")}>{short(x.a.accountId)}</td><td data-l={w("Amount")}>{f.money(x.sum,x.a.currency)}</td>
     {flow.can("m19:invoice")&&<td>{!x.toPost&&<Actions items={[draft(str(x.a.accountId))]} open={open} setOpen={setOpen} onDone={()=>undefined}/>}</td>}</tr>)}</tbody></table>:<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}</Card>
  <QuantityMissing/>
  <Card title={w("Could not be priced")}>{unpriced.items.length?<table className={"list-rows cx-tb"}><caption className="sr">{w("Could not be priced")}</caption><thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Service")}</th><th scope="col">{w("Reason")}</th></tr></thead>
   <tbody>{unpriced.items.map(r=><tr key={str(r.sourceKind)+str(r.sourceRef)}><td data-l={w("Patient")}><Who n={nameOf(un2,r)}/></td><td data-l={w("Service")}>{str(r.sourceLabel)||opt(str(r.sourceKind))}</td><td data-l={w("Reason")}>{!r.reason?w("No approved price yet"):w("Not in the tariff")}</td></tr>)}</tbody></table>:<p style={{color:"var(--muted)"}}>{unpriced.failure?w(readFailed(unpriced.failure)):w("Nothing to show.")}</p>}</Card>
 </>;
}
