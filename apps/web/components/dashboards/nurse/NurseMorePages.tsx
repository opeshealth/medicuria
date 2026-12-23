"use client";
/**
 * The parts of the drawn nurse pages My workday, Incidents, Team & roster and Reports (3-nurse.html, 13 Dec 2026) that the nurse home does
 * not already have: their words in English and French (the drawing's own French where it has one), the card with its small icon tile, the
 * tab buttons, the shift from "My workday" (M24 me/workday) and the list of documents to preview and print (the hospital's blank nursing
 * templates). The pages themselves are drawn in NurseDashboard, from the rows the home already reads. Nothing here invents a figure.
 */
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {ChevronLeft,ChevronRight,Eye,type LucideIcon} from "lucide-react";
import {WordIcon} from "../../ui/WordIcon";
import {type Result} from "../../../lib/hr/client";
import {readMyWorkday} from "../../../lib/hr/my-workday";
import {showTime} from "../../../lib/facility-profile";
import {StateMessage} from "../kit/index";
import {listClass,ofText} from "../../nursing/NurseKit";
import nursingTemplates from "../../../app/ui/printables/catalog-nur.json";
import {profileFor} from "../../../app/ui/printables/print-profiles";
import {printablePath} from "../../../lib/app-shell/public-page-routes.mjs";
import more from "./nurse-more.module.css";
import {NotConnectedButton} from "../../nursing/NurseNotConnected";

type Lang="en"|"fr";
export const MORE_VIEWS=["workday","incidents","team","reports"] as const;
export type MoreView=typeof MORE_VIEWS[number];

export const MORE_TEXT={
 en:{back:"Back",
  workday:"My workday",workdaySub:"Your day in one place",onDuty:"On duty",stillOpen:"Still open",today:"Today",askLeave:"Ask for leave or a swap",workOpen:"Work still open",
  openTaskOne:"task",openTasks:"tasks",openDose:"medicine dose",openDoses:"medicine doses",openHandover:"handover",openHandovers:"handovers",noShift:"No shift is published for you today.",shiftLoading:"Loading your shift…",shiftDenied:"Your account cannot read a linked staff record here.",
  shiftFailed:"Your shift could not be loaded.",dayNotYet:"No plan of your day (rounds, breaks, tasks by time) is available yet.",
  incidents:"Incidents",incidentsSub:"Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.",reportIncident:"Report incident",
  open:"Open",reportedByMe:"Reported by me",withHarm:"With harm",missedNow:"Missed tasks now",missedTitle:"Missed tasks, not yet dealt with",task:"Task",givenTo:"Given to",lateBy:"Late by",
  openTask:"Open task",report:"Report",me:"Me",closed:"Closed",openReports:"Open reports",number:"Number",what:"What",whereWhen:"Where and when",harm:"Harm",review:"Review",
  missedByPerson:"Missed tasks by person",noMissed:"No task of yours is past its time.",reportsNotYet:"No list of incident reports is available yet.",
  team:"Team & roster",nursing:"Nursing",messages:"Messages",onDutyNow:"On duty now",weekRoster:"Week roster",allStaff:"All staff",coverSwaps:"Cover & swaps",staff:"Staff",area:"Area",
  shiftToday:"Shift today",phone:"Phone",assignTask:"Assign task",byArea:"Staff listed, by area",staffLabel:"staff",day:"Day",shift:"Shift",noOnDuty:"Nobody on a published roster is on duty now.",
  noWeek:"No published roster covers today.",noStaff:"No staff is listed.",swapsNotYet:"No list of cover and swaps is available yet.",phoneNotSent:"The staff list does not send phone numbers yet.",
  reports:"Reports",printShift:"Print shift report",exportExcel:"Export to Excel",arrivals:"Arrivals",triaged:"Triaged",dosesGiven:"Doses given",vitalsStillDue:"Vital signs still due",inpatients:"Inpatients",
  samplesSent:"Samples sent",tabTriage:"Triage",tabMeds:"Medicines",tabWard:"Ward",tabOrders:"Orders and samples",arrivalsByState:"Arrivals by state",arrivalsLabel:"arrivals",priorityGiven:"Priority given",
  waitMinutes:"Waiting time",arrivalsByHour:"Arrivals by hour",dosesToday:"Doses today",dosesLabel:"doses",warningScore:"Warning score",checksTitle:"Checks still to do",
  docsTitle:"Documents to preview and print",docsLead:"Template: the platform has a blank template of this kind. To be built: it does not have it.",document:"Document",paper:"Paper",inPlatform:"In platform",
  template:"Template",preview:"Preview",previous:"Previous",next:"Next",page:"Page {p} / {n}",action:"Action",notConnected:"No list available yet",notBuilt:"Not available yet",
  figureNotYet:"This figure has no list behind it yet.",dosesByPatient:"Doses by patient",carePlans:"Care plans",tasksChart:"Tasks",handoverNotes:"Handover notes",notesLabel:"notes",label:"Label",receipt:"80mm"},
 fr:{back:"Retour",
  workday:"Ma journée",workdaySub:"Votre journée en un coup d'œil",onDuty:"En service",stillOpen:"Encore à faire",today:"Aujourd'hui",askLeave:"Demander un congé ou un échange",workOpen:"Travail restant",
  openTaskOne:"tâche",openTasks:"tâches",openDose:"dose de médicament",openDoses:"doses de médicaments",openHandover:"transmission",openHandovers:"transmissions",noShift:"Aucun poste n’est publié pour vous aujourd’hui.",shiftLoading:"Chargement de votre poste…",shiftDenied:"Votre compte ne peut pas lire de dossier du personnel associé ici.",
  shiftFailed:"Votre poste n’a pas pu être chargé.",dayNotYet:"Aucun plan de votre journée (tours, pauses, tâches par heure) n’est encore disponible.",
  incidents:"Incidents",incidentsSub:"Déclarez tout ce qui a nui ou aurait pu nuire. On déclare pour apprendre, pas pour blâmer.",reportIncident:"Déclarer un incident",
  open:"Ouverts",reportedByMe:"Déclarés par moi",withHarm:"Avec dommage",missedNow:"Tâches manquées",missedTitle:"Tâches manquées non traitées",task:"Tâche",givenTo:"Confiée à",lateBy:"Retard",
  openTask:"Ouvrir la tâche",report:"Déclarer",me:"Moi",closed:"Clos",openReports:"Déclarations ouvertes",number:"Numéro",what:"Quoi",whereWhen:"Lieu et moment",harm:"Dommage",review:"Examen",
  missedByPerson:"Tâches manquées par personne",noMissed:"Aucune de vos tâches n’a dépassé son heure.",reportsNotYet:"Aucune liste de déclarations d’incident n’est encore disponible.",
  team:"Équipe et planning",nursing:"Soins infirmiers",messages:"Messages",onDutyNow:"En service",weekRoster:"Planning de la semaine",allStaff:"Tout le personnel",coverSwaps:"Remplacements et échanges",staff:"Personnel",area:"Zone",
  shiftToday:"Poste du jour",phone:"Téléphone",assignTask:"Confier une tâche",byArea:"Personnel par zone",staffLabel:"personnel",day:"Jour",shift:"Poste",noOnDuty:"Personne d’un planning publié n’est en service maintenant.",
  noWeek:"Aucun planning publié ne couvre aujourd’hui.",noStaff:"Aucun membre du personnel n’est listé.",swapsNotYet:"Aucune liste de remplacements et d’échanges n’est encore disponible.",phoneNotSent:"La liste du personnel ne transmet pas encore les numéros de téléphone.",
  reports:"Rapports",printShift:"Imprimer le rapport de poste",exportExcel:"Exporter vers Excel",arrivals:"Arrivées",triaged:"Triés",dosesGiven:"Doses données",vitalsStillDue:"Constantes à prendre",inpatients:"Hospitalisés",
  samplesSent:"Prélèvements envoyés",tabTriage:"Triage",tabMeds:"Médicaments",tabWard:"Service",tabOrders:"Prescriptions et prélèvements",arrivalsByState:"Arrivées par état",arrivalsLabel:"arrivées",priorityGiven:"Priorité donnée",
  waitMinutes:"Attente",arrivalsByHour:"Arrivées par heure",dosesToday:"Doses du jour",dosesLabel:"doses",warningScore:"Score d'alerte",checksTitle:"Contrôles restants",
  docsTitle:"Documents à voir et imprimer",docsLead:"Modèle : la plateforme a un modèle vierge de ce type. À développer : elle ne l'a pas.",document:"Document",paper:"Papier",inPlatform:"Dans la plateforme",
  template:"Modèle",preview:"Aperçu",previous:"Précédent",next:"Suivant",page:"Page {p} / {n}",action:"Action",notConnected:"Aucune liste connectée",notBuilt:"Pas encore disponible",
  figureNotYet:"Ce chiffre n’a pas encore de liste derrière lui.",dosesByPatient:"Doses par patient",carePlans:"Plans de soins",tasksChart:"Tâches",handoverNotes:"Notes de transmission",notesLabel:"notes",label:"Étiquette",receipt:"80mm"},
} as const;
export type MoreWords={[K in keyof typeof MORE_TEXT.en]:string};

/** A drawn .cx-card with its title (and the card's own actions on the right of the title). Must sit inside a drawn nurse screen (Dw3Page).
 *  The drawn render (3-nurse.html, .g4card) shows the icon tile and a rule under the head. */
export function MoreCard({icon:Icon,title,id,actions,children,narrow,...rest}:{icon:LucideIcon;title:ReactNode;id:string;actions?:ReactNode;children:ReactNode;narrow?:boolean}&Record<`data-${string}`,string|boolean|undefined>){
 // Drawn .g4card head (visual pass 19 Dec): a 32px icon tile, the title, then a 1px rule under the head.
 const head=<h2 id={id} className={more.cardTitle}><span className={more.cardTile} aria-hidden="true"><Icon/></span>{title}</h2>;
 return <section className={narrow?"cx-card narrow":"cx-card"} aria-labelledby={id} {...rest}>
  <div className={"cx-row between "+more.cardHead}>{head}{actions?<div className="cx-row">{actions}</div>:null}</div>
  {children}
 </section>;
}
export const moreStyles=more;

/** Drawn .cx-tabs: the underlined screen tabs, each with its count; the chosen one is underlined in navy. */
export function MoreTabs<K extends string>({label,tabs,active,onChange,idPrefix}:{label:string;idPrefix:string;tabs:{key:K;label:string;icon:LucideIcon;count?:number|null}[];active:K;onChange:(k:K)=>void}){
 return <div className={"cx-tabs "+more.pillTabs} role="tablist" aria-label={label}>
  {tabs.map(x=><button key={x.key} id={idPrefix+"-"+x.key} type="button" role="tab" aria-selected={active===x.key} aria-controls={idPrefix+"-panel"} className={more.pillTab} onClick={()=>onChange(x.key)}>
   <x.icon aria-hidden="true"/>{x.label}{typeof x.count==="number"?` (${x.count})`:""}</button>)}
 </div>;
}

type Entry={startsAt:string;endsAt:string|null;status:string};
/** "On duty": the signed-in nurse's own published shifts for today, from M24 me/workday (the same read as the staff "My shifts"). */
export function WorkdayShift({lang,department}:{lang:Lang;department?:string|null}){
 const w=MORE_TEXT[lang];
 const [r,setR]=useState<Result<{shifts:Entry[]}>|null>(null);
 useEffect(()=>{const c=new AbortController();void readMyWorkday<{shifts:Entry[]}>(c.signal).then(x=>{if(!c.signal.aborted)setR(x);});return()=>c.abort();},[]);
 if(!r)return <StateMessage kind="loading" message={w.shiftLoading}/>;
 if(!r.ok&&r.code==="not_linked")return <StateMessage kind="denied" message={lang==="fr"?"Votre compte n’est pas encore relié à votre dossier du personnel. Faites la demande dans Mon profil ; les ressources humaines l’approuvent.":"Your account is not linked to your staff file yet. Ask for it in My profile; Human Resources approve it."}/>;
 if(!r.ok)return ["unauthorized","forbidden","notfound"].includes(r.kind)?<StateMessage kind="denied" message={w.shiftDenied}/>:<StateMessage kind="unavailable" message={w.shiftFailed}/>;
 const shifts=Array.isArray(r.data?.shifts)?r.data.shifts.filter(s=>typeof s.startsAt==="string"):[];
 if(!shifts.length)return <p className="g">{w.noShift}</p>;
 const at=(iso:string)=>showTime(iso,{part:"time"});
 return <>{shifts.map((s,k)=><p key={k}><b><time dateTime={s.startsAt}>{at(s.startsAt)}</time> – {s.endsAt?<time dateTime={s.endsAt}>{at(s.endsAt)}</time>:"—"}</b></p>)}
  {department?<small>{department}</small>:null}</>;
}

/** A drawn button whose work has no hospital service yet: on (owner order 14 Dec 2026); pressing it says nothing was saved. */
export function NotBuiltButton({label,icon,id,primary,lang}:{label:string;icon:LucideIcon;id:string;primary?:boolean;lang:Lang}){
 return <NotConnectedButton lang={lang} label={label} icon={icon} className={primary?"button-primary":"button-secondary"} data={id}/>;
}

type Template={id:string;en:string;fr:string;kind:string};
const PAGE=8;
/** Drawn "Documents to preview and print": the hospital's blank nursing templates (the printable library, catalogue NUR), eight a page.
 *  Every one listed exists in the platform as a template, so "In platform" reads "Template"; Preview opens the blank template. */
export function NurseDocuments({lang}:{lang:Lang}){
 const w=MORE_TEXT[lang];
 const list=(nursingTemplates as Template[]).filter(x=>x&&typeof x.id==="string");
 const [page,setPage]=useState(0);
 const pages=Math.max(1,Math.ceil(list.length/PAGE)),now=Math.min(page,pages-1);
 const paper=(x:Template)=>{const m=profileFor(x).media;return m.startsWith("a4")?"A4":m==="a5-proof"?"A5":m==="receipt-proof"?w.receipt:w.label;};
 return <>
  <small>{w.docsLead}</small>
  <p className="cx-row end"><span className="cx-count">{ofText(lang,list.length,list.length)}</span></p>
  <table className={listClass}><thead><tr><th scope="col"><WordIcon words={w.document}/>{w.document}</th><th scope="col"><WordIcon words={w.paper}/>{w.paper}</th><th scope="col"><WordIcon words={w.inPlatform}/>{w.inPlatform}</th><th scope="col"><WordIcon words={w.action}/>{w.action}</th></tr></thead>
   <tbody>{list.slice(now*PAGE,now*PAGE+PAGE).map(x=><tr key={x.id}>
    <td data-label={w.document}><b>{lang==="fr"?x.fr:x.en}</b><small lang={lang==="fr"?"en":"fr"}>{lang==="fr"?x.en:x.fr}</small></td>
    <td data-label={w.paper}>{paper(x)}</td>
    <td data-label={w.inPlatform}>{w.template}</td>
    <td data-label={w.action}><Link className="button-secondary" href={printablePath(x.id)}><Eye aria-hidden="true"/><span>{w.preview}</span></Link></td>
   </tr>)}</tbody></table>
  {pages>1&&<nav className="cx-pages" aria-label={w.docsTitle}>
   <button type="button" className="button-secondary" disabled={now===0} onClick={()=>setPage(now-1)}><ChevronLeft aria-hidden="true"/>{w.previous}</button>
   <span>{w.page.replace("{p}",String(now+1)).replace("{n}",String(pages))}</span>
   <button type="button" className="button-secondary" disabled={now>=pages-1} onClick={()=>setPage(now+1)}>{w.next}<ChevronRight aria-hidden="true"/></button>
  </nav>}
 </>;
}
