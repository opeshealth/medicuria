/**
 * The director's own settings page is gone (27 December 2026): the director, the deputy and the administrators open one control panel. An old address
 * (?view=settings, ?view=settings&part=work-by-job) leads there, to the section that has what stood here. The change of the profile, the change that
 * waits, the limit and the fees are in facility-configuration/control-panel/DirectorExtras.tsx.
 */
import {Settings} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect} from "react";
import {Btn,Head} from "../../dashboards/dw/dw";
import {PAGE,panelAddress} from "./shared";
import type {Director} from "./context";

export function settingsPage(w:Director){return <ToControlPanel w={w}/>;}

/** Goes to the control panel at once; the button is there for a browser that stays. */
function ToControlPanel({w}:{w:Director}){
 const {tr,L,part,params}=w,router=useRouter(),to=panelAddress(part,params.get("lang"));
 useEffect(()=>{router.replace(to);},[router,to]);
 return <Head icon={Settings} title={PAGE.settings[L]} sub={tr("The hospital settings are in the control panel.","Les paramètres de l’hôpital sont dans le panneau de contrôle.")}>
  <Btn primary icon={Settings} label={tr("Open the control panel","Ouvrir le panneau de contrôle")} href={to}/></Head>;
}
