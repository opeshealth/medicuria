"use client";
/**
 * The drawn page steps of the stock office that open no form in the drawing (StockDrawnForms PAGE_STEPS), now run by the services:
 *  - ward-par-levels "Request what is below par": POST M22/stores/office/par-levels/request-below-par (ward staff for their unit,
 *    the stock office for any unit; the service decides);
 *  - reorder "Create requisition for all": preview (GET reorder/requisitions/preview) then POST reorder/requisitions: one draft
 *    requisition per preferred supplier, cost centre and currency; items without one are listed, never guessed;
 *  - purchase-requisitions "New requisition": a draft M21 requisition (POST M21/items, recordType REQUISITION);
 *  - count-reconciliation and ward-consumption "Record reason": POST M22/stores/office/variance-reasons, reasons from the hospital lists.
 * Same worded buttons as drawn (button-secondary b, icon + words) and the shared drawn dialogs (FormDialog, ConfirmSheet).
 */
import {useEffect,useState} from "react";
import {Plus} from "lucide-react";
import {ConfirmSheet,FormDialog,type FieldSpec} from "../drawn-work/DrawnKit";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {uuidV4} from "../../lib/uuid";
import {useCurrencyCode} from "../../lib/facility-currency";
import {facilityToday} from "../../lib/facility-profile";
import {getRequestUnits} from "../../lib/stock-requests/api";
import {useCapabilities} from "../ui/ActionButton";
import {OPTION_SOURCES,toOptions} from "./stock-form-options";
import {listRows} from "./stock-lists";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
const OFFICE="M22/stores/office/";
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const code=(e:unknown)=>e instanceof OperationsError?e.message:"operations_unavailable";
const MSG:Record<string,[string,string]>={
 nothing_below_par:["Nothing in this unit is below par.","Rien n’est sous le niveau dans ce service."],
 nothing_to_reorder:["No item can be ordered: see the items skipped.","Aucun article ne peut être commandé : voir les articles écartés."],
 not_unit_member:["You can request only for a unit you belong to.","Vous ne pouvez demander que pour un service dont vous êtes membre."],
 not_found:["Not found.","Introuvable."],
 capability_denied:["You do not have permission for this step.","Vous n’avez pas la permission pour cette étape."],
 permission_denied:["You do not have permission for this step.","Vous n’avez pas la permission pour cette étape."],
 invalid_variance_reason:["Choose a reason from the list.","Choisissez un motif dans la liste."],
 invalid_period:["Give the month (YYYY-MM).","Indiquez le mois (AAAA-MM)."],
 invalid_stock_request:["Check the unit, date, priority and reason.","Vérifiez le service, la date, la priorité et le motif."]};
const say=(c:string,fr:boolean)=>{const m=MSG[c];return m?(fr?m[1]:m[0]):(fr?"Refusé : ":"Refused: ")+c;};
const SKIP:Record<string,[string,string]>={no_preferred_supplier:["no preferred supplier","pas de fournisseur préféré"],no_cost_centre:["no cost centre","pas de centre de coût"],
 no_price:["no price","pas de prix"],nothing_to_order:["nothing to order","rien à commander"],
 already_being_bought:["already being bought","déjà en cours d’achat"]};

/** Codes of a pick-list setting of M22 (GET M22/facility-settings), for the reason lists. */
function useReasonCodes(key:string,fr:boolean):[string,string][]{
 const [opts,set]=useState<[string,string][]>([]);
 useEffect(()=>{let live=true;
  void call<{settings?:{key?:string;value?:unknown}[]}>("M22/facility-settings").then(v=>{
   const e=(v.settings??[]).find(x=>x.key===key);const list=Array.isArray(e?.value)?e!.value as Row[]:[];
   if(live)set(list.map(x=>[s(x.code),s(fr?x.fr:x.en)||s(x.code)] as [string,string]).filter(x=>x[0]));
  },()=>{if(live)set([]);});
  return ()=>{live=false;};},[key,fr]);
 return opts;
}

/** Requests everything a ward holds below its agreed level. */
function BelowPar({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const fr=lang==="fr";
 // The person's own departments; the stock office, which has none, chooses from all of them. One department is chosen already.
 const [units,setUnits]=useState<[string,string][]|null>(null);
 // Who may not ask the stores for goods has no department there: the question is not sent, only to be refused.
 const asks=useCapabilities("operations",["m22:request"]),mayAsk=asks.can("m22:request"),asking=asks.phase==="loading";
 useEffect(()=>{if(asking)return;let live=true;
  void (mayAsk===false?Promise.resolve([]):getRequestUnits().catch(()=>[])).then(async own=>own.length?own.map(u=>[u.unitCode,u[lang]||u.unitCode] as [string,string]):toOptions("departments",await listRows(OPTION_SOURCES.departments.path).catch(()=>[]),false,lang==="fr"))
   .then(v=>{if(live)setUnits(v);},()=>{if(live)setUnits([]);});
  return ()=>{live=false;};},[lang,asking,mayAsk]);
 // Departments that cannot be read leave the field free to type.
 const fields:FieldSpec[]=[units?.length?{name:"unitCode",label:fr?"Service":"Unit",type:"select",required:true,options:units,value:units.length===1?units[0][0]:undefined}:{name:"unitCode",label:fr?"Service":"Unit",required:true},
  {name:"neededBy",label:fr?"Requis pour le":"Needed by",type:"date",required:true,value:facilityToday()},
  {name:"priority",label:fr?"Priorité":"Priority",type:"select",required:true,value:"ROUTINE",options:[["ROUTINE",fr?"Normal":"Routine"],["URGENT",fr?"Urgent":"Urgent"],["EMERGENCY",fr?"Urgence":"Emergency"]]},
  {name:"reason",label:fr?"Motif":"Reason",type:"textarea",required:true,value:fr?"Remise à niveau du service":"Unit top-up to par"}];
 return <FormDialog key={units?"ready":"reading"} lang={lang} title={fr?"Demander ce qui est sous le niveau":"Request what is below par"} fields={fields} ok={fr?"Demander":"Request"} close={fr?"Fermer":"Close"} onClose={onClose}
  onSubmit={async v=>{try{await commandOnce(OFFICE+"par-levels/request-below-par",{unitCode:v.unitCode?.trim().toUpperCase(),neededBy:v.neededBy,priority:v.priority,reason:v.reason,submit:true,commandId:uuidV4()});onClose();return null;}
   catch(e){return say(code(e),fr);}}}/>;
}

/** Makes purchase requests for all items at their reorder level, after showing which ones. */
function ReorderAll({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const fr=lang==="fr";
 const [plan,setPlan]=useState<Row|null|"failed">(null);const [busy,setBusy]=useState(false);const [done,setDone]=useState<string|null>(null);
 // No clear answer: the button stays, and pressing it again sends the same command.
 const [lost,setLost]=useState<string|null>(null);
 useEffect(()=>{let live=true;void call<Row>(OFFICE+"reorder/requisitions/preview").then(v=>{if(live)setPlan(v);},()=>{if(live)setPlan("failed");});return ()=>{live=false;};},[]);
 const groups=plan&&plan!=="failed"&&Array.isArray(plan.groups)?plan.groups as Row[]:[];
 const skipped=plan&&plan!=="failed"&&Array.isArray(plan.skipped)?plan.skipped as Row[]:[];
 const body=done??lost??(plan===null?(fr?"Chargement…":"Loading…"):plan==="failed"?(fr?"Le réapprovisionnement n’a pas pu être lu.":"The reorder list could not be read.")
  :(fr?`${groups.length} demande(s) d’achat seront créées (une par fournisseur, centre de coût et devise).`:`${groups.length} requisition(s) will be created (one per supplier, cost centre and currency).`)
   +(skipped.length?(fr?" Écartés : ":" Skipped: ")+skipped.map(x=>(s(x.sku)||s(x.title))+" ("+(SKIP[s(x.reason)]?.[fr?1:0]??s(x.reason))+")").join(", ")+".":""));
 return <ConfirmSheet title={fr?"Créer une demande d’achat pour tout":"Create requisition for all"} body={body} ok={fr?"Créer":"Create"} close={fr?"Fermer":"Close"} busy={busy}
  off={done!==null?(fr?"Terminé.":"Done."):plan===null||plan==="failed"||groups.length===0?(fr?"Rien à créer.":"Nothing to create."):undefined} onClose={onClose}
  onOk={()=>{setBusy(true);setLost(null);void commandOnce<Row>(OFFICE+"reorder/requisitions",{commandId:uuidV4()})
   .then(r=>setDone(fr?`${(r.requisitions as Row[]|undefined)?.length??0} demande(s) d’achat créée(s) en brouillon.`:`${(r.requisitions as Row[]|undefined)?.length??0} draft requisition(s) created.`),e=>{if(e instanceof OperationsError&&e.status>=400&&e.status<500)setDone(say(code(e),fr));else setLost(fr?"Pas de réponse claire du service. Appuyez de nouveau : rien ne sera créé deux fois.":"No clear answer from the service. Press again: nothing is created twice.");})
   .finally(()=>setBusy(false));}}/>;
}

/** A new purchase request. */
function NewRequisition({lang,onClose}:{lang:Lang;onClose:()=>void}){
 const fr=lang==="fr";const currency=useCurrencyCode();
 const fields:FieldSpec[]=[{name:"title",label:fr?"Objet":"Title",required:true},{name:"costCentre",label:fr?"Centre de coût (catégorie de budget)":"Cost centre (budget category)",required:true},
  {name:"currency",label:fr?"Devise":"Currency",required:true,value:currency||""},{name:"supplierRef",label:fr?"Fournisseur (référence)":"Supplier (reference)"},
  {name:"description",label:fr?"Description":"Description",type:"textarea"}];
 return <FormDialog lang={lang} title={fr?"Nouvelle demande d’achat":"New requisition"} fields={fields} ok={fr?"Enregistrer":"Save"} close={fr?"Fermer":"Close"} onClose={onClose}
  onSubmit={async v=>{const f:Row={title:v.title,costCentre:v.costCentre,currency:(v.currency||"").trim().toUpperCase(),amountMinor:0};
   if(v.supplierRef?.trim())f.supplierRef=v.supplierRef.trim();if(v.description?.trim())f.description=v.description.trim();
   try{await commandOnce("M21/items",{recordType:"REQUISITION",fields:f,commandId:uuidV4()});onClose();return null;}catch(e){return say(code(e),fr);}}}/>;
}

/** Records the reason for a count difference or for the use on a ward. */
function RecordReason({kind,lang,onClose}:{kind:"COUNT"|"WARD_CONSUMPTION";lang:Lang;onClose:()=>void}){
 const fr=lang==="fr";const opts=useReasonCodes(kind==="COUNT"?"adjustment_reasons":"ward_consumption_reasons",fr);
 // The count is chosen from the counts on record; the service keeps its number.
 const [counts,setCounts]=useState<[string,string][]|null|"failed">(null);
 useEffect(()=>{if(kind!=="COUNT")return;let live=true;
  void listRows(OPTION_SOURCES.counts.path).then(r=>{if(live)setCounts(toOptions("counts",r));},()=>{if(live)setCounts("failed");});
  return ()=>{live=false;};},[kind,fr]);
 const list=Array.isArray(counts)?counts:[];
 const fields:FieldSpec[]=[kind==="COUNT"?{name:"subjectRef",label:fr?"Comptage":"Count",type:"select",required:true,options:list,value:list.length===1?list[0][0]:undefined}:{name:"subjectRef",label:fr?"Service":"Unit",required:true},
  ...(kind==="WARD_CONSUMPTION"?[{name:"month",label:fr?"Mois (AAAA-MM)":"Month (YYYY-MM)",required:true} as FieldSpec]:[]),
  {name:"reasonCode",label:fr?"Motif":"Reason",type:"select",required:true,options:opts},{name:"narrative",label:fr?"Commentaire":"Note",type:"textarea"}];
 return <FormDialog key={kind==="COUNT"?String(counts===null):"ready"} lang={lang} title={fr?"Noter le motif":"Record reason"} intro={counts==="failed"?(fr?"Les comptages n’ont pas pu être lus. Fermez et rouvrez.":"The counts could not be read. Close and open again."):kind==="COUNT"&&counts&&!counts.length?(fr?"Aucun comptage n’est enregistré.":"No count is recorded."):undefined} fields={fields} ok={fr?"Enregistrer":"Save"} close={fr?"Fermer":"Close"} onClose={onClose}
  onSubmit={async v=>{try{await commandOnce(OFFICE+"variance-reasons",{kind,subjectRef:v.subjectRef?.trim(),month:v.month||null,reasonCode:v.reasonCode,narrative:v.narrative||null,commandId:uuidV4()});onClose();return null;}
   catch(e){return say(code(e),fr);}}}/>;
}

/** One worded step button (as drawn) and the dialog it opens. */
export function StockStepButton({page,en,frw,lang}:{page:string;en:string;frw:string;lang:Lang}){
 const [open,setOpen]=useState(false);const fr=lang==="fr";const close=()=>setOpen(false);
 const dialog=!open?null:page==="ward-par-levels"?<BelowPar lang={lang} onClose={close}/>:page==="reorder"?<ReorderAll lang={lang} onClose={close}/>
  :page==="purchase-requisitions"?<NewRequisition lang={lang} onClose={close}/>:page==="count-reconciliation"?<RecordReason kind="COUNT" lang={lang} onClose={close}/>
  :page==="ward-consumption"?<RecordReason kind="WARD_CONSUMPTION" lang={lang} onClose={close}/>:null;
 return <><button type="button" className="button-secondary b" onClick={()=>setOpen(true)}><Plus aria-hidden="true" strokeWidth={2}/><span>{fr?frw:en}</span></button>{dialog}</>;
}
