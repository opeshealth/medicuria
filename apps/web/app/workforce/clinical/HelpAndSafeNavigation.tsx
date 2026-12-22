"use client";
import {useState} from "react";
import Link from "next/link";
import {ArrowRight,CircleHelp,ClipboardPen,House,LifeBuoy,ListTodo,Send} from "lucide-react";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Button,SearchFilterBar,StateMessage} from "../../../components/dashboards/kit";
import "./clinical-read.css";
import {DrawnHead} from "../../../components/nursing/NurseKit";
import {Dw3Page} from "../../../components/nursing/Dw3Page";
import {MoreCard,moreStyles} from "../../../components/dashboards/nurse/NurseMorePages";

/** Help topics (G-S11) and the page shown for an address that no longer exists (G-S12). No patient record is shown here. */
type Topic={id:string;title:string;titleFr:string;summary:string;summaryFr:string;href?:string;tags:string[]};
const helpTopics:Topic[]=[
 {id:"identity",title:"Patient identity and access",titleFr:"Identité et accès patient",summary:"Open a patient record only after confirming who the patient is. If a record is not shown, it may not exist or you may not have access.",summaryFr:"Ouvrez un dossier patient seulement après avoir confirmé l'identité du patient. Un dossier absent peut ne pas exister ou ne pas vous être accessible.",href:screenPath("M01-S03"),tags:["patient","identity","access"]},
 {id:"triage",title:"Triage and safety",titleFr:"Triage et sécurité",summary:"See a patient's current triage once the patient is open. Triage priority is set by the triage nurse, never guessed.",summaryFr:"Consultez le triage d'un patient une fois son dossier ouvert. La priorité est fixée par l'infirmier de triage, jamais devinée.",href:screenPath("M03-S03"),tags:["triage","emergency","safety"]},
 {id:"documents",title:"Clinical forms and document printing",titleFr:"Formulaires et impressions",summary:"Find the hospital's forms and print layouts. A blank form is not an issued report, receipt, consent or prescription.",summaryFr:"Trouvez les formulaires et modèles d'impression de l'hôpital. Un formulaire vierge n'est pas un document émis.",href:"/hospital-documents",tags:["documents","prescription","receipt","consent"]},
 {id:"readiness",title:"Service interruption",titleFr:"Interruption de service",summary:"Check whether the hospital system is working. During a network or service outage, clinical actions are paused until it is back.",summaryFr:"Vérifiez si le système de l'hôpital fonctionne. Pendant une panne, les actions cliniques sont suspendues jusqu'au rétablissement.",href:screenPath("G-S10"),tags:["offline","network","service","downtime"]},
 {id:"preferences",title:"Accessibility and display preferences",titleFr:"Accessibilité et affichage",summary:"Choose language, time format, contrast, density and reduced motion.",summaryFr:"Choisissez la langue, le format horaire, le contraste, la densité et la réduction des animations.",href:screenPath("G-S06"),tags:["accessibility","language","settings"]},
 {id:"support",title:"Help desk and access requests",titleFr:"Assistance et demandes d'accès",summary:"Contact the hospital IT help desk for help or to ask for access. Never send patient details by personal email or chat.",summaryFr:"Contactez l'assistance informatique de l'hôpital pour de l'aide ou un accès. N'envoyez jamais de données patient par e-mail ou messagerie personnels.",tags:["helpdesk","support","request","access"]}
];
/** The nurse's own topics, as drawn (3-nurse.html, Help: "How to do common tasks"). Shown first for a nurse; the general topics follow. */
const nurseTopics:Topic[]=[
 {id:"n-triage",title:"Triage the next patient",titleFr:"Trier le patient suivant",summary:"Open the triage queue, take the patient at the top, record the vital signs and the triage level, then send the patient on.",summaryFr:"Ouvrez la file de triage, prenez le patient en tête, saisissez les signes vitaux et le niveau de tri, puis orientez le patient.",href:screenPath("M03-S01"),tags:["triage","queue","file","tri"]},
 {id:"n-sample",title:"Collect and send a sample",titleFr:"Prélever et envoyer un échantillon",summary:"Check the patient's identity, label the tube at the bedside, then send it to the laboratory with the dispatch list.",summaryFr:"Vérifiez l'identité du patient, étiquetez le tube au lit du patient, puis envoyez-le au laboratoire avec la liste d'envoi.",href:"/workforce/nurse?view=samples",tags:["sample","laboratory","prélèvement","laboratoire"]},
 {id:"n-dose",title:"Give a dose safely",titleFr:"Donner une dose en sécurité",summary:"Open the dose from the medication round, scan or confirm the patient and the medicine, then record what was given. The safety checks stay on.",summaryFr:"Ouvrez la dose depuis la tournée des médicaments, scannez ou confirmez le patient et le médicament, puis enregistrez ce qui a été donné. Les contrôles de sécurité restent actifs.",href:screenPath("M09-S02"),tags:["medicine","dose","médicament"]},
 {id:"n-handover",title:"Hand over at the end of a shift",titleFr:"Transmettre en fin de poste",summary:"Write a handover for each patient and choose who receives it. Nothing is handed over until the receiver accepts it.",summaryFr:"Rédigez une transmission pour chaque patient et choisissez le destinataire. Rien n'est transmis tant qu'il ne l'a pas acceptée.",href:screenPath("M10-S04"),tags:["handover","shift","transmission","garde"]},
 {id:"n-offline",title:"Work without a connection",titleFr:"Travailler sans connexion",summary:"Not available yet: the app cannot yet keep your work on this device without a connection. Follow the hospital's downtime procedure, then enter the record when the connection is back.",summaryFr:"Pas encore disponible : l'application ne peut pas encore garder votre travail sur cet appareil sans connexion. Suivez la procédure de panne de l'hôpital, puis saisissez le dossier au retour de la connexion.",tags:["offline","connection","hors ligne","connexion"]},
];
const copy={
 en:{back:"Back",howTo:"How to",allGuides:"All guides",open:"Open",describe:"Describe the problem",common:"How to do common tasks",stuck:"Still stuck?",stuckText:"Contact the hospital IT help desk. Never send patient details by personal email or chat.",sendSupport:"Send to support",notBuilt:"Not available yet: messages to support cannot be sent from here yet.",search:"Search help topics",none:"No help topic matches. Try another word.",topics:"Help topics",gone:"This page does not exist or is no longer available.",home:"Go to my work",help:"Get help"},
 fr:{back:"Retour",howTo:"Comment",allGuides:"Tous les guides",open:"Ouvrir",describe:"Décrivez le problème",common:"Comment faire les tâches courantes",stuck:"Toujours bloqué ?",stuckText:"Contactez l'assistance informatique de l'hôpital. N'envoyez jamais de données patient par e-mail ou messagerie personnels.",sendSupport:"Envoyer au support",notBuilt:"Pas encore disponible : les messages au support ne peuvent pas encore être envoyés d'ici.",search:"Rechercher une rubrique d'aide",none:"Aucune rubrique ne correspond. Essayez un autre mot.",topics:"Rubriques d'aide",gone:"Cette page n'existe pas ou n'est plus disponible.",home:"Aller à mon travail",help:"Obtenir de l'aide"}
} as const;

/** role "nurse": the drawn nurse Help page (3-nurse.html): Back, "Help" with "How to do common tasks"; the card "How to" with the five drawn
 *  topics (a topic opens its steps, with "All guides" to go back); the card "Still stuck?". Other roles see the page unchanged. */
export default function HelpAndSafeNavigation({mode,role}:{mode:"help"|"notFound";role?:"nurse"}){
 const [lang]=useShellLanguage(),t=copy[lang],[search,setSearch]=useState("");
 const [topic,setTopic]=useState<string|null>(null),[problem,setProblem]=useState("");
 const screenId=mode==="help"?"G-S11":"G-S12";
 if(mode==="notFound")return <section className="syn-live" lang={lang} data-real-screen-id={screenId}>
  <h1>{screenLabel(screenId,lang)}</h1>
  <StateMessage kind="empty" message={t.gone} action={<><Button variant="primary" icon={House} href="/workforce">{t.home}</Button><Button icon={CircleHelp} href={screenPath("G-S11")}>{t.help}</Button></>}/>
 </section>;
 if(mode==="help"&&role==="nurse"){
  const open=nurseTopics.find(x=>x.id===topic);
  return <Dw3Page lang={lang} data-real-screen-id={screenId} data-help-nurse="">
   <DrawnHead back={t.back} icon={CircleHelp} title={screenLabel(screenId,lang)} sub={t.common}/>
   <MoreCard icon={ListTodo} title={open?(lang==="fr"?open.titleFr:open.title):t.howTo} id="help-how-to" narrow data-help-how-to="">
    {open?<>
     <ol className={moreStyles.steps}>{(lang==="fr"?open.summaryFr:open.summary).split(/(?<=\.)\s+/).filter(Boolean).map((x,k)=><li key={k}>{x}</li>)}</ol>
     <div className="cx-row">{open.href&&<Link className="button-primary" href={open.href}><ArrowRight aria-hidden="true"/>{t.open}</Link>}
      <button type="button" className="button-secondary" onClick={()=>setTopic(null)}><ListTodo aria-hidden="true"/>{t.allGuides}</button></div>
    </>:<ul className="cx-tiles">{nurseTopics.map(x=><li key={x.id}><button type="button" className="cx-tile" onClick={()=>setTopic(x.id)}><span aria-hidden="true"><CircleHelp/></span><div><b>{lang==="fr"?x.titleFr:x.title}</b></div></button></li>)}</ul>}
   </MoreCard>
   <MoreCard icon={LifeBuoy} title={t.stuck} id="help-stuck" narrow data-help-stuck="">
    <p>{t.stuckText}</p>
    <div className="cx-fields"><label className="w"><span><ClipboardPen aria-hidden="true"/>{t.describe}</span><textarea className="in" value={problem} maxLength={2000} onChange={e=>setProblem(e.target.value)}/></label></div>
    <div className="cx-row"><button type="button" className="button-primary" disabled aria-describedby="help-stuck-why"><Send aria-hidden="true"/><span>{t.sendSupport}</span></button></div><p id="help-stuck-why" className="visually-hidden">{t.notBuilt}</p>
   </MoreCard>
  </Dw3Page>;
 }
 const term=search.toLowerCase().trim();
 const all=helpTopics;
 const topics=all.filter(x=>[x.title,x.titleFr,x.summary,x.summaryFr,...x.tags].join(" ").toLowerCase().includes(term));
 return <section className="syn-live" lang={lang} data-real-screen-id={screenId}>
  <h1>{screenLabel(screenId,lang)}</h1>
  <SearchFilterBar query={search} onQueryChange={setSearch} placeholder={t.search} totalCount={all.length} filteredCount={topics.length} lang={lang}/>
  {topics.length?<ul className="syn-live-topics" aria-label={t.topics}>{topics.map(x=><li key={x.id}>
   {x.href?<Link href={x.href}><ArrowRight className="icon-md" aria-hidden="true"/>{lang==="fr"?x.titleFr:x.title}</Link>:<strong>{lang==="fr"?x.titleFr:x.title}</strong>}
   <p>{lang==="fr"?x.summaryFr:x.summary}</p>
  </li>)}</ul>:<StateMessage kind="empty" message={t.none}/>}
 </section>;
}
