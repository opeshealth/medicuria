"use client";
/**
 * Taking an item, a store or a bin out of use and bringing it back (drawing 7-stock-office.html: "Deactivate" and "Reactivate").
 * Before the decision the dialog shows what remains on the shelf and which requests, purchases and transfers are still open, as the
 * service reports them; when that cannot be read the dialog says so and nothing can be sent. The service decides: permission, reason,
 * the hospital's rule on remaining stock, audit. Nothing is deleted.
 */
import {useEffect,useState} from "react";
import {Archive,ArchiveRestore} from "lucide-react";
import {Dw7} from "../drawn/Dw7";
import {FormDialog} from "../drawn-work/DrawnKit";
import {Table,drawnCss as css,pillClass} from "../drawn-work/DrawnWork";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {uuidV4} from "../../lib/uuid";
import {hasOpenWork,lifecyclePath,openWorkLines,type LifecycleKind,type Position} from "./stock-lifecycle";

type Lang="en"|"fr";
const problemOf=(e:unknown,lang:Lang)=>officeRefusal(lang,e instanceof OperationsError?e.message:"operations_unavailable");

/** One worded button: "Deactivate" while in use, "Reactivate" once out of use. */
export function LifecycleButton({kind,refId,name,retired,lang,onDone}:{kind:LifecycleKind;refId:string;name:string;retired:boolean;lang:Lang;onDone?:()=>void}){
 const [open,setOpen]=useState(false);const fr=lang==="fr";
 const I=retired?ArchiveRestore:Archive;
 return <><button type="button" className="button-secondary b" onClick={()=>setOpen(true)}><I aria-hidden="true" strokeWidth={2}/><span>{retired?(fr?"Réactiver":"Reactivate"):(fr?"Désactiver":"Deactivate")}{kind==="items"?"":" "+name}</span></button>
  {open&&<LifecycleDialog kind={kind} refId={refId} name={name} retired={retired} lang={lang} onClose={()=>setOpen(false)} onDone={onDone}/>}</>;
}

/** Retires an item, supplier or store with a reason, or brings it back. Open work on it is shown and must be confirmed. */
function LifecycleDialog({kind,refId,name,retired,lang,onClose,onDone}:{kind:LifecycleKind;refId:string;name:string;retired:boolean;lang:Lang;onClose:()=>void;onDone?:()=>void}){
 const fr=lang==="fr";const [commandId]=useState(uuidV4);
 const [at,setAt]=useState<Position|null>(null);const [problem,setProblem]=useState("");
 useEffect(()=>{let live=true;
  void call<Position>(lifecyclePath(kind,refId)).then(p=>{if(live)setAt(p);}).catch(e=>{if(live)setProblem(problemOf(e,lang));});
  return ()=>{live=false;};},[kind,refId,lang]);
 const title=retired?(fr?"Réactiver ":"Reactivate ")+name:(fr?"Désactiver ":"Deactivate ")+name;
 if(!at)return <Dw7><FormDialog lang={lang} title={title} intro={problem||(fr?"Lecture du stock et des demandes en cours…":"Reading the stock and the open requests…")} fields={[]}
  ok={fr?"Confirmer":"Confirm"} close={fr?"Fermer":"Close"} notConnected={problem||(fr?"lecture en cours":"loading")} onClose={onClose}/></Dw7>;
 const open=!retired&&hasOpenWork(at);
 const intro=retired?(fr?"De nouvelles commandes, demandes et réceptions seront à nouveau possibles.":"New orders, requests and receipts will be possible again.")
  :[...openWorkLines(at,lang),fr?"Plus aucune commande, demande ou réception ne sera possible. L’historique, les lots et les prix restent lisibles."
   :"No new order, request or receipt will be possible. History, batches and prices stay readable."].join(" ");
 const submit=async(v:Record<string,string>):Promise<string|null>=>{
  if(v.why.trim().length<5)return fr?"Indiquez le motif (au moins 5 caractères).":"Give the reason (at least 5 characters).";
  if(open&&!v.ok)return fr?"Cochez la case pour confirmer.":"Tick the box to confirm.";
  try{await call(lifecyclePath(kind,refId)+(retired?"/bring-back":"/retire"),{method:"POST",body:retired?{reason:v.why.trim(),commandId}:{reason:v.why.trim(),confirmOpenWork:open,commandId}});
   onDone?.();onClose();return null;}catch(e){return problemOf(e,lang);}
 };
 return <Dw7><FormDialog lang={lang} title={title} intro={intro} ok={retired?(fr?"Réactiver":"Reactivate"):(fr?"Désactiver":"Deactivate")} close={fr?"Fermer":"Close"} onSubmit={submit} onClose={onClose}
  fields={[{name:"why",label:fr?"Motif":"Reason",type:"textarea",required:true},
   ...(open?[{name:"ok",label:fr?"J’ai vu ce qui reste et ce qui est en cours":"I have seen what remains and what is still open",type:"checkbox" as const}]:[])]}/></Dw7>;
}

/** On the record of an item: whether it is in use, what is left and what is open, with the button. */
export function LifecycleCard({kind,refId,name,lang}:{kind:LifecycleKind;refId:string;name?:string;lang:Lang}){
 const fr=lang==="fr";const [at,setAt]=useState<Position|null>(null);const [problem,setProblem]=useState("");const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setProblem("");
  void call<Position>(lifecyclePath(kind,refId)).then(p=>{if(live)setAt(p);}).catch(e=>{if(live)setProblem(problemOf(e,lang));});
  return ()=>{live=false;};},[kind,refId,lang,tick]);
 const head=fr?"En service":"In use";
 if(problem)return <section className={css.card} aria-label={head}><h2 className={css.cardTitle}>{head}</h2><p className={css.line} role="alert">{problem}</p></section>;
 if(!at)return null;
 const label=name||at.remaining[0]?.title||(fr?"cet article":"this item");
 return <Dw7><section className={css.card} aria-label={head}>
  <div className={css.cardHead}><h2>{head}</h2><span className={pillClass(at.retired?"info":"done")}>{at.retired?(fr?"Inactif":"Inactive"):(fr?"Actif":"Active")}</span></div>
  {at.retired&&at.retirement&&<p className={css.line}>{(fr?"Motif : ":"Reason: ")+at.retirement.reason}</p>}
  {openWorkLines(at,lang).map(l=><p key={l} className={css.line}>{l}</p>)}
  <div className="cx-acts"><LifecycleButton kind={kind} refId={refId} name={label} retired={at.retired} lang={lang} onDone={()=>setTick(t=>t+1)}/></div>
 </section></Dw7>;
}

/** The card on the item's own page. */
export function ItemLifecycle({itemId}:{itemId:string}){const [raw]=useShellLanguage();return <LifecycleCard kind="items" refId={itemId} lang={raw==="fr"?"fr":"en"}/>;}

type StoreRow={storeId:string;name:string;bins:string;retired:boolean;retiredReason?:string|null};
/** Every recorded store with its bins, also those that hold nothing yet. */
export function StoresPanel({lang,reload,onDone}:{lang:Lang;reload:number;onDone:()=>void}){
 const fr=lang==="fr";const [rows,setRows]=useState<StoreRow[]|null>(null);const [problem,setProblem]=useState("");
 useEffect(()=>{let live=true;
  void call<StoreRow[]>("M22/stores/office/stores").then(r=>{if(live){setRows(Array.isArray(r)?r:[]);setProblem("");}}).catch(e=>{if(live)setProblem(problemOf(e,lang));});
  return ()=>{live=false;};},[lang,reload]);
 const head=fr?"Magasins":"Stores";
 /** A store saved without a name still says what it is, never "null". */
 const nameOf=(r:StoreRow)=>r.name||(fr?"Magasin sans nom":"Store without a name");
 return <Dw7><section className={css.card} aria-label={head}><h2 className={css.cardTitle}>{head}</h2>
  {problem?<p className={css.line} role="alert">{problem}</p>:rows===null?null:rows.length===0?<p className={css.line}>{fr?"Aucun magasin enregistré":"No store recorded"}</p>
   :<Table caption={head} cols={fr?["Magasin","Casiers","État",""]:["Store","Bins","Status",""]} rows={rows.map(r=>({key:r.storeId,cells:[
     <b key="n">{nameOf(r)}</b>,r.bins||"—",
     <span key="s"><span className={pillClass(r.retired?"info":"done")}>{r.retired?(fr?"Inactif":"Inactive"):(fr?"Actif":"Active")}</span>{r.retired&&r.retiredReason?<small className={css.sub}>{r.retiredReason}</small>:null}</span>,
     <LifecycleButton key="a" kind="stores" refId={r.storeId} name={nameOf(r)} retired={r.retired} lang={lang} onDone={onDone}/>]}))}/>}
 </section></Dw7>;
}
