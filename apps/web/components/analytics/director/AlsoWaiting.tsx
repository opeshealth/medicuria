/**
 * What waits for a decision outside the approvals inbox: changes of settings, choices of a head of department, staff changes HR proposed, what staff
 * ask about themselves, decisions of the stores, the opening stock, monthly reports, entries of the director's account, erasure requests, evidence exports and recovery plans. The inbox service does not list them, so the
 * home said "Nothing is waiting for your decision" while they waited. Each is one line with its number and "Open", which leads to the page where
 * it is decided. A read this job has no right for is left out, never shown as zero; a read that failed says so.
 */
import {Eye} from "lucide-react";
import {Btn,Card,Due,NotConnected} from "../../dashboards/dw/dw";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {Busy} from "../../statistics/ui";
import {type View,MENUS,CONTROL_PANEL} from "./shared";
import type {Director} from "./context";

/** One kind of decision: how many wait (null while it is read, "failed" when it was not), and the page where they are decided. */
export type AlsoKind={id:string;title:string;/** Said in the line of what was not read. */part:string;n:number|null|"failed";view?:View;href?:string};

/** A read of data.tsx as a number of this list; undefined when the job has no right for it, so that the kind is left out. */
const counted=(read:unknown):number|null|"failed"|undefined=>read==="denied"?undefined:read==="unavailable"?"failed":typeof read==="number"||read===null?read:undefined;

/** The kinds this person may decide, in the order of the pages. `where`: the Approvals page already draws the staff changes and the choices of a head. */
export function alsoWaiting(w:Director,where:"home"|"approvals"):AlsoKind[]{
 const {tr,role,state,entries,heads,settingsWaiting,reportsReady,staffSteps,staffRemovals,selfRequests,storeQueue,openingStock,erasures,evidenceExports,recoveries}=w;
 const sees=(v:View)=>MENUS[role].includes(v),on=(module:string)=>isNavigableStatus(state.statuses[module]);
 const drawnBelow=where==="approvals"&&role==="director";
 /* Whoever recorded an entry cannot confirm it: it is not theirs to do. */
 const toConfirm=Array.isArray(entries)?entries.filter(x=>x.state==="WAITING"&&x.replaced!==true&&String(x.recordedBy)!==state.staffId).length:entries;
 const headChoices=heads&&typeof heads==="object"?heads.items.filter(d=>d.pendingCanDecide===true||d.assistantPendingCanDecide===true).length:heads;
 const all:(Omit<AlsoKind,"n">&{n:number|null|"failed"|undefined;show:boolean})[]=[
  {id:"also-settings",title:tr("Changes of hospital settings","Changements de paramètres de l’hôpital"),part:tr("the changes of settings","les changements de paramètres"),
   n:counted(settingsWaiting),href:CONTROL_PANEL+"&section=approvals",show:sees("settings")&&on("M29")},
  {id:"also-heads",title:tr("Choices of a head or an assistant head of department","Choix de responsable ou d’adjoint de service"),part:tr("the choices of a head of department","les choix de responsable de service"),
   n:counted(headChoices),view:"departments",show:sees("departments")&&!drawnBelow},
  {id:"also-staff",title:tr("Staff changes proposed by Human Resources","Changements de personnel proposés par les RH"),part:tr("the staff changes","les changements de personnel"),
   n:counted(staffSteps),view:"approvals",show:role==="director"&&on("M24")&&!drawnBelow},
  {id:"also-removals",title:tr("Staff records proposed for deletion","Fiches du personnel proposées à la suppression"),part:tr("the staff records to delete","les fiches à supprimer"),
   n:counted(staffRemovals),view:"approvals",show:role==="director"&&on("M24")&&!drawnBelow},
  {id:"also-requests",title:tr("Requests staff made about themselves","Demandes du personnel pour lui-même"),part:tr("the requests of staff","les demandes du personnel"),
   n:counted(selfRequests),view:"approvals",show:role==="director"&&on("M24")&&!drawnBelow},
  {id:"also-stores",title:tr("Decisions of the stores","Décisions des magasins"),part:tr("the decisions of the stores","les décisions des magasins"),
   n:counted(storeQueue),href:"/workforce/stores/approval-queue",show:role==="director"&&on("M22")},
  {id:"also-opening",title:tr("Opening stock files to apply","Fichiers de stock d’ouverture à appliquer"),part:tr("the opening stock files","les fichiers de stock d’ouverture"),
   n:counted(openingStock),href:"/workforce/stores/opening-stock",show:role==="director"&&on("M22")},
  {id:"also-monthly",title:tr("Monthly reports to approve","Rapports mensuels à approuver"),part:tr("the monthly reports","les rapports mensuels"),
   n:counted(reportsReady),view:"reports",show:sees("reports")&&on("M28")},
  {id:"also-account",title:tr("Account entries to confirm","Écritures du compte à confirmer"),part:tr("the entries of the account","les écritures du compte"),
   n:counted(toConfirm),view:"account",show:sees("account")},
  {id:"also-erasure",title:tr("Data erasure requests to review","Demandes d’effacement de données à examiner"),part:tr("the erasure requests","les demandes d’effacement"),
   n:counted(erasures),href:screenPath("M32-S05")+"?view=erasure",show:role==="director"&&on("M32")&&state.statuses["read.privacyOffice"]!=="role"},
  {id:"also-exports",title:tr("Audit evidence exports to review","Exports de preuves d’audit à examiner"),part:tr("the evidence exports","les exports de preuves"),
   n:counted(evidenceExports),href:screenPath("M34-S04"),show:role==="director"&&on("M34.exports")},
  {id:"also-recovery",title:tr("Recovery plans to authorize","Plans de restauration à autoriser"),part:tr("the recovery plans","les plans de restauration"),
   n:counted(recoveries),href:screenPath("M40-S04"),show:role==="director"&&on("M40")}];
 return all.flatMap(k=>k.show&&k.n!==undefined?[{id:k.id,title:k.title,part:k.part,n:k.n,view:k.view,href:k.href}]:[]);
}
/** How many of them wait, as far as it is known. */
export const alsoTotal=(l:AlsoKind[])=>l.reduce((n,k)=>n+(typeof k.n==="number"?k.n:0),0);
/** True only when every kind was read and none waits: the one condition under which a page may say that nothing waits. */
export const alsoNone=(l:AlsoKind[])=>l.every(k=>k.n===0);

/** The lines of the card "Also waiting": one per kind that has something, then what could not be read. Nothing is drawn while all are zero. */
export function alsoWaitingLines(w:Director,list:AlsoKind[]){
 const {tr,go}=w;
 const some=list.filter(k=>typeof k.n==="number"&&k.n>0),failed=list.filter(k=>k.n==="failed"),reading=list.some(k=>k.n===null);
 if(!some.length&&!failed.length&&!reading)return null;
 return <>
  {some.map(k=><Due key={k.id} action={k.view?<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go(k.view!)}/>:<Btn icon={Eye} label={tr("Open","Ouvrir")} href={k.href}/>}>
   <b>{k.title}</b><small className="tnum">{k.n}</small></Due>)}
  {reading&&<Busy/>}
  {failed.length>0&&<NotConnected title={tr("Not read","Non lu")} why={tr("Not read: ","Non lu : ")+failed.map(k=>k.part).join(", ")+"."}/>}</>;
}
/** The card of the Approvals page; absent when nothing else waits and everything was read. */
export function alsoWaitingCard(w:Director,list:AlsoKind[]){
 const lines=alsoWaitingLines(w,list);
 return lines&&<Card title={w.tr("Also waiting","Attend aussi")} id="dr-also">{lines}</Card>;
}
