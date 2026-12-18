"use client";
/**
 * Drawing 8 (8-imaging.html) items that the first passes left out: page buttons, sections and chart titles, the four
 * workflow rules on Settings and the form fields the service does not store yet. Each keeps its drawn place, words (EN/FR),
 * classes and icon. A button opens the existing page that does the step; where no service records it, it is disabled and
 * says "Not connected: <reason>". Charts count only rows the M12 service returned; nothing is sampled.
 */
import type {ReactNode} from "react";
import {Ban,BookOpen,CalendarClock,ChartColumn,ClipboardCheck,Eye,FilePen,FilePlus,History,IdCard,Pencil,Phone,Plus,Printer,Radiation,Send,Settings,ShieldCheck,Undo2,Users} from "lucide-react";
import {Bars,Card,GoButton,Line,NotBuilt,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {imagingHref} from "./imaging-drawn-text";

type W=[string,string];
const pick=(lang:Lang,w:W)=>lang==="fr"?w[1]:w[0];
export const nc=(lang:Lang,why:W)=>(lang==="fr"?"Non connecté : ":"Not connected: ")+pick(lang,why);

/** A drawn button: opens a page when one does the step, otherwise disabled with its Not connected reason. */
export function DrawnBtn({lang,label,icon,href,why,primary}:{lang:Lang;label:W;icon:Icon;href?:string;why?:W;primary?:boolean}){
 return href?<GoButton href={href} icon={icon} label={pick(lang,label)} primary={primary}/>:<NotBuilt icon={icon} label={pick(lang,label)} why={nc(lang,why??["no service records this step","aucun service n’enregistre cette étape"])} primary={primary}/>;
}
/** A drawn card whose content no service gives yet. */
export function NcCard({lang,id,title,icon,why,children}:{lang:Lang;id:string;title:W;icon:Icon;why:W;children?:ReactNode}){
 return <Card id={id} icon={icon} title={pick(lang,title)}>{children}<Line>{nc(lang,why)}</Line></Card>;
}
/** A drawn chart card counting real rows; "—" style line when the list was not read. */
export function CountCard({lang,id,title,icon,rows}:{lang:Lang;id:string;title:W;icon:Icon;rows:[string,number][]|null}){
 return <Card id={id} icon={icon} title={pick(lang,title)}>{rows?(rows.length?<Bars data={rows} label={pick(lang,title)}/>:<Line>{lang==="fr"?"Aucune ligne.":"No rows."}</Line>):<Line>{lang==="fr"?"Liste non lue.":"List not read."}</Line>}</Card>;
}
export const countBy=<T,>(rows:T[]|null|undefined,key:(r:T)=>string):[string,number][]|null=>{
 if(!rows)return null;const m=new Map<string,number>();for(const r of rows){const k=key(r);m.set(k,(m.get(k)??0)+1);}return [...m.entries()];
};
/** A form field the drawing has and the service does not store yet: shown disabled with its reason. */
export function NcField({lang,label,kind="text",why}:{lang:Lang;label:W;kind?:"text"|"check";why:W}){
 const reason=nc(lang,why);
 return kind==="check"?<label className="chk full" data-not-connected=""><input type="checkbox" disabled aria-disabled="true"/> <span>{pick(lang,label)}</span><small>{reason}</small></label>
  :<label className="full" data-not-connected="">{pick(lang,label)}<input type="text" disabled aria-disabled="true" value=""/><small>{reason}</small></label>;
}

const NO_STORE:W=["the imaging service does not store this answer yet","le service d’imagerie n’enregistre pas encore cette réponse"];

/** My work: the drawn role-home buttons left out. */
export function HomeExtras({lang}:{lang:Lang}){
 return <div className="row">
  <DrawnBtn lang={lang} label={["Finish report","Terminer le compte rendu"]} icon={FilePen} href={screenPath("M12-S06")}/>
  <DrawnBtn lang={lang} label={["Returned to me","Renvoyés vers moi"]} icon={Undo2} href={imagingHref("reporting-queue")}/>
  <DrawnBtn lang={lang} label={["Send to cashier","Envoyer à la caisse"]} icon={Send} why={["imaging never takes money; the cashier reads the order from billing","l’imagerie n’encaisse jamais ; la caisse lit la demande dans la facturation"]}/>
 </div>;
}
/** Order page: the drawn order actions and the critical-finding card. */
export function OrderExtras({lang,verified,cancelled}:{lang:Lang;verified:boolean;cancelled:boolean}){
 return <>
  <div className="row">
   {!cancelled&&<DrawnBtn lang={lang} label={["Cancel order","Annuler la demande"]} icon={Ban} href={screenPath("M12-S03")}/>}
   {!cancelled&&<DrawnBtn lang={lang} label={["Reschedule","Reprogrammer"]} icon={CalendarClock} href={imagingHref("schedule")}/>}
   {verified&&<DrawnBtn lang={lang} label={["Add addendum or amendment","Ajouter un addendum ou une rectification"]} icon={FilePlus} href={screenPath("M12-S06")}/>}
   <DrawnBtn lang={lang} label={["Open order","Ouvrir la demande"]} icon={Eye} href={imagingHref("studies-and-images")}/>
  </div>
  <Card id="crit-comm" icon={Phone} title={pick(lang,["Critical finding communication","Communication de la découverte critique"])}>
   <div className="row"><GoButton href={imagingHref("critical-findings")} icon={Phone} label={pick(lang,["Critical findings","Découvertes critiques"])}/></div></Card>
 </>;
}
/** Patients: the drawn patient sections. */
export function PatientExtras({lang}:{lang:Lang}){
 const why:W=["choose a patient's order to see it; no per-patient imaging summary service yet","ouvrez une demande du patient ; pas encore de service de synthèse par patient"];
 return <div className="two">
  <NcCard lang={lang} id="pt-id" icon={IdCard} title={["Identity and cover","Identité et couverture"]} why={why}/>
  <NcCard lang={lang} id="pt-hist" icon={History} title={["Imaging history","Historique d’imagerie"]} why={why}/>
  <NcCard lang={lang} id="pt-rad" icon={Radiation} title={["Cumulative recorded radiation examinations","Examens irradiants enregistrés cumulés"]} why={why}/>
 </div>;
}
/** Registers and Reports: the drawn charts, counted from the rows read. */
export function ChartExtras({lang,orders,repeats,screening,dose}:{lang:Lang;orders:{st:string;pri:string}[]|null;repeats:{reasonCode:string}[]|null;screening:{screeningState:string}[]|null;dose:{modalityCode:string}[]|null}){
 const open=orders?orders.filter(o=>!["Released","Cancelled","Verified"].includes(o.st)):null;
 return <div className="two">
  <CountCard lang={lang} id="ch-step" icon={ChartColumn} title={["Open orders waiting at each step","Demandes ouvertes en attente à chaque étape"]} rows={countBy(open,o=>o.st)}/>
  <CountCard lang={lang} id="ch-pri" icon={ChartColumn} title={["Orders by priority","Demandes par priorité"]} rows={countBy(orders,o=>o.pri)}/>
  <CountCard lang={lang} id="ch-rej" icon={ChartColumn} title={["Rejects by reason","Rejets par motif"]} rows={countBy(repeats,r=>r.reasonCode)}/>
  <CountCard lang={lang} id="ch-scr" icon={ShieldCheck} title={["Screening results","Résultats du dépistage"]} rows={countBy(screening,r=>r.screeningState)}/>
  <CountCard lang={lang} id="ch-rad" icon={Radiation} title={["Scans with radiation","Examens avec rayonnement"]} rows={countBy(dose?.filter(r=>r.modalityCode!=="US"),r=>r.modalityCode)}/>
  <NcCard lang={lang} id="ch-pay" icon={ChartColumn} title={["Value of orders by payment status","Valeur des demandes par état du paiement"]} why={["values are read one account at a time on Payment and cover; no summed money report service","les montants sont lus compte par compte dans Paiement et couverture ; pas de service de total"]}/>
 </div>;
}
/** Registers: the two drawn register buttons whose printouts open on their own pages. */
export function RegisterExtras({lang}:{lang:Lang}){
 return <div className="row">
  <DrawnBtn lang={lang} label={["Payment and cover status list","Liste de l’état du paiement et de la couverture"]} icon={Printer} href={imagingHref("payment-and-cover")}/>
  <DrawnBtn lang={lang} label={["Contrast and consumables stock sheet","Fiche de stock du contraste et des consommables"]} icon={Printer} href={imagingHref("contrast-and-consumables")}/>
 </div>;
}
/** Equipment pages: the drawn page actions, each jumping to the form already on the page. */
export function JumpBtn({lang,label,icon,anchor}:{lang:Lang;label:W;icon:Icon;anchor:string}){
 const I=icon;
 return <a className="button-secondary b" href={"#"+anchor}><I aria-hidden="true"/><span>{pick(lang,label)}</span></a>;
}
export const PRINT_WHY:W=["no printable form for this sheet yet","pas encore de formulaire imprimable pour cette fiche"];
export {BookOpen,ClipboardCheck,FilePen,Pencil,Printer,Settings,Users};

/** Settings: the four drawn workflow rules, registered as facility settings (registers/facility-settings.d/imaging-workflow.json). */
export const WORKFLOW_RULES:{key:string;label:W;def:boolean}[]=[
 {key:"m12.workflow.riskyScreeningSecondPerson",label:["A risky screening is reviewed by someone other than the requester","Un dépistage à risque est revu par une autre personne que le demandeur"],def:true},
 {key:"m12.workflow.onlyOrderingDoctorAcknowledges",label:["Only the ordering doctor may acknowledge","Seul le médecin demandeur peut accuser réception"],def:false},
 {key:"m12.workflow.paymentBeforeScan",label:["Payment before the scan (never for emergencies)","Paiement avant l’examen (jamais pour les urgences)"],def:false},
 {key:"m12.workflow.sonographerPreliminaryReports",label:["Sonographer writes preliminary echography reports","Le sonographe rédige les comptes rendus échographiques préliminaires"],def:true},
];
export function SettingsExtras({lang}:{lang:Lang}){
 const why:W=["the imaging settings service does not hold these rules yet; installation default shown","le service des réglages d’imagerie ne porte pas encore ces règles ; valeur d’installation affichée"];
 return <>
  <Card id="set-rules" icon={Settings} title={pick(lang,["Workflow rules","Règles de circuit"])}>
   {WORKFLOW_RULES.map(r=><label key={r.key} className="chk"><input type="checkbox" checked={r.def} disabled aria-disabled="true" readOnly/> <span>{pick(lang,r.label)}</span></label>)}
   <Line>{nc(lang,why)}</Line></Card>
  <div className="row">
   <DrawnBtn lang={lang} label={["Edit connection","Modifier la connexion"]} icon={Pencil} href={screenPath("M12-S05")+"?view=settings"}/>
   <DrawnBtn lang={lang} label={["Send worklist to scanners","Envoyer la liste de travail aux scanners"]} icon={Send} href={screenPath("M12-S05")+"?view=settings"}/>
  </div>
 </>;
}
export const NO_STORE_WHY=NO_STORE;
