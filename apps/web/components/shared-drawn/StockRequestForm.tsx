"use client";
/**
 * "New stock request", as drawn (the department stock request layer of 2-doctor.html and 5-pharmacy.html, form()): Choose items (search,
 * category chips, the item list) beside Request (n) (the chosen lines, Needed by, Priority, Reason, Submit to stock office, Save draft).
 * The stock office item list is not connected yet: the list says so and nothing is invented. Submit and Save draft check the form as the
 * drawing does, then say plainly that nothing was saved.
 */
import {useState} from "react";
import {ArrowLeft,Save,Send} from "lucide-react";
import css from "./stock-request-form.module.css";

type Lang="en"|"fr";
const T={
 en:{title:"New stock request",back:"Back to requests",choose:"Choose items",find:"Search items",all:"All",noItems:"The stock office item list is not connected yet.",
  request:"Request",add:"Add items from the list.",needed:"Needed by",priority:"Priority",prio:["Routine","Urgent","Emergency"],reason:"Reason",submit:"Submit to stock office",
  draft:"Save draft",needReason:"Write the reason.",notSaved:"Not connected to the hospital system yet: nothing was saved."},
 fr:{title:"Nouvelle demande de stock",back:"Retour aux demandes",choose:"Choisir les articles",find:"Rechercher des articles",all:"Tous",noItems:"La liste des articles du magasin n’est pas encore reliée.",
  request:"Demande",add:"Ajoutez des articles depuis la liste.",needed:"Nécessaire pour le",priority:"Priorité",prio:["Normale","Urgente","Urgence vitale"],reason:"Motif",submit:"Envoyer au magasin",
  draft:"Enregistrer le brouillon",needReason:"Écrivez le motif.",notSaved:"Pas encore relié au système de l’hôpital : rien n’a été enregistré."},
} as const;
const tomorrow=()=>{const d=new Date();d.setDate(d.getDate()+1);return d.toISOString().slice(0,10);};

export function StockRequestForm({lang,dept,onBack}:{lang:Lang;dept:string;onBack:()=>void}){
 const t=T[lang];
 const [find,setFind]=useState(""),[needed,setNeeded]=useState(tomorrow()),[prio,setPrio]=useState(0),[reason,setReason]=useState(""),[err,setErr]=useState(""),[said,setSaid]=useState(false);
 const lines:readonly {name:string}[]=[];
 const send=(draft:boolean)=>{setSaid(false);
  if(!draft&&!reason.trim())return setErr(t.needReason);
  setErr("");setSaid(true);};
 return <div className={css.root} data-drawn="stock-request-form"><div className={css.page}>
  <div className={css.head}><div><h1>{t.title}</h1><p>{dept}</p></div>
   <button type="button" className={css.b} onClick={onBack}><ArrowLeft className={css.i} aria-hidden="true"/><span>{t.back}</span></button></div>
  {err&&<div className={css.alert} role="alert">{err}</div>}
  <div className={css.two}>
   <section className={css.card} aria-labelledby="srf-choose"><h2 id="srf-choose">{t.choose}</h2>
    <input className={css.in} type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder={t.find} aria-label={t.find}/>
    <div className={css.tabs}><button type="button" className={`${css.tab} ${css.on}`} aria-pressed="true">{t.all} <b>—</b></button></div>
    <div className={css.items}><div className={css.empty} role="status">{t.noItems}</div></div>
   </section>
   <section className={css.card} aria-labelledby="srf-req"><h2 id="srf-req">{t.request} ({lines.length})</h2>
    <div className={css.empty}>{t.add}</div>
    <label>{t.needed}<input className={css.in} type="date" min={new Date().toISOString().slice(0,10)} value={needed} onChange={e=>setNeeded(e.target.value)}/></label>
    <label>{t.priority}<select className={css.in} value={prio} onChange={e=>setPrio(+e.target.value)}>{t.prio.map((p,i)=><option key={p} value={i}>{p}</option>)}</select></label>
    <label>{t.reason}<textarea className={css.in} rows={3} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <div className={css.bar}>
     <button type="button" className={`${css.b} ${css.p}`} onClick={()=>send(false)}><Send className={css.i} aria-hidden="true"/><span>{t.submit}</span></button>
     <button type="button" className={css.b} onClick={()=>send(true)}><Save className={css.i} aria-hidden="true"/><span>{t.draft}</span></button>
    </div>
    <div role="status" className={css.note} hidden={!said}>{said?t.notSaved:""}</div>
   </section>
  </div>
 </div></div>;
}
