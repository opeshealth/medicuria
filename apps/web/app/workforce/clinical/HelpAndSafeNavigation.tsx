"use client";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../../../components/app-shell/ShellControls";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useState} from "react";
import Link from "next/link";
import {WorkspaceHomeLink} from "../../../components/app-shell/WorkspaceHomeLink";
import "./clinical-read.css";
import {ArrowRight} from "lucide-react";
type LinkInfo={id:string;title:string;titleFr:string;summary:string;summaryFr:string;href:string;tags:string[]};
const helpTopics:LinkInfo[]=[
 {id:"identity",title:"Patient identity and scope",titleFr:"Identité et accès patient",summary:"Open a patient record only after confirming who the patient is. If a record is not shown, it may not exist or you may not have access.",summaryFr:"Ouvrez un dossier patient seulement après avoir confirmé l'identité du patient. Un dossier absent peut ne pas exister ou ne pas vous être accessible.",href:screenPath("M01-S03"),tags:["patient","identity","access"]},
 {id:"triage",title:"Triage case and safety",titleFr:"Triage et sécurité",summary:"See a patient's current triage once the patient is open. Triage priority is set by the triage nurse, never guessed.",summaryFr:"Consultez le triage d'un patient une fois son dossier ouvert. La priorité est fixée par l'infirmier de triage, jamais devinée.",href:screenPath("M03-S03"),tags:["triage","emergency","safety"]},
 {id:"documents",title:"Clinical forms and document printing",titleFr:"Formulaires et impressions",summary:"Find the hospital's forms and print layouts. A blank form is not an issued report, receipt, consent or prescription.",summaryFr:"Trouvez les formulaires et modèles d'impression de l'hôpital. Un formulaire vierge n'est pas un document émis.",href:"/hospital-documents",tags:["documents","prescription","receipt","consent"]},
 {id:"readiness",title:"Service interruption and readiness",titleFr:"Interruption de service et disponibilité",summary:"Check whether the hospital system is working. During a network or service outage, clinical actions are paused until it is back.",summaryFr:"Vérifiez si le système de l'hôpital fonctionne. Pendant une panne, les actions cliniques sont suspendues jusqu'au rétablissement.",href:screenPath("G-S10"),tags:["offline","network","service","downtime"]},
 {id:"preferences",title:"Accessibility and display preferences",titleFr:"Accessibilité et affichage",summary:"Choose language, time format, contrast, density and reduced motion without storing clinical data.",summaryFr:"Choisissez la langue, le format horaire, le contraste et la densité sans données cliniques.",href:screenPath("G-S06"),tags:["accessibility","language","settings"]},
 {id:"support",title:"Institutional support and access requests",titleFr:"Assistance institutionnelle et accès",summary:"Contact the hospital IT helpdesk for help or to ask for access. Never send patient details by personal email or chat.",summaryFr:"Contactez l'assistance informatique de l'hôpital pour de l'aide ou un accès. N'envoyez jamais de données patient par e-mail ou messagerie personnels.",href:"/workforce",tags:["helpdesk","support","request","access"]}
];
export default function HelpAndSafeNavigation({mode}:{mode:"help"|"notFound"}){
 const [lang,setLang]=useShellLanguage(),[search,setSearch]=useState("");
 const topics=helpTopics.filter(x=>[x.title,x.titleFr,x.summary,x.summaryFr,x.id,...x.tags].join(" ").toLowerCase().includes(search.toLowerCase().trim()));
 const help=mode==="help";
 return <section className="syn-live-workspace" lang={lang} data-real-screen-id={help?"G-S11":"G-S12"}>
  <WorkspaceHomeLink lang={lang}/>
  <header className="syn-live-header">
   <h1>{help?lang==="fr"?"Aide et assistance":"Help and support":lang==="fr"?"Fonction introuvable ou retirée":"Feature unavailable or retired"}</h1>
   <p>{help?lang==="fr"?"Recherchez une rubrique d'aide. Cette page n'envoie pas de demande d'assistance.":"Search for a help topic. This page does not send support requests.":
     lang==="fr"?"Cette page n'existe pas ou n'est plus disponible. Retournez à votre accueil.":"This page does not exist or is no longer available. Return to your home page."}</p>
   <OutsideShell><div className="syn-live-languages"><button type="button" aria-pressed={lang==="en"} onClick={()=>setLang("en")}>English</button><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang("fr")}>Français</button></div></OutsideShell>
  </header>
  <section className="syn-live-panel" aria-label={lang==="fr"?"Aide et navigation":"Help and navigation"}>
   {help&&<label className="syn-live-help-search">{lang==="fr"?"Rechercher une rubrique":"Search support topics"}<input type="search" autoComplete="off" value={search} onChange={e=>setSearch(e.target.value)} maxLength={100} placeholder={lang==="fr"?"patient, triage, documents, réseau":"patient, triage, documents, network"}/></label>}
   <p role="status">{topics.length} {lang==="fr"?"rubriques disponibles":"available topics"}</p>
   <div className="syn-live-index-grid">{topics.map(x=><article key={x.id} className="syn-live-index-item"><h3><Link href={x.href}>{lang==="fr"?x.titleFr:x.title}<ArrowRight className="icon-md" aria-hidden="true"/></Link></h3><p>{lang==="fr"?x.summaryFr:x.summary}</p></article>)}</div>
   <div className="syn-live-locked"><h3>{lang==="fr"?"Assistance":"Authorized support only"}</h3><p>{lang==="fr"?"Cette page ne crée pas de demande d'assistance et n'affiche aucun dossier patient.":"This page does not open a support request or show any patient record."}</p></div>
  </section>
 </section>;
}
