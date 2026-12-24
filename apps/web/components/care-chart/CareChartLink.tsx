"use client";
/** Button that opens a patient's care chart from the bed board, the ward round and the consultation. The patient is handed over in memory and never
 * written in the address. */
import Link from "next/link";
import {ClipboardList} from "lucide-react";
import {CARE_CHART_PATH} from "../../lib/care-chart/care-chart.mjs";
import {isEncounterNavigation,setEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";

const LABEL={en:"Care chart",fr:"Feuille de soins"} as const;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** Opens the patient care chart for this patient (and visit). The patient travels in memory only: the address carries no identifier. */
export function CareChartLink({patient,encounter,lang,className="button-secondary",iconSize}:{patient:string;encounter?:string|null;lang:"en"|"fr";className?:string;iconSize?:number}){
 if(!UUID.test(patient))return null;
 return <Link href={CARE_CHART_PATH} className={className} data-care-chart-link onClick={event=>{
  if(!isEncounterNavigation(event))return;
  setPatientHandoff(patient);
  if(encounter&&UUID.test(encounter))setEncounterContext({patient,encounter});
 }}><ClipboardList className={iconSize?undefined:"icon-md"} size={iconSize} aria-hidden="true"/>{LABEL[lang]}</Link>;
}
