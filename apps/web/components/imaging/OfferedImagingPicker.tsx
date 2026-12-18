"use client";
// Imaging examinations this hospital offers (set by the facility administrator in the M30 catalogue). Choosing one
// fills the examination code, name and suggested modality; the clinician can still type them by hand.
import {useEffect,useState} from "react";
import {call} from "../../lib/content/client";
import {Field,StateMessage} from "../dashboards/kit";

export type OfferedExam={refCode:string;examEn:string;examFr:string|null;modality:string;modalityCode:string};
const T={en:{label:"Examination",pick:"Choose an examination",none:"No imaging examinations are set up for this hospital yet. Ask the hospital administrator, or enter the examination below.",unavailable:"The hospital's examination list could not be read. Enter the examination below."},
 fr:{label:"Examen",pick:"Choisir un examen",none:"Aucun examen d’imagerie n’est encore configuré pour cet hôpital. Demandez à l’administrateur ou saisissez l’examen ci-dessous.",unavailable:"La liste des examens de l’hôpital n’a pas pu être lue. Saisissez l’examen ci-dessous."}};

export function OfferedImagingPicker({lang,value,onPick,placeholder}:{lang:"en"|"fr";value:string;placeholder?:string;onPick:(e:OfferedExam,display:string)=>void}){
 const t=T[lang];
 const [items,setItems]=useState<OfferedExam[]|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{const c=new AbortController();
  void call<{items:OfferedExam[]}>("GET","stock-list/imaging/offered",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setItems(r.data.items);else setFailed(true);});
  return()=>c.abort();},[]);
 const name=(e:OfferedExam)=>lang==="fr"&&e.examFr?e.examFr:e.examEn;
 if(failed)return <StateMessage kind="unavailable" message={t.unavailable}/>;
 if(!items)return null;
 if(!items.length)return <StateMessage kind="empty" message={t.none}/>;
 return <Field label={t.label} lang={lang} wide>
  <select id="im-offered" value={items.some(e=>e.refCode===value)?value:""} onChange={ev=>{const e=items.find(x=>x.refCode===ev.target.value);if(e)onPick(e,name(e));}}>
   <option value="">{placeholder??t.pick}</option>
   {[...new Set(items.map(e=>e.modality))].map(m=><optgroup key={m} label={m}>{items.filter(e=>e.modality===m).map(e=><option key={e.refCode} value={e.refCode}>{name(e)}</option>)}</optgroup>)}
  </select></Field>;
}
