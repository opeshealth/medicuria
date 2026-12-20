"use client";
/**
 * Ledger, Expenses and Bank reconciliation, as drawn (PAGES["Ledger"] (the later, eight-tab definition), ["Expenses"], ["Bank reconciliation"]
 * and their INSIGHT charts of 1-cashier-billing-finance.html). Every figure is the billing service's SYSCOHADA books: entries are only added
 * (a mistake is reversed), a bill is approved by someone other than the person who recorded it, and a closed reconciliation never changes.
 * A drawn step with no server part stays drawn and disabled, its reason readable by screen readers.
 */
import {useMemo,useState} from "react";
import {ArrowLeftRight,BookOpen,Building2,Calculator,Coins,Download,Eye,FileCheck,FileText,Flag,Landmark,Lock,Plus,Printer,Send,Smartphone,Undo2,Wallet,Checks as CheckCheck,Banknote} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {journalItems,toJournalEntry,netOnAccount} from "../../../lib/billing-and-cashier/journal";
import type {JournalEntry} from "../../../lib/billing-and-cashier/journal";
import {useBilling,useBillingFlow,useOptionLabel} from "../ui";
import {buildConfigBody} from "../../../lib/billing-and-cashier/i18n";
import {Actions,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,KV,Kpis,Line,List,Note,Page,Row,Tabs,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {listOf,numv,stateWord,str,useFmt,useGet,useTenders} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {usePrint} from "./Preview";
import {useW} from "./words";

const sumBy=<T,>(rows:T[],key:(r:T)=>string,val:(r:T)=>number)=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+val(r);return m;},{})).sort((a,b)=>b[1]-a[1]);
const day=(iso:unknown)=>str(iso).slice(0,10);

/* ------------------------------------------------------------------ Ledger */
const LEDGER_TABS=["General ledger","Trial balance","Journals","Chart of accounts","Patients, insurers, suppliers","Cash & transfers","Months","Statements"] as const;
type LTab=typeof LEDGER_TABS[number];
const JOURNALS=["OD","AC","BQ","CA","PA","VT","AN"];
export function Ledger(){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const opt=useOptionLabel();const toast=useToast();const pr=usePrint();
 const [tab,setTab]=useState<LTab>("General ledger");const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);
 const [subKind,setSubKind]=useState("PATIENTS");
 const [from,setFrom]=useState("");const [to,setTo]=useState("");const [acc,setAcc]=useState("");const [cls,setCls]=useState("All");const [jr,setJr]=useState("All");const [sel,setSel]=useState<string|null>(null);
 const coa=useGet<R[]>("config/ledger-accounts",undefined,[tick]);
 const trial=useGet<R[]|{rows?:R[];currency?:string}>("ledger/trial-balance",undefined,[tick]);
 const journals=useGet<unknown>("ledger/journals",undefined,[tick]);
 const stm=useGet<R>("ledger/statements",undefined,[tick]);
 
 const accounts=listOf(coa.data).filter(a=>str(a.status)!=="RETIRED");
 const tb=(Array.isArray(trial.data)?trial.data:trial.data?.rows??[]).map(r=>({code:str(r.accountCode),name:str(r.name??r.accountName),cls:str(r.syscohadaClass)||str(r.accountCode).slice(0,1),d:numv(r.debitMinor),c:numv(r.creditMinor)}));
 const cur=str(stm.data?.currency)||(Object.keys(digits).length===1?Object.keys(digits)[0]:"");
 const sub=useGet<{items?:R[];currency?:string}>(tab==="Patients, insurers, suppliers"?"ledger/subledger":null,{kind:subKind,currency:cur||undefined},[tab,subKind,tick]);
 const periods=useGet<{items?:R[]}>(tab==="Months"?"ledger/periods":null,undefined,[tab,tick]);
 const transfers=useGet<{items?:R[]}>(tab==="Cash & transfers"?"ledger/transfers":null,undefined,[tab,tick]);
 const shiftsNow=useGet<R[]>(tab==="Cash & transfers"?"shifts":null,undefined,[tab,tick]);
 const m=(n:number)=>f.money(n,cur);const amt=(n:number)=>n?f.bare(n,cur):"";
 const inRange=(e:JournalEntry)=>(!from||day(e.postedAt)>=from)&&(!to||day(e.postedAt)<=to);
 const entries=useMemo(()=>journalItems(journals.data).map(x=>toJournalEntry(x)),[journals.data]);
 const done=(msg:string)=>{setTick(x=>x+1);toast.show(msg);};
 const accOpts=accounts.map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)}));
 const lineFields=[1,2,3,4].flatMap(k=>[{k:"a"+k,label:w("Line")+" "+k+" "+w("account"),type:"select" as const,options:accOpts,optional:k>2},{k:"d"+k,label:w("Debit"),type:"money" as const,optional:true},{k:"c"+k,label:w("Credit"),type:"money" as const,optional:true}]);
 const can=flow.can("m19:post");
 const entry:Act={id:"entry",label:w("Manual entry"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:can?undefined:w("Your job does not post to the books."),
  form:{title:w("Manual entry"),ok:w("Post entry"),info:w("Debits must equal credits. A locked month is refused."),
   fields:[{k:"ref",label:w("Reference"),type:"text",optional:true},{k:"dt",label:w("Date"),type:"date"},{k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:Object.keys(digits).length===1?Object.keys(digits)[0]:undefined},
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
   fields:[{k:"a",label:w("Account"),type:"select",options:accOpts.filter(o=>o.v!==capital)},{k:"n",label:w("Amount"),type:"money"},{k:"why",label:w("Source document"),type:"text"},
    {k:"dt",label:w("Date"),type:"date"},{k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:Object.keys(digits).length===1?Object.keys(digits)[0]:undefined}],
   run:async o=>{if(!capital)return w("No capital account (class 10) in the chart of accounts");
    const acc_=accounts.find(a=>str(a.code)===o.a);if(!acc_)return w("Fill in:")+" "+w("Account");
    const n=toMinor(o.n,decimalsFor(digits,o.cur));if(!n.ok||n.minor<=0)return w("Fill in:")+" "+w("Amount");
    const src=o.why.trim();if(!src)return w("Fill in:")+" "+w("Source document");
    const debit=/ASSET|EXPENSE/.test(str(acc_.accountType??acc_.account_type));
    const lines=debit?[{accountCode:o.a,debitMinor:n.minor,creditMinor:0},{accountCode:capital,debitMinor:0,creditMinor:n.minor}]:[{accountCode:capital,debitMinor:n.minor,creditMinor:0},{accountCode:o.a,debitMinor:0,creditMinor:n.minor}];
    const r=await call("POST","ledger/journals",{body:{journalCode:"OD",reference:src.slice(0,60),postedAt:o.dt+"T12:00:00Z",label:w("Opening balance")+": "+src,currency:o.cur,lines}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const printSt=async(view:string,title:string)=>{const e=await pr.print("print/ledger/statements",title,{view});if(e)toast.show(refusal(w,e));};
 const exportCsv=async()=>{const r=await call<{items?:R[]}>("GET","ledger/export",{query:{currency:cur||undefined,from:from||undefined,to:to||undefined}});
  if(!r.ok){toast.show(refusal(w,r.code));return;}
  const items=listOf(r.data?.items);if(!items.length){toast.show(w("Nothing to show."));return;}
  const cell=(v:unknown)=>`"${str(v).replace(/"/g,'""')}"`;
  const lines=[[w("Date"),w("Journal"),w("Line"),w("Account"),w("Debit"),w("Credit")].map(cell).join(","),...items.map(x=>[x.postedAt,x.kind,x.lineNo,x.accountCode,x.debitMinor,x.creditMinor].map(cell).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="ledger-export-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(a.href);done(w("Saved")); };
 const period=<div className="cx-period"><label>{w("From")}<input type="date" className="in" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{w("To")}<input type="date" className="in" value={to} onChange={e=>setTo(e.target.value)}/></label></div>;
 const grid=(head:string[],rows:React.ReactNode[][],cap:string)=><table className="list-rows cx-tb"><caption className="sr">{cap}</caption><thead><tr>{head.map(h=><th key={h} scope="col">{w(h)}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j} data-l={w(head[j])}>{x}</td>)}</tr>)}</tbody></table>;
 let body:React.ReactNode=null;
 if(tab==="General ledger"){const a=acc||str(accounts[0]?.code);let run=0;
  const moves=entries.filter(e=>inRange(e)&&e.lines.some(l=>l.accountCode===a)).sort((x,y)=>day(x.postedAt).localeCompare(day(y.postedAt)));
  const before=entries.filter(e=>from&&day(e.postedAt)<from).reduce((s,e)=>s+netOnAccount(e,a),0);run=before;
  body=<Card><div className="cx-period"><label>{w("Account")}<select className="in" value={a} onChange={e=>setAcc(e.target.value)}>{accOpts.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}</select></label></div>{period}
   {grid(["Date","Entry","Journal","Label","Debit","Credit","Balance"],[["",<b key="b">{w("Brought forward")}</b>,"","","","",m(before)],...moves.map(e=>{const d=e.lines.filter(l=>l.accountCode===a).reduce((s,l)=>s+l.debitMinor,0),cr=e.lines.filter(l=>l.accountCode===a).reduce((s,l)=>s+l.creditMinor,0);run+=d-cr;
    return [day(e.postedAt),e.entryNumber||e.entryId.slice(0,8),e.journalCode,e.label,amt(d),amt(cr),m(run)];})],w("General ledger"))}
   <Line a={w("Closing balance")} b={m(run)} t/><Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("gl",w("General ledger"))}/></Row></Card>;}
 else if(tab==="Trial balance"){const rows=tb.filter(r=>cls==="All"||r.cls===cls);const S=(k:(r:typeof tb[number])=>number)=>rows.reduce((s,r)=>s+k(r),0);
  const cd=S(r=>Math.max(0,r.d-r.c)),cc=S(r=>Math.max(0,r.c-r.d));
  body=<Card>{period}<div className="cx-chips bare" role="group" aria-label={w("Trial balance")}>{["All","1","4","5","6","7"].map(k=><button key={k} type="button" aria-pressed={cls===k} onClick={()=>setCls(k)}>{k==="All"?w("All classes"):w("Class")+" "+k}</button>)}</div>
   {grid(["Account","Opening debit","Opening credit","Debit","Credit","Closing debit","Closing credit"],[...rows.map(r=>[r.code+" "+r.name,"","",amt(r.d),amt(r.c),amt(Math.max(0,r.d-r.c)),amt(Math.max(0,r.c-r.d))]),
    [<b key="t">{w("Total")}</b>,"","",m(S(r=>r.d)),m(S(r=>r.c)),m(cd),m(cc)]],w("Trial balance"))}
   {cls==="All"&&tb.length>0&&<Note tone={cd===cc?"ok":"urg"}>{cd===cc?w("Balanced"):w("Not balanced: difference")+" "+m(Math.abs(cd-cc))}</Note>}
   <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("trial",w("Trial balance"))}/></Row></Card>;}
 else if(tab==="Journals"){const rows=entries.filter(e=>(jr==="All"||e.journalCode===jr)&&inRange(e)).reverse();
  const cols:Col<JournalEntry>[]=[{t:w("Entry"),f:e=><><b>{e.entryNumber||e.entryId.slice(0,8)}</b><small>{day(e.postedAt)}</small></>,sort:e=>day(e.postedAt)},{t:w("Journal"),f:e=>e.journalCode},{t:w("Label"),f:e=>e.label},
   {t:w("Amount"),num:true,f:e=>m(e.lines.reduce((s,l)=>s+l.debitMinor,0)),sort:e=>e.lines.reduce((s,l)=>s+l.debitMinor,0)},{t:w("By"),f:e=>str(e.postedByName??e.createdByName)||"—"}];
  body=<><Card>{period}<div className="cx-chips bare" role="group" aria-label={w("Journals")}>{["All",...JOURNALS].map(k=><button key={k} type="button" aria-pressed={jr===k} onClick={()=>setJr(k)}>{k==="All"?w("All"):k}</button>)}</div>
   <Actions items={[entry,opening]} open={open} setOpen={setOpen} onDone={done}/></Card>
   <List label={w("Journals")} rows={rows} cols={cols} rowKey={e=>e.entryId} search={e=>e.entryNumber+" "+e.label+" "+e.lines.map(l=>l.accountCode).join(" ")} empty={w("No entry")} sel={sel} onSel={setSel}
    panel={e=>{const rev:Act={id:"rev",label:w("Reverse entry"),icon:<Undo2 aria-hidden="true"/>,disabled:can?undefined:w("Your job does not post to the books."),form:{title:w("Reverse this entry"),ok:w("Reverse entry"),info:w("A mirror entry is posted today. The original never changes."),fields:[{k:"why",label:w("Reason"),type:"area"}],run:async o=>{const r=await call("POST","ledger/journals/"+e.entryId+"/reverse",{body:{reason:o.why.trim()}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};return <><h2>{e.entryNumber||e.entryId.slice(0,8)}</h2><KV rows={[[w("Date"),day(e.postedAt)],[w("Journal"),e.journalCode],[w("Label"),e.label],[w("Reference"),e.reference||"—"]]}/>
     {grid(["Account","Debit","Credit"],e.lines.map(l=>[l.accountCode+" "+(accounts.find(a=>str(a.code)===l.accountCode)?.name??""),amt(l.debitMinor),amt(l.creditMinor)]),e.entryNumber)}
     <Actions items={[rev]} open={open} setOpen={setOpen} onDone={done}/></>;}}/></>;}
 else if(tab==="Chart of accounts"){
  const newAcc:Act={id:"newacc",label:w("New account"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:config")?undefined:w("Your job does not change billing setup."),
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
 else if(tab==="Patients, insurers, suppliers"){const rows=listOf(sub.data?.items);const sum=(k:string)=>rows.reduce((s,r)=>s+numv(r[k]),0);
  body=<Card><div className="cx-chips bare" role="group" aria-label={w("Patients, insurers, suppliers")}>{[["PATIENTS","Patients"],["INSURERS","Insurers"],["SUPPLIERS","Suppliers"]].map(([k,l])=><button key={k} type="button" aria-pressed={subKind===k} onClick={()=>setSubKind(k)}>{w(l)}</button>)}</div>
   {sub.failure?<Note tone="urg">{w("The billing service is not answering")}</Note>
   :sub.loading&&sub.data===undefined?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>
   :subKind==="INSURERS"?grid(["Payer","Allocated","Settled","Outstanding","Allocations"],[...rows.map(r=>[str(r.payerRef),m(numv(r.allocatedMinor)),m(numv(r.settledMinor)),<b key="b">{m(numv(r.outstandingMinor))}</b>,str(r.allocations)]),
    [<b key="t">{w("Total")}</b>,m(sum("allocatedMinor")),m(sum("settledMinor")),m(sum("outstandingMinor")),""]],w("Insurers"))
   :subKind==="SUPPLIERS"?grid(["Supplier","Approved, unpaid","Paid","Draft","Bills"],[...rows.map(r=>[str(r.vendorName),m(numv(r.unpaidMinor)),m(numv(r.paidMinor)),m(numv(r.draftMinor)),str(r.bills)]),
    [<b key="t">{w("Total")}</b>,m(sum("unpaidMinor")),m(sum("paidMinor")),m(sum("draftMinor")),""]],w("Suppliers"))
   :grid(["Patient","Reference","Invoiced","Paid","Credited and allocated","Balance"],[...rows.map(r=>[str(r.patientName)||"—",str(r.patientRef),m(numv(r.invoicedMinor)),m(numv(r.paidMinor)),m(numv(r.creditedMinor)),<b key="b">{m(numv(r.balanceMinor))}</b>]),
    [<b key="t">{w("Total")}</b>,"",m(sum("invoicedMinor")),m(sum("paidMinor")),m(sum("creditedMinor")),m(sum("balanceMinor"))]],w("Patients"))}
   <Row><Btn label={w("Aged balance")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void pr.print("print/aged-balances",w("Aged balance"),{currency:cur||undefined}).then(e=>{if(e)toast.show(refusal(w,e));})}/></Row></Card>;}
 else if(tab==="Cash & transfers"){const t=(stm.data?.treasury??{}) as R;
  const trs=listOf(transfers.data?.items);const shs=listOf(shiftsNow.data);
  const move:Act={id:"transfer",label:w("Move money"),icon:<ArrowLeftRight aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:cashier")?undefined:w("Your job does not take money at a till."),
   form:{title:w("Move money"),ok:w("Record transfer"),info:w("Between two of the hospital's accounts, in one currency. The service refuses a locked month."),
    fields:[{k:"kind",label:w("Kind"),type:"select",options:[{v:"BANK_DEPOSIT",l:w("Deposit to bank")},{v:"INTERNAL_TRANSFER",l:w("Internal transfer")},{v:"PETTY_CASH",l:w("Petty cash")}],def:"INTERNAL_TRANSFER"},
     {k:"from",label:w("From"),type:"select",options:accOpts},{k:"to",label:w("To"),type:"select",options:accOpts},
     {k:"cur",label:w("Currency"),type:"select",options:Object.keys(digits).map(x=>({v:x,l:x})),def:cur||(Object.keys(digits).length===1?Object.keys(digits)[0]:undefined)},
     {k:"amt",label:w("Amount"),type:"money"},{k:"fee",label:w("Fee"),type:"money",optional:true,def:"0"},{k:"ref",label:w("Slip or transaction number"),type:"text"}],
    run:async o=>{const mm=toMinor(o.amt,decimalsFor(digits,o.cur));if(!mm.ok||mm.minor<=0)return w("Fill in:")+" "+w("Amount");if(o.from===o.to)return w("The two accounts must be different");
     const fm=o.fee&&o.fee.trim()?toMinor(o.fee,decimalsFor(digits,o.cur)):{ok:true as const,minor:0};if(!fm.ok||fm.minor<0||fm.minor>=mm.minor)return w("Fill in:")+" "+w("Fee");
     const r=await call("POST","ledger/transfers",{body:{kind:o.kind,fromAccountCode:o.from,toAccountCode:o.to,amountMinor:mm.minor,currency:o.cur,reference:o.ref.trim(),...(fm.minor>0?{feeMinor:fm.minor}:{})}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
  const printAct=(aid:string,label:string,icon:React.ReactNode,path:(o:Record<string,string>)=>string,title:string,fields:{k:string;label:string;type:"select"|"datetime";options?:{v:string;l:string}[]}[]):Act=>({id:aid,label:w(label),icon,
   form:{title:w(title),ok:w("Preview and print"),icon:<Printer aria-hidden="true"/>,fields,run:async o=>{if(o.a&&o.b&&Date.parse(o.b)<=Date.parse(o.a))return w("The end is before the start");
    const e=await pr.print(path(o),w(title),o.a?{from:new Date(o.a).toISOString(),until:new Date(o.b).toISOString()}:{});return e?refusal(w,e):"";}}});
  const shiftOpts=shs.map(x=>({v:str(x.shiftId),l:str(x.shiftId).slice(0,8).toUpperCase()+" · "+w(stateWord(x.status))}));
  const cashbook=printAct("cashbook","Cash book",<BookOpen aria-hidden="true"/>,()=>"print/cash-book","Cash book",[{k:"a",label:w("From"),type:"datetime"},{k:"b",label:w("Until"),type:"datetime"}]);
  const countSheet=printAct("countsheet","Count sheet",<Calculator aria-hidden="true"/>,o=>"print/billetage/"+o.s,"Count sheet",[{k:"s",label:w("Shift"),type:"select",options:shiftOpts}]);
  const depSlip=printAct("depslip","Deposit slip",<Landmark aria-hidden="true"/>,o=>"print/deposit-slips/"+o.s,"Deposit slip",[{k:"s",label:w("Shift"),type:"select",options:shiftOpts}]);
  const petty=printAct("petty","Petty cash voucher",<FileText aria-hidden="true"/>,o=>"print/petty-cash-vouchers/"+o.t,"Petty cash voucher",[{k:"t",label:w("Transfer"),type:"select",options:trs.filter(x=>str(x.kind)==="PETTY_CASH").map(x=>({v:str(x.transferId),l:str(x.reference)+" · "+f.money(x.amountMinor,x.currency)}))}]);
  body=<><Kpis items={[{t:w("Cash"),v:stm.failure?"—":m(numv(t.cashOnHandMinor)),icon:<Banknote/>},{t:w("Bank"),v:stm.failure?"—":m(numv(t.bankMinor)),icon:<Building2/>},{t:w("Mobile money"),v:stm.failure?"—":m(numv(t.mobileMoneyMinor)),icon:<Smartphone/>}]}/>
   <Card><Actions items={[move,cashbook,countSheet,depSlip,petty]} open={open} setOpen={setOpen} onDone={done}/></Card></>;}
 else if(tab==="Months"){const rows=listOf(periods.data?.items);
  const lock:Act={id:"lock",label:w("Lock a month"),icon:<Lock aria-hidden="true"/>,kind:"p",disabled:can?undefined:w("Your job does not post to the books."),
   form:{title:w("Lock a month"),ok:w("Lock month"),info:w("For good: entries dated in a locked month are refused from now on."),
    fields:[{k:"per",label:w("Month (YYYY-MM)"),type:"text"},{k:"c",label:w("Trial balance checked and reconciliations closed"),type:"check"},{k:"n",label:w("Note"),type:"area",optional:true}],
    run:async o=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(o.per.trim()))return w("Fill in:")+" "+w("Month (YYYY-MM)");
     const r=await call("POST","ledger/periods",{body:{period:o.per.trim(),note:o.n.trim()||undefined}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
  body=<Card>{periods.failure?<Note tone="urg">{w("The billing service is not answering")}</Note>
   :periods.loading&&periods.data===undefined?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>
   :rows.length?grid(["Month","Locked by","Locked at","Note"],rows.map(r=>[str(r.period),str(r.lockedBy),f.day(r.lockedAt)+" "+f.time(r.lockedAt),str(r.note)||"—"]),w("Months"))
   :<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}
  <Actions items={[lock]} open={open} setOpen={setOpen} onDone={done}/>
  <Note>{w("Year-end closing and the tax return file (DSF) are not built.")}</Note></Card>;}
 else{const is=(stm.data?.incomeStatement??{}) as R,bs=(stm.data?.balanceSheet??{}) as R;const lines=(l:unknown)=>listOf(l).map(r=><Line key={str(r.code)+str(r.name)} a={str(r.code)+" "+str(r.name)} b={m(numv(r.amountMinor))}/>);
  body=<>{period}<Grid2><Card title={w("Bilan · Balance sheet")}><h3>{w("Assets")}</h3>{lines(bs.assets)}<Line a={w("Total assets")} b={m(numv(bs.totalActifMinor))} t/>
    <h3>{w("Equity and debts")}</h3>{lines(bs.liabilitiesAndEquity)}<Line a={w("Total equity and debts")} b={m(numv(bs.totalPassifMinor))} t/>
    <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("bilan",w("Bilan · Balance sheet"))}/></Row></Card>
   <Card title={w("Compte de résultat · Income statement")}><h3>{w("Income")}</h3>{lines(is.revenues)}<Line a={w("Total income")} b={m(numv(is.totalRevenueMinor))} t/>
    <h3>{w("Expenses")}</h3>{lines(is.expenses)}<Line a={w("Total expenses")} b={m(numv(is.totalExpenseMinor))} t/><Line a={w("Result")} b={m(numv(is.netIncomeMinor))} t/>
    <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("result",w("Compte de résultat · Income statement"))}/></Row></Card></Grid2>
   {(()=>{const sy=(stm.data?.syscohada??{}) as R,bl=(sy.bilan??{}) as R,cr=(sy.compteDeResultat??{}) as R;
     const ol=(l:unknown)=>listOf(l).map(r=><Line key={str(r.ref)} a={str(r.ref)+" "+(lang==="fr"?str(r.labelFr):str(r.labelEn))} b={m(numv(r.amountMinor))}/>);
     const un=[...listOf(bl.unmappedAccounts as unknown),...listOf(cr.unmappedAccounts as unknown)].map(x=>String(x));
     return <><Grid2><Card title={w("Bilan SYSCOHADA")}><h3>{w("Assets")}</h3>{ol(bl.left)}<Line a={w("Total assets")} b={m(numv(bl.totalActifMinor))} t/>
      <h3>{w("Equity and debts")}</h3>{ol(bl.right)}<Line a={w("Total equity and debts")} b={m(numv(bl.totalPassifMinor))} t/>
      <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("bilan",w("Bilan SYSCOHADA"))}/></Row></Card>
     <Card title={w("Compte de résultat SYSCOHADA")}><h3>{w("Income")}</h3>{ol(cr.left)}<Line a={w("Total income")} b={m(numv(cr.totalIncomeMinor))} t/>
      <h3>{w("Expenses")}</h3>{ol(cr.right)}<Line a={w("Total expenses")} b={m(numv(cr.totalChargesMinor))} t/><Line a={w("Result")} b={m(numv(cr.netResultMinor))} t/>
      <Row><Btn label={w("Preview and print")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void printSt("result",w("Compte de résultat SYSCOHADA"))}/></Row></Card></Grid2>
     {un.length>0&&<Note tone="warn">{w("Accounts not mapped to a SYSCOHADA line (Billing setup):")} {un.join(", ")}</Note>}
     {(()=>{const v=(stm.data?.vatSummary??{}) as R;return <Card title={w("VAT position")}><Line a={w("VAT collected (4432)")} b={m(numv(v.tvaCollectedMinor))}/><Line a={w("VAT on purchases (445)")} b={m(numv(v.tvaDeductibleMinor))}/><Line a={w("VAT to pay")} b={m(numv(v.tvaNetPayableMinor))} t/></Card>;})()}</>;})()}</>;}
 const bal=tb.map(r=>[r.code+" "+r.name,Math.abs(r.d-r.c)] as [string,number]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8);
 const held=tb.filter(r=>r.cls==="5").map(r=>[r.name||r.code,r.d-r.c] as [string,number]).filter(x=>x[1]>0);
 return <Page>
  <Head icon={<BookOpen aria-hidden="true"/>} title={w("Ledger")} sub={w("SYSCOHADA books. Entries are never edited: a mistake is reversed.")}><Btn label={w("Export")} icon={<Download aria-hidden="true"/>} onClick={()=>void exportCsv()}/></Head>
  <Tabs label={w("Ledger")} items={LEDGER_TABS.map(k=>({key:k,label:w(k)}))} value={tab} onChange={k=>{setTab(k);setOpen(null);setSel(null);}}/>
  {(trial.failure||journals.failure)&&<Note tone="urg">{w("The billing service is not answering")}</Note>}
  {body}
  <Grid2 insight><Chart title={w("Balances by account")} sub={w("Debit or credit, whichever is larger")}><HBars rows={bal} fmt={m} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Money held")} sub={w("Cash, mobile money, bank")}><Donut rows={held} label={w("Money held")} fmt={m} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {pr.node}{toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Expenses */
const EXPENSE_ACCOUNTS=["6011","6051","613","627","661"];
const band=(e:R)=>{const d=str(e.dueDate);if(!d||str(e.status)==="PAID")return "Not due";const days=Math.floor((Date.now()-new Date(d).getTime())/86400000);return days<=0?"Not due":days<=30?"1–30 days":days<=60?"31–60 days":"Over 60 days";};
export function Expenses(){
 const w=useW();const f=useFmt();const {digits}=useBilling();const flow=useBillingFlow();const toast=useToast();const tenders=useTenders();const pr=usePrint();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 const list=useGet<{items?:R[]}>("expenses",{limit:200},[tick]);const accounts=listOf(useGet<R[]>("config/ledger-accounts").data);
 const rows=listOf(list.data);const cur=str(rows[0]?.currency)||(Object.keys(digits).length===1?Object.keys(digits)[0]:"");
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const catOpts=EXPENSE_ACCOUNTS.map(k=>({v:k,l:k+" "+str(accounts.find(a=>str(a.code)===k)?.name)}));
 const newBill:Act={id:"newex",label:w("New bill"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:post")?undefined:w("Your job does not record supplier bills."),
  form:{title:w("Record a supplier bill"),ok:w("Save"),fields:[{k:"v",label:w("Supplier"),type:"text"},{k:"w",label:w("What for"),type:"text"},{k:"amt",label:w("Amount"),type:"money"},{k:"due",label:w("Due date"),type:"date"},
   {k:"sinv",label:w("Supplier invoice number"),type:"text",optional:true},{k:"acc",label:w("Expense account"),type:"select",options:catOpts},{k:"bd",label:w("Bill date"),type:"date"},
   {k:"vat",label:w("VAT"),type:"select",options:[{v:"none",l:w("Exempt")},{v:"custom",l:w("Custom")}],def:"none"},{k:"vatamt",label:w("VAT amount"),type:"money",def:"0",optional:true}],
   run:async o=>{const dec=decimalsFor(digits,cur);const n=toMinor(o.amt,dec);const t=o.vat==="custom"?toMinor(o.vatamt||"0",dec):{ok:true as const,minor:0};
    if(!n.ok||n.minor<=0)return w("Fill in:")+" "+w("Amount");if(!t.ok||t.minor<0)return w("Fill in:")+" "+w("VAT amount");
    if(rows.some(e=>str(e.vendorName).toLowerCase()===o.v.trim().toLowerCase()&&numv(e.netMinor)===n.minor&&str(e.status)!=="PAID"))return w("This bill is already recorded");
    const r=await call("POST","expenses",{body:{vendorName:o.v.trim(),billNumber:o.sinv.trim()||undefined,categoryCode:o.acc,billDate:o.bd+"T08:00:00Z",dueDate:o.due+"T17:00:00Z",description:o.w.trim(),netMinor:n.minor,taxMinor:t.minor,currency:cur}});
    if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const st=(e:R)=>{const s=str(e.status);return s==="PAID"?"Paid":s==="APPROVED"?"Approved":"Draft";};
 const cols:Col<R>[]=[{t:w("Bill"),f:e=><b>{str(e.voucherNumber)||str(e.billNumber)||str(e.expenseId).slice(0,8)}</b>},{t:w("Supplier"),f:e=><><b>{str(e.vendorName)}</b><small>{str(e.description)}</small></>,sort:e=>str(e.vendorName)},
  {t:w("Due"),f:e=><>{f.day(e.dueDate)}<small>{w(band(e))}</small></>,sort:e=>str(e.dueDate)},{t:w("Amount"),num:true,f:e=>f.money(e.totalMinor,e.currency),sort:e=>numv(e.totalMinor)},{t:w("State"),f:e=><Badge s={st(e)}/>}];
 const openBills=rows.filter(e=>str(e.status)!=="PAID");
 return <Page>
  <Head icon={<Wallet aria-hidden="true"/>} title={w("Expenses")} sub={w("Supplier bills: record, approve, pay")}><Actions items={[newBill]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Kpis items={["Not due","1–30 days","31–60 days","Over 60 days"].map((b,k)=>({t:w(b),v:f.money(openBills.filter(e=>band(e)===b).reduce((s,e)=>s+numv(e.totalMinor),0),cur),icon:<Calculator/>,tone:k===3?"urg" as const:k?"warn" as const:undefined}))}/>
  {list.failure&&<Note tone="urg">{w("The billing service is not answering")}</Note>}
  <List label={w("Expenses")} rows={rows} cols={cols} rowKey={e=>str(e.expenseId)} search={e=>str(e.billNumber)+" "+str(e.vendorName)+" "+str(e.description)} chips={["Draft","Approved","Paid"].map(k=>({key:k,label:w(k)}))} chipOf={e=>[st(e)]}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} empty={w("Nothing to show.")} panel={e=>{
    const appr:Act={id:"appr",label:w("Approve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:e.recordedByMe===true?w("You recorded it: another person must approve"):flow.can("m19:refund_approve")?undefined:w("Your job does not approve bills."),
     form:{title:w("Approve"),ok:w("Approve"),info:w("Never your own expense."),fields:[{k:"c",label:w("Bill and delivery checked"),type:"check"}],
      run:async o=>{if(o.c!=="true")return w("Fill in:")+" "+w("Bill and delivery checked");const r=await call("POST","expenses/"+str(e.expenseId)+"/approve",{body:{}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
    const pay:Act={id:"payex",label:w("Pay"),icon:<Banknote aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:cashier")?undefined:w("Your job does not pay bills."),
     form:{title:w("Record payment"),ok:w("Record and print voucher"),icon:<Printer aria-hidden="true"/>,fields:[{k:"how",label:w("Paid by"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)}))},{k:"ref",label:w("Reference"),type:"text"}],
      run:async o=>{const r=await call("POST","expenses/"+str(e.expenseId)+"/pay",{body:{tenderCode:o.how,paymentRef:o.ref.trim()}});if(!r.ok)return refusal(w,r.code);
       const p=await pr.print("print/expenses/"+str(e.expenseId),w("Payment voucher"));done(p?refusal(w,p):w("Saved"));return "";}}};
    return <><h2>{str(e.vendorName)}</h2><KV rows={[[w("Number"),str(e.voucherNumber)||str(e.billNumber)||"—"],[w("For"),str(e.description)],[w("Amount"),f.money(e.totalMinor,e.currency)],[w("Due"),f.day(e.dueDate)||"—"],[w("Age"),w(band(e))],[w("Recorded by"),e.recordedByMe===true?w("You"):str(e.createdByName)||w("Another person")],[w("State"),<Badge key="s" s={st(e)}/>]]}/>
     <Actions items={[st(e)==="Draft"&&appr,st(e)==="Approved"&&pay]} open={open} setOpen={setOpen} onDone={done}/>
     {st(e)==="Paid"&&<Row><Btn label={w("Print voucher")} icon={<Printer aria-hidden="true"/>} disabled={pr.busy} reason={w("Working…")} onClick={()=>void pr.print("print/expenses/"+str(e.expenseId),w("Payment voucher")).then(x=>{if(x)toast.show(refusal(w,x));})}/></Row>}</>;}}/>
  <Grid2 insight><Chart title={w("Bills by supplier")} sub={w("Amount")}><HBars rows={sumBy(rows,e=>str(e.vendorName),e=>numv(e.totalMinor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Bills by state")} sub={w("Amount")}><Donut rows={sumBy(rows,e=>w(st(e)),e=>numv(e.totalMinor))} label={w("Bills by state")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {pr.node}{toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Bank reconciliation */
export function BankReconciliation(){
 const w=useW();const f=useFmt();const {digits}=useBilling();const flow=useBillingFlow();const toast=useToast();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);const [acct,setAcct]=useState("");
 const rec=useGet<{items?:R[];ledgerAccounts?:R[]}>("reconciliations",undefined,[tick]);
 const rows=listOf(rec.data);const accts=listOf(rec.data?.ledgerAccounts);
 const jr=useGet<unknown>(acct?"ledger/journals":null,{accountCode:acct},[acct,tick]);
 const ents=journalItems(jr.data).map(x=>toJournalEntry(x)).map(e=>({e,net:netOnAccount(e,acct)})).filter(x=>x.net!==0);
 const cur=Object.keys(digits).length===1?Object.keys(digits)[0]:str(rows[0]?.currency);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const can=flow.can("m19:post");
 const start:Act={id:"newrec",label:w("New"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:can?undefined:w("Your job does not reconcile the bank."),
  form:{title:w("Start a reconciliation"),ok:w("Close reconciliation"),info:w("A difference needs a written explanation. Once closed it cannot change."),
   onChange:(k,v)=>{if(k==="a")setAcct(v);},
   live:v=><p className="cx-big" aria-live="polite">{w("Ticked as cleared:")} {f.money(ents.filter((_,i)=>v["l"+i]==="true").reduce((s,x)=>s+x.net,0),cur)}</p>,
   fields:[{k:"a",label:w("Account"),type:"select",options:accts.map(a=>({v:str(a.code),l:str(a.code)+" "+str(a.name)}))},{k:"s",label:w("Statement ending balance"),type:"money"},
    {k:"n",label:w("Explanation of any difference"),type:"area",optional:true},{k:"per",label:w("Period label"),type:"text"},
    ...ents.slice(0,40).map((x,i)=>({k:"l"+i,label:w("Cleared:")+" "+(x.e.entryNumber||x.e.entryId.slice(0,8))+" · "+x.e.label+" · "+f.money(x.net,cur),type:"check" as const,optional:true}))],
   run:async o=>{if(rows.some(r=>str(r.accountCode)===o.a&&str(r.status)==="OPEN"))return w("One is already open for this account");const s=toMinor(o.s,decimalsFor(digits,cur));if(!s.ok)return w("Fill in:")+" "+w("Statement ending balance");
    const ids=ents.slice(0,40).filter((_,i)=>o["l"+i]==="true").map(x=>x.e.entryId);
    const r=await call<R>("POST","reconciliations",{body:{accountCode:o.a,periodLabel:o.per.trim(),statementEndingMinor:s.minor,clearedEntryIds:ids}});if(!r.ok)return refusal(w,r.code);
    const id=str(r.data.reconciliationId);if(numv(r.data.differenceMinor)!==0&&!o.n.trim()){done(w("Saved"));return "";}
    const x=await call("POST","reconciliations/"+id+"/close",{body:o.n.trim()?{note:o.n.trim()}:{}});done(x.ok?w("Saved"):refusal(w,x.code));return "";}}};
 const st=(r:R)=>str(r.status)==="CLOSED"?"Closed":"Open";
 const cols:Col<R>[]=[{t:w("Account"),f:r=><><b>{str(r.accountCode)+" "+str(r.accountName)}</b><small>{str(r.periodLabel)}</small></>},{t:w("Period ends"),f:r=>f.day(r.periodEnd)||str(r.periodLabel)},
  {t:w("Books"),num:true,f:r=>f.money(r.bookBalanceMinor,cur)},{t:w("Statement"),num:true,f:r=>r.statementEndingMinor==null?"—":f.money(r.statementEndingMinor,cur)},{t:w("State"),f:r=><Badge s={st(r)}/>}];
 return <Page>
  <Head icon={<Landmark aria-hidden="true"/>} title={w("Bank reconciliation")} sub={w("Check the books against bank and mobile money statements")}><Actions items={[start]} open={open} setOpen={setOpen} onDone={done}/></Head>
  {rec.failure&&<Note tone="urg">{w("The billing service is not answering")}</Note>}
  <List label={w("Bank reconciliation")} rows={rows} cols={cols} rowKey={r=>str(r.reconciliationId)} search={r=>str(r.accountCode)+" "+str(r.accountName)+" "+str(r.periodLabel)} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} empty={w("Nothing to show.")}
   panel={r=>{const close:Act={id:"stmt",label:w("Enter statement"),icon:<FileCheck aria-hidden="true"/>,kind:"p",disabled:can?undefined:w("Your job does not reconcile the bank."),
     form:{title:w("Compare with the statement"),ok:w("Close reconciliation"),info:w("A difference needs a written explanation. Once closed it cannot change."),fields:[{k:"n",label:w("Explanation of any difference"),type:"area",optional:numv(r.differenceMinor)===0}],
      run:async o=>{const x=await call("POST","reconciliations/"+str(r.reconciliationId)+"/close",{body:o.n?.trim()?{note:o.n.trim()}:{}});if(!x.ok)return refusal(w,x.code);done(w("Saved"));return "";}}};
    return <><h2>{str(r.accountCode)+" "+str(r.accountName)}</h2><KV rows={[[w("Period ends"),f.day(r.periodEnd)||str(r.periodLabel)],[w("Books"),f.money(r.bookBalanceMinor,cur)],[w("Statement"),r.statementEndingMinor==null?"—":f.money(r.statementEndingMinor,cur)],
     [w("Difference"),r.differenceMinor==null?"—":f.money(r.differenceMinor,cur)],[w("State"),<Badge key="s" s={st(r)}/>],...(r.closeNote?[[w("Note"),str(r.closeNote)] as [string,string]]:[])]}/>
     <Actions items={[st(r)==="Open"&&close]} open={open} setOpen={setOpen} onDone={done}/></>;}}/>
  <Grid2 insight><Chart title={w("Book balance by account")} sub={w("Latest period")}><HBars rows={sumBy(rows,r=>str(r.accountName)||str(r.accountCode),r=>numv(r.bookBalanceMinor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Reconciliations")} sub={w("Number by state")}><HBars rows={sumBy(rows,r=>w(st(r)),()=>1)} fmt={String} none={w("Nothing yet")}/></Chart></Grid2>
  {toast.node}
 </Page>;
}
