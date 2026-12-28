"use client";
/**
 * How the medicine is given, chosen by the prescriber. The choices are the ones the hospital's approved prescribing rules allow for this formulary
 * entry: an entry written "injection" offers into a vein, into a muscle or under the skin. Nothing is chosen for the prescriber, not even when
 * one choice is left, unless the form asks for it (`prefill`, the consultation): then the route written on the medicine itself, or the only route
 * allowed, is written once and the prescriber may change it. The names come from the published route list; the display words are used only when
 * that list cannot be read.
 */
import {useEffect,useRef,useState} from "react";
import {RotateCw} from "lucide-react";
import {Field} from "../dashboards/kit";
import {StateMessage} from "../dashboards/kit/Kit";
import {medicationCall} from "../../lib/medication/client";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuid} from "../../lib/clinical-bff";
import {refusalText,type Lang} from "./medication-i18n";
import {publishedNames} from "./TerminologyPicker";
import actions from "../shared-pickers/actions.module.css";

type Coding={system:string;code:string};
type Routes={entryRoute:string;choices:Coding[];weightUnits?:Coding[];doseLimit?:boolean|null};
const T={
 en:{label:"Route",pick:"Choose how it is given",first:"Choose the medicine first",loading:"Reading the routes of this medicine…",retry:"Try again",
  failed:"The routes of this medicine could not be read.",
  noLimit:"No dose limit exists for this medicine in this hospital. The system will not stop a dose that is too high: check the dose yourself.",
  empty:(r:string)=>`This medicine cannot be prescribed yet: its route in the formulary is "${r}", and the approved prescribing rules allow no route for it. Ask the pharmacist to correct the formulary entry, or the clinical lead to approve the route list.`},
 fr:{label:"Voie",pick:"Choisissez la voie",first:"Choisissez d’abord le médicament",loading:"Lecture des voies de ce médicament…",retry:"Réessayer",
  failed:"Les voies de ce médicament n’ont pas pu être lues.",
  noLimit:"Aucune limite de dose n’existe pour ce médicament dans cet hôpital. Le système n’arrêtera pas une dose trop forte : vérifiez vous-même la dose.",
  empty:(r:string)=>`Ce médicament ne peut pas encore être prescrit : sa voie dans le formulaire est « ${r} » et les règles de prescription approuvées n’autorisent aucune voie pour lui. Demandez au pharmacien de corriger l’entrée du formulaire, ou au responsable clinique d’approuver la liste des voies.`},
} as const;

/** `onWeightUnits`: the units in which the approved dose rules accept a body weight; empty when they accept none. */
export function RoutePicker({id,lang,entry,version,system,code,onChange,invalid,onWeightUnits,prefill,error}:{/** Writes the medicine's own route once when the field is empty (launch test D5). Never a route the approved rules do not allow for this medicine. */prefill?:boolean;/** Said under the field when the form was sent without a route. */error?:string;id:string;lang:Lang;entry:string;version:string;system:string;code:string;onChange:(system:string,code:string)=>void;invalid?:boolean;onWeightUnits?:(units:Coding[])=>void}){
 const t=T[lang],ask=uuid.test(entry)&&/^[1-9][0-9]{0,8}$/.test(version)?entry.toLowerCase()+"-"+version:"";
 const [read,setRead]=useState<{key:string;routes:Routes|null;fail:string}|null>(null);
 const [names,setNames]=useState<Record<string,string>>({});const [again,setAgain]=useState(0);
 useEffect(()=>{
  if(!ask){setRead(null);return;}
  let live=true;setRead(null);
  void medicationCall<Routes>("GET","entryRoutes/"+ask).then(r=>{if(live)setRead(r.ok&&Array.isArray(r.data?.choices)?{key:ask,routes:r.data,fail:""}:{key:ask,routes:null,fail:r.ok?"invalid_response":r.error});});
  return()=>{live=false;};
 },[ask,again]);
 useEffect(()=>{onWeightUnits?.(read?.key===ask&&Array.isArray(read.routes?.weightUnits)?read.routes!.weightUnits!:[]);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[read,ask]);
 // An answer for the medicine chosen before is never offered for this one.
 const now=read?.key===ask?read:null,choices=now?.routes?.choices??[],list=choices[0]?.system??"";
 useEffect(()=>{if(!list)return;let live=true;void publishedNames(list,lang).then(n=>{if(live)setNames(n);});return()=>{live=false;};},[list,lang]);
 const value=choices.some(c=>c.system===system&&c.code===code)?code:"";
 // Once for each medicine: a route the prescriber takes away afterwards is not written back.
 const filled=useRef(""),entryRoute=now?.routes?.entryRoute??"";
 useEffect(()=>{
  if(!ask){filled.current="";return;}
  if(!prefill||!now?.routes||filled.current===ask)return;
  filled.current=ask;
  if(value)return;
  const own=choices.find(c=>c.code.toUpperCase()===entryRoute.toUpperCase())??(choices.length===1?choices[0]:undefined);
  if(own)onChange(own.system,own.code);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ask,now,prefill]);
 return <>
  <Field label={t.label} lang={lang} required error={error} hint={!ask?t.first:!now?t.loading:undefined}>
   <select id={id} value={value} disabled={!choices.length} aria-invalid={invalid&&!value||undefined} onChange={e=>{const c=choices.find(x=>x.code===e.target.value);onChange(c?.system??"",c?.code??"");}}>
    <option value="">{t.pick}</option>
    {choices.map(c=><option key={c.code} value={c.code}>{names[c.code]??routeWords(c.code,lang)}</option>)}
   </select></Field>
  {/* Said only when the service says so; a rule that exists is applied on sending. */}
  {now?.routes?.doseLimit===false&&<div className="field-wide" data-no-dose-limit=""><StateMessage kind="unavailable" message={t.noLimit}/></div>}
  {now?.fail&&<div className="field-wide"><StateMessage kind="error" message={t.failed+" "+refusalText(lang,now.fail,serverMessage)} action={<button type="button" className={actions.secondary} onClick={()=>setAgain(n=>n+1)}><RotateCw aria-hidden="true"/>{t.retry}</button>}/></div>}
  {now?.routes&&!choices.length&&<div className="field-wide"><StateMessage kind="unavailable" message={t.empty(routeWords(now.routes.entryRoute,lang))}/></div>}
 </>;
}
