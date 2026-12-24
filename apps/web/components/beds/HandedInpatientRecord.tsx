"use client";
import Link from "next/link";
import {BedDouble} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {InpatientRecord} from "../wards-maternity/InpatientRecord";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useActivePatient} from "../../lib/patient-context/use-active-patient";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";

/**
 * The inpatient record of the patient handed over by the ward screen before it. An older address that still names the patient and the stay is
 * honoured once and cleaned. After a reload, or in a new tab, nobody is handed over: the page says so instead of showing an empty record.
 */
export function HandedInpatientRecord({patient,bed}:{patient?:string;bed?:string}){
 const [lang]=useShellLanguage();
 const handed=useActivePatient();
 if(!handed.seeded)return null;
 if(!handed.patient)return <StateMessage kind="empty" message={lang==="fr"?"Aucun patient n’est ouvert. Choisissez le lit du patient sur le plan des lits.":"No patient is open. Choose the patient’s bed on the bed board."}
  action={<Link className="button-primary" href={screenPath("M04-S04")}><BedDouble aria-hidden="true"/>{lang==="fr"?"Plan des lits":"Bed board"}</Link>}/>;
 // "?do=" names the form a list button asked for (Accept, Authorise, Record the round): it opens at once. It names no person.
 const act=new URLSearchParams(fullAddress().search).get("do")??undefined;
 return <InpatientRecord key={handed.patient+handed.encounter} act={act} patient={patient} bed={bed} patientId={handed.patient} encounter={handed.encounter||undefined}/>;
}
