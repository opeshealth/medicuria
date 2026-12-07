"use client";
// Laboratory tests this hospital offers (ticked by the facility administrator in the M30 catalogue). Choosing one
// prefills a new TEST setting proposal: code, name, terminology reference and source. Specimen type and required
// analytes stay for the laboratory to enter, and the proposal still needs its separate approval before ordering sees it.
import {useEffect,useState} from "react";
import {Field,StateMessage} from "../dashboards/kit";
import {call} from "../../lib/content/client";

export type OfferedTest={refCode:string;testFr:string;testEn:string|null;disciplineFr:string|null;sectionFr:string|null;specimenFr:string|null;categoryEn?:string|null;categoryFr?:string|null};
export const LAB_REFERENCE_SYSTEM="urn:medicuria:cm-national-lab";
const T={en:{label:"Test offered by this hospital",pick:"Choose a test to fill in the form",none:"No laboratory test is ticked for this hospital yet. The hospital administrator ticks them in the catalogue; you can still enter a test by hand.",unavailable:"The hospital's test list could not be read. Enter the test by hand."},
 fr:{label:"Analyse proposée par cet hôpital",pick:"Choisir une analyse pour préremplir le formulaire",none:"Aucune analyse n’est encore cochée pour cet hôpital. L’administrateur les coche dans le catalogue ; vous pouvez saisir une analyse à la main.",unavailable:"La liste des analyses de l’hôpital n’a pas pu être lue. Saisissez l’analyse à la main."}};

const testName=(x:OfferedTest,lang:"en"|"fr")=>(lang==="en"&&x.testEn?x.testEn:x.testFr)+(x.sectionFr?" — "+x.sectionFr:"");
const group=(x:OfferedTest,lang:"en"|"fr")=>(lang==="fr"?x.categoryFr:x.categoryEn)??x.disciplineFr??"";
export function OfferedLabPicker({lang,value,onPick}:{lang:"en"|"fr";value:string;onPick:(x:OfferedTest,display:string)=>void}){
 const t=T[lang];
 const [items,setItems]=useState<OfferedTest[]|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{const c=new AbortController();
  void call<{items:OfferedTest[]}>("GET","stock-list/lab/offered",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setItems(r.data.items);else setFailed(true);});
  return()=>c.abort();},[]);
 if(failed)return <div className="field-wide"><StateMessage kind="unavailable" message={t.unavailable}/></div>;
 if(!items)return null;
 if(!items.length)return <div className="field-wide"><StateMessage kind="empty" message={t.none}/></div>;
 return <Field label={t.label} lang={lang} wide>
  <select id="lab-offered" value={items.some(x=>x.refCode===value)?value:""} onChange={ev=>{const x=items.find(y=>y.refCode===ev.target.value);if(x)onPick(x,testName(x,lang).slice(0,200));}}>
   <option value="">{t.pick}</option>
   {[...new Set(items.map(x=>group(x,lang)))].map(d=><optgroup key={d} label={d||"—"}>{items.filter(x=>group(x,lang)===d).map(x=><option key={x.refCode} value={x.refCode}>{testName(x,lang)}</option>)}</optgroup>)}
  </select></Field>;
}
