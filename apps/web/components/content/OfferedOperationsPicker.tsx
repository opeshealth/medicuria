"use client";
// Lists this hospital uses (ticked by the facility administrator in the M30 catalogue, "Services, fees and staff
// titles"): appointment services, fee labels or staff titles. Choosing one fills the form's name and a suggested
// code; everything stays editable and the receiving form keeps its own validation and approval.
import {useEffect,useState} from "react";
import {call} from "../../lib/content/client";
import {useMayRead} from "../../lib/app-shell/viewer-access";

export type OperationsKind="SERVICE"|"FEE_LABEL"|"STAFF_TITLE";
export type OfferedItem={refCode:string;refKind:OperationsKind;labelEn:string;labelFr:string|null;category:string|null};
const T={en:{SERVICE:"Service used by this hospital",FEE_LABEL:"Fee label used by this hospital",STAFF_TITLE:"Staff title used by this hospital",pick:"Choose to prefill",
  none:"Nothing is ticked for this hospital yet (hospital administrator: catalogue, “Services, fees and staff titles”). You can still type it below.",unavailable:"The hospital's list could not be read. Type it below."},
 fr:{SERVICE:"Service utilisé par cet hôpital",FEE_LABEL:"Libellé d’acte utilisé par cet hôpital",STAFF_TITLE:"Fonction utilisée par cet hôpital",pick:"Choisir pour préremplir",
  none:"Rien n’est encore coché pour cet hôpital (administrateur : catalogue, « Services, actes et fonctions »). Vous pouvez saisir ci-dessous.",unavailable:"La liste de l’hôpital n’a pas pu être lue. Saisissez ci-dessous."}};

export const offeredName=(x:OfferedItem,lang:"en"|"fr")=>lang==="fr"&&x.labelFr?x.labelFr:x.labelEn;
/** Suggested code: the English name in capitals, letters and digits joined by underscores. */
export const suggestCode=(x:OfferedItem,max=32)=>x.labelEn.normalize("NFD").replace(/\p{M}+/gu,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,max).replace(/_+$/,"");

export function OfferedOperationsPicker({kind,lang,id,onPick}:{kind:OperationsKind;lang:"en"|"fr";id:string;onPick:(x:OfferedItem,name:string,code:string)=>void}){
 const t=T[lang],may=useMayRead("operationsList");
 const [items,setItems]=useState<OfferedItem[]|null>(null);const [failed,setFailed]=useState(false);const [value,setValue]=useState("");
 // Not asked for a job that may not read the list: the form below works without it.
 useEffect(()=>{if(!may)return;const c=new AbortController();
  void call<{items:OfferedItem[]}>("GET","stock-list/operations/offered",{signal:c.signal,query:{kind}}).then(r=>{if(c.signal.aborted)return;if(r.ok)setItems(r.data.items);else setFailed(true);});
  return()=>c.abort();},[kind,may]);
 if(!may)return null;
 if(failed)return <p role="status" style={{gridColumn:"1 / -1"}}>{t.unavailable}</p>;
 if(!items)return null;
 if(!items.length)return <p role="status" style={{gridColumn:"1 / -1"}}>{t.none}</p>;
 const groups=[...new Set(items.map(x=>x.category??""))];
 return <label htmlFor={id} style={{gridColumn:"1 / -1",display:"grid",gap:4}}><span>{t[kind]}</span>
  <select id={id} value={value} onChange={ev=>{setValue(ev.target.value);const x=items.find(y=>y.refCode===ev.target.value);if(x)onPick(x,offeredName(x,lang),suggestCode(x));}}>
   <option value="">{t.pick}</option>
   {groups.map(g=><optgroup key={g} label={g||"—"}>{items.filter(x=>(x.category??"")===g).map(x=><option key={x.refCode} value={x.refCode}>{offeredName(x,lang)}</option>)}</optgroup>)}
  </select></label>;
}
