"use client";
import {useState} from "react";
import Link from "next/link";
import {ArrowRight,CircleHelp,House} from "lucide-react";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Button,SearchFilterBar,StateMessage} from "../../../components/dashboards/kit";
import "./clinical-read.css";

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
const copy={
 en:{search:"Search help topics",none:"No help topic matches. Try another word.",topics:"Help topics",gone:"This page does not exist or is no longer available.",home:"Go to my work",help:"Get help"},
 fr:{search:"Rechercher une rubrique d'aide",none:"Aucune rubrique ne correspond. Essayez un autre mot.",topics:"Rubriques d'aide",gone:"Cette page n'existe pas ou n'est plus disponible.",home:"Aller à mon travail",help:"Obtenir de l'aide"}
} as const;

export default function HelpAndSafeNavigation({mode}:{mode:"help"|"notFound"}){
 const [lang]=useShellLanguage(),t=copy[lang],[search,setSearch]=useState("");
 const screenId=mode==="help"?"G-S11":"G-S12";
 if(mode==="notFound")return <section className="syn-live" lang={lang} data-real-screen-id={screenId}>
  <h1>{screenLabel(screenId,lang)}</h1>
  <StateMessage kind="empty" message={t.gone} action={<><Button variant="primary" icon={House} href="/workforce">{t.home}</Button><Button icon={CircleHelp} href={screenPath("G-S11")}>{t.help}</Button></>}/>
 </section>;
 const term=search.toLowerCase().trim();
 const topics=helpTopics.filter(x=>[x.title,x.titleFr,x.summary,x.summaryFr,...x.tags].join(" ").toLowerCase().includes(term));
 return <section className="syn-live" lang={lang} data-real-screen-id={screenId}>
  <h1>{screenLabel(screenId,lang)}</h1>
  <SearchFilterBar query={search} onQueryChange={setSearch} placeholder={t.search} totalCount={helpTopics.length} filteredCount={topics.length} lang={lang}/>
  {topics.length?<ul className="syn-live-topics" aria-label={t.topics}>{topics.map(x=><li key={x.id}>
   {x.href?<Link href={x.href}><ArrowRight className="icon-md" aria-hidden="true"/>{lang==="fr"?x.titleFr:x.title}</Link>:<strong>{lang==="fr"?x.titleFr:x.title}</strong>}
   <p>{lang==="fr"?x.summaryFr:x.summary}</p>
  </li>)}</ul>:<StateMessage kind="empty" message={t.none}/>}
 </section>;
}
