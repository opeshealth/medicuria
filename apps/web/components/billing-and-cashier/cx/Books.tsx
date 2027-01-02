"use client";
/**
 * Ledger, Expenses and Bank reconciliation, as drawn (PAGES["Ledger"] (the later, eight-tab definition), ["Expenses"], ["Bank reconciliation"]
 * and their INSIGHT charts of 1-cashier-billing-finance.html). Every figure is the billing service's SYSCOHADA books: entries are only added
 * (a mistake is reversed), a bill is approved by someone other than the person who recorded it, and a closed reconciliation never changes.
 * A drawn step with no server part stays drawn and disabled, its reason readable by screen readers.
 */
import {belowZero} from "../../../lib/status-colours";
import {shortCode,shownPatientNumber} from "../../../lib/registry/patient-number.mjs";
import {DateInput} from "../../ui/DateInput";
import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {ArrowLeftRight,BookOpen,Building2,Calculator,CalendarClock,Download,Eye,FileCheck,FileText,Flag,Landmark,Lock,LockOpen,Plus,Printer,Send,Smartphone,Undo2,Wallet,Checks as CheckCheck,Banknote,X} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {api as insApi} from "../../../lib/insurance/client";
import {exportCutText,exportIsCut} from "../../../lib/billing-and-cashier/ledger-export";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {facilityClock,facilityDayOf,facilityToday,showTime} from "../../../lib/facility-profile";
import {journalItems,toJournalEntry,netOnAccount} from "../../../lib/billing-and-cashier/journal";
import type {JournalEntry} from "../../../lib/billing-and-cashier/journal";
import {useBilling,useBillingFlow} from "../ui";
import {buildConfigBody} from "../../../lib/billing-and-cashier/i18n";
import {Actions,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,KV,Kpis,Line,List,Note,Page,Row,Tabs,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {isCashAccount,isRequest,listOf,moneyAccounts,numv,sentOrSaved,stateWord,str,useAccountMissing,useClosedToMe,useFmt,useGet,usePaged,useStartView,useTenders} from "./data";
import type {Row as R} from "./data";
import {expenseState as st,oneList,sameBill,stillOwed} from "../../../lib/billing-and-cashier/receipt-state";
import {dayAt} from "../../../lib/billing-and-cashier/hospital-day";
import {agesOf,owedByAge,ageLabels} from "../../../lib/billing-and-cashier/hospital-choices";
import {useModuleOn} from "../../../lib/app-shell/viewer-access";
import {refusal} from "./CashierDesk";
import {releaseDepositAct} from "./Deposits";
import {FailedMessages,StoresJournalState} from "./FinanceHandOffs";
import {usePrint} from "./Preview";
import {useW} from "./words";
import {patientRefOf} from "../../../lib/billing-and-cashier/counter-sale";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

const NO_ACCOUNTS="No ledger account is set up yet. The finance manager adds the accounts in Billing setup, Ledger accounts.";

const sumBy=<T,>(rows:T[],key:(r:T)=>string,val:(r:T)=>number)=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+val(r);return m;},{})).sort((a,b)=>b[1]-a[1]);
/** The hospital's day of an entry (one written just after midnight in Douala belongs to the new day), and that day as the hospital writes it. */
const day=(iso:unknown)=>{const s=str(iso);return s.length>10?facilityDayOf(s)??s.slice(0,10):s;};
const written=(iso:unknown)=>{const d=day(iso);return d?showTime(d+"T12:00:00Z",{part:"date"}):"";};
/** The most records a page reads to add up or to tick; past it the page says that it is cut. */
const READ_ALL=2000;
/** One M19 facility setting by key; undefined while it is not read, or while the billing service does not have it yet. */
export function useSetting(){const g=useGet<{settings?:R[]}>("settings");return (key:string)=>(g.data?.settings??[]).find(x=>x.key===key)?.value;}
/** What was taken off a patient's bills: paid, the insurer's part and credit notes. The service's own balance says it whole, so debit less credit is that balance. */
const patientCredit=(r:R)=>r.balanceMinor!=null?numv(r.invoicedMinor)-numv(r.balanceMinor):numv(r.paidMinor)+numv(r.creditedMinor);
/** What a journal is called: the service's own label, or the billing step in words while it gives none. */
function useJournalWords(){const {t}=useBilling();
 return (e:{label?:unknown;kind?:unknown})=>{const l=str(e.label),k=str(e.kind);if(l&&l!==k)return l;const s=t("ledger.kind."+k);return s.startsWith("ledger.kind.")?stateWord(k):s;};}
/** The journal code (OD, CA, BQ ...), or a dash while the service gives only the billing step. */
const codeOf=(e:JournalEntry)=>e.journalCode&&e.journalCode!==str(e.kind)?e.journalCode:"—";

/* ------------------------------------------------------------------ Ledger */
const LEDGER_TABS=["General ledger","Trial balance","Journals","Chart of accounts","Patients, insurers, suppliers","Cash & transfers","Months","Statements"] as const;
type LTab=typeof LEDGER_TABS[number];
const JOURNALS=["OD","AC","BQ","CA","PA","VT","AN"];
export function Ledger(){
 const closed=useClosedToMe();
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();const pr=usePrint();const setting=useSetting();const dir=useStaffDirectory();const wordOf=useJournalWords();
 const [tab,setTab]=useState<LTab>("General ledger");const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);
 const [subKind,setSubKind]=useState("PATIENTS");
 const [from,setFrom]=useState("");const [to,setTo]=useState("");const [acc,setAcc]=useState("");const [cls,setCls]=useState("All");const [jr,setJr]=useState("All");const [sel,setSel]=useState<string|null>(null);
 const [glAt,setGlAt]=useState(0);const [seek,setSeek]=useState<{id:string;day:string;acc:string}|null>(null);const [payers,setPayers]=useState<R[]>([]);
 const range={from:from||undefined,to:to||undefined};
 const coa=useGet<R[]>("config/ledger-accounts",undefined,[tick]);
 const trial=useGet<R[]|{rows?:R[];currency?:string}>("ledger/trial-balance",tab==="Trial balance"?range:undefined,[tick]);
 const journals=usePaged("ledger/journals",tab==="Journals"?range:{},[tick]);
 const stm=useGet<R>("ledger/statements",tab==="Statements"?range:undefined,[tick]);

 const accounts=listOf(coa.data).filter(a=>str(a.status)!=="RETIRED");
 const trialRows=Array.isArray(trial.data)?trial.data:trial.data?.rows??[];
 const cur=str(stm.data?.currency)||(Object.keys(digits).length===1?Object.keys(digits)[0]:str(trialRows[0]?.currency).trim());
 // One currency at a time: two currencies are never added together. o = balance brought forward, d and c = the period, x = closing balance.
 const tb=trialRows.filter(r=>!cur||!str(r.currency)||str(r.currency).trim()===cur).map(r=>{const o=numv(r.openingDebitMinor)-numv(r.openingCreditMinor),d=numv(r.debitMinor),c=numv(r.creditMinor);
  return {code:str(r.accountCode),name:str(r.name??r.accountName),cls:str(r.syscohadaClass)||str(r.accountCode).slice(0,1),kept:r.openingDebitMinor!=null,o,d,c,x:o+d-c};});
 const sub=useGet<{items?:R[];currency?:string;truncated?:boolean}>(tab==="Patients, insurers, suppliers"?"ledger/subledger":null,{kind:subKind,currency:cur||undefined},[tab,subKind,tick]);
 const periods=useGet<{items?:R[];steps?:R[];canLock?:boolean;secondPerson?:boolean}>(tab==="Months"||tab==="Journals"?"ledger/periods":null,undefined,[tab,tick]);
 const transfers=useGet<{items?:R[];canMove?:boolean}>(tab==="Cash & transfers"?"ledger/transfers":null,undefined,[tab,tick]);
 const shiftsNow=useGet<R[]>(tab==="Cash & transfers"?"shifts":null,undefined,[tab,tick]);
 const m=(n:number)=>f.money(n,cur);/* A balance below zero is red with its minus. */const signed=(n:number)=><span className={belowZero(n)}>{m(n)}</span>;const amt=(n:number)=>n?f.bare(n,cur):"";
 const inRange=(e:JournalEntry)=>(!from||day(e.postedAt)>=from)&&(!to||day(e.postedAt)<=to);
 const entries=useMemo(()=>journals.items.map(x=>toJournalEntry(x)),[journals.items]);
 // General ledger: the service gives the balance brought forward, each running balance and the closing one. A service without that read answers 404:
 // the page then adds up the latest entries of the account, as before.
 const glAcc=acc||str(accounts[0]?.code);
 const gl=useGet<R>(tab==="General ledger"&&glAcc&&cur?"ledger/movements/"+glAcc:null,{currency:cur,...range,offset:glAt},[tick]);
 const glOld=useGet<unknown>(tab==="General ledger"&&gl.failure?.status===404?"ledger/journals":null,{accountCode:glAcc},[tick]);
 // An entry opened from the general ledger may be on a page of the journals that is not read yet: it is read by its account and day.
 const sought=useGet<unknown>(seek&&tab==="Journals"&&!entries.some(e=>e.entryId===seek.id)?"ledger/journals":null,seek?{accountCode:seek.acc,from:seek.day,to:seek.day}:undefined,[tick]);
 const openEntry=(id:string,at:string)=>{setSeek({id,day:at,acc:glAcc});setJr("All");setOpen(null);setSel(id);setTab("Journals");};
 const openAccount=(code:string)=>{setAcc(code);setGlAt(0);setOpen(null);setSel(null);setTab("General ledger");};
 // Months: a row without a state is a locked month (the service first listed only those).
 const periodRows=listOf(periods.data?.items);const isLocked=(p:R)=>str(p.state)!=="OPEN"&&p.locked!==false;
 const lockedDay=(d:string)=>periodRows.some(p=>isLocked(p)&&str(p.period)===d.slice(0,7));
 const monthName=(p:string)=>{const [y,n]=p.split("-").map(Number);return new Date(Date.UTC(y,n-1,1)).toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{month:"long",year:"numeric",timeZone:"UTC"});};
 // Insurer names for the insurers' accounts; without them the stored reference is shown.
 const wantPayers=tab==="Patients, insurers, suppliers"&&subKind==="INSURERS";
 useEffect(()=>{if(!wantPayers)return;let live=true;void insApi<R[]>("GET","payers",{query:{limit:100}}).then(r=>{if(live&&r.ok)setPayers(listOf(r.data));});return()=>{live=false;};},[wantPayers]);
 const done=(msg:string)=>{setTick(x=>x+1);toast.show(msg);};
 const ways=useTenders();
 /** A new hospital has no ledger accounts yet: an empty list says what to set up, and who does it. Undefined while the list is still being read. */
 const noAccounts=coa.data&&!accounts.length?w(NO_ACCOUNTS):undefined;
 const accOpts=accounts.map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)}));
 const lineFields=[1,2,3,4].flatMap(k=>[{k:"a"+k,label:w("Line")+" "+k+" "+w("account"),type:"select" as const,options:accOpts,none:noAccounts,optional:k>2},{k:"d"+k,label:w("Debit"),type:"money" as const,optional:true},{k:"c"+k,label:w("Credit"),type:"money" as const,optional:true}]);
 const can=flow.can("m19:post");
 // The service prints for the jobs with the print right only: for the others the button is closed and says why, instead of a refusal after the press.
 const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.");
 const entry:Act={id:"entry",label:w("Manual entry"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:can?undefined:w("Your job does not post to the books."),
  form:{title:w("Manual entry"),ok:w("Post entry"),info:w("Debits must equal credits. A locked month is refused."),
   fields:[{k:"ref",label:w("Reference"),type:"text",optional:true},{k:"dt",label:w("Date"),type:"date",def:facilityToday()},{k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:Object.keys(digits).length===1?Object.keys(digits)[0]:undefined},
    {k:"jr",label:w("Journal"),type:"select",options:JOURNALS.filter(j=>j!=="AN"&&j!=="VT").map(j=>({v:j,l:j})),def:"OD"},{k:"why",label:w("Label"),type:"text"},...lineFields],
   run:async o=>{const dec=decimalsFor(digits,o.cur);const lines:{accountCode:string;debitMinor:number;creditMinor:number}[]=[];
    for(const k of [1,2,3,4]){const a=o["a"+k];if(!a)continue;const d=o["d"+k]?.trim()?toMinor(o["d"+k],dec):{ok:true as const,minor:0};const cr=o["c"+k]?.trim()?toMinor(o["c"+k],dec):{ok:true as const,minor:0};
     if(!d.ok||!cr.ok||d.minor<0||cr.minor<0||(d.minor>0)===(cr.minor>0))return w("Each line is a debit or a credit");lines.push({accountCode:a,debitMinor:d.minor,creditMinor:cr.minor});}
    if(lines.length<2)return w("Two lines at least");const D=lines.reduce((s,l)=>s+l.debitMinor,0),C=lines.reduce((s,l)=>s+l.creditMinor,0);
    if(D!==C)return w("Not balanced:")+" "+w("debit")+" "+f.money(D,o.cur)+", "+w("credit")+" "+f.money(C,o.cur);
    const r=await call("POST","ledger/journals",{body:{journalCode:o.jr,reference:o.ref.trim()||o.jr,postedAt:o.dt+"T12:00:00Z",label:o.why.trim(),currency:o.cur,lines}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 /** The drawn opening balance (capital entry): one account, the amount and the source document. The other side goes to the capital account
  * (SYSCOHADA class 10, the lowest such code in the chart); the journal is OD, posted through the same append-only ledger service. */
 const capital=accounts.map(a=>str(a.code)).filter(c=>/^10/.test(c)).sort()[0];
 const opening:Act={id:"open_bal",label:w("Opening balance"),icon:<Flag aria-hidden="true"/>,disabled:can?undefined:w("Your job does not post to the books."),
  form:{title:w("Opening balance"),ok:w("Post entry"),info:w("Entered once, when the hospital starts. The other side goes to capital."),
   fields:[{k:"a",label:w("Account"),type:"select",options:accOpts.filter(o=>o.v!==capital),none:noAccounts},{k:"n",label:w("Amount"),type:"money"},{k:"why",label:w("Source document"),type:"text"},
    {k:"dt",label:w("Date"),type:"date"},{k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:Object.keys(digits).length===1?Object.keys(digits)[0]:undefined}],
   run:async o=>{if(!capital)return w("No capital account (class 10) in the chart of accounts");
    const acc_=accounts.find(a=>str(a.code)===o.a);if(!acc_)return w("Fill in:")+" "+w("Account");
    const n=toMinor(o.n,decimalsFor(digits,o.cur));if(!n.ok||n.minor<=0)return w("Fill in:")+" "+w("Amount");
    const src=o.why.trim();if(!src)return w("Fill in:")+" "+w("Source document");
    const debit=/ASSET|EXPENSE/.test(str(acc_.accountType??acc_.account_type));
    const lines=debit?[{accountCode:o.a,debitMinor:n.minor,creditMinor:0},{accountCode:capital,debitMinor:0,creditMinor:n.minor}]:[{accountCode:capital,debitMinor:n.minor,creditMinor:0},{accountCode:o.a,debitMinor:0,creditMinor:n.minor}];
    const r=await call("POST","ledger/journals",{body:{journalCode:"OD",reference:src.slice(0,60),postedAt:o.dt+"T12:00:00Z",label:w("Opening balance")+": "+src,currency:o.cur,lines}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const printSt=async(view:string,title:string)=>{const e=await pr.print("print/ledger/statements",title,{view,currency:cur||undefined,...(view==="gl"?{accountCode:glAcc}:{}),from:from?dayAt(from):undefined,until:to?dayAt(to,1):undefined});if(e)toast.fail(refusal(w,e));};
 const exportCsv=async()=>{const r=await call<{items?:R[];truncated?:boolean}>("GET","ledger/export",{query:{currency:cur||undefined,from:from||undefined,to:to||undefined}});
  if(!r.ok){toast.fail(refusal(w,r.code));return;}
  const items=listOf(r.data?.items);if(!items.length){toast.fail(w("Nothing to show."));return;}
  if(exportIsCut(items.length,r.data?.truncated)){toast.fail(exportCutText(lang));return;}
  const cell=(v:unknown)=>`"${str(v).replace(/"/g,'""')}"`;
  const lines=[[w("Date"),w("Journal"),w("Line"),w("Account"),w("Debit"),w("Credit")].map(cell).join(","),...items.map(x=>[str(x.postedAt)?facilityDayOf(str(x.postedAt))+" "+facilityClock(str(x.postedAt)):"",wordOf(x),x.lineNo,x.accountCode,x.debitMinor,x.creditMinor].map(cell).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="ledger-export-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(a.href);done(w("Saved")); };
 const period=<div className="cx-period"><label>{w("From")}<DateInput type="date" className="in" value={from} onChange={e=>{setFrom(e.target.value);setGlAt(0);}}/></label><label>{w("To")}<DateInput type="date" className="in" value={to} onChange={e=>{setTo(e.target.value);setGlAt(0);}}/></label></div>;
 const grid=(head:string[],rows:React.ReactNode[][],cap:string)=><table className="list-rows cx-tb"><caption className="sr">{cap}</caption><thead><tr>{head.map(h=><th key={h} scope="col">{w(h)}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j} data-l={w(head[j])}>{x}</td>)}</tr>)}</tbody></table>;
 let body:React.ReactNode=null;
 if(tab==="General ledger"){let run=0,before=0;let moves:{id:string;at:string;no:string;jr:string;label:string;d:number;c:number;run:number}[]=[];
  const served=gl.data!==undefined&&!gl.failure&&(gl.data.accountCode==null||str(gl.data.accountCode)===glAcc);const total=numv(gl.data?.total),size=numv(gl.data?.limit);
  if(served){before=numv(gl.data?.broughtForwardMinor);moves=listOf(gl.data).map(x=>({id:str(x.journalId),at:day(x.postedAt),no:str(x.entryNumber)||str(x.journalId).slice(0,8),jr:str(x.journalCode)||"—",label:wordOf(x),d:numv(x.debitMinor),c:numv(x.creditMinor),run:numv(x.balanceMinor)}));}
  else{const old=journalItems(glOld.data).map(x=>toJournalEntry(x));before=run=old.filter(e=>from&&day(e.postedAt)<from).reduce((n,e)=>n+netOnAccount(e,glAcc),0);
   moves=old.filter(inRange).sort((x,y)=>str(x.postedAt).localeCompare(str(y.postedAt))).map(e=>{const own=e.lines.filter(l=>l.accountCode===glAcc),d=own.reduce((n,l)=>n+l.debitMinor,0),c=own.reduce((n,l)=>n+l.creditMinor,0);run+=d-c;
    return {id:e.entryId,at:day(e.postedAt),no:e.entryNumber,jr:codeOf(e),label:wordOf(e),d,c,run};});}
  const failed=glOld.failure??(gl.failure&&gl.failure.status!==404?gl.failure:undefined);
  body=<Card><div className="cx-period"><label>{w("Account")}<select className="in" value={glAcc} onChange={e=>{setAcc(e.target.value);setGlAt(0);}}>{accOpts.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}</select></label></div>{period}
   {failed?<Note tone="urg">{w(readFailed(failed))}</Note>:!served&&(gl.loading||glOld.loading)?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>:<>
   {grid(["Date","Entry","Journal","Label","Debit","Credit","Balance"],[["",<b key="b">{w("Brought forward")}</b>,"","","","",signed(before)],
    ...moves.map(x=>[written(x.at),<Btn key="e" label={x.no} icon={<Eye aria-hidden="true"/>} onClick={()=>openEntry(x.id,x.at)}/>,x.jr,x.label,amt(x.d),amt(x.c),signed(x.run)])],w("General ledger"))}
   {served&&(glAt>0||glAt+moves.length<total)&&<div className="cx-pages"><Btn label={w("Previous")} icon={<ChevronLeft aria-hidden="true"/>} disabled={glAt===0||gl.loading} reason={w("This is the first page")} onClick={()=>setGlAt(Math.max(0,glAt-size))}/><span>{moves.length?glAt+1:0}–{glAt+moves.length} {w("of")} {total}</span><Btn label={w("Next")} icon={<ChevronRight aria-hidden="true"/>} disabled={glAt+moves.length>=total||gl.loading} reason={w("This is the last page")} onClick={()=>setGlAt(glAt+moves.length)}/></div>}
   <div className="cx-total"><span>{w("Closing balance")}</span><b>{signed(served?numv(gl.data?.closingMinor):run)}</b></div></>}
   <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("gl",w("General ledger"))}/></Row></Card>;}
 else if(tab==="Trial balance"){const rows=tb.filter(r=>cls==="All"||r.cls===cls);const S=(k:(r:typeof tb[number])=>number)=>rows.reduce((s,r)=>s+k(r),0);
  const cd=S(r=>Math.max(0,r.x)),cc=S(r=>Math.max(0,-r.x));const kept=rows.some(r=>r.kept);
  body=<Card>{period}<div className="cx-chips bare" role="group" aria-label={w("Trial balance")}>{["All","1","4","5","6","7"].map(k=><button key={k} type="button" aria-pressed={cls===k} onClick={()=>setCls(k)}>{k==="All"?w("All classes"):w("Class")+" "+k}</button>)}</div>
   {grid(["Account","Opening debit","Opening credit","Debit","Credit","Closing debit","Closing credit"],[...rows.map(r=>[<span key="a"><Btn label={r.code} icon={<BookOpen aria-hidden="true"/>} onClick={()=>openAccount(r.code)}/> {r.name}</span>,amt(Math.max(0,r.o)),amt(Math.max(0,-r.o)),amt(r.d),amt(r.c),amt(Math.max(0,r.x)),amt(Math.max(0,-r.x))]),
    [<b key="t">{w("Total")}</b>,kept?m(S(r=>Math.max(0,r.o))):"",kept?m(S(r=>Math.max(0,-r.o))):"",m(S(r=>r.d)),m(S(r=>r.c)),m(cd),m(cc)]],w("Trial balance"))}
   {cls==="All"&&tb.length>0&&<Note tone={cd===cc?"ok":"urg"}>{cd===cc?w("Balanced"):w("Not balanced: difference")+" "+m(Math.abs(cd-cc))}</Note>}
   <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("trial",w("Trial balance"))}/></Row></Card>;}
 else if(tab==="Journals"){const extra=seek?journalItems(sought.data).map(x=>toJournalEntry(x)).find(e=>e.entryId===seek.id):undefined;
  const all=extra&&!entries.some(e=>e.entryId===extra.entryId)?[extra,...entries]:entries;const rows=all.filter(e=>(jr==="All"||e.journalCode===jr)&&inRange(e));
  const by=(e:JournalEntry)=>str(e.postedByName??e.createdByName)||dir.find(str(e.postedBy))?.displayName||"—";
  const reversal=(e:JournalEntry)=>all.find(x=>str(x.reversesJournalId)===e.entryId);
  // Why this entry takes no reversing entry, as the service decides it (reversalBlock); a service without that field is read from the entry itself.
  const noReversal=(e:JournalEntry,back:boolean)=>{const b=str(e.reversalBlock);
   if(b==="REVERSED"||back)return "This entry is already reversed.";
   if(b==="IS_REVERSAL"||e.reversesJournalId)return "A reversing entry cannot be reversed. Post a new entry.";
   if(b==="OTHER_DOCUMENT"||(!b&&str(e.kind)&&str(e.kind)!=="MANUAL_JOURNAL"))return "This entry belongs to another document. Correct it there: refund the payment, give the deposit back or cancel the bill.";
   if(b==="SAME_PERSON")return "You posted this entry. Another person must reverse it.";
   return "";};
  const cols:Col<JournalEntry>[]=[{t:w("Entry"),f:e=><><b>{e.entryNumber||e.entryId.slice(0,8)}</b><small>{written(e.postedAt)}</small></>,sort:e=>day(e.postedAt)},{t:w("Journal"),f:codeOf},{t:w("Label"),f:e=><>{wordOf(e)}{reversal(e)&&<> <Badge s="Reversed"/></>}</>},
   {t:w("Amount"),num:true,f:e=>m(e.lines.reduce((s,l)=>s+l.debitMinor,0)),sort:e=>e.lines.reduce((s,l)=>s+l.debitMinor,0)},{t:w("By"),f:by}];
  body=<><Card>{period}<div className="cx-chips bare" role="group" aria-label={w("Journals")}>{["All",...JOURNALS].map(k=><button key={k} type="button" aria-pressed={jr===k} onClick={()=>setJr(k)}>{k==="All"?w("All"):k}</button>)}</div>
   <Actions items={[entry,opening]} open={open} setOpen={setOpen} onDone={done}/></Card>
   <List label={w("Journals")} rows={rows} more={journals.more} cols={cols} rowKey={e=>e.entryId} search={e=>e.entryNumber+" "+wordOf(e)+" "+e.lines.map(l=>l.accountCode).join(" ")} empty={w("No entry")} sel={sel} onSel={setSel}
    panel={e=>{const back=reversal(e);const rev:Act={id:"rev",label:w("Reverse"),icon:<Undo2 aria-hidden="true"/>,disabled:can?undefined:w("Your job does not post to the books."),form:{title:w("Reverse this entry"),ok:w("Post the reversal"),icon:<Undo2 aria-hidden="true"/>,info:w("A mirror entry is posted today. The original never changes."),fields:[{k:"why",label:w("Why"),type:"area"}],run:async o=>{const r=await call("POST","ledger/journals/"+e.entryId+"/reverse",{body:{reason:o.why.trim()}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};return <><h2>{e.entryNumber||e.entryId.slice(0,8)}</h2><KV rows={[[w("Date"),day(e.postedAt)],[w("Journal"),codeOf(e)],[w("Label"),wordOf(e)],[w("Reference"),e.reference||"—"],[w("Posted by"),by(e)],...(back?[[w("Reversed by"),back.entryNumber] as [string,string]]:[])]}/>
     {grid(["Account","Debit","Credit"],e.lines.map(l=>[l.accountCode+" "+(accounts.find(a=>str(a.code)===l.accountCode)?.name??""),amt(l.debitMinor),amt(l.creditMinor)]),e.entryNumber)}
     {(()=>{const why=noReversal(e,!!back);return <><Actions items={[!why&&rev]} open={open} setOpen={setOpen} onDone={done}/>{why&&<Note>{w(why)}</Note>}</>;})()}
     {lockedDay(day(e.postedAt))&&<Note icon={<Lock aria-hidden="true"/>}>{w("This month is locked.")}</Note>}</>;}}/>
   <StoresJournalState onPosted={()=>setTick(x=>x+1)}/><FailedMessages/></>;}
 else if(tab==="Chart of accounts"){
  const newAcc:Act={id:"newacc",label:w("New account"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:!flow.can("m19:config")?w("Your job does not change billing setup."):closed("finance_manager_may_propose_price")?w("The hospital has switched off Propose new for the finance manager"):undefined,
   // The drawn form: number (SYSCOHADA class first), name and kind; the normal side follows the kind. Sent for approval as a ledger-account proposal.
   form:{title:w("New account"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,fields:[{k:"c",label:w("Number (SYSCOHADA class first)"),type:"text"},{k:"n",label:w("Name"),type:"text"},
    {k:"t",label:w("Kind"),type:"select",options:[["ASSET","Asset"],["LIABILITY","Liability"],["EQUITY","Equity"],["REVENUE","Income"],["EXPENSE","Expense"]].map(([v,l])=>({v,l:w(l)}))}],
    run:async o=>{const code=o.c.trim();if(!/^[1-9]\d{1,5}$/.test(code))return w("Digits only, starting with the class");if(accounts.some(a=>str(a.code)===code))return w("That number exists");
     const b=buildConfigBody("ledger-accounts",{code,name:o.n.trim(),accountType:o.t,normalSide:/ASSET|EXPENSE/.test(o.t)?"DEBIT":"CREDIT"});if(!b.ok)return w("Fill in:")+" "+w("Name");
     const r=await call("POST","config/ledger-accounts",{body:b.body});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
  const cols:Col<R>[]=[{t:w("Number"),f:a=><code>{str(a.code)}</code>,sort:a=>str(a.code)},{t:w("Name"),f:a=>str(a.name)},{t:w("Kind"),f:a=>w(stateWord(a.accountType??a.account_type))},
   {t:w("Normal side"),f:a=>w(/ASSET|EXPENSE/.test(str(a.accountType??a.account_type))?"Debit":"Credit")},{t:w("State"),f:a=><Badge s={stateWord(a.status)}/>}];
  body=<><Card><Actions items={[newAcc]} open={open} setOpen={setOpen} onDone={done}/></Card>
   <List label={w("Chart of accounts")} rows={accounts} cols={cols} per={30} rowKey={a=>str(a.code)} search={a=>str(a.code)+" "+str(a.name)} chips={["1","4","5","6","7"].map(k=>({key:"Class "+k,label:w("Class")+" "+k}))} chipOf={a=>["Class "+str(a.code).slice(0,1)]}/></>;}
 else if(tab==="Patients, insurers, suppliers"){const who=subKind==="INSURERS"?"Insurer":subKind==="SUPPLIERS"?"Supplier":subKind==="COUNTER_SALES"?"Counter sale":"Patient";
  // The drawn five columns for the three kinds: debit = what was billed, credit = what was paid, settled or credited. A supplier's draft bills are not in the books.
  const rows=listOf(sub.data?.items).map(r=>subKind==="INSURERS"?{n:str(payers.find(p=>str(p.id)===str(r.payerRef))?.name)||"—",k:str(r.payerRef).length===36?str(r.payerRef).slice(0,8).toUpperCase():str(r.payerRef),d:numv(r.allocatedMinor),c:numv(r.settledMinor)}
   :subKind==="SUPPLIERS"?{n:str(r.vendorName),k:"—",d:numv(r.unpaidMinor)+numv(r.paidMinor),c:numv(r.paidMinor)}
   :{n:str(r.patientName)||"—",k:subKind==="COUNTER_SALES"?"CS-"+shortCode(str(r.patientRef))/* a counter sale, not a patient */:shownPatientNumber(patientRefOf(r)),d:numv(r.invoicedMinor),c:patientCredit(r)});
  const sum=(k:(r:typeof rows[number])=>number)=>rows.reduce((s,r)=>s+k(r),0);
  body=<Card><div className="cx-chips bare" role="group" aria-label={w("Patients, insurers, suppliers")}>{[["PATIENTS","Patients"],["COUNTER_SALES","Counter sales"],["INSURERS","Insurers"],["SUPPLIERS","Suppliers"]].map(([k,l])=><button key={k} type="button" aria-pressed={subKind===k} onClick={()=>setSubKind(k)}>{w(l)}</button>)}</div>
   {sub.data?.truncated===true&&<Note tone="warn">{w("Only the 500 largest balances are shown. The total is the total of these lines, not of the whole book.")}</Note>}
   {sub.failure?<Note tone="urg">{w(readFailed(sub.failure))}</Note>
   :sub.loading&&sub.data===undefined?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>
   :grid([who,"Reference","Debit","Credit","Balance"],[...rows.map(r=>[r.n,r.k,m(r.d),m(r.c),<b key="b">{signed(r.d-r.c)}</b>]),
    [<b key="t">{w("Total")}</b>,"",m(sum(r=>r.d)),m(sum(r=>r.c)),signed(sum(r=>r.d-r.c))]],w(who+"s"))}
   <Row><Btn label={w("Aged balance")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void pr.print("print/aged-balances",w("Aged balance"),{currency:cur||undefined}).then(e=>{if(e)toast.fail(refusal(w,e));})}/></Row></Card>;}
 else if(tab==="Cash & transfers"){const t=(stm.data?.treasury??{}) as R;
  const trs=listOf(transfers.data?.items);const shs=listOf(shiftsNow.data);
  const moneyOpts=moneyAccounts(accounts,ways.active).map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)}));
  // Cash leaves the own open drawer, or it was counted before: only a person with an open shift is asked which.
  const drawer=shs.find(s=>s.mine===true&&str(s.status)==="OPEN");
  const move:Act={id:"transfer",label:w("Move money"),icon:<ArrowLeftRight aria-hidden="true"/>,kind:"p",disabled:transfers.data?.canMove===false?w("Your job is not picked for this step. The control panel says who may."):undefined,
   form:{title:w("Move money"),ok:w("Record transfer"),info:w("Drawer to safe, safe to bank, mobile money to bank. A slip is printed."),
    fields:[{k:"kind",label:w("Kind"),type:"select",options:[{v:"BANK_DEPOSIT",l:w("Deposit to bank")},{v:"INTERNAL_TRANSFER",l:w("Internal transfer")},{v:"PETTY_CASH",l:w("Petty cash")}],def:"INTERNAL_TRANSFER"},
     {k:"from",label:w("From"),type:"select",options:moneyOpts,none:noAccounts},{k:"to",label:w("To"),type:"select",options:moneyOpts,none:noAccounts},
     ...(drawer?[{k:"src",label:w("If it is cash, taken from"),type:"select" as const,options:[{v:"DRAWER",l:w("My open drawer")},{v:"COUNTED",l:w("Cash already counted")}],def:"DRAWER"}]:[]),
     {k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:cur||(Object.keys(digits).length===1?Object.keys(digits)[0]:undefined)},
     {k:"amt",label:w("Amount"),type:"money"},{k:"fee",label:w("Fee"),type:"money",optional:true,def:"0"},{k:"ref",label:w("Slip or transaction number"),type:"text"}],
    run:async o=>{const mm=toMinor(o.amt,decimalsFor(digits,o.cur));if(!mm.ok||mm.minor<=0)return w("Fill in:")+" "+w("Amount");if(o.from===o.to)return w("The two accounts must be different");
     const fm=o.fee&&o.fee.trim()?toMinor(o.fee,decimalsFor(digits,o.cur)):{ok:true as const,minor:0};if(!fm.ok||fm.minor<0||fm.minor>=mm.minor)return w("Fill in:")+" "+w("Fee");
     const r=await call<R>("POST","ledger/transfers",{body:{kind:o.kind,fromAccountCode:o.from,toAccountCode:o.to,amountMinor:mm.minor,currency:o.cur,reference:o.ref.trim(),...(fm.minor>0?{feeMinor:fm.minor}:{}),
      ...(drawer&&o.src!=="COUNTED"&&isCashAccount(ways.active,o.from)?{shiftId:str(drawer.shiftId)}:{})}});if(!r.ok)return refusal(w,r.code);
     if(isRequest(r.data)){done(sentOrSaved(w,r.data));return "";}
     // The money is moved: its slip opens now. A slip that cannot be made never hides that the transfer was saved.
     const small=o.kind==="PETTY_CASH";const p=await pr.print((small?"print/petty-cash-vouchers/":"print/transfer-slips/")+str(r.data.transferId),small?w("Petty cash voucher"):w("Transfer slip"));
     done(p?w("Saved, but the slip was not printed"):w("Saved"));return "";}}};
  const printAct=(aid:string,label:string,icon:React.ReactNode,path:(o:Record<string,string>)=>string,title:string,fields:{k:string;label:string;type:"select"|"datetime";options?:{v:string;l:string}[]}[]):Act=>({id:aid,label:w(label),icon,disabled:noPrint,
   form:{title:w(title),ok:w("Preview and print"),icon:<Printer aria-hidden="true"/>,fields,run:async o=>{if(o.a&&o.b&&Date.parse(o.b)<=Date.parse(o.a))return w("The end is before the start");
    const e=await pr.print(path(o),w(title),o.a?{from:new Date(o.a).toISOString(),until:new Date(o.b).toISOString()}:{});return e?refusal(w,e):"";}}});
  const shiftOpts=shs.map(x=>({v:str(x.shiftId),l:str(x.shiftId).slice(0,8).toUpperCase()+" · "+w(stateWord(x.status))}));
  const cashbook=printAct("cashbook","Cash book",<BookOpen aria-hidden="true"/>,()=>"print/cash-book","Cash book",[{k:"a",label:w("From"),type:"datetime"},{k:"b",label:w("Until"),type:"datetime"}]);
  const countSheet=printAct("countsheet","Count sheet",<Calculator aria-hidden="true"/>,o=>"print/billetage/"+o.s,"Count sheet",[{k:"s",label:w("Shift"),type:"select",options:shiftOpts}]);
  const depSlip=printAct("depslip","Deposit slip",<Landmark aria-hidden="true"/>,o=>"print/deposit-slips/"+o.s,"Deposit slip",[{k:"s",label:w("Shift"),type:"select",options:shiftOpts}]);
  const petty=printAct("petty","Petty cash voucher",<FileText aria-hidden="true"/>,o=>"print/petty-cash-vouchers/"+o.t,"Petty cash voucher",[{k:"t",label:w("Transfer"),type:"select",options:trs.filter(x=>str(x.kind)==="PETTY_CASH").map(x=>({v:str(x.transferId),l:str(x.reference)+" · "+f.money(x.amountMinor,x.currency)}))}]);
  // What was moved, newest first. A slip can be printed again from its row; the petty cash voucher has its own button above.
  const acName=(c:unknown)=>{const a=accounts.find(x=>str(x.code)===str(c));return [str(c),str(a?.name)].filter(Boolean).join(" ");};
  const trCols:Col<R>[]=[{t:w("Date"),f:r=>f.day(r.movedAt),sort:r=>str(r.movedAt)},{t:w("Kind"),f:r=>w(({BANK_DEPOSIT:"Deposit to bank",PETTY_CASH:"Petty cash"} as Record<string,string>)[str(r.kind)]??"Internal transfer")},
   {t:w("From"),f:r=>acName(r.fromAccountCode)},{t:w("To account"),f:r=>acName(r.toAccountCode)},{t:w("Reference"),f:r=>str(r.reference)||"—"},{t:w("Amount"),num:true,f:r=>f.money(r.amountMinor,r.currency),sort:r=>numv(r.amountMinor)},
   {t:w("Action"),f:r=>str(r.kind)!=="PETTY_CASH"&&<Btn label={w("Print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void pr.print("print/transfer-slips/"+str(r.transferId),w("Transfer slip")).then(e=>{if(e)toast.fail(refusal(w,e));})}/>}];
  // One figure per money account (class 5) of the books; the three totals by way of paying while no such account has an entry.
  const money=tb.filter(r=>r.cls==="5");
  body=<><Kpis items={money.length?money.map(r=>({t:r.name||r.code,v:m(r.x),icon:/^57/.test(r.code)?<Banknote/>:/^55/.test(r.code)?<Smartphone/>:<Building2/>})):[{t:w("Cash"),v:stm.failure?"—":m(numv(t.cashOnHandMinor)),icon:<Banknote/>},{t:w("Bank"),v:stm.failure?"—":m(numv(t.bankMinor)),icon:<Building2/>},{t:w("Mobile money"),v:stm.failure?"—":m(numv(t.mobileMoneyMinor)),icon:<Smartphone/>}]}/>
   <Card><Actions items={[move,cashbook,countSheet,depSlip,petty]} open={open} setOpen={setOpen} onDone={done}/></Card>
   {transfers.failure&&<Note tone="urg">{w(readFailed(transfers.failure))}</Note>}
   <List label={w("Money moved")} loading={transfers.loading&&transfers.data===undefined} rows={trs} cols={trCols} rowKey={r=>str(r.transferId)} search={r=>str(r.reference)+" "+acName(r.fromAccountCode)+" "+acName(r.toAccountCode)} empty={w("Nothing yet")}/></>;}
 else if(tab==="Months"){const openMonths=periodRows.filter(p=>!isLocked(p)).map(p=>str(p.period));
  // While the service lists only the locked months, the last twelve calendar months that are not locked are offered.
  const [ty,tm]=facilityToday().split("-").map(Number);
  const choices=openMonths.length?openMonths:Array.from({length:12},(_,k)=>new Date(Date.UTC(ty,tm-1-k,1)).toISOString().slice(0,7)).filter(p=>!lockedDay(p));
  // Who may lock is the hospital's pick (setting month_lock_by); the read says whether this person is picked.
  const mayLock=periods.data?.canLock,notPicked=mayLock===false?w("Your job is not picked for this step. The control panel says who may."):mayLock===undefined&&!can?w("Your job does not post to the books."):undefined;
  const two=periods.data?.secondPerson!==false;
  const lockedMonths=periodRows.filter(isLocked).map(p=>str(p.period));
  const steps=listOf(periods.data?.steps);
  const decide=async(st:R,decision:"CONFIRM"|"REFUSE",note?:string)=>{const r=await call("POST","ledger/period-steps/"+str(st.stepId)+"/decision",{body:{decision,...(note?{note}:{})}});
   if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";};
  const reopen:Act={id:"reopen",label:w("Open a month again"),icon:<LockOpen aria-hidden="true"/>,disabled:notPicked??(lockedMonths.length?undefined:w("No month is locked.")),
   form:{title:w("Open a month again"),ok:w("Ask"),info:w("Another person must confirm. What was posted and the statements already issued stay as they are."),
    fields:[{k:"per",label:w("Month"),type:"select",options:lockedMonths.map(p=>({v:p,l:monthName(p)}))},{k:"why",label:w("Reason"),type:"area"}],
    run:async o=>{if(!o.why?.trim())return w("Fill in:")+" "+w("Reason");const r=await call("POST","ledger/periods/reopen",{body:{period:o.per,reason:o.why.trim()}});if(!r.ok)return refusal(w,r.code);done(w("Sent. Another person must confirm."));return "";}}};
  const refuseStep=(st:R):Act=>({id:"norm"+str(st.stepId),label:w("Refuse"),icon:<X aria-hidden="true"/>,disabled:st.canDecide===true?undefined:st.askedByMe===true?w("You asked: another person decides."):notPicked,
   form:{title:w("Refuse"),ok:w("Refuse"),fields:[{k:"why",label:w("Why"),type:"area"}],run:async o=>o.why?.trim()?decide(st,"REFUSE",o.why.trim()):w("Fill in:")+" "+w("Why")}});
  const lock:Act={id:"lock",label:w("Lock a month"),icon:<Lock aria-hidden="true"/>,kind:"p",disabled:notPicked,
   form:{title:w("Lock a month"),ok:w(two?"Ask":"Lock"),info:w(two?"Another person must confirm the lock. After locking, nothing can be posted or reversed in that month.":"After locking, nothing can be posted or reversed in that month."),
    fields:[{k:"per",label:w("Month"),type:"select",options:choices.map(p=>({v:p,l:monthName(p)}))},{k:"c",label:w("Trial balance checked and reconciliations closed"),type:"check"},{k:"n",label:w("Note"),type:"area",optional:true}],
    run:async o=>{const r=await call<R>("POST","ledger/periods",{body:{period:o.per,note:o.n.trim()||undefined}});if(!r.ok)return refusal(w,r.code);done(w(r.data?.waiting===true?"Sent. Another person must confirm.":"Saved"));return "";}}};
  body=<Card>{periods.failure?<Note tone="urg">{w(readFailed(periods.failure))}</Note>
   :periods.loading&&periods.data===undefined?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>
   :periodRows.length?grid(["Month","State","Entries"],periodRows.map(p=>[monthName(str(p.period)),
     <span key="s"><Badge s={isLocked(p)?"Closed":"Open"}/>{isLocked(p)&&<small> {[dir.find(str(p.lockedBy))?.displayName,f.day(p.lockedAt),str(p.note)].filter(Boolean).join(" · ")}</small>}</span>,
     p.entryCount==null?"—":String(numv(p.entryCount))]),w("Months"))
   :<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}
  <Actions items={[lock,reopen]} open={open} setOpen={setOpen} onDone={done}/>
  {steps.length>0&&<><h3>{w("Locks and openings asked")}</h3>{grid(["Month","Request","Asked by","State","Action"],steps.map(st=>{const waiting=str(st.status)==="ASKED";return [monthName(str(st.period)),
    <span key="k">{w(str(st.kind)==="REOPEN"?"Open again":"Lock")}{str(st.reason)&&<small> · {str(st.reason)}</small>}</span>,
    [dir.find(str(st.askedBy))?.displayName,f.day(st.askedAt)].filter(Boolean).join(" · ")||"—",
    <span key="s"><Badge s={waiting?"Waiting":str(st.status)==="CONFIRMED"?"Approved":"Refused"}/>{!waiting&&<small> {[dir.find(str(st.decidedBy))?.displayName,f.day(st.decidedAt),str(st.decisionNote)].filter(Boolean).join(" · ")}</small>}</span>,
    waiting?<span key="a" className="cx-row"><Btn label={w("Confirm")} icon={<CheckCheck aria-hidden="true"/>} kind="p" disabled={st.canDecide!==true} reason={st.askedByMe===true?w("You asked: another person decides."):notPicked}
      onClick={()=>void decide(st,"CONFIRM").then(e=>{if(e)toast.fail(e);})}/><Actions items={[refuseStep(st)]} open={open} setOpen={setOpen} onDone={done}/></span>:"—"];}),w("Locks and openings asked"))}</>}
  <Note>{w("Year-end closing and the tax return file (DSF) are not available yet.")}</Note></Card>;}
 else{const is=(stm.data?.incomeStatement??{}) as R,bs=(stm.data?.balanceSheet??{}) as R;const lines=(l:unknown)=>listOf(l).map(r=><Line key={str(r.code)+str(r.name)} a={str(r.code)==="RESULT"?w("Result of the period"):str(r.code)+" "+str(r.name)} b={signed(numv(r.amountMinor))}/>);
  // The official SYSCOHADA lines and the VAT card (setting ledger_show_official_layout, default 1); without them the page is the drawn two cards and note.
  const official=setting("ledger_show_official_layout")==null||numv(setting("ledger_show_official_layout"))===1;
  body=<>{period}<Grid2><Card title={w("Bilan · Balance sheet")}><h3>{w("Assets")}</h3>{lines(bs.assets)}<Line a={w("Total assets")} b={m(numv(bs.totalActifMinor))} t/>
    <h3>{w("Equity and debts")}</h3>{lines(bs.liabilitiesAndEquity)}<Line a={w("Total equity and debts")} b={m(numv(bs.totalPassifMinor))} t/>
    <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("bilan",w("Bilan · Balance sheet"))}/></Row></Card>
   <Card title={w("Compte de résultat · Income statement")}><h3>{w("Income")}</h3>{lines(is.revenues)}<Line a={w("Total income")} b={m(numv(is.totalRevenueMinor))} t/>
    <h3>{w("Expenses")}</h3>{lines(is.expenses)}<Line a={w("Total expenses")} b={m(numv(is.totalExpenseMinor))} t/><Line a={w("Result")} b={signed(numv(is.netIncomeMinor))} t/>
    <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("result",w("Compte de résultat · Income statement"))}/></Row></Card></Grid2>
   {!official&&<Note>{w("A simplified layout. The official SYSCOHADA line structure, cash-flow table and notes are not available yet.")}</Note>}
   {official&&(()=>{const sy=(stm.data?.syscohada??{}) as R,bl=(sy.bilan??{}) as R,cr=(sy.compteDeResultat??{}) as R;
     const ol=(l:unknown)=>listOf(l).map(r=><Line key={str(r.ref)} a={str(r.ref)+" "+(lang==="fr"?str(r.labelFr):str(r.labelEn))} b={signed(numv(r.amountMinor))}/>);
     const un=[...listOf(bl.unmappedAccounts as unknown),...listOf(cr.unmappedAccounts as unknown)].map(x=>String(x));
     return <><Grid2><Card title={w("Bilan SYSCOHADA")}><h3>{w("Assets")}</h3>{ol(bl.left)}<Line a={w("Total assets")} b={m(numv(bl.totalActifMinor))} t/>
      <h3>{w("Equity and debts")}</h3>{ol(bl.right)}<Line a={w("Total equity and debts")} b={m(numv(bl.totalPassifMinor))} t/>
      <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("bilan",w("Bilan SYSCOHADA"))}/></Row></Card>
     <Card title={w("Compte de résultat SYSCOHADA")}><h3>{w("Income")}</h3>{ol(cr.left)}<Line a={w("Total income")} b={m(numv(cr.totalIncomeMinor))} t/>
      <h3>{w("Expenses")}</h3>{ol(cr.right)}<Line a={w("Total expenses")} b={m(numv(cr.totalChargesMinor))} t/><Line a={w("Result")} b={m(numv(cr.netResultMinor))} t/>
      <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void printSt("result",w("Compte de résultat SYSCOHADA"))}/></Row></Card></Grid2>
     {un.length>0&&<Note tone="warn">{w("Accounts not mapped to a SYSCOHADA line (Billing setup):")} {un.join(", ")}</Note>}
     {(()=>{const v=(stm.data?.vatSummary??{}) as R;return <Card title={w("VAT position")}><Line a={w("VAT collected (4432)")} b={m(numv(v.tvaCollectedMinor))}/><Line a={w("VAT on purchases (445)")} b={m(numv(v.tvaDeductibleMinor))}/><Line a={w("VAT to pay")} b={m(numv(v.tvaNetPayableMinor))} t/></Card>;})()}</>;})()}</>;}
 const largest=tb.map(r=>[r.code+" "+r.name,Math.abs(r.x)] as [string,number]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8);
 // Money held stands in class 5 or, in another chart of accounts, in the accounts of the ways to pay: the same rule as Move money.
 const isMoney=new Set(moneyAccounts(accounts,ways.active).map(a=>str(a.code)));const held=tb.filter(r=>r.cls==="5"||isMoney.has(r.code)).map(r=>[r.name||r.code,r.x] as [string,number]).filter(x=>x[1]>0);
 return <Page>
  <Head icon={<BookOpen aria-hidden="true"/>} title={w("Ledger")} sub={w("SYSCOHADA books. Entries are never edited: a mistake is reversed.")}><Btn label={w("Export")} icon={<Download aria-hidden="true"/>} onClick={()=>void exportCsv()}/></Head>
  <Tabs label={w("Ledger")} items={LEDGER_TABS.map(k=>({key:k,label:w(k)}))} value={tab} onChange={k=>{setTab(k);setOpen(null);setSel(null);setSeek(null);}}/>
  {(trial.failure||journals.failure)&&<Note tone="urg">{w(readFailed(trial.failure??journals.failure))}</Note>}
  {body}
  <BooksToCheck/>
  <Grid2 insight><Chart title={w("Balances by account")} sub={w("Debit or credit, whichever is larger")}><HBars rows={largest} fmt={m} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Money held")} sub={w("Cash, mobile money, bank")}><Donut rows={held} label={w("Money held")} fmt={m} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {pr.node}{toast.node}
 </Page>;
}

/** What the books still carry from before: bills cancelled with a deposit left on them, and hand entries that stand on another day. Shown only when there is one. */
function BooksToCheck(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const toast=useToast();
 const g=useGet<{depositsOnCancelledBills?:{items?:R[];truncated?:boolean};entriesOnAnotherDay?:{items?:R[];truncated?:boolean}}>("ledger/checks",undefined,[tick]);
 const bills=listOf(g.data?.depositsOnCancelledBills?.items),entries=listOf(g.data?.entriesOnAnotherDay?.items);
 if(g.failure)return <Note tone="warn">{w("The checks of the books could not be read. Reload the page.")}</Note>;
 if(!bills.length&&!entries.length)return toast.node;
 const cut=<Note tone="warn">{w("Only the newest 200 are shown.")}</Note>;
 return <>{bills.length>0&&<Card title={w("Cancelled bills that still hold a deposit")}>
   {g.data?.depositsOnCancelledBills?.truncated===true&&cut}
   {bills.map(b=><div key={str(b.applicationId)}><Line a={w("Bill")+" "+str(b.invoiceNumber)+" · "+w("Deposit")+" "+str(b.depositReceiptNumber)+" · "+f.day(b.cancelledAt)} b={f.money(b.amountMinor,b.currency)}/>
    <Actions items={[releaseDepositAct({w,can:flow.can,applicationId:str(b.applicationId),done:()=>setTick(x=>x+1)})]} open={open} setOpen={setOpen} onDone={()=>toast.show(w("The deposit is off the bill and free again."))}/></div>)}</Card>}
  {entries.length>0&&<Card title={w("Hand entries that stand on another day")}>
   {g.data?.entriesOnAnotherDay?.truncated===true&&cut}
   <p>{w("Written before entries followed their own day. They are not changed: reverse one and write it again if it is in the wrong month.")}</p>
   {entries.map(e=><Line key={str(e.journalId)} a={str(e.entryNumber)+" · "+str(e.label)} b={w("Day given")+" "+str(e.valueDate)+" · "+w("In the books")+" "+str(e.bookDate)}/>)}</Card>}
  {toast.node}</>;
}

/* ------------------------------------------------------------------ Expenses */
/** The drawn Claims page (catalogue screen M20-S05). */
const CLAIMS_PAGE="/workforce/insurance/claim-submission-and-adjudication";
/** Which age of the hospital's list (setting supplier_ageing_days) an unpaid bill has reached: 0 not due yet, then one number per age, the last one open. */
const bandOf=(e:R,limits:number[])=>{const d=str(e.dueDate);if(!d||str(e.status)==="PAID")return 0;const days=Math.floor((Date.now()-new Date(d).getTime())/86400000);if(days<=0)return 0;const i=limits.findIndex(x=>days<=x);return i<0?limits.length+1:i+1;};
export function Expenses(){
 const closed=useClosedToMe();
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();const tenders=useTenders();const pr=usePrint();const setting=useSetting();const claimsOn=useModuleOn("M20");
 const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.");
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 // A bill is booked as owed to the supplier when it is approved, unless the hospital switched that off: then the account is not needed.
 const missing=useAccountMissing("SUPPLIER_PAYABLE"),noSupplier=numv(setting("expense_accrual_on_approve"))===1?missing:undefined;
 // The ages of the supplier bills are the hospital's; 30 and 60 days until the setting is read.
 const agesSet=setting("supplier_ageing_days"),limits=Array.isArray(agesSet)&&agesSet.length?agesSet.map(Number):[30,60];
 const bands=[w("Not due"),...ageLabels(limits,lang==="fr",1)],band=(e:R)=>bands[bandOf(e,limits)];
 const startView=useStartView();
 const list=usePaged("expenses",{},[tick],200);
 // Every bill still to be paid is read apart, so that the ages and the duplicate check never lose the oldest ones.
 const owed=usePaged("expenses",{status:"DRAFT,APPROVED"},[tick],READ_ALL);const twice=useRef("");const chart=useGet<R[]>("config/ledger-accounts");const accounts=listOf(chart.data);
 const rows=oneList(e=>str(e.expenseId),owed.items,list.items).sort((a,b)=>str(b.createdAt).localeCompare(str(a.createdAt)));const cur=str(rows[0]?.currency)||(Object.keys(digits).length===1?Object.keys(digits)[0]:"");
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 // The hospital's own active expense accounts, and its VAT rate in hundredths of a percent (setting expense_vat_rate_bp, 1925 = 19.25%): the rate a
 // bill starts from. Another amount stays possible unless the hospital switched it off (expense_allow_custom_vat). The service checks the tax again.
 const catOpts=accounts.filter(a=>str(a.status)==="ACTIVE"&&str(a.accountType??a.account_type)==="EXPENSE").map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)}));
 const vatBp=numv(setting("expense_vat_rate_bp"));const customVat=setting("expense_allow_custom_vat")==null||numv(setting("expense_allow_custom_vat"))===1;
 const vatOf=(net:number)=>Math.round(net*vatBp/10000);
 const aging=useGet<R>("ledger/aging",{currency:cur||undefined},[tick]);
 const newBill:Act={id:"newex",label:w("New bill"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:!flow.can("m19:post")?w("Your job does not record supplier bills."):closed("finance_manager_may_create_bill")?w("The hospital has switched off New bill for the finance manager"):undefined,
  form:{title:w("Record a supplier bill"),ok:w("Save"),fields:[{k:"v",label:w("Supplier"),type:"text"},{k:"w",label:w("What for"),type:"text"},{k:"amt",label:w("Amount"),type:"money"},{k:"due",label:w("Due date"),type:"date"},
   {k:"sinv",label:w("Supplier invoice number"),type:"text",optional:true},{k:"acc",label:w("Expense account"),type:"select",options:catOpts,none:chart.data?w("No expense account is in use yet. The finance manager adds the accounts in Billing setup, Ledger accounts."):undefined},{k:"bd",label:w("Bill date"),type:"date",def:facilityToday()},
   {k:"vat",label:w("VAT"),type:"select",options:[...(vatBp>0?[{v:"rate",l:lang==="fr"?String(vatBp/100).replace(".",",")+" %":vatBp/100+"%"}]:[]),{v:"none",l:w("Exempt")},...(customVat?[{v:"custom",l:w("Custom")}]:[])],def:vatBp>0?"rate":"none"},
   ...(customVat?[{k:"vatamt",label:w("VAT amount"),type:"money" as const,def:"0",optional:true}]:[])],
   live:o=>{if(o.vat!=="rate")return null;const n=toMinor(o.amt??"",decimalsFor(digits,cur));return n.ok&&n.minor>0?<Line a={w("VAT")} b={f.money(vatOf(n.minor),cur)}/>:null;},
   run:async o=>{const dec=decimalsFor(digits,cur);const n=toMinor(o.amt,dec);const t=o.vat==="custom"?toMinor(o.vatamt||"0",dec):{ok:true as const,minor:o.vat==="rate"&&n.ok?vatOf(n.minor):0};
    if(!n.ok||n.minor<=0)return w("Fill in:")+" "+w("Amount");if(!t.ok||t.minor<0)return w("Fill in:")+" "+w("VAT amount");
    // Two months of rent are two bills: the same number is a duplicate; the same amount without a number only asks again.
    const same=sameBill(rows,{vendor:o.v,number:o.sinv,netMinor:n.minor}),numbered=!!o.sinv.trim()&&str(same?.vendorBillNumber).trim().toLowerCase()===o.sinv.trim().toLowerCase();
    if(same&&numbered)return w("This bill is already recorded");
    const asked=[o.v.trim().toLowerCase(),o.sinv.trim(),n.minor].join("|");
    if(same&&twice.current!==asked){twice.current=asked;return w("A bill of this supplier for the same amount is already recorded. Press again to save it all the same.");}
    const r=await call("POST","expenses",{body:{vendorName:o.v.trim(),billNumber:o.sinv.trim()||undefined,categoryCode:o.acc,billDate:o.bd+"T08:00:00Z",dueDate:o.due+"T17:00:00Z",description:o.w.trim(),netMinor:n.minor,taxMinor:t.minor,
     ...(setting("expense_vat_rate_bp")!=null?{vatMode:o.vat==="rate"?"STANDARD":o.vat==="custom"?"CUSTOM":"EXEMPT"}:{}),currency:cur}});
    if(!r.ok)return refusal(w,r.code);twice.current="";done(w("Saved"));return "";}}};
 const cols:Col<R>[]=[{t:w("Bill"),f:e=><b>{str(e.voucherNumber)||str(e.billNumber)||str(e.expenseId).slice(0,8)}</b>},{t:w("Supplier"),f:e=><><b>{str(e.vendorName)}</b><small>{str(e.description)}</small></>,sort:e=>str(e.vendorName)},
  {t:w("Due"),f:e=><>{f.day(e.dueDate)}<small>{band(e)}</small></>,sort:e=>str(e.dueDate)},{t:w("Amount"),num:true,f:e=>f.money(e.totalMinor,e.currency),sort:e=>numv(e.totalMinor)},{t:w("State"),f:e=><Badge s={st(e)}/>}];
 const openBills=owed.items.filter(stillOwed);const cut=owed.items.length>=READ_ALL;
 return <Page>
  <Head icon={<Wallet aria-hidden="true"/>} title={w("Expenses")} sub={w("Supplier bills: record, approve, pay")}><Actions items={[newBill]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Kpis items={bands.map((b,k)=>({t:b,v:owed.failure||owed.loading&&!owed.items.length?"—":f.money(openBills.filter(e=>bandOf(e,limits)===k).reduce((s,e)=>s+numv(e.totalMinor),0),cur),icon:<CalendarClock/>,tone:k===bands.length-1?"urg" as const:k?"warn" as const:undefined}))}/>
  {list.failure&&<Note tone="urg">{w(readFailed(list.failure))}</Note>}
  {cut&&<Note tone="warn">{w("There are more unpaid bills than this page adds up. The amounts are not complete.")}</Note>}
  {/* "Supplier bills to approve" on Approvals opens the drafts only. */}
  <List key={startView} startChip={startView==="draft"?"Draft":undefined} label={w("Expenses")} rows={rows} more={list.more} cols={cols} rowKey={e=>str(e.expenseId)} search={e=>str(e.billNumber)+" "+str(e.vendorName)+" "+str(e.description)} chips={["Draft","Approved","Paid",...(rows.some(e=>st(e)==="Refused")?["Refused"]:[])].map(k=>({key:k,label:w(k)}))} chipOf={e=>[st(e)]}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} empty={w("Nothing to show.")} panel={e=>{
    const appr:Act={id:"appr",label:w("Approve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:e.recordedByMe===true&&e.ownDecisionAllowed!==true?w("You recorded it: another person must approve"):!flow.can("m19:refund_approve")?w("Your job does not approve bills."):e.canApprove===false?w("Another person must give the second signature."):undefined,
     form:{title:w("Approve"),ok:w("Approve"),disabled:noSupplier,info:noSupplier??(e.recordedByMe===true?w("You decide your own request: this hospital allows one person"):w("Never your own expense.")),fields:[{k:"c",label:w("Bill and delivery checked"),type:"check"}],
      run:async o=>{if(o.c!=="1")return w("Fill in:")+" "+w("Bill and delivery checked");const r=await call("POST","expenses/"+str(e.expenseId)+"/approve",{body:{}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
    // Above the hospital's limit two people sign: the first signature is its own step.
    const sign:Act={id:"signex",label:w("Sign first"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",form:{title:w("Sign first"),ok:w("Sign first"),info:w("This amount needs two signatures. Another person approves it after you."),fields:[{k:"c",label:w("Bill and delivery checked"),type:"check"}],
     run:async o=>{if(o.c!=="1")return w("Fill in:")+" "+w("Bill and delivery checked");const r=await call("POST","expenses/"+str(e.expenseId)+"/first-signature",{body:{}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
    const refuse:Act={id:"refex",label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:w("Refuse"),ok:w("Refuse"),info:w("Nothing is booked and nothing will be paid."),fields:[{k:"why",label:w("Why"),type:"area"}],
     run:async o=>{const r=await call("POST","expenses/"+str(e.expenseId)+"/refuse",{body:{reason:o.why.trim()}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
    // Who may pay is the hospital's pick (setting supplier_bill_payer); the bill says whether this person may and why not (canPay, payClosedReason).
    const payWays=tenders.active.filter(x=>e.canPayCash!==false||str(x.kind)!=="CASH");
    const pay:Act={id:"payex",label:w("Pay"),icon:<Banknote aria-hidden="true"/>,kind:"p",disabled:str(e.payClosedReason)==="NOT_PICKED"?w("Your job is not picked for this step. The control panel says who may."):str(e.payClosedReason)==="OWN_BILL"?w("You recorded or approved this bill: another person pays it."):e.canPay===false?w("Your job does not pay bills."):undefined,
     form:{title:w("Record payment"),ok:w("Record and print voucher"),icon:<Printer aria-hidden="true"/>,info:e.canPayCash===false?w("You have no drawer: pay by bank or mobile money. Cash leaves a cashier's open shift."):undefined,fields:[{k:"how",label:w("Paid by"),type:"select",options:payWays.map(x=>({v:str(x.code),l:tenders.name(x.code)}))},{k:"ref",label:w("Reference"),type:"text"}],
      run:async o=>{const r=await call("POST","expenses/"+str(e.expenseId)+"/pay",{body:{tenderCode:o.how,paymentRef:o.ref.trim()}});if(!r.ok)return refusal(w,r.code);
       const p=await pr.print("print/expenses/"+str(e.expenseId),w("Payment voucher"));done(p?refusal(w,p):w("Saved"));return "";}}};
    return <><h2>{str(e.vendorName)}</h2><KV rows={[[w("Number"),str(e.voucherNumber)||str(e.billNumber)||"—"],[w("For"),str(e.description)],[w("Amount"),f.money(e.totalMinor,e.currency)],[w("Due"),f.day(e.dueDate)||"—"],[w("Age"),band(e)],
      // What the approver compares with the supplier's paper.
      ...([[w("Supplier invoice number"),str(e.vendorBillNumber)],[w("Bill date"),f.day(e.billDate)],[w("Expense account"),[str(e.categoryCode),str(e.categoryName)].filter(Boolean).join(" ")],[w("VAT"),numv(e.taxMinor)>0?f.money(e.taxMinor,e.currency):""],
       [w("Paid by"),str(e.paidTenderCode)?tenders.name(e.paidTenderCode):""],[w("Reference"),str(e.paymentRef)]] as [string,string][]).filter(x=>!!x[1]),
      [w("Recorded by"),e.recordedByMe===true?w("You"):str(e.createdByName)||w("Another person")],[w("State"),<Badge key="s" s={st(e)}/>],...(str(e.refusalReason)?[[w("Why"),str(e.refusalReason)] as [string,string]]:[])]}/>
     <Actions items={[st(e)==="Draft"&&(e.canSign===true?sign:appr),e.canRefuse===true&&refuse,st(e)==="Approved"&&pay]} open={open} setOpen={setOpen} onDone={done}/>
     {st(e)==="Paid"&&<Row><Btn label={w("Print voucher")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void pr.print("print/expenses/"+str(e.expenseId),w("Payment voucher")).then(x=>{if(x)toast.fail(refusal(w,x));})}/></Row>}</>;}}/>
  <Card title={w("What patients and insurers owe, by age")}>{aging.failure?<Note tone="urg">{w(readFailed(aging.failure))}</Note>
   :<table className="list-rows cx-tb"><caption className="sr">{w("What patients and insurers owe, by age")}</caption><thead><tr>{[w("Who"),...agesOf(aging.data,lang==="fr"),""].map(h=><th key={h} scope="col">{h||<span className="sr">{w("Action")}</span>}</th>)}</tr></thead>
    <tbody>{([["Patients",owedByAge(aging.data,"patientSummary")],["Insurers",owedByAge(aging.data,"insurerSummary")],...(aging.data?.counterSaleSummary?[["Counter sales",owedByAge(aging.data,"counterSaleSummary")]]:[])] as [string,number[]|null][]).map(([n,x])=><tr key={n}><td data-l={w("Who")}>{w(n)}</td>
     {agesOf(aging.data,lang==="fr").map((h,k)=><td key={h} data-l={h}>{x?f.money(x[k],aging.data?.currency):"—"}</td>)}
     <td>{n==="Patients"?<Btn label={w("Collect")} icon={<Banknote aria-hidden="true"/>} onClick={()=>flow.go("reports")}/>:claimsOn&&<Btn label={w("Collect")} icon={<Send aria-hidden="true"/>} onClick={()=>window.location.assign(CLAIMS_PAGE)}/>}</td></tr>)}</tbody></table>}</Card>
  <Grid2 insight><Chart title={w("Bills by supplier")} sub={w("Amount")}><HBars rows={sumBy(rows,e=>str(e.vendorName),e=>numv(e.totalMinor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Bills by state")} sub={w("Amount")}><Donut rows={sumBy(rows,e=>w(st(e)),e=>numv(e.totalMinor))} label={w("Bills by state")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {pr.node}{toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Bank reconciliation */
export function BankReconciliation(){
 const closed=useClosedToMe();
 const w=useW();const f=useFmt();const {digits}=useBilling();const flow=useBillingFlow();const toast=useToast();const setting=useSetting();const wordOf=useJournalWords();const pr=usePrint();
 const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.");
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);const [acct,setAcct]=useState("");
 const rec=useGet<{items?:R[];ledgerAccounts?:R[]}>("reconciliations",undefined,[tick]);
 const rows=listOf(rec.data);const accts=listOf(rec.data?.ledgerAccounts);
 // Every movement not cleared before can be ticked, however many the month had.
 const jr=usePaged(acct?"ledger/journals":null,{accountCode:acct},[tick],READ_ALL);
 const ents=jr.items.filter(x=>x.cleared!==true).map(x=>toJournalEntry(x)).map(e=>({e,net:netOnAccount(e,acct)})).filter(x=>x.net!==0);
 const cur=Object.keys(digits).length===1?Object.keys(digits)[0]:str(rows[0]?.currency);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const can=flow.can("m19:post");
 // As drawn, a reconciliation is started with the account only and the statement comes later (setting reconciliation_statement_at_start = 0). The whole
 // statement is asked at the start when the hospital chose so (1), or while the service has no such setting and so needs the statement at once.
 const atStart=setting("reconciliation_statement_at_start")==null||numv(setting("reconciliation_statement_at_start"))===1;
 const shown=ents;const ticked=(v:Record<string,string>)=>shown.filter((_,i)=>v["l"+i]==="1");
 const live=(v:Record<string,string>)=><>{(jr.failure||jr.items.length>=READ_ALL)&&<Note tone="warn">{jr.failure?w(readFailed(jr.failure)):w("Only the newest movements are listed here.")}</Note>}<p className="cx-big" aria-live="polite">{w("Ticked as cleared:")} {f.money(ticked(v).reduce((s,x)=>s+x.net,0),cur)}</p></>;
 const lineFields=shown.map((x,i)=>({k:"l"+i,label:w("Cleared:")+" "+f.day(x.e.postedAt)+" · "+wordOf(x.e)+" · "+f.money(x.net,cur),type:"check" as const,optional:true}));
 const accField={k:"a",label:w("Account"),type:"select" as const,options:accts.map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)})),none:rec.data?w(NO_ACCOUNTS):undefined};
 const isOpen=(code:string)=>rows.some(r=>str(r.accountCode)===code&&str(r.status)==="OPEN");
 const noStart=!can?w("Your job does not reconcile the bank."):closed("finance_manager_may_reconcile")?w("The hospital has switched off reconciliation for the finance manager"):undefined;
 const start:Act=atStart?{id:"newrec",label:w("New"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:noStart,
  form:{title:w("Start a reconciliation"),ok:w("Close reconciliation"),info:w("A difference needs a written explanation. Once closed it cannot change."),
   onChange:(k,v)=>{if(k==="a")setAcct(v);},live,
   fields:[accField,{k:"s",label:w("Statement ending balance"),type:"money"},{k:"n",label:w("Explanation of any difference"),type:"area",optional:true},{k:"per",label:w("Period label"),type:"text",def:facilityToday().slice(0,7)},...lineFields],
   run:async o=>{if(isOpen(o.a))return w("One is already open for this account");const s=toMinor(o.s,decimalsFor(digits,cur));if(!s.ok)return w("Fill in:")+" "+w("Statement ending balance");
    const r=await call<R>("POST","reconciliations",{body:{accountCode:o.a,periodLabel:o.per.trim(),statementEndingMinor:s.minor,clearedEntryIds:ticked(o).map(x=>x.e.entryId)}});if(!r.ok)return refusal(w,r.code);
    const id=str(r.data.reconciliationId);if(numv(r.data.differenceMinor)!==0&&!o.n.trim()){done(w("Saved"));return "";}
    const x=await call("POST","reconciliations/"+id+"/close",{body:o.n.trim()?{note:o.n.trim()}:{}});done(x.ok?w("Saved"):refusal(w,x.code));return "";}}}
 :{id:"newrec",label:w("New"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:noStart,
  form:{title:w("Start a reconciliation"),ok:w("Start"),fields:[accField],
   run:async o=>{if(isOpen(o.a))return w("One is already open for this account");const r=await call<R>("POST","reconciliations",{body:{accountCode:o.a}});if(!r.ok)return refusal(w,r.code);
    setAcct(o.a);setSel(str(r.data.reconciliationId)||null);done(w("Saved"));return "";}}};
 const st=(r:R)=>str(r.status)==="CLOSED"?"Closed":"Open";
 const cols:Col<R>[]=[{t:w("Account"),f:r=><><b>{str(r.accountCode)+" "+str(r.accountName)}</b><small>{str(r.periodLabel)}</small></>},{t:w("Period ends"),f:r=>f.day(r.periodEnd)||str(r.periodLabel)},
  {t:w("Books"),num:true,f:r=><span className={belowZero(r.bookBalanceMinor)}>{f.money(r.bookBalanceMinor,cur)}</span>},{t:w("Statement"),num:true,f:r=>r.statementEndingMinor==null?"—":f.money(r.statementEndingMinor,cur)},{t:w("State"),f:r=><Badge s={st(r)}/>}];
 return <Page>
  <Head icon={<Landmark aria-hidden="true"/>} title={w("Bank reconciliation")} sub={w("Check the books against bank and mobile money statements")}><Actions items={[start]} open={open} setOpen={setOpen} onDone={done}/></Head>
  {rec.failure&&<Note tone="urg">{w(readFailed(rec.failure))}</Note>}
  <List label={w("Bank reconciliation")} rows={rows} cols={cols} rowKey={r=>str(r.reconciliationId)} search={r=>str(r.accountCode)+" "+str(r.accountName)+" "+str(r.periodLabel)} sel={sel} onSel={k=>{setSel(k);setOpen(null);const r=rows.find(x=>str(x.reconciliationId)===k);if(r)setAcct(str(r.accountCode));}} empty={w("Nothing to show.")}
   panel={r=>{const books=numv(r.bookBalanceMinor);
    // Started without its statement: the statement, the ticked lines and any explanation are entered here, as drawn.
    const enter:Act={id:"stmt",label:w("Enter statement"),icon:<FileCheck aria-hidden="true"/>,kind:"p",disabled:noStart,
     form:{title:w("Compare with the statement"),ok:w("Close reconciliation"),info:w("A difference needs a written explanation. Once closed it cannot change."),live,
      fields:[{k:"s",label:w("Statement ending balance"),type:"money"},{k:"n",label:w("Explanation of any difference"),type:"area",optional:true},...lineFields],
      run:async o=>{const s=toMinor(o.s,decimalsFor(digits,cur));if(!s.ok)return w("Fill in:")+" "+w("Statement ending balance");
       const x=await call("POST","reconciliations/"+str(r.reconciliationId)+"/close",{body:{statementEndingMinor:s.minor,clearedEntryIds:ticked(o).map(e=>e.e.entryId),note:o.n.trim()||undefined}});
       // The service reads the books again and decides whether an explanation is needed; the figures shown are the ones on this page.
       if(!x.ok)return x.code==="close_note_required"&&s.minor!==books?w("Books show")+" "+f.money(books,cur)+". "+w("Explain the difference of")+" "+f.money(Math.abs(s.minor-books),cur)+".":refusal(w,x.code);
       done(w("Saved"));return "";}}};
    const close:Act={id:"stmt",label:w("Enter statement"),icon:<FileCheck aria-hidden="true"/>,kind:"p",disabled:noStart,
     form:{title:w("Compare with the statement"),ok:w("Close reconciliation"),info:w("A difference needs a written explanation. Once closed it cannot change."),fields:[{k:"n",label:w("Explanation of any difference"),type:"area",optional:numv(r.differenceMinor)===0}],
      run:async o=>{const x=await call("POST","reconciliations/"+str(r.reconciliationId)+"/close",{body:o.n?.trim()?{note:o.n.trim()}:{}});if(!x.ok)return refusal(w,x.code);done(w("Saved"));return "";}}};
    return <><h2>{str(r.accountCode)+" "+str(r.accountName)}</h2><KV rows={[[w("Period ends"),f.day(r.periodEnd)||str(r.periodLabel)],[w("Books"),<span key="b" className={belowZero(r.bookBalanceMinor)}>{f.money(r.bookBalanceMinor,cur)}</span>],[w("Statement"),r.statementEndingMinor==null?"—":f.money(r.statementEndingMinor,cur)],
     [w("Difference"),<span key="d" className={belowZero(r.differenceMinor)}>{r.differenceMinor==null?"—":f.money(r.differenceMinor,cur)}</span>],[w("State"),<Badge key="s" s={st(r)}/>],...(r.closeNote?[[w("Note"),str(r.closeNote)] as [string,string]]:[])]}/>
     <Actions items={[st(r)==="Open"&&(r.statementEndingMinor==null?enter:close)]} open={open} setOpen={setOpen} onDone={done}/>
     {st(r)==="Closed"&&<Row><Btn label={w("Print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy||!!noPrint} reason={noPrint??w("Working…")} onClick={()=>void pr.print("print/bank-reconciliation-statements/"+str(r.reconciliationId),w("Bank reconciliation statement")).then(x=>{if(x)toast.fail(refusal(w,x));})}/></Row>}</>;}}/>
  <Grid2 insight><Chart title={w("Book balance by account")} sub={w("Latest period")}><HBars rows={sumBy(rows,r=>str(r.accountName)||str(r.accountCode),r=>numv(r.bookBalanceMinor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Reconciliations")} sub={w("Number by state")}><HBars rows={sumBy(rows,r=>w(st(r)),()=>1)} fmt={String} none={w("Nothing yet")}/></Chart></Grid2>
  {pr.node}{toast.node}
 </Page>;
}
