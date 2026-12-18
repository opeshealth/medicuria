import {redirect} from "next/navigation";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../../lib/app-shell/request-language";
import {specOf} from "./spec-lookup";
import {RegisterHelp,RegisterNotifications,RegisterReports,RegisterSettings} from "./RegisterPages";
import {RegisterScreen} from "./RegisterApp";
import type {Area} from "./routes";

/** The service module behind each area: a session with no role there goes back to its own workspace; a gated module says it is not switched on. */
const MODULE:Record<Area,string>={blood:"M15",mortuary:"M27",insurance:"M20",referrals:"M16",transport:"M25"};

export async function registerTitle(id:string){
 const lang=await requestLanguage(),found=specOf(id);
 return {title:(found?found.screen.n[lang==="fr"?"fr":"en"]:"")+" · Medicuria"};
}
export async function pageTitle(kind:"reports"|"settings"|"help"|"notifications"){
 const lang=(await requestLanguage())==="fr"?"fr":"en";
 const t={reports:{en:"Reports",fr:"Rapports"},settings:{en:"Settings",fr:"Paramètres"},help:{en:"Help",fr:"Aide"},notifications:{en:"Notifications",fr:"Notifications"}}[kind];
 return {title:t[lang]+" · Medicuria"};
}
async function guard(area:Area){
 const shell=await loadShellState();
 if((shell.statuses as Record<string,string>)[MODULE[area]]==="role")redirect("/workforce?refused=1");
}
/** The server frame of a drawn register screen. Every read and step goes through the service's own proxy, which re-authorises. */
export async function RegisterRoute({area,id,recordKey}:{area:Area;id:string;recordKey?:string|null}){
 await guard(area);
 return <RegisterScreen id={id} recordKey={recordKey}/>;
}
export async function RegisterExtraRoute({area,kind,workingSettings}:{area:Area;kind:"reports"|"settings"|"help"|"notifications";workingSettings?:string}){
 await guard(area);
 return kind==="notifications"?<RegisterNotifications area={area} workingSettings={workingSettings}/>:kind==="reports"?<RegisterReports area={area}/>:kind==="help"?<RegisterHelp area={area}/>:<RegisterSettings area={area} workingSettings={workingSettings}/>;
}
