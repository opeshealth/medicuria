/**
 * Words, tiles, lists and buttons shown by more than one page of the director. What only one page uses is in that page's file.
 */
import {exportCsv} from "../../hr/people/lists";
import {CalendarRange,Check,Clock,Download,Eye,MessageCircleQuestion,Printer,Search,SquareArrowOutUpRight,X,type LucideIcon} from "lucide-react";
import type {ReactNode} from "react";
import Link from "next/link";
import {StateMessage} from "../../dashboards/kit";
import {Btn,DocTable,NotConnected,Pill,type Kpi} from "../../dashboards/dw/dw";
import {PageMore,type MoreItem} from "../../dashboards/doctor/PageMore";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {whatOf} from "../../../lib/audit/activity";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {INCIDENT_SEVERITIES,incidentNo} from "../../../lib/nursing/incidents";
import {departmentName} from "../../../lib/service-names";
import {knownLeave,leaveWords} from "../../../lib/hr/leave-words";
import {showMoney} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {showTime} from "../../../lib/facility-profile";
import {displayValue,noteWords,statusLabel} from "../../../lib/statistics/table.mjs";
import type {FlatRow,StatArea} from "../../../lib/statistics/types";
import {PeriodPicker} from "../../statistics/PeriodPicker";
import type {AreaData} from "../../statistics/useAreaData";
import {Busy,isOff} from "../../statistics/ui";
import {type View,LINKS,rowOf,type Incident,type DRow,dmy,isUrgent,searchSort,moneyOf} from "./shared";
import type {DirectorData} from "./data";

/** The words, lists, tiles and buttons that more than one page shows. */
export function directorPieces(w:DirectorData){
 const {L,tr,go,inbox,waiting,state,showPeriod,setShowPeriod,lq,setLq,ls,setLs,choice,setChoice,hospital,people,fileOf,belowPar,stockShort,key,incidents,doc,setDlg}=w;
 const amt=(v:unknown,cur:unknown)=>moneyOf(v,cur,L==="fr"?"fr":"en");
 const stageLabel=(st:unknown)=>st==="FIRST_SIGNATURE"?tr("First signature","Première signature")
  :st==="SECOND_SIGNATURE"?tr("Second signature","Seconde signature"):tr("Waiting","En attente");
 /** The state of a waiting request: one that was sent back with a question says so until it is answered. */
 const apState=(x:DRow)=>x.openQuestion?tr("More information asked","Complément demandé"):stageLabel(x.stage);
 const KINDS:Record<string,[string,string]>={REQUISITION:["Purchase","Achat"],STOCK_REQUEST:["Stock request","Demande de stock"],DISCOUNT:["Discount","Remise"],
  PAYMENT_REFUND:["Payment refund","Remboursement d’un paiement"],INVOICE_CANCELLATION:["Invoice cancellation","Annulation de facture"],
  CORRECTION:["Billing correction","Correction de facturation"],CREDIT:["Credit","Crédit"],EXEMPTION:["Fee exemption","Exonération"],
  EXPENSE:["Supplier bill","Facture fournisseur"],PRICE_CHANGE:["Price change","Changement de prix"],STOCK_DISPOSAL:["Stock to destroy","Stock à détruire"],
  OUTGOING_REPORT:["Outgoing report","Rapport à envoyer"],DOCUMENT_TEMPLATES:["Document templates","Modèles de documents"],VACANCY:["Vacancy","Offre d’emploi"],WORKFORCE_PLAN:["Staffing plan","Plan d’effectifs"],
  POSTS:["Posts","Postes"],OFFER:["Offer of employment","Proposition d’embauche"],HEADCOUNT:["Headcount","Effectif"],
  STAFF_START:["Start of work","Prise de service"],STAFF_SUSPENSION:["Suspension","Suspension"],STAFF_RETURN:["Return from suspension","Retour de suspension"],STAFF_TRANSFER:["Transfer","Mutation"],STAFF_LEAVING:["End of employment","Fin d’emploi"],STAFF_REHIRE:["Rehire","Réembauche"],
  DEPOSIT_REFUND:["Deposit refund","Remboursement d’acompte"],LEAVE:["Leave","Congé"],PAYROLL_RUN:["Payroll","Paie"],
  PAYROLL_HELD_PAY:["Pay of an approver","Paie d’un approbateur"],PAY_CHANGE:["Pay change","Changement de paie"],
  PAY_ADVANCE:["Advance or deduction","Avance ou retenue"],FINAL_SETTLEMENT:["Final settlement","Solde de tout compte"],PAY_GRADE:["Salary grade","Échelon de salaire"],
  GRADE_ASSIGNMENT:["Grade of a person","Échelon d’une personne"],BANK_LAYOUT:["Bank file format","Format du fichier bancaire"],
  ALLOWANCE_TYPE:["Allowance","Indemnité"],OVERTIME_RATE:["Overtime rate","Taux d’heures supplémentaires"]};
 const ADVANCES:Record<string,[string,string]>={ADVANCE:["Salary advance","Avance sur salaire"],COURT_ORDER:["Court attachment","Saisie sur salaire"],
  UNION_DUES:["Union dues","Cotisation syndicale"],LOAN:["Loan","Prêt"]};
 /** HR names a pay change or an advance by its code, before the person: "BONUS · Name". */
 const paySubject=(kind:unknown,rest:string)=>rest.replace(/^([A-Z_]+) · /,(whole,code:string)=>{
  const word=kind==="PAY_CHANGE"?enumLabel(L,"adj",code):kind==="PAY_ADVANCE"&&ADVANCES[code]?tr(ADVANCES[code][0],ADVANCES[code][1]):"";return word?word+" · ":whole;});
 const kindWord=(x:DRow)=>{const w=KINDS[String(x.kind??"")];return w?tr(w[0],w[1]):x.kind?whatOf(String(x.kind),L):"";};
 /** The services put an English word before the subject; the kind of request is the same word in both languages. */
 const PREFIX=/^(?:Discount|Deposit refund|Payment refund|Invoice cancellation|Correction|Supplier bill|Credit|Fee exemption|Price|Start of work|Suspension|Return from suspension|Transfer|End of employment|Rehire|Pay change|Advance or deduction|Final settlement|Salary grade|Grade of a person|Bank file format|Allowance|Overtime rate): (.*)$/s;
 /** A purchase is stored as "Requisition: <item>": the first word is the service's and is said in the reader's language, the item stays as written. */
 const buyTitle=(v:unknown)=>String(v??"").replace(/^Requisition: /,()=>tr("Requisition: ","Demande d’achat : "));
 const apTitle=(x:DRow)=>{
  const text=String(x.title??x.summary??""),stock=/^Stock request (\S+) \((.+)\)$/.exec(text),pay=/^Payroll run (\S+)$/.exec(text),held=/^Held pay (\S+)$/.exec(text);
  const named=PREFIX.exec(text),leave=/^([A-Z_]+) (\d{4}-\d\d-\d\d) – (\d{4}-\d\d-\d\d)$/.exec(text);
  if(named)return kindWord(x)+tr(": "," : ")+(String(x.kind).startsWith("STAFF_")||x.kind==="FINAL_SETTLEMENT"?named[1].replace(/\d{4}-\d\d-\d\d$/,d=>dmy(d)):paySubject(x.kind,named[1]));
  if(leave)return (knownLeave(leave[1])?"":tr("Leave ","Congé "))+leaveWords(leave[1],L)+" · "+dmy(leave[2])+" – "+dmy(leave[3]);
  return stock?tr("Stock request ","Demande de stock ")+stock[1]+" · "+(departmentName(stock[2],L)??stock[2])
   :pay?tr("Payroll ","Paie ")+pay[1]:held?tr("Pay of an approver, payroll ","Paie d’un approbateur, paie ")+held[1]:buyTitle(text)||kindWord(x);};
 /** The amount of a request: whole minor units from the operations services, a plain amount from HR. A request without one shows a dash, never zero. */
 const moneyText=(x:DRow)=>x.amountMinor!=null?amt(x.amountMinor,x.currency)
  :x.amount!=null&&x.amount!==""?showMoney(String(x.amount),L)+" "+String(x.currency??cur).trim():"—";
 const askedBy=(x:DRow)=>x.requestedByName?String(x.requestedByName):x.requestedBy!=null?personName(x.requestedBy):x.who==null?"—":String(x.who);
 const decisionPill=(x:DRow)=>/REJECT|REFUS/.test(String(x.decision))?<Pill tone="urg" icon={X}>{tr("Refused","Refusé")}</Pill>
  :<Pill tone="ok" icon={Check}>{x.decision==="SIGNED"?tr("First signature given","Première signature donnée"):tr("Approved","Approuvé")}</Pill>;
 /** The lines of a list of requests, in the order given: `waiting` is already urgent first. */
 const inboxRows=(l:DRow[])=>l.map((x,i)=>({key:String(x.source??"")+String(x.id??i),urgent:isUrgent(x),
  cells:[<><b>{apTitle(x)}</b>
   <small>{[kindWord(x),x.neededBy?tr("needed by ","pour le ")+dmy(x.neededBy):"",isUrgent(x)?tr("Urgent","Urgent"):""].filter(Boolean).join(" · ")}</small></>,
   <span key="a" className="tnum">{moneyText(x)}</span>,
   <span key="w">{x.decidedAt?tr("Decided ","Décidé le ")+dmy(x.decidedAt):askedBy(x)}</span>,
   x.decidedAt?<span key="s">{decisionPill(x)}</span>:<Pill key="s" tone="warn" icon={x.openQuestion?MessageCircleQuestion:Clock}>{apState(x)}</Pill>,
   <Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("approvals",String(x.id??""))}/>]}));
 const SOURCE:Record<string,[string,string]>={M19:["billing","la facturation"],M21:["purchasing","les achats"],M22:["the stores","le magasin"],
  M24:["HR","les RH"],GOV:["outgoing reports","les rapports à envoyer"]};
 const unreadSources=inbox&&typeof inbox==="object"&&inbox.unavailable.length>0
  ?<NotConnected title={tr("Not read","Non lu")} why={tr("Not read just now: ","Non lu pour l’instant : ")+inbox.unavailable.map(s=>SOURCE[s]?tr(SOURCE[s][0],SOURCE[s][1]):s).join(", ")}/>:null;
 const allowedModule=(m?:string)=>!m||isNavigableStatus(state.statuses[m]);
 /** The page's lesser actions and the screens that hold the work, all behind the one "More" button of the heading: the drawing shows none of them. */
 const more=(v:View,items:MoreItem[]=[])=><PageMore always lang={L}
  items={[...items,...(LINKS[v]??[]).filter(l=>allowedModule(l.module)&&(!l.read||state.statuses["read."+l.read]!=="role")).map(l=>({key:l.href,icon:SquareArrowOutUpRight,label:l.label[L==="fr"?1:0],href:l.href}))]}/>;
 const periodItem:MoreItem={key:"period",icon:CalendarRange,label:showPeriod?tr("Hide the period","Masquer la période"):tr("Change the period","Changer la période"),
  onClick:()=>setShowPeriod(s=>!s)};
 const exportList=(name:string,head:string[],rows:string[][])=><Btn icon={Download} label={tr("Export","Exporter")} disabled={!rows.length}
  onClick={()=>exportCsv(name,[head,...rows])}/>;
 /** "Print list": the lines of one list as they are shown, through the one print preview. An open side panel closes first, so that the preview is not under it. */
 const printList=(title:string,head:string[],rows:ReactNode[][],covers?:string,label=tr("Print list","Imprimer la liste"))=><Btn icon={Printer} label={label} disabled={!rows.length}
  onClick={()=>{setDlg(null);doc(title,<DocTable head={head} rows={rows}/>,covers);}}/>;
 /* The drawn list bar ("Search this list", "Sort: As listed / By name", count) over rows already read; one state per list. */
 const listBar=(id:string,shown:number,total:number)=><div className="cx-bar fil">
  <label className="cx-search"><Search aria-hidden="true"/>
   <input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} value={lq[id]??""}
    onChange={e=>{const x=e.target.value;setLq(p=>({...p,[id]:x}));}}/></label>
  <label className="fsel">{tr("Sort","Trier")}
   <select value={ls[id]??"listed"} onChange={e=>{const x=e.target.value==="name"?"name":"listed";setLs(p=>({...p,[id]:x}));}}>
    <option value="listed">{tr("As listed","Ordre initial")}</option><option value="name">{tr("By name","Par nom")}</option></select></label>
  <span className="cx-count tnum">{shown} / {total}</span></div>;
 const sv=<T,>(id:string,rows:T[],name:(x:T)=>string)=>searchSort(rows,lq[id]??"",ls[id]??"listed",name);
 const areaState=(d:AreaData,a:StatArea)=>{
  const s=d.states.find(x=>x.area===a);
  if(!s||s.phase==="loading")return {kind:"loading" as const};
  if(s.phase==="failed")
   return s.failure.kind==="forbidden"?{kind:"hide" as const}
    :{kind:"fail" as const,off:isOff(s.failure),text:isOff(s.failure)?tr("Not switched on","Non activé"):tr("Could not be read","N’a pas pu être lu")};
  return {kind:"ready" as const};
 };
 const kpi=(d:AreaData,rows:FlatRow[],a:StatArea,k:string,label:string,icon:LucideIcon,extra?:Partial<Kpi>):Kpi|null=>{
  const st=areaState(d,a);
  if(st.kind==="hide")return null;
  if(st.kind==="loading")return {label,value:"…",icon,...extra};
  if(st.kind==="fail")return {label,value:"—",icon,tone:"off",hint:st.text};
  const r=rowOf(rows,k);
  // A new hospital has no figure yet: that is said in words, never as "Missing", which reads like a fault.
  if(!r||r.status!=="OBSERVED")return {label,value:"—",tone:"off",icon,...(extra?.go?{go:extra.go}:{}),
   hint:!r||r.status==="MISSING"?tr("Nothing recorded yet","Rien d’enregistré pour l’instant"):r.status==="NOT_CAPTURED"&&r.note?noteWords(r.note,L):statusLabel(r.status,L)};
  return {label,value:displayValue(r,L),icon,...extra};
 };
 const shown=(items:(Kpi|null)[])=>items.filter((k):k is Kpi=>k!==null);
 const retryBar=(d:AreaData)=>d.failed.some(f=>f.failure.kind!=="forbidden"&&!isOff(f.failure))
  ?<StateMessage kind="error" message={tr("Could not be read","N’a pas pu être lu")} lang={L} onRetry={d.reload} retryLabel={tr("Try again","Réessayer")}/>:null;
 const waitFor=(d:AreaData,a:StatArea,body:ReactNode)=>{const s=areaState(d,a);
  return s.kind==="hide"?null
   :s.kind==="loading"?<Busy/>
   :s.kind==="fail"
   ?<StateMessage kind={s.off?"unavailable":"error"} message={s.off?tr("Not switched on in this hospital. The administrator can switch it on.","Non activé dans cet hôpital. L’administrateur peut l’activer."):s.text} lang={L} onRetry={s.off?undefined:d.reload} retryLabel={tr("Try again","Réessayer")}/>:body;};
 const periodBar=showPeriod&&<div className="cx-card"><PeriodPicker id="dr-period" value={choice} onChange={setChoice}/></div>;
 const cur=String(hospital.values.defaultCurrency??"");
 const KIND_LABEL:Record<string,[string,string]>={ADVANCE:["Advance to director","Avance au directeur"],
  REPAYMENT:["Paid back by director","Remboursement par le directeur"],EXPENSE:["Paid by director for hospital","Payé par le directeur pour l’hôpital"],
  REIMBURSEMENT:["Repaid to director","Remboursé au directeur"]};
 /** A person in words. One the staff directory does not hold is said so; a piece of an internal number is never shown. */
 const personName=(id:unknown)=>id==null||id===""?"—"
  :(people instanceof Map?people.get(String(id)):undefined)
   ??(state.staffId&&String(id)===state.staffId&&state.person?.name?state.person.name:people===null?"…":tr("Name not known","Nom non connu"));
 /** A member of staff: the name leads to their file in one press, for a job that may read the staff files; for the others it is the name alone. */
 const staffLink=(file:unknown,name:string):ReactNode=>file&&mayRead("hrStaff")?<Link className="lnk" href={HR_PATH.file(String(file))}>{name}</Link>:name;
 const personLink=(id:unknown)=>staffLink(fileOf(id),personName(id));
 const askedLink=(x:DRow)=>staffLink(fileOf(x.requestedBy),askedBy(x));
 const lowStock=Array.isArray(belowPar)?belowPar.length:null;
 /* A home tile without its figure: still reading, not read, or refused. Reading is never said as "Not connected", and none of them is a zero. */
 const noFigure=(read:unknown)=>read===null?{value:"…"}
  :Array.isArray(read)&&read.length===0?{value:"—",tone:"off" as const,hint:tr("Nothing recorded yet","Rien d’enregistré pour l’instant")}
  :{value:"—",tone:"off" as const,hint:read==="unavailable"?tr("Could not be read","N’a pas pu être lu"):tr("Not read","Non lu")};
 /** A sum the service did not send is said so. It is never shown as zero. */
 const orUnrecorded=(v:number|null|undefined,c:unknown)=>v==null?tr("Not recorded","Non enregistré"):moneyOf(v,c,L);
 const approvalCols=[tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""];
 const m=(v:number,c:unknown)=>moneyOf(v,c,L);
 const incidentTone=(i:Incident)=>i.status==="CLOSED"?"off" as const:"warn" as const;
 const incidentWord=(i:Incident)=>i.status==="CLOSED"?tr("Closed","Clos"):i.status==="ASSIGNED"?tr("Assigned","Confié"):tr("Open","Ouvert");
 const incidentPill=(i:Incident)=><Pill tone={incidentTone(i)} icon={i.status==="CLOSED"?Check:Clock}>{incidentWord(i)}</Pill>;
 const incidentCols=[tr("Incident","Incident"),tr("Level","Gravité"),tr("State","État"),""];
 const levelWord=(code:string)=>INCIDENT_SEVERITIES.find(s=>s.code===code)?.[L]??whatOf(code,L);
 const incidentRow=(i:Incident)=>({key:i.incidentId,
  cells:[<><b>{i.description.slice(0,90)}</b><small>{(i.number?incidentNo({number:i.number})+" · ":"")+showTime(i.occurredAt)}</small></>,levelWord(i.severity),
   <span key="s">{incidentPill(i)}</span>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",i.incidentId)}/>]});
 const one=key&&Array.isArray(incidents)?incidents.find(i=>i.incidentId===key):null;
 const kindOf=(k:unknown)=>{const a=KIND_LABEL[String(k??"")];return a?tr(a[0],a[1]):whatOf(String(k??""),L);};
 return {amt,stageLabel,apState,moneyText,orUnrecorded,waiting,kindWord,apTitle,buyTitle,
  askedBy,decisionPill,inboxRows,unreadSources,allowedModule,more,periodItem,exportList,printList,listBar,sv,areaState,kpi,shown,retryBar,
  waitFor,periodBar,cur,personName,personLink,staffLink,askedLink,lowStock,stockShort,noFigure,approvalCols,m,incidentWord,incidentPill,incidentCols,levelWord,incidentRow,one,kindOf};
}
export type DirectorPieces=ReturnType<typeof directorPieces>;
