"use client";
/** Medicine field of the prescribing screens and the consultation: only approved entries of the hospital's medicine list (content service,
 * /api/content/proxy/formulary). */
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {useEffect,useState} from "react";
import {fetchTwice} from "../../lib/read-again.mjs";
import {Field,StateMessage} from "../dashboards/kit";
/** Approved formulary entries from M30, read through the content proxy under the reader's own sign-in. A role or session that may not read the
 * formulary is told so and can still enter the reference by hand; a failed read is never shown as an empty formulary. Nothing is preselected.
 * A new search clears the medicine chosen before: a choice that is no longer in the list on the screen is never kept under another name. `onChange` also
 * gives the medicine's name as the list shows it, so the form can say which medicine it holds. */
type Entry={id:string;entryKey:string;versionNo:number;productCode:string;productDisplayEn?:string;formulation:string;route:string};
const text={
 en:{pick:"Medicine from the approved formulary",none:"Select",loading:"Loading the formulary…",empty:"No approved formulary entry matched. Medicines must be entered in the formulary and approved by a second person before they can be prescribed.",fail:"The formulary list could not be read, so this does not mean it is empty. Enter the formulary reference below.",more:"The list is not complete. Search to narrow it.",search:"Search the formulary",ref:"Formulary entry reference",version:"Formulary version",kept:"Medicine already chosen (not in this list)"},
 fr:{pick:"Médicament du formulaire approuvé",none:"Choisir",loading:"Chargement du formulaire…",empty:"Aucune entrée approuvée du formulaire ne correspond. Les médicaments doivent être saisis dans le formulaire puis approuvés par une seconde personne avant d'être prescrits.",fail:"La liste du formulaire n'a pas pu être lue ; cela ne signifie pas qu'elle est vide. Saisissez la référence ci-dessous.",more:"La liste est incomplète. Faites une recherche pour la réduire.",search:"Rechercher dans le formulaire",ref:"Référence de l'entrée du formulaire",version:"Version du formulaire",kept:"Médicament déjà choisi (absent de cette liste)"}
};
export function FormularyPicker({id,lang,entry,version,onChange,required,placeholder,error}:{id:string;lang:"en"|"fr";entry:string;version:string;onChange:(entry:string,version:string,formulation?:string,name?:string)=>void;required?:boolean;placeholder?:string;/** Said under the list when the form was sent without a medicine. */error?:string}){
 const t=text[lang];
 const [q,setQ]=useState(""),[turn,setTurn]=useState(0);
 const [state,setState]=useState<{rows:Entry[];total:number;kind:"loading"|"ok"|"fail"}>({rows:[],total:0,kind:"loading"});
 useEffect(()=>{
  const controller=new AbortController();
  const timer=setTimeout(()=>{void (async()=>{
   {
    const r=await fetchTwice("/api/content/proxy/formulary?status=APPROVED&size=100"+(q.trim()?"&q="+encodeURIComponent(q.trim()):""),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:controller.signal});
    const v=r.status===200?r.body as {items?:Entry[];total?:number}|null:null;
    if(controller.signal.aborted)return;
    setState(v&&Array.isArray(v.items)?{rows:v.items,total:Number(v.total??v.items.length),kind:"ok"}:{rows:[],total:0,kind:"fail"});
   }
  })();},q?300:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[q,turn]);
 const listed=state.rows.some(r=>r.id===entry);
 const nameOf=(r:Entry)=>r.productDisplayEn??r.productCode,line=(r:Entry)=>nameOf(r)+" · "+sellingUnitLabel(r.formulation,lang)+" · "+routeWords(r.route,lang)+" · v"+r.versionNo;
 // The line of the medicine chosen here, kept while a slower list is still being read: the choice keeps its own name, never a general label.
 const [picked,setPicked]=useState({id:"",line:""});
 return <>
  {state.kind!=="fail"&&<><Field label={t.search} lang={lang} wide><input id={id+"-q"} type="search" value={q} maxLength={100} autoComplete="off" placeholder={placeholder} onChange={e=>{setQ(e.target.value);if(entry&&e.target.value.trim()!==q.trim()){setPicked({id:"",line:""});onChange("","","","");}}}/></Field>
   <Field label={t.pick} lang={lang} required={required} wide error={error} hint={state.kind==="loading"?t.loading:!state.rows.length?t.empty:state.total>state.rows.length?t.more:undefined}>
    <select id={id} value={entry} onChange={e=>{const row=state.rows.find(r=>r.id===e.target.value);setPicked(row?{id:row.id,line:line(row)}:{id:"",line:""});onChange(row?row.id:"",row?String(row.versionNo):"",row?.formulation??"",row?nameOf(row):"");}}>
     <option value="">{t.none}</option>{entry&&!listed&&<option value={entry}>{picked.id===entry?picked.line:t.kept}</option>}
     {state.rows.map(r=><option key={r.id} value={r.id}>{line(r)}</option>)}
    </select></Field></>}
  {state.kind==="fail"&&<><div className="field-wide"><StateMessage kind="unavailable" lang={lang} message={t.fail} onRetry={()=>{setState({rows:[],total:0,kind:"loading"});setTurn(n=>n+1);}}/></div>
   <Field label={t.ref} lang={lang} required={required}><input id={id} value={entry} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value,version)}/></Field>
   <Field label={t.version} lang={lang} required={required}><input id={id+"-v"} inputMode="numeric" value={version} autoComplete="off" onChange={e=>onChange(entry,e.target.value)}/></Field></>}
 </>;
}
