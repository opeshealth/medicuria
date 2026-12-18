"use client";
/**
 * G-S03 "Facility, job and shift" (22-account-recovery-and-role.html, step 3 of the role screen), drawn field for field in English and French.
 * No service lists a person's permitted facilities, jobs and shifts yet (and none re-checks the choice on entry), so the choices stay empty and
 * "Enter workspace" stays off with that reason: no choice is invented. With exactly one permitted choice the screen is skipped, as drawn.
 * Contract sketch: docs/drawings/contracts-needed/22-account-recovery-and-role.yaml.
 */
import {LogIn,LogOut} from "lucide-react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Dw22} from "../../drawn/Dw22";

const W={
 en:{title:"Choose where you are working",sub:"Only places and jobs you are allowed appear here.",facility:"Facility",job:"Job",shift:"Shift",enter:"Enter workspace",out:"Sign out",
  off:"Not connected: no service lists the facilities, jobs and shifts you may choose, or checks the choice on entry. Nothing is shown and nothing is saved."},
 fr:{title:"Choisissez votre poste de travail",sub:"Seuls les lieux et fonctions autorisés apparaissent ici.",facility:"Établissement",job:"Fonction",shift:"Poste",enter:"Ouvrir mon espace",out:"Se déconnecter",
  off:"Non relié : aucun service ne liste les établissements, fonctions et postes que vous pouvez choisir, ni ne vérifie le choix à l’entrée. Rien n’est affiché ni enregistré."},
} as const;

export function RoleChoice(){
 const [lang]=useShellLanguage();
 const w=W[lang==="fr"?"fr":"en"];
 return <Dw22><main>
  <section aria-labelledby="rc-title">
   <h1 id="rc-title">{w.title}</h1><p>{w.sub}</p>
   <form noValidate onSubmit={e=>e.preventDefault()}>
    <label htmlFor="rc-fac">{w.facility}</label><select id="rc-fac" disabled aria-describedby="rc-off"><option value="">—</option></select>
    <label htmlFor="rc-job">{w.job}</label><select id="rc-job" disabled aria-describedby="rc-off"><option value="">—</option></select>
    <label htmlFor="rc-shift">{w.shift}</label><select id="rc-shift" disabled aria-describedby="rc-off"><option value="">—</option></select>
    <p id="rc-off" className="err" role="note">{w.off}</p>
    <div className="row"><button type="submit" className="go" disabled><LogIn aria-hidden="true" size={18}/> {w.enter}</button></div>
   </form>
   <form method="post" action="/api/auth/logout"><div className="row"><button type="submit"><LogOut aria-hidden="true" size={18}/> {w.out}</button></div></form>
  </section></main></Dw22>;
}
