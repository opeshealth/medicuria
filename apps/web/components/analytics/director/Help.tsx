/**
 * One page of the director's workspace (drawing 12). Help: how to do the daily work.
 */
import {CircleHelp,LifeBuoy} from "lucide-react";
import {Btn,Card,Head,Kv} from "../../dashboards/dw/dw";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {PAGE} from "./shared";
import type {Director} from "./context";

export function helpPage(w:Director){
 const {L,tr}=w;
 return <>
  <Head icon={CircleHelp} title={PAGE.help[L]} sub={tr("How this workspace works.","Fonctionnement.")}>
   {/* The hospital's support page is another one: who to call, and how to ask. */}
   <Btn icon={LifeBuoy} label={tr("Support","Assistance")} href={screenPath("G-S11")}/></Head>
  <Card title={tr("Common tasks","Tâches courantes")} id="dr-help">
   <Kv rows={[[tr("Decide a request","Décider"),tr("Approvals, open it, approve, refuse or ask for more.","Approbations, ouvrir, décider.")],
    [tr("Be away","S’absenter"),tr("Delegation, name a person, the days and the decisions.","Délégation, désigner une personne, les jours et les décisions.")],
    [tr("Large purchases","Gros achats"),tr("Two signatures above the limit.","Deux signatures au-delà du seuil.")]]}/>
  </Card>
 </>;
}
