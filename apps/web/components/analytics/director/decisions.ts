/**
 * Where each approval of the director is sent: one case per kind of request, to the service that owns it.
 * To make another kind decidable, add its case here and its name in pieces.tsx; the Approvals page and its forms need no change.
 */
import {proxyPost} from "./shared";

type Item=Record<string,unknown>;
/** Posts and offers of employment have no refusal in the drawing, and the pay of an approver is reversed on the payroll page: no Refuse button. */
export const refusable=(x:Item):boolean=>x.refusable!==false&&!["POSTS","OFFER","PAYROLL_HELD_PAY","DOCUMENT_TEMPLATES"].includes(String(x.kind));
/** Whether the owning service keeps the words of an approval. Where it does not, the form does not ask for any. */
export const keepsNote=(x:Item):boolean=>x.stage!=="FIRST_SIGNATURE"&&!["EXPENSE","PRICE_CHANGE","PAYROLL_HELD_PAY","DOCUMENT_TEMPLATES","PAY_CHANGE"].includes(String(x.kind));

/**
 * The kinds whose approval lets money leave the hospital: a refund to a patient, the payroll and the pay of an approver, a salary advance, the last pay of a
 * person who leaves, a supplier's bill.
 * Their approval is asked once in front before it is sent; every other kind stays one press. A write-off has no kind yet: when billing adds
 * one, its name is added here.
 */
const MOVES_MONEY=new Set(["PAYMENT_REFUND","DEPOSIT_REFUND","PAYROLL_RUN","PAYROLL_HELD_PAY","PAY_ADVANCE","FINAL_SETTLEMENT","EXPENSE","WRITE_OFF"]);
export const movesMoney=(x:Item):boolean=>MOVES_MONEY.has(String(x.kind));

type StockRead={lines?:{lineNo:number;quantityRequested:number}[];version?:number};
type Sent={item:Item;/** The stock request as it was read for the first press. */stock?:StockRead};
/**
 * What each decision command went out with, until its answer is known. When the reply is lost the decision may be saved, and the request then has a
 * newer version: the second press must send the very same command, or the service takes it for another one and refuses it.
 */
const waitingForAnswer=new Map<string,Sent>();
/** Sends a decision; a second press of the same command (key) repeats the first one, whatever was read meanwhile. See send for the rest. */
export async function decideItem(x:Item,approve:boolean,note:string,key:string,notPaidHere=false):Promise<string|void>{
 const command=JSON.stringify([key,x.source,x.kind,x.id,approve]),sent=waitingForAnswer.get(command)??{item:x};
 waitingForAnswer.set(command,sent);
 const refused=await send(sent,approve,note,key,notPaidHere);
 // Saved, or refused because somebody else changed the request: nothing is left to repeat, and the next press goes with what is read then.
 if(!refused||refused==="stale_version"||refused==="version_conflict")waitingForAnswer.delete(command);
 return refused;
}
/**
 * The director's decision on an approvals-inbox item. Each service checks the right and the version again and refuses a person deciding their
 * own request. Returns the refusal code, or nothing when saved. notPaidHere: the person has ticked that no line of the payroll is their own pay.
 */
async function send(sent:Sent,approve:boolean,note:string,key:string,notPaidHere:boolean):Promise<string|void>{
 const x=sent.item;const id=encodeURIComponent(String(x.id??""));const ver=Number(x.version??0);const n=note.trim();
 const money={decision:approve?"APPROVE":"REJECT",...(n?{note:n}:{}),expectedVersion:ver};
 switch(`${String(x.source)}:${String(x.kind)}`){
  case "M21:REQUISITION":
   if(approve&&x.stage==="FIRST_SIGNATURE")return proxyPost("/api/operations/proxy/M21/procurement/requisitions/"+id+"/first-signature",{commandId:key},key);
   return proxyPost("/api/operations/proxy/M21/items/"+id+"/transitions",
    {action:approve?"APPROVE":"REJECT",expectedVersion:ver,fields:n?{decisionNote:n}:{},commandId:key},key);
  // Every line is approved as requested; a change of quantity is made by the stores.
  case "M22:STOCK_REQUEST":{
   if(!approve)return proxyPost("/api/operations/proxy/M22/stores/requests/"+id+"/reject",{reason:n,expectedVersion:ver,commandId:key},key);
   if(!sent.stock){
    const r=await fetch("/api/operations/proxy/M22/stores/requests/"
     +id,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).catch(()=>null);
    const read=r&&r.ok?await r.json().catch(()=>null) as StockRead|null:null;
    if(!read||!Array.isArray(read.lines))return "unavailable";
    sent.stock=read;
   }
   const b=sent.stock;
   return proxyPost("/api/operations/proxy/M22/stores/requests/"+id+"/approve",
    {lines:b.lines!.map(l=>({lineNo:l.lineNo,approvedQuantity:l.quantityRequested,note:null})),note:n||null,expectedVersion:b.version??ver,commandId:key},key);
  }
  case "M22:STOCK_DISPOSAL":
   return proxyPost("/api/operations/proxy/M22/stores/office/disposals/"+id+"/decision",{accept:approve,...(n?{note:n}:{}),commandId:key},key);
  case "GOV:OUTGOING_REPORT":
   return proxyPost("/api/operations/proxy/governance/reports/"+id+(approve?"/approve":"/refuse"),{expectedVersion:ver,...(n?{note:n}:{}),commandId:key},key);
  // The usual templates of a new hospital are one decision: all that wait are approved and published together. One that is not wanted is withdrawn later.
  case "M31:DOCUMENT_TEMPLATES":return approve?proxyPost("/api/operations/proxy/M31/usual-templates/publish",{commandId:key},key):"not_decidable_here";
  case "M19:DISCOUNT":return proxyPost("/api/billing-and-cashier/proxy/charges/"+id+"/discount/decision",money,key);
  case "M19:DEPOSIT_REFUND":return proxyPost("/api/billing-and-cashier/proxy/deposit-refunds/"+id+"/decision",money,key);
  case "M19:PAYMENT_REFUND":return proxyPost("/api/billing-and-cashier/proxy/refunds/"+id+"/decision",money,key);
  case "M19:INVOICE_CANCELLATION":return proxyPost("/api/billing-and-cashier/proxy/cancellation-requests/"+id+"/decision",money,key);
  case "M19:CORRECTION":return proxyPost("/api/billing-and-cashier/proxy/correction-requests/"+id+"/decision",money,key);
  case "M19:CREDIT":case "M19:EXEMPTION":return proxyPost("/api/billing-and-cashier/proxy/coverages/"+id+"/decision",money,key);
  case "M19:EXPENSE":
   if(!approve)return proxyPost("/api/billing-and-cashier/proxy/expenses/"+id+"/refuse",{reason:n,expectedVersion:ver},key);
   return proxyPost("/api/billing-and-cashier/proxy/expenses/"+id+(x.stage==="FIRST_SIGNATURE"?"/first-signature":"/approve"),{expectedVersion:ver},key);
  // The price in force ends when the new one starts. A proposal has no version.
  case "M19:PRICE_CHANGE":
   return approve?proxyPost("/api/billing-and-cashier/proxy/config/tariff-prices/"+id+"/approve",{replacesCurrent:true},key)
    :proxyPost("/api/billing-and-cashier/proxy/config/tariff-prices/"+id+"/retire",{reason:n},key);
  case "M24:LEAVE":return proxyPost("/api/hr/proxy/leave-requests/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:PAYROLL_RUN":
   return proxyPost("/api/hr/proxy/runs/"+id+"/decision",{expectedVersion:ver,approve,note:n||null,...(notPaidHere?{notPaidHere:true}:{})},key);
  // The pay of the person who approved the run (V1546): another approver approves it.
  case "M24:PAYROLL_HELD_PAY":return approve?proxyPost("/api/hr/proxy/runs/"+id+"/held-pay/approval",{expectedVersion:ver},key):"not_decidable_here";
  // What payroll prepares between two runs. A settlement that is refused goes back to payroll to be corrected.
  case "M24:PAY_CHANGE":return proxyPost("/api/hr/proxy/adjustments/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:PAY_ADVANCE":return proxyPost("/api/hr/proxy/advances/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:FINAL_SETTLEMENT":return proxyPost("/api/hr/proxy/final-settlements/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:PAY_GRADE":return proxyPost("/api/hr/proxy/pay-grades/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:GRADE_ASSIGNMENT":return proxyPost("/api/hr/proxy/grade-assignments/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:BANK_LAYOUT":return proxyPost("/api/hr/proxy/bank-layouts/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  // The pay lists take the word of the decision, as the money requests do.
  case "M24:ALLOWANCE_TYPE":return proxyPost("/api/hr/proxy/allowance-types/"+id+"/decision",money,key);
  case "M24:OVERTIME_RATE":return proxyPost("/api/hr/proxy/overtime-rates/"+id+"/decision",money,key);
  case "M24:VACANCY":case "M24:WORKFORCE_PLAN":case "M24:POSTS":case "M24:OFFER":
   if(!approve&&!refusable(x))return "not_decidable_here";
   return proxyPost("/api/hr/proxy/staff-records/"+id+"/steps",{expectedVersion:ver,action:approve?"approve":"reject",...(n?{note:n}:{})},key);
  // A dated change of a staff file: the service refuses one's own file and one's own request.
  case "M24:STAFF_START":case "M24:STAFF_SUSPENSION":case "M24:STAFF_RETURN":case "M24:STAFF_TRANSFER":case "M24:STAFF_REHIRE":
   return proxyPost("/api/hr/proxy/changes/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  // A leaving is decided on its case, which also plans the last day and the closing of the sign-in.
  case "M24:STAFF_LEAVING":return proxyPost("/api/hr/proxy/leavings/"+id+"/decision",{approve,note:n||null},key);
  case "M24:HEADCOUNT":return proxyPost("/api/hr/proxy/establishment/proposals/"+id+"/decision",{expectedVersion:ver,approve,...(n?{note:n}:{})},key);
  default:return "not_decidable_here";
 }
}
