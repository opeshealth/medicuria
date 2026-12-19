"use client";
/**
 * Help as drawn (2-doctor.html, menu "Help", 13 Dec 2026): the head card with Back, "Help" and "How to do common tasks"; the "How to" card with
 * the doctor's five common tasks (each opens the page where it is done); and "Still stuck?" with the support line, "Describe the problem" and
 * "Send to support".
 *
 * The support telephone line is a hospital value, and no hospital setting holds it yet, so the general words are shown; messages to support have
 * no service yet, so "Send to support" is shown but cannot be used and says why. The full help topics stay on the existing help screen beside this page.
 */
import {useId,useState} from "react";
import Link from "next/link";
import {ArrowLeft,ArrowRight,CircleHelp,LifeBuoy,Send,ListChecks} from "lucide-react";
import {DrawnCard,DrawnHead} from "../DrawnPage";
import {NotConnected,drawnMore} from "../DrawnMore";
import {pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";
import {useFacilityProfile} from "../../../../lib/facility-profile";

const TEXT={
 en:{title:"Help",line:"How to do common tasks",back:"Back",howTo:"How to",open:"Open guide",stuck:"Still stuck?",
  stuckText:"Contact the hospital IT help desk. Never send patient details by personal email or chat.",describe:"Describe the problem",send:"Send to support",
  notBuilt:"Not built yet: messages to support cannot be sent from here yet.",phoneNotYet:"No support telephone line is set in the hospital profile yet.",
  offlineNotYet:"Not built yet: the app cannot yet keep your work on this device without a connection. Follow the hospital's downtime procedure."},
 fr:{title:"Aide",line:"Comment faire les tâches courantes",back:"Retour",howTo:"Comment faire",open:"Ouvrir le guide",stuck:"Toujours bloqué ?",
  stuckText:"Contactez l’assistance informatique de l’hôpital. N’envoyez jamais de données patient par e-mail ou messagerie personnels.",describe:"Décrivez le problème",send:"Envoyer au support",
  notBuilt:"Pas encore construit : les messages au support ne peuvent pas encore être envoyés d’ici.",phoneNotYet:"Aucune ligne téléphonique de support n’est encore saisie dans le profil de l’hôpital.",
  offlineNotYet:"Pas encore construit : l’application ne peut pas encore garder votre travail sur cet appareil sans connexion. Suivez la procédure de panne de l’hôpital."},
} as const;
/** The drawn topics, in the drawn order, and the page each one opens (shown as a link only when the person may open it). */
export const HELP_TOPICS=[
 {key:"attend",screen:"M03-S01",en:"Attend the next patient",fr:"Recevoir le patient suivant"},
 {key:"lab",screen:"M11-S02",en:"Order a laboratory test",fr:"Demander un examen de laboratoire"},
 {key:"critical",screen:"M11-S08",en:"Acknowledge a critical result",fr:"Accuser réception d’un résultat critique"},
 {key:"handover",screen:"M10-S04",en:"Hand over at the end of a shift",fr:"Transmettre en fin de garde"},
 {key:"offline",screen:null,en:"Work without a connection",fr:"Travailler sans connexion"},
] as const;

export function HelpPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable(),id=useId();
 const [text,setText]=useState("");
 const phone=useFacilityProfile().values.phone;
 return <div className={drawnMore.page} data-drawn-help="">
  <DrawnHead icon={CircleHelp} title={t.title} line={t.line} id="hp-title" actions={<button type="button" className="button-secondary" onClick={()=>window.history.back()}><ArrowLeft aria-hidden="true"/>{t.back}</button>}/>
  <div className={k.two}>
   <DrawnCard icon={ListChecks} title={t.howTo} titleId="hp-how-h">
    <ul className={k.lines}>{HELP_TOPICS.map(x=>{const href=x.screen?open(x.screen):null;return <li key={x.key}>
     <span><b>{x[lang]}</b>{x.key==="offline"&&<small>{t.offlineNotYet}</small>}</span>
     {href&&<Link href={href} prefetch={false} className="button-secondary"><ArrowRight aria-hidden="true"/>{t.open}</Link>}</li>;})}</ul>
   </DrawnCard>
   <DrawnCard icon={LifeBuoy} title={t.stuck} titleId="hp-stuck-h">
    <p className={k.muted}>{t.stuckText}</p>
    {phone?<p className={k.muted}><a href={"tel:"+phone.replace(/\s+/g,"")}>{phone}</a></p>:<NotConnected>{t.phoneNotYet}</NotConnected>}
    <label htmlFor={id+"-describe"}>{t.describe}</label>
    <textarea id={id+"-describe"} rows={4} maxLength={1000} value={text} onChange={e=>setText(e.target.value)}/>
    <p><button type="button" className="button-primary" disabled aria-describedby={id+"-why"}><Send aria-hidden="true"/>{t.send}</button></p>
    <div id={id+"-why"}><NotConnected>{t.notBuilt}</NotConnected></div>
   </DrawnCard>
  </div>
 </div>;
}
export default HelpPage;
