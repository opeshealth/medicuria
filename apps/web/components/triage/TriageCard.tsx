"use client";
/**
 * Triage of one patient, for every job that triages (M03-S03). The address names the patient: their form opens at once, with what was said at
 * reception, and signing sends the service's own steps in order (first look, queue, call, begin). Without a patient the queue is shown.
 * The full assessment screen (addendum, red flags, moving a signed patient, priority policy) stays one press away.
 */
import {useRouter} from "next/navigation";
import {ClipboardList} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {fullAddress} from "../../lib/patient-context/plain-address";
import {NurseTriage} from "../nursing/NurseTriage";

export function TriageCard(){
 const [lang]=useShellLanguage(),router=useRouter();
 /** The open patient goes along; the page reads them from the address. */
 const full=()=>{const u=new URL(fullAddress().href);u.searchParams.delete("open");u.searchParams.set("details","1");router.push(u.pathname+u.search);};
 return <><NurseTriage/>
  <p><button type="button" className="button-secondary" onClick={full} data-triage-full=""><ClipboardList aria-hidden="true"/><span>{lang==="fr"?"Écran d’évaluation complet":"Full assessment screen"}</span></button></p></>;
}
