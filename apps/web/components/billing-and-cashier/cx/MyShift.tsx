"use client";
/**
 * My shift, as drawn (PAGES["My shift"] + EXTRA["My shift"] + INSIGHT["My shift"]): open a shift (currency, start amount), the open shift's
 * figures, Hand over for count (the cashier), Count and close by notes and coins (a different person, or the cashier when the hospital asks for no
 * second person: setting shift_close_second_person; the service says which in canClose),
 * print the shift report and the daily cashier report, earlier shifts, reprints, and the two drawn charts. Counted cash is only added.
 */
import {belowZero} from "../../../lib/status-colours";
import {useState} from "react";
import {Calculator,Calendar,Checks,Clock,Landmark,Lock,LockOpen,Printer,Send} from "./icons";
import {X} from "lucide-react";
import {DateInput} from "../../ui/DateInput";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {dayAt} from "../../../lib/billing-and-cashier/hospital-day";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {facilityToday,useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow} from "../ui";
import type {PrintedDoc} from "../../../lib/billing-and-cashier/printed-doc";
import {Actions,Badge,Btn,Card,Chart,Cols,Grid2,Head,Line,List,Note,Page,Row,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {isCashAccount,isRequest,listOf,moneyAccounts,numv,sentOrSaved,stateWord,str,useFmt,useGet,useStaffName,useTenders} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {Preview} from "./Preview";
import {MoneySetup,ReadFailed} from "./ReadFailed";
import {useW} from "./words";

/** The hospital's own shift number when the service gives one, otherwise the short reference. */
const shiftNo=(x:R)=>str(x.shiftNumber)||"SH-"+str(x.shiftId).slice(0,8).toUpperCase();
/** The cashier's own shift: open it with a start amount, hand it over, count it and close it. The billing service works out the expected cash; the
 * count is entered by notes and coins so that a difference shows. */
export function MyShift(){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [doc,setDoc]=useState<{d:PrintedDoc;title:string}|null>(null);const [err,setErr]=useState("");
 const shifts=useGet<R[]>("shifts",undefined,[tick]);
 const moves=useGet<{canMove?:boolean}>("ledger/transfers",undefined,[tick]);
 const ledgers=useGet<R[]>("config/ledger-accounts",undefined,[tick]);
 const tenders=useTenders();
 const acctOpts=moneyAccounts(listOf(ledgers.data),tenders.active).map(x=>({v:str(x.code),l:str(x.code)+" "+str(x.name)}));
 const currencies=useGet<R[]>("config/currencies");
 const settings=useGet<{settings?:R[]}>("settings");
 const all=listOf(shifts.data);
 useFacilityProfile();const dir=useStaffDirectory();const staffName=useStaffName();
 const who=(s:R)=>staffName(s.cashierId)||dir.find(str(s.cashierId))?.displayName?.trim()||str(s.cashierLabel)||(s.mine?w("You"):"—");
 const closer=(s:R)=>staffName(s.closedBy)||dir.find(str(s.closedBy))?.displayName?.trim()||str(s.closedByLabel)||"—";
 const myOpen=all.find(s=>s.mine===true&&str(s.status)==="OPEN");const mine=myOpen??all.find(s=>s.mine===true&&str(s.status)==="SUBMITTED");
 // Several drawers can wait at once: what was handed over stands first, and with more than one the person chooses which to count.
 const toClose=all.filter(s=>s.mine!==true&&s.canClose===true).sort((a,b)=>Number(str(b.status)==="SUBMITTED")-Number(str(a.status)==="SUBMITTED"));
 const offered=mine?[mine,...toClose]:toClose;const [chosen,setChosen]=useState<string|null>(null);
 const current=offered.find(s=>str(s.shiftId)===chosen)??offered[0];
 const active=listOf(currencies.data).filter(x=>str(x.status)==="ACTIVE");
 // "Move money" is drawn on Ledger, Cash & transfers; a hospital may also show it here (setting shift_show_move_money, default 0 as drawn).
 const showMove=numv((settings.data?.settings??[]).find(x=>x.key==="shift_show_move_money")?.value)===1;
 const den=(()=>{const row=(settings.data?.settings??[]).find(x=>x.key==="cash_denominations");const v=row&&numv(row.version)>0?row.value:null;
  return Array.isArray(v)&&v.length&&v.every(x=>Number.isSafeInteger(x)&&x>0)?[...(v as number[])].sort((a,b)=>b-a):null;})();
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const print=async(path:string,body:Record<string,unknown>,title:string)=>{setErr("");const r=await call<PrintedDoc>("POST",path,{body:{...body,locale:lang}});if(!r.ok){setErr(refusal(w,r.code));return;}setDoc({d:r.data,title});};
 // The service prints for the jobs with the print right only: for the others the button is closed and says why.
 const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.");
 const openAct:Act={id:"open",label:w("Open shift"),icon:<LockOpen aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:cashier")?undefined:w("Your job does not take money at a till."),
  form:{title:w("Open a shift"),ok:w("Open shift"),icon:<LockOpen aria-hidden="true"/>,info:w("One shift per cashier. Cash cannot be taken without one."),
   fields:[{k:"cur",label:w("Currency"),type:"select",options:active.map(x=>({v:str(x.code),l:str(x.code)})),def:active.length===1?str(active[0].code):undefined},{k:"float",label:w("Cash in the drawer at the start"),type:"money"}],
   run:async v=>{const m=toMinor(v.float,decimalsFor(digits,v.cur));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Cash in the drawer at the start");
    const r=await call("POST","shifts",{body:{currency:v.cur,openingFloatMinor:m.minor}});
    // Sent twice, or opened on another screen: the shift is there, so the page shows it.
    if(!r.ok&&r.code==="shift_already_open"){setOpen(null);done(refusal(w,r.code));return "keep";}
    if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const cur=str(current?.currency);const dec=decimalsFor(digits,cur);const exp=numv(current?.expectedCashMinor);
 const counted=(v:Record<string,string>)=>den?den.reduce((s,d)=>s+d*(Number.parseInt(v["d"+d]||"0",10)||0),0):(()=>{const m=toMinor(v.total??"",dec);return m.ok?m.minor:null;})();
 // The cashier may count and close the own shift: the hospital asks for no second person.
 const alone=current?.mine===true&&current.canClose===true;
 const hand:Act={id:"hand",label:w("Hand over for count"),icon:<Send aria-hidden="true"/>,kind:alone?undefined:"p",
  form:{title:w("Hand over the drawer for counting"),ok:w("Hand over"),icon:<Send aria-hidden="true"/>,info:w(alone?"The drawer takes no more money. Then count it and close the shift.":"Another person counts the money and closes the shift."),
   fields:[{k:"c",label:w("The drawer is ready to be counted"),type:"check"}],
   run:async()=>{const r=await call("POST","shifts/"+str(current?.shiftId)+"/submit",{body:{expectedVersion:numv(current?.version)}});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}}};
 const close:Act={id:"closecount",label:w("Count and close"),icon:<Calculator aria-hidden="true"/>,kind:current?.mine&&!alone?undefined:"p",
  disabled:current?.canClose===true?undefined:w("A different person counts and closes the shift."),
  form:{title:w(alone?"Count and close":"Count and close (not the cashier)"),ok:w("Close shift"),icon:<Checks aria-hidden="true"/>,
   fields:[...(den&&dec!==null?den.map(d=>({k:"d"+d,label:f.money(d,cur)+" × "+w("how many"),type:"text" as const,optional:true})):[{k:"total",label:w("Counted"),type:"money" as const}]),{k:"why",label:w("Variance reason, if different"),type:"area",optional:true}],
   live:v=>{const t=counted(v);return <p className="cx-big" aria-live="polite">{w("Counted:")} {t===null?"—":f.money(t,cur)}</p>;},
   run:async v=>{const t=counted(v);// An empty drawer that should be empty, or whose difference is explained, can be closed; otherwise nothing was counted yet.
    if(t===null||(den&&t===0&&exp!==0&&!v.why?.trim()))return w("Count the drawer first");const diff=t-exp;
    if(diff&&!v.why?.trim())return w("Expected")+" "+f.money(exp,cur)+". "+w("Give the reason for")+" "+f.money(Math.abs(diff),cur)+" "+(diff>0?w("over"):w("short"))+".";
    const r=await call("POST","shifts/"+str(current?.shiftId)+"/close",{body:{countedCashMinor:t,varianceReason:v.why?.trim()||undefined,expectedVersion:numv(current?.version)}});
    // Money came in or went out since this page was read: the figures are read again, and what was counted stays in the form.
    if(!r.ok&&["variance_reason_required","stale_version"].includes(r.code))setTick(x=>x+1);
    if(!r.ok)return refusal(w,r.code);const closedId=str(current?.shiftId);done(w("Saved"));
    // The report of the shift opens by itself, as the receipt does after a payment; it stays under Reports and reprints.
    if(!noPrint&&closedId)void print("print/shifts/"+closedId,{},w("Shift reconciliation"));return "";}}};
 // The sheet on which the notes and coins are written while they are counted: printed beside the count, for a shift that is open or handed over.
 const sheet:Act={id:"countsheet",label:w("Print note and coin sheet"),icon:<Printer aria-hidden="true"/>,disabled:noPrint,onClick:()=>void print("print/billetage/"+str(current?.shiftId),{},w("Count sheet"))};
 const transferForm=(kindDef:string)=>({title:w(kindDef==="BANK_DEPOSIT"?"Deposit to bank":"Move money"),ok:w("Record"),icon:<Landmark aria-hidden="true"/>,
   info:w("Between two of the hospital's accounts, in one currency. The service refuses a locked month."),
   fields:[...(kindDef==="BANK_DEPOSIT"?[]:[{k:"kind",label:w("Kind"),type:"select" as const,options:[{v:"INTERNAL_TRANSFER",l:w("Internal transfer")},{v:"PETTY_CASH",l:w("Petty cash")},{v:"BANK_DEPOSIT",l:w("Deposit to bank")}],def:"INTERNAL_TRANSFER"}]),
    {k:"from",label:w("From account"),type:"select" as const,options:acctOpts},{k:"to",label:w("To account"),type:"select" as const,options:acctOpts},
    {k:"cur",label:w("Currency"),type:"select" as const,options:Object.keys(digits).map(x=>({v:x,l:x})),def:cur||(Object.keys(digits).length===1?Object.keys(digits)[0]:undefined)},
    {k:"amt",label:w("Amount"),type:"money" as const},{k:"ref",label:w("Reference"),type:"text" as const}],
   run:async(o:Record<string,string>)=>{const kind=o.kind||kindDef;const m=toMinor(o.amt,decimalsFor(digits,o.cur));
    if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");if(o.from===o.to)return w("The two accounts must be different");
    const shiftId=isCashAccount(tenders.active,o.from)&&current?.mine===true&&str(current.status)==="OPEN"?str(current.shiftId):undefined;
    const r=await call<R>("POST","ledger/transfers",{body:{kind,fromAccountCode:o.from,toAccountCode:o.to,amountMinor:m.minor,currency:o.cur,reference:o.ref.trim(),...(shiftId?{shiftId}:{})}});
    if(!r.ok)return refusal(w,r.code);done(sentOrSaved(w,r.data));
    if(isRequest(r.data))return "";
    if(kind==="BANK_DEPOSIT"&&shiftId)await print("print/deposit-slips/"+shiftId,{},w("Bank or mobile money deposit slip"));
    return "";}});
 // Who may move money is the hospital's pick (setting cash_banking_by); the read of the transfers says whether this person is picked.
 const notBanker=moves.data?.canMove===false?w("Your job is not picked for this step. The control panel says who may."):undefined;
 const depositBank:Act={id:"depbank",label:w("Deposit to bank"),icon:<Landmark aria-hidden="true"/>,disabled:notBanker,form:transferForm("BANK_DEPOSIT")};
 const moveMoney:Act={id:"movemoney",label:w("Move money"),icon:<Landmark aria-hidden="true"/>,disabled:notBanker,form:transferForm("INTERNAL_TRANSFER")};
 const period:Act={id:"period",label:w("Daily cash report"),icon:<Calendar aria-hidden="true"/>,disabled:noPrint,
  form:{title:w("Daily cash report for a period"),ok:w("Print"),icon:<Printer aria-hidden="true"/>,fields:[{k:"a",label:w("From"),type:"date",def:facilityToday()},{k:"b",label:w("Until"),type:"date",def:facilityToday()}],
   run:async v=>{if(v.b<v.a)return w("The end is before the start");await print("print/daily-reports",{from:dayAt(v.a),until:dayAt(v.b,1)},w("Daily cashier report"));return "";}}};
 const cols:Col<R>[]=[{t:w("Shift"),f:s=><b>{shiftNo(s)}</b>},{t:w("Cashier"),f:who},{t:w("Opened"),f:s=>f.day(s.openedAt)+" "+f.time(s.openedAt)},
  {t:w("Closed"),f:s=>s.closedAt?f.day(s.closedAt)+" "+f.time(s.closedAt):"—"},{t:w("Expected"),num:true,f:s=>f.money(s.expectedCashMinor,s.currency)},
  {t:w("Counted"),num:true,f:s=>s.countedCashMinor==null?"—":f.money(s.countedCashMinor,s.currency)},{t:w("Difference"),num:true,f:s=><span className={belowZero(s.varianceMinor)}>{s.varianceMinor==null?"—":numv(s.varianceMinor)===0?w("Exact"):f.money(s.varianceMinor,s.currency)}</span>},
  {t:w("Reason for the difference"),f:s=>why(s)||"—"},{t:w("Carried to the bank"),num:true,f:s=>s.bankedMinor==null?"—":f.money(s.bankedMinor,s.currency)},{t:w("State"),f:s=><Badge s={stateWord(s.status)}/>}];
 // Earlier shifts: the last 100 the service gives, or every shift closed between two hospital days when a period is chosen (the read's from and to).
 const [pFrom,setPFrom]=useState("");const [pTo,setPTo]=useState("");const periodOn=!!pFrom&&!!pTo,periodBad=periodOn&&pTo<pFrom;
 const inPeriod=useGet<R[]>(periodOn&&!periodBad?"shifts":null,{status:"CLOSED",from:pFrom,to:pTo},[tick]);
 const closed=periodOn&&!periodBad?listOf(inPeriod.data):all.filter(s=>str(s.status)==="CLOSED");
 // The counted cash of a closed shift is carried to the bank once (V1880). The service says for each shift whether this person may (canBank) and why not.
 const toBank=closed.filter(s=>s.bankedMinor==null&&numv(s.countedCashMinor)>0);
 const bankable=toBank.filter(s=>s.canBank===true);
 const bankWhy=(c:string)=>c==="NOT_PICKED"?w("Your job is not picked for this step. The control panel says who may."):c==="OTHER_CASHIER"?w("Only the cashier of the shift or a supervisor carries its cash to the bank."):w("Nothing to carry to the bank.");
 const cashOpts=acctOpts.filter(o=>isCashAccount(tenders.active,o.v));
 const bankClosed:Act={id:"bankclosed",label:w("Carry counted cash to the bank"),icon:<Landmark aria-hidden="true"/>,kind:"p",disabled:bankable.length?undefined:bankWhy(str(toBank[0]?.bankClosedReason)),
  form:{title:w("Carry counted cash to the bank"),ok:w("Record"),icon:<Landmark aria-hidden="true"/>,info:w("Once for each closed shift, and never more than was counted."),
   fields:[{k:"sh",label:w("Shift"),type:"select",options:bankable.map(s=>({v:str(s.shiftId),l:shiftNo(s)+" · "+who(s)+" · "+f.money(s.countedCashMinor,s.currency)}))},
    {k:"from",label:w("From account"),type:"select",options:cashOpts,def:cashOpts.length===1?cashOpts[0].v:undefined},{k:"to",label:w("To account"),type:"select",options:acctOpts.filter(o=>!isCashAccount(tenders.active,o.v))},
    {k:"amt",label:w("Amount"),type:"money"},{k:"ref",label:w("Slip or transaction number"),type:"text"}],
   run:async o=>{const s=bankable.find(x=>str(x.shiftId)===o.sh);if(!s)return w("Fill in:")+" "+w("Shift");
    const m=toMinor(o.amt,decimalsFor(digits,str(s.currency)));if(!m.ok||m.minor<=0)return w("Fill in:")+" "+w("Amount");
    if(m.minor>numv(s.countedCashMinor))return w("More than was counted in this shift.");
    const r=await call<R>("POST","ledger/transfers",{body:{kind:"BANK_DEPOSIT",fromAccountCode:o.from,toAccountCode:o.to,amountMinor:m.minor,currency:str(s.currency),reference:o.ref.trim(),closedShiftId:str(s.shiftId)}});
    if(!r.ok)return refusal(w,r.code);done(sentOrSaved(w,r.data));
    if(!isRequest(r.data)&&!noPrint&&r.data?.transferId)await print("print/transfer-slips/"+str(r.data.transferId),{},w("Transfer slip"));
    return "";}}};
 /** Why the count differed from what was expected, as written when the shift was closed. */
 const why=(s:R)=>str(s.varianceReason).trim();
 // What came in other than cash, per way of paying, and the number of receipts: the service's own totals of the shift, a dash while it gives none.
 const byTender=Array.isArray(current?.takenByTender)?listOf(current?.takenByTender):null;
 const otherWays=tenders.active.filter(x=>str(x.kind)!=="CASH");
 const daily:Act={id:"daily",label:w("Print daily cash report of the hospital"),icon:<Printer aria-hidden="true"/>,disabled:noPrint,onClick:()=>void print("print/daily-reports",{from:str(current?.openedAt),until:new Date().toISOString()},w("Daily cash report of the hospital"))};
 return <Page>
  <Head icon={<Clock/>} title={w("My shift")} sub={w(alone||!current?"Open, take payments, count and close.":"Open, take payments, count, submit. A supervisor closes.")}/>
  <ReadFailed failure={shifts.failure} reload={shifts.reload}/>
  <MoneySetup tenders={tenders}/>
  {offered.length>1&&<Card title={w("Choose the shift to count")}><Row>{offered.map(s=><Btn key={str(s.shiftId)} label={shiftNo(s)+" · "+who(s)+" · "+w(str(s.status)==="SUBMITTED"?"Handed over":"Open")} icon={<Clock aria-hidden="true"/>}
   pressed={s===current} kind={s===current?"p":""} onClick={()=>{setChosen(str(s.shiftId));setOpen(null);}}/>)}</Row></Card>}
  {/* Until the shifts were read nobody knows whether one is open: the page neither says "no shift" nor offers a second one. */}
  {!current&&shifts.data===undefined?!shifts.failure&&<Card><p style={{color:"var(--muted)"}}>{w("Loading…")}</p></Card>
  :!current?<Card><Note tone="warn" icon={<Lock aria-hidden="true"/>}>{w("No shift is open.")}</Note><Actions items={[openAct]} open={open} setOpen={setOpen} onDone={done}/></Card>
  :<Card><div className="cx-row between"><h2>{shiftNo(current)} · {who(current)}</h2><Badge s={str(current.status)==="SUBMITTED"?"Handed over":"Open"}/></div>
   <Line a={w("Opened")} b={f.when(current.openedAt)}/>
   <Line a={w("Start amount")} b={f.money(current.openingFloatMinor,cur)}/>
   <Line a={w("Cash taken, less cash refunds")} b={current.openingFloatMinor==null?"—":f.money(exp-numv(current.openingFloatMinor),cur)}/>
   {otherWays.map(x=><Line key={str(x.code)} a={tenders.name(x.code)} b={byTender?f.money(byTender.filter(t=>str(t.tenderCode)===str(x.code)).reduce((s,t)=>s+numv(t.amountMinor),0),cur):"—"}/>)}
   <Line a={w("Receipts")} b={current.receiptsCount==null?"—":String(numv(current.receiptsCount))}/>
   {str(current.status)==="SUBMITTED"?<>
    <Line a={w("Expected in the drawer")} b={f.money(exp,cur)} t/>
    <Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w(alone?"Handed over. Count the money and close the shift.":"Handed over. A different person counts and closes it.")}</Note>
    {/* The shift report exists once the shift is closed (the service refuses it before): it opens by itself after "Close shift" and is reprinted below. */}
    <Actions items={[close,sheet]} open={open} setOpen={setOpen} onDone={done}/>
   </>:<>
    <Line a={w("Expected in the drawer")} b={f.money(exp,cur)} t/>
    {!current.mine&&<><Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("The cashier has not handed over. A supervisor may count and close.")}</Note><Actions items={[close,sheet]} open={open} setOpen={setOpen} onDone={done}/></>}
    {current.mine&&<Actions items={[alone&&close,alone&&sheet,current.canSubmit!==false&&hand]} open={open} setOpen={setOpen} onDone={done}/>}
    <Actions items={[daily,depositBank,showMove&&moveMoney]} open={open} setOpen={setOpen} onDone={done}/>
   </>}
  </Card>}
  {/* A drawer handed over, or a colleague's shift shown above, does not stop a cashier from opening their own: the service allows one OPEN shift each. */}
  {current&&!myOpen&&!shifts.failure&&flow.can("m19:cashier")&&<Card><Note tone="warn" icon={<Lock aria-hidden="true"/>}>{w("You have no open shift of your own.")}</Note><Actions items={[openAct]} open={open} setOpen={setOpen} onDone={done}/></Card>}
  {err&&<Note tone="urg">{err}</Note>}
  <h2 className="cx-h">{w("Earlier shifts")}</h2>
  <Card><div className="cx-row"><label>{w("Closed from")} <DateInput type="date" max={facilityToday()} value={pFrom} onChange={e=>setPFrom(e.target.value)}/></label>
   <label>{w("Until")} <DateInput type="date" max={facilityToday()} value={pTo} onChange={e=>setPTo(e.target.value)}/></label>
   {(pFrom||pTo)&&<Btn label={w("Show the last shifts")} icon={<X aria-hidden="true"/>} onClick={()=>{setPFrom("");setPTo("");}}/>}</div>
   <small role="status">{periodBad?w("The end is before the start"):periodOn?inPeriod.loading?w("Loading…"):inPeriod.failure?refusal(w,inPeriod.failure.code):closed.length+" · "+w("Every shift closed in these days."):w("The last 100 shifts are listed. Choose two days to see every shift closed between them.")}</small></Card>
  <List label={w("Earlier shifts")} rows={closed} cols={cols} rowKey={s=>str(s.shiftId)} search={s=>shiftNo(s)+" "+who(s)+" "+why(s)}/>
  {toBank.length>0&&<Card title={w("Cash still to carry to the bank")}><small>{toBank.length+" · "+w("Closed shifts whose counted cash was not yet carried to the bank.")}</small>
   <Actions items={[bankClosed]} open={open} setOpen={setOpen} onDone={done}/></Card>}
  <Card title={w("Reports and reprints")}>
   <Actions items={[period]} open={open} setOpen={setOpen} onDone={done}/>
   {closed.length>0&&<table className="list-rows cx-tb"><caption className="sr">{w("Reports and reprints")}</caption><thead><tr><th scope="col">{w("Shift")}</th><th scope="col">{w("Closed by")}</th><th scope="col">{w("Difference")}</th><th scope="col">{w("Reason for the difference")}</th><th scope="col"></th></tr></thead>
    <tbody>{closed.map(s=><tr key={str(s.shiftId)}><td data-l={w("Shift")}>{shiftNo(s)} · {who(s)}</td><td data-l={w("Closed by")}>{closer(s)}</td>
     <td data-l={w("Difference")} className={belowZero(s.varianceMinor)}>{s.varianceMinor==null?"—":numv(s.varianceMinor)===0?w("Exact"):f.money(s.varianceMinor,s.currency)}</td><td data-l={w("Reason for the difference")}>{why(s)||"—"}</td>
     <td><Btn label={w("Reprint")} icon={<Printer aria-hidden="true"/>} disabled={!!noPrint} reason={noPrint} onClick={()=>void print("print/shifts/"+str(s.shiftId),{},w("Shift reconciliation"))}/></td></tr>)}</tbody></table>}
  </Card>
  <Grid2 insight>
   <Chart title={w("Expected against counted")} sub={w("Closed shifts")}>{closed.length?<Cols label={w("Counted by shift")} rows={closed.slice(0,7).reverse().map(s=>[shiftNo(s).slice(3),numv(s.countedCashMinor)])} fmt={n=>f.money(n,cur||str(closed[0]?.currency))} short={n=>f.short(n,str(closed[0]?.currency))}/>:<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}</Chart>
   <Chart title={w("Differences")} sub={w("Counted less expected")}>{closed.length===0&&<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}{closed.slice(0,5).map(s=><Line key={str(s.shiftId)} a={shiftNo(s)+" · "+who(s)} b={<span className={belowZero(s.varianceMinor)}>{s.varianceMinor==null?"—":numv(s.varianceMinor)===0?w("Exact"):f.money(s.varianceMinor,s.currency)}</span>}/>)}</Chart>
  </Grid2>
  <Preview doc={doc?.d??null} title={doc?.title??""} onClose={()=>setDoc(null)}/>
  {toast.node}
 </Page>;
}
