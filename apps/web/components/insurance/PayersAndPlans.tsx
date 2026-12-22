"use client";
// M20-S07 Insurance payers and plans: the payer set-up that used to sit at the foot of eligibility review, on its own page so an
// administrator can reach it from the menu. Same component, same insurance-core endpoints, same maker/activator split.
// The drawing's own sheet first, so this page's overrides come after it.
import "../drawn/Dw1";
import {useDrawnSidebar} from "../app-shell/ShellControls";
import {DrawnInsurance} from "../billing-and-cashier/cx/InsuranceRoute";
import Link from "next/link";
import {useState} from "react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {OutsideShell} from "../app-shell/ShellControls";
import {PayerSettings} from "./PayerSettings";
import {insuranceStrip} from "./InsuranceWorkbench";
import styles from "./insurance.module.css";
import drawn from "../billing-and-cashier/drawn.module.css";
import {AlertTriangle,Building2} from "lucide-react";
import {DCard,DGrid,NotBuilt} from "../billing-and-cashier/DrawnKit";

const text={
 en:{title:"Insurance payers and plans",language:"Language",tasks:"Insurance tasks",drawnTitle:"Insurers & rules",sub:"Insurers, what they pay and what needs permission",
  restricted:"Insurance is a restricted module: off until the hospital is authorised. The system is not connected to insurers, so claims and permissions are sent outside it and recorded here.",
  share:"Share each insurer pays",days:"Days allowed to claim",noShare:"The share each insurer pays is not recorded yet: the insurance service keeps no percentage per insurer. To be built.",
  noDays:"The days allowed to claim are not recorded yet: the insurance service keeps no claim deadline per insurer. To be built.",
  lead:"Add the insurers and schemes the hospital accepts, the services each one covers, which need prior authorization, and the grounds for an appeal. A new payer starts as a draft; a second person puts it in service."},
 fr:{title:"Assureurs et régimes d'assurance",language:"Langue",tasks:"Tâches d’assurance",drawnTitle:"Assureurs et règles",sub:"Les assureurs, ce qu’ils paient et ce qui demande un accord",
  restricted:"L’assurance est un module restreint : désactivé tant que l’hôpital n’est pas autorisé. Le système n’est pas relié aux assureurs : les demandes et accords sont envoyés en dehors et enregistrés ici.",
  share:"Part payée par chaque assureur",days:"Délai accordé pour réclamer",noShare:"La part payée par chaque assureur n’est pas encore enregistrée : le service d’assurance ne garde aucun pourcentage par assureur. À construire.",
  noDays:"Le délai pour réclamer n’est pas encore enregistré : le service d’assurance ne garde aucun délai par assureur. À construire.",
  lead:"Ajoutez les assureurs et régimes acceptés par l'hôpital, les services couverts par chacun, ceux qui demandent un accord préalable et les motifs de recours. Un nouvel assureur commence en brouillon ; une deuxième personne le met en service."},
};

/* total-cashier (13 Dec 2026): the drawn jobs get the drawn "Insurers & rules" page only. */
export function PayersAndPlans(){return useDrawnSidebar()?<DrawnInsurance page="insurers"/>:<OldPayersAndPlans/>;}
/* end total-cashier */
function OldPayersAndPlans(){
 const [lang,setLang]=useShellLanguage();const t=text[lang];
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 return <section className={styles.root}>
  <div className={styles.head} data-module-id="M20" data-screen-id="M20-S07" data-title={t.title}>
   <div className={drawn.head} data-drawn-head><span className={drawn.mark} aria-hidden="true"><Building2/></span><div><h1>{t.drawnTitle}</h1><p>{t.sub}</p></div></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as "en"|"fr")}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <OutsideShell><nav className={styles.nav} aria-label={t.tasks}>
   {insuranceStrip.map(s=><Link key={s.id} href={screenPath(s.id)} aria-current={s.id==="M20-S07"?"page":undefined}>{s[lang]}</Link>)}
  </nav></OutsideShell>
  <p className={drawn.note+" "+drawn.warnNote}><AlertTriangle aria-hidden="true"/><span>{t.restricted}</span></p>
  <p>{t.lead}</p>
  {notice&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <div className={styles.panel}><PayerSettings lang={lang} busy={busy} setBusy={setBusy} setNotice={setNotice}/></div>
  <DGrid>
   <DCard id="m20-share" title={t.share}><NotBuilt text={t.noShare}/></DCard>
   <DCard id="m20-days" title={t.days}><NotBuilt text={t.noDays}/></DCard>
  </DGrid>
 </section>;
}
