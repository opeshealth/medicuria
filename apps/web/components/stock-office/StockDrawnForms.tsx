"use client";
/**
 * Every form the drawing 7-stock-office.html opens on a page (stock-forms-generated.ts, extracted by extract-forms.mjs), drawn with
 * the shared drawn form engine (DrawnKit FormDialog: .cx-form inside #veil > #box) inside the drawing's own sheet (Dw7).
 * Page forms sit as worded buttons in one bar; record forms ({ref}) sit in the open record's detail panel.
 * A form whose step the page already records with its own connected form is not drawn twice (CONNECTED).
 * No stores/procurement command records these forms yet: the drawn fields stay, disabled, with one "Not connected" line. Never a fake save.
 */
import {useState} from "react";
import {Ban,Check,CircleCheck,ClipboardCheck,FilePlus,Pencil,Plus,Settings,SquarePen,type LucideIcon} from "lucide-react";
import {Dw7} from "../drawn/Dw7";
import {FormDialog,type FieldSpec} from "../drawn-work/DrawnKit";
import {useCurrencyCode} from "../../lib/facility-currency";
import {STOCK_FORMS,type DrawnForm} from "./stock-forms-generated";

type Lang="en"|"fr";
/** Page forms the page already records through its connected register form (StockDrawnPages FORMS): kept there, not repeated. */
const CONNECTED:Record<string,readonly string[]>={"cold-chain":["temp"],donations:["newdon"],"loans-and-consignment":["loannew"],"quality-complaints":["cmpnew"],
 "store-inspections":["insnew"],disposal:["newdsp"],"recall-and-quarantine":["recallpick"],kits:["newkit"],"supplier-categories":["scadd"],budgets:["setbud"],
 contracts:["newct"],"invoice-matching":["newinv"],transfers:["newtr"],items:["newitem"]};
const SOURCE:Record<string,[string,string]>={items:["items","articles"],batches:["batches","lots"],orders:["purchase orders","bons de commande"],staff:["staff","personnel"],
 departments:["departments","services"],stores:["stores","magasins"],bins:["bins","casiers"],categories:["categories","catégories"],suppliers:["suppliers","fournisseurs"],
 "supplier-categories":["supplier categories","catégories de fournisseurs"],kits:["kits","kits"]};
const iconOf=(en:string):LucideIcon=>/^(Approve|Accept|Confirm)/.test(en)?Check:/^(Reject|Refuse|Cancel|Suspend|End)/.test(en)?Ban:/^Edit/.test(en)?Pencil
 :/^(New|Register|Add)/.test(en)?Plus:/^(Prepare|Sign)/.test(en)?ClipboardCheck:/^Change rules/.test(en)?Settings:/^(Count|Enter|Record|Set)/.test(en)?SquarePen:/requisition/.test(en)?FilePlus:CircleCheck;

/** Forms the drawing opens on this page: page forms (record=false) or record forms (record=true). */
export function stockForms(page:string,record:boolean):DrawnForm[]{
 return (STOCK_FORMS[page]??[]).filter(f=>f.record===record&&!(CONNECTED[page]??[]).includes(f.id));
}

function Dialog({form,lang,refText,onClose}:{form:DrawnForm;lang:Lang;refText:string;onClose:()=>void}){
 const currency=useCurrencyCode();
 const fr=lang==="fr";const fill=(s:string)=>s.replace(/\{ref\}/g,refText).replace(/\{currency\}/g,currency||"");
 const fields:FieldSpec[]=form.fields.filter(f=>f.type!=="note").map(f=>({name:f.k,label:fill(fr?f.fr:f.en),
  type:f.type==="area"?"textarea":f.type==="check"?"checkbox":f.type==="select"?"select":f.type==="number"?"number":f.type==="date"?"date":"text",
  options:f.opts?.map(([v,en,])=>[v,fr?(f.opts!.find(o=>o[0]===v)?.[1]??en):en] as [string,string]),
  hint:f.source?(fr?"Liste lue depuis le service : ":"List read from the service: ")+SOURCE[f.source][fr?1:0]:undefined}));
 const sources=[...new Set(form.fields.map(f=>f.source).filter(Boolean))] as string[];
 const why=fr?"aucune commande du service magasin ou achats n’enregistre encore ce formulaire"+(sources.length?" ; listes non lues : "+sources.map(s=>SOURCE[s][1]).join(", "):"")+"."
  :"no stores or procurement command records this form yet"+(sources.length?"; lists not read: "+sources.map(s=>SOURCE[s][0]).join(", "):"")+".";
 const notes=form.fields.filter(f=>f.type==="note").map(f=>fill(fr?f.fr:f.en));
 return <Dw7><FormDialog lang={lang} title={fill(fr?form.fr:form.en)} intro={[...notes,(fr?"Non connecté : ":"Not connected: ")+why].join(" ")}
  fields={fields} ok={form.ok?(fr?form.ok[1]:form.ok[0]):(fr?"Enregistrer":"Save")} close={fr?"Fermer":"Close"} notConnected={why} onClose={onClose}/></Dw7>;
}

/** Drawn page buttons that open no form in the drawing but run a step no service has yet: shown disabled with the reason. */
const PAGE_STEPS:Record<string,[string,string][]>={"ward-par-levels":[["Request what is below par","Demander ce qui est sous le niveau"]],reorder:[["Create requisition for all","Créer une demande d’achat pour tout"]],
 "purchase-requisitions":[["New requisition","Nouvelle demande d’achat"]],"count-reconciliation":[["Record reason","Enregistrer le motif"]],"ward-consumption":[["Record reason","Enregistrer le motif"]]};
/** Worded buttons for the drawn forms of a page (or of one record when refText is given). */
export function StockFormBar({page,lang,refText,record=false}:{page:string;lang:Lang;refText?:string;record?:boolean}){
 const list=stockForms(page,record);const [open,setOpen]=useState<DrawnForm|null>(null);
 const steps=record?[]:PAGE_STEPS[page]??[];
 if(!list.length&&!steps.length)return null;
 const fr=lang==="fr";const ref=refText??"";
 return <Dw7><div className="cx-acts" role="group" aria-label={fr?"Formulaires":"Forms"}>
  {list.map(f=>{const I=iconOf(f.en);const t=(fr?f.fr:f.en).replace(/\{ref\}/g,ref).replace(/\{currency\}/g,"").trim();
   return <button key={f.id+f.en} type="button" className="button-secondary b" onClick={()=>setOpen(f)}><I aria-hidden="true" strokeWidth={2}/><span>{t}</span></button>;})}
  {steps.map(([en,frw])=><button key={en} type="button" className="button-secondary b" disabled title={fr?"Non connecté : aucun service n’exécute encore cette étape.":"Not connected: no service runs this step yet."}><Plus aria-hidden="true" strokeWidth={2}/><span>{fr?frw:en}</span></button>)}
  {open&&<Dialog form={open} lang={lang} refText={ref} onClose={()=>setOpen(null)}/>}
 </div></Dw7>;
}

