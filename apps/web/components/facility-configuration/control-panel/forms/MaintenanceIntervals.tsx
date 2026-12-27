"use client";
/** How often equipment is serviced and calibrated, by how critical it is. The service refuses anything looser than the safe values, and a second person approves. */
import {useState} from "react";
import {intervalBody,intervalLines,word,type FormField,type Row} from "../../../../lib/facility-configuration/money-lists";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {words} from "../parts";
import {useRead,type FormProps} from "./governed";
import {ListEditor,type Decision,type Show} from "./ListEditor";
import {useSteps} from "./use-steps";

const PATH="/api/operations/proxy/M23/maintenance/policies";
export function MaintenanceIntervals({s,locale,onSaved}:FormProps){
 const {proposes,decides}=useSteps(s);
 const tr=words(locale),me=useCurrentStaff(),{answer,load}=useRead<Row[]>(PATH),[show,setShow]=useState<Show>("on");
 const number=(name:string,label:string,hint:string,optional=false):FormField=>({name,label,type:"number",hint,optional});
 const fields:FormField[]=[{name:"safetyClass",label:tr("Equipment","Équipement"),type:"select",options:["CRITICAL","HIGH","MEDIUM","LOW"].map(value=>({value,label:word(value,locale)})),names:true},number("intervalDays",tr("Service every (days)","Entretien tous les (jours)"),tr("From 1 to 730.","De 1 à 730.")),
  number("calibrationIntervalDays",tr("Calibration every (days)","Étalonnage tous les (jours)"),tr("From 1 to 1095.","De 1 à 1095."),true),number("graceHours",tr("Late after (hours)","En retard après (heures)"),tr("From 0 to 720.","De 0 à 720.")),number("escalateAfterHours",tr("Reported higher after (hours)","Signalé plus haut après (heures)"),tr("From 1 to 2160.","De 1 à 2160."))];
 const decide=(approve:boolean,ask:string):Decision=>({ask,steps:l=>[{path:PATH+"/"+l.raw.safetyClass+"/versions/"+l.raw.version+"/decision",body:{approve},command:true}]});
 return <ListEditor locale={locale} answer={answer} retry={()=>void load()} lines={answer?.ok?intervalLines(answer.data,locale,me):[]} show={show} onShow={setShow} fields={fields} start={{}} canAdd={false} addLabel=""
  make={v=>{const r=intervalBody(v);return "bad" in r?r:{path:PATH,body:r.body,command:true};}} change={proposes?{when:l=>l.state==="on",label:tr("Change","Modifier")}:undefined} note={tr("Values can be stricter than the safe ones, never looser. Another person approves each change.","Les valeurs peuvent être plus strictes que les valeurs sûres, jamais moins. Une autre personne approuve chaque modification.")}
  approve={decides?decide(true,tr("The next services follow it.","Les prochains entretiens la suivent.")):undefined} refuse={decides?decide(false,tr("The values in use stay.","Les valeurs en vigueur restent.")):undefined}
  sent={tr("Sent. Another person approves it before it is used.","Envoyé. Une autre personne l’approuve avant son application.")} onDone={()=>{void load();onSaved();}}/>;
}
