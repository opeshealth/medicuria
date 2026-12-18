"use client";
/**
 * Four screens of 16-blood-bank-mortuary.html that had no page of their own, in the drawing's markup and class names inside the scoped sheet
 * (components/drawn/Dw16). Discard register and Transfusion reactions read what the blood bank service already gives (units, open-reactions);
 * Donors and collection and Blood requests keep their drawn head, buttons and columns but no service records those steps yet, so they say so.
 * No figure is made up; the actions stay on the existing workbench screens. M15 is a gated module: this page never switches it on.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {CircleCheck,Eye,HeartHandshake,Plus,Printer,Search,Trash2,TriangleAlert,Droplet} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {Dw16} from "../drawn/Dw16";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime} from "../../lib/facility-profile";
import {api,type OpenReaction,type Unit} from "../../lib/blood-bank/client";
import {usePreview} from "../drawn-support/DualPreview";
import {W} from "../drawn-support/support-text";
import css from "../drawn-support/support.module.css";

export type BloodPage="discard-register"|"transfusion-reactions"|"donors-and-collection"|"blood-requests";
const T={
 en:{
  "discard-register":{title:"Discard register",sub:"Every unit taken out of stock, with who and when.",icon:Trash2,cols:["Unit number","Product","Group","Received","State"],act:"Record a discard",more:"Record a discard on the unit's own screen"},
  "transfusion-reactions":{title:"Transfusion reactions",sub:"Reactions waiting for a review by a second person.",icon:TriangleAlert,cols:["Patient record","Unit number","Reaction","Reported","State"],act:"Report a reaction",more:"Review a reaction"},
  "donors-and-collection":{title:"Donors and collection",sub:"Donor eligibility and collection records.",icon:HeartHandshake,cols:["Donor","Sex","Age","State"],act:"New donor"},
  "blood-requests":{title:"Blood requests",sub:"Requests from the wards, to accept or refuse.",icon:Droplet,cols:["Patient record","Ward","Product","State"],act:"Request blood"},
  discarded:"Discarded",open:"Open",grave:"Life-threatening",severe:"Severe",unread:"This list could not be read, so it is not shown as empty.",off:"The blood bank is not switched on for this hospital.",
  denied:"Your job does not include this list.",login:"Sign in again to continue.",none:"Nothing here.",reasonNote:"The reason of each discard is on the unit's history."},
 fr:{
  "discard-register":{title:"Registre des éliminations",sub:"Chaque unité sortie du stock, par qui et quand.",icon:Trash2,cols:["Numéro de l’unité","Produit","Groupe","Reçue le","État"],act:"Enregistrer une élimination",more:"Enregistrer une élimination sur l’écran de l’unité"},
  "transfusion-reactions":{title:"Réactions transfusionnelles",sub:"Réactions en attente de revue par une deuxième personne.",icon:TriangleAlert,cols:["Dossier patient","Numéro de l’unité","Réaction","Déclarée","État"],act:"Signaler une réaction",more:"Revoir une réaction"},
  "donors-and-collection":{title:"Donneurs et prélèvements",sub:"Aptitude des donneurs et fiches de prélèvement.",icon:HeartHandshake,cols:["Donneur","Sexe","Âge","État"],act:"Nouveau donneur"},
  "blood-requests":{title:"Demandes de sang",sub:"Demandes des services, à accepter ou refuser.",icon:Droplet,cols:["Dossier patient","Service","Produit","État"],act:"Demander du sang"},
  discarded:"Éliminée",open:"Ouvrir",grave:"Pronostic vital engagé",severe:"Grave",unread:"Cette liste n’a pas pu être lue ; elle n’est donc pas présentée comme vide.",off:"La banque de sang n’est pas activée pour cet hôpital.",
  denied:"Votre fonction ne donne pas accès à cette liste.",login:"Reconnectez-vous pour continuer.",none:"Rien ici.",reasonNote:"Le motif de chaque élimination figure dans l’historique de l’unité."},
} as const;
type Phase="loading"|"ready"|"login"|"denied"|"off"|"unavailable";
const phaseOf=(status:number,error:string):Phase=>status===401?"login":status===403||status===404?"denied":status===503&&/not_authorized|not_enabled/.test(error)?"off":"unavailable";

function useList<R>(page:BloodPage){
 const [state,setState]=useState<{phase:Phase;rows:R[]}>({phase:"loading",rows:[]});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  if(page!=="discard-register"&&page!=="transfusion-reactions")return;
  let live=true;setState({phase:"loading",rows:[]});
  const ask=page==="discard-register"?api<Unit[]>("GET","units",{query:{limit:200,state:"DISCARDED"}}):api<OpenReaction[]>("GET","open-reactions");
  void ask.then(r=>{if(!live)return;
   if(r.ok&&Array.isArray(r.data))setState({phase:"ready",rows:(page==="discard-register"?(r.data as Unit[]).filter(u=>u.state==="DISCARDED"):r.data) as R[]});
   else setState({phase:phaseOf(r.ok?0:r.status,r.ok?"":r.error),rows:[]});});
  return()=>{live=false;};
 },[page,turn]);
 return {...state,reload:useCallback(()=>setTurn(n=>n+1),[])};
}

export function BloodDrawnPage({page}:{page:BloodPage}){
 const [lang]=useShellLanguage();const l=lang==="fr"?"fr":"en",t=T[l],w=W[l],p=t[page],Icon:LucideIcon=p.icon;
 const list=useList<Unit&OpenReaction>(page);
 const [q,setQ]=useState("");
 const preview=usePreview(l);
 const reactions=page==="transfusion-reactions";
 const names=usePatientNames(reactions?list.rows.map(r=>r.patientRef):[]);
 const sev=(r:OpenReaction)=>r.severity==="LIFE_THREATENING"||r.severity==="DEATH"?t.grave:r.severity==="SEVERE"?t.severe:"";
 const cells=useCallback((r:Unit&OpenReaction):string[]=>reactions
  ?[names(r.patientRef),r.unitRef,[r.category?.replaceAll("_"," ").toLowerCase(),sev(r)].filter(Boolean).join(" · "),r.reportedAt?showTime(r.reportedAt):"",l==="fr"?"Ouverte":"Open"]
  :[r.unitRef,r.productCode,r.groupCode,r.receivedAt?showTime(r.receivedAt):"",t.discarded],[reactions,names,l,t.discarded,w.open]);
 const rows=useMemo(()=>list.rows.map(r=>({r,c:cells(r)})).filter(x=>!q.trim()||x.c.join(" ").toLowerCase().includes(q.trim().toLowerCase())),[list.rows,cells,q]);
 const acts=page==="discard-register"||reactions;
 const target=reactions?screenPath("M15-S06"):screenPath("M15-S01");
 const why=w.noService;
 return <Dw16 className="cx"><div data-blood-page={page}>
  <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Icon aria-hidden="true"/></span><div><h1>{p.title}</h1><p>{p.sub}</p></div></div>
   <div className="cx-acts">
    {acts?<Link className="button-primary b" href={target}><Plus aria-hidden="true"/><span>{p.act}</span></Link>
     :<button type="button" className="button-primary b" disabled title={why}><Plus aria-hidden="true"/><span>{p.act}</span></button>}</div></div>
  <div className="cx-card cx-list">
   {acts?<>
    <div className="cx-bar"><label className="cx-search"><Search aria-hidden="true"/><input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={w.searchList} aria-label={w.searchList}/></label>
     <span className="cx-count">{list.phase==="ready"?w.records(rows.length):""}</span>
     <button type="button" className="button-secondary b" disabled={list.phase!=="ready"||!rows.length}
      onClick={()=>preview.open({title:p.title,table:{columns:[...p.cols],rows:rows.map(x=>x.c)}})}><Printer aria-hidden="true"/><span>{w.printList}</span></button></div>
    {list.phase==="loading"&&<p className={css.state} role="status">{w.loading}</p>}
    {list.phase!=="loading"&&list.phase!=="ready"&&<p className={css.state+" "+css.bad} role="alert">{list.phase==="login"?t.login:list.phase==="denied"?t.denied:list.phase==="off"?t.off:t.unread} {list.phase==="unavailable"&&<button type="button" className="button-secondary b" onClick={list.reload}>{w.retry}</button>}</p>}
    {list.phase==="ready"&&(rows.length?<div className="cx-tb"><table className="list-rows"><thead><tr>{p.cols.map(c=><th key={c} scope="col">{c}</th>)}<th scope="col"><span className="visually-hidden">{w.open}</span></th></tr></thead>
     <tbody>{rows.map(({r,c})=><tr key={r.unitId} className={reactions?css.rurg:undefined}>
      {c.map((v,i)=><td key={i} data-l={p.cols[i]}><div>{i===0?<b>{v}</b>:i===c.length-1?<span className={"pill "+(reactions?"urg":"rou")}>{v}</span>:v}</div></td>)}
      <td data-l={w.open}><div><Link className="button-secondary b" href={target}><Eye aria-hidden="true"/><span>{"more" in p?p.more:w.open}</span></Link></div></td></tr>)}</tbody></table></div>
      :<div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{t.none}</b></div>)}
    {page==="discard-register"&&list.phase==="ready"&&<p className={css.state}>{t.reasonNote}</p>}
   </>:<>
    <div className="cx-tb"><table className="list-rows"><thead><tr>{p.cols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody/></table></div>
    <div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{why}</b></div></>}
  </div>
  {preview.node}
 </div></Dw16>;
}
