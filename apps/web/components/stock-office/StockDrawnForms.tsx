"use client";
/**
 * Every form the drawing 7-stock-office.html opens on a page (stock-forms-generated.ts, extracted by extract-forms.mjs), drawn with
 * the shared drawn form engine (DrawnKit FormDialog: .cx-form inside #veil > #box) inside the drawing's own sheet (Dw7).
 * Page forms sit as worded buttons in one bar; record forms ({ref}) sit in the open record's detail panel.
 * A form whose step the page already records with its own connected form is not drawn twice (CONNECTED).
 * No stores/procurement command records these forms yet: the drawn fields stay, disabled, with one "Not connected" line. Never a fake save.
 */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {Ban,Check,CircleCheck,ClipboardCheck,FilePlus,ListChecks,Lock,Move,OctagonAlert,Pencil,Plus,Settings,SquarePen,Truck,Undo2,X,Zap,type LucideIcon} from "lucide-react";
import {Dw7} from "../drawn/Dw7";
import {FormDialog,type FieldSpec} from "../drawn-work/DrawnKit";
import {useCurrencyCode} from "../../lib/facility-currency";
import {STOCK_FORMS,type DrawnForm} from "./stock-forms-generated";
import {StockStepButton} from "./StockStepActions";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {uuidV4} from "../../lib/uuid";
import {useCapabilities} from "../ui/ActionButton";
import {useStockRights} from "./stock-who-may";
import {FORM_FIELDS,FORM_RIGHT,RECORD_FORMS,REQUISITION_LINES,RETURN_RIGHT,UNREAD,itemIdentity,isSupplierReturn,wireForPerson,wireId,wireRequest,type WireRow} from "./stock-form-wiring";
import {OPTION_SOURCES,SETTING_SOURCES,settingOptions,toOptions,type Opt} from "./stock-form-options";
import {askOnce,listRows} from "./stock-lists";
import {gapWords} from "./stock-start";
import {payingDepartments} from "./OrderSentButton";
import {askedAmount,quoteWords,whyNotOrdered,type AskedFor} from "./order-sent";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {getRequestUnits} from "../../lib/stock-requests/api";
import {STOCK_CLASSES,supplierNeedsRegistration,supplierOmit,supplierStatusStep} from "./stock-lifecycle";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {RULE_SETTINGS,ruleChanges,type RuleSetting} from "./stock-rules";
import {useStockRuleOff,useStockSettings} from "./StockOfficeShared";
import {coldLimits,reasonChoices,storageWords} from "./stock-settings";
import {amountText,useCurrencyNames} from "../../lib/currency-names";
import {numberUnread} from "../../lib/typed-amount";
import narrow from "./stock-narrow.module.css";

type Lang="en"|"fr";
/** Page forms the page already records through its connected register form (StockDrawnPages FORMS): kept there, not repeated. */
const CONNECTED:Record<string,readonly string[]>={"cold-chain":["temp"],donations:["newdon"],"loans-and-consignment":["loannew"],"quality-complaints":["cmpnew"],
 "store-inspections":["insnew"],disposal:["newdsp"],"recall-and-quarantine":["recallpick"],kits:["newkit"],"supplier-categories":["scadd"],budgets:["setbud"],
 contracts:["newct"],"invoice-matching":["newinv"],transfers:["newtr"],
 /** New item sits in the page head, as drawn. */
 items:["newitem"],
 "period-close":["pclose","psign"],"ward-par-levels":["wcount"],returns:["inspret"]};
const SOURCE:Record<string,[string,string]>={items:["items","articles"],batches:["batches","lots"],orders:["purchase orders","bons de commande"],staff:["staff","personnel"],
 departments:["departments","services"],stores:["stores","magasins"],bins:["bins","casiers"],categories:["categories","catégories"],suppliers:["suppliers","fournisseurs"],
 "supplier-categories":["supplier categories","catégories de fournisseurs"],kits:["kits","kits"],
 "return-reasons":["reasons","motifs"],"document-kinds":["document types","types de documents"]};
/** The drawing's own icons first (7-stock-office.html: truck-return, lock, alert-octagon, list-check, arrows-move, arrow-back-up, x, bolt), then by the first word. */
const iconOf=(en:string):LucideIcon=>/^Return to supplier/.test(en)?Truck:/^Return stock/.test(en)?Undo2:/^Quarantine/.test(en)?Lock:/^Recall/.test(en)?OctagonAlert:/balance check/.test(en)?ListChecks
 :/^Move/.test(en)?Move:/^Inspection failed/.test(en)?X:/^Urgent/.test(en)?Zap:/^Plan/.test(en)?Plus:/^Reason/.test(en)?SquarePen:/^(Approve|Accept|Confirm)/.test(en)?Check:/^(Reject|Refuse|Cancel|Suspend|End)/.test(en)?Ban:/^Edit/.test(en)?Pencil
 :/^(New|Register|Add)/.test(en)?Plus:/^(Prepare|Sign)/.test(en)?ClipboardCheck:/^Change rules/.test(en)?Settings:/^(Count|Enter|Record|Set)/.test(en)?SquarePen:/requisition/.test(en)?FilePlus:CircleCheck;

/** Forms the drawing opens on this page: page forms (record=false) or record forms (record=true). */
export function stockForms(page:string,record:boolean):DrawnForm[]{
 return (STOCK_FORMS[page]??[]).filter(f=>(f.record||RECORD_FORMS.has(page+"/"+f.id))===record&&!(CONNECTED[page]??[]).includes(f.id));
}

/** Options hook for the drawn selects read from the service: each source is read once per opened dialog (facility-scoped by the service). */
export function useSourceOptions(sources:string[],withRetired=false,fr=false):Record<string,Opt[]>{
 const key=[...new Set(sources)].filter(s=>OPTION_SOURCES[s]||SETTING_SOURCES[s]).sort().join(",");
 const [opts,setOpts]=useState<Record<string,Opt[]>>({});
 useEffect(()=>{
  let live=true;
  for(const src of key?key.split(","):[])
   // A list of the control panel that cannot be read leaves the drawn choices as they are.
   if(SETTING_SOURCES[src])void askOnce<{settings:unknown}>("M21/facility-settings").then(d=>{const o=settingOptions(src,d.settings,fr);if(live&&o)setOpts(x=>({...x,[src]:o}));},()=>undefined);
   else void listRows(OPTION_SOURCES[src].path).then(rows=>{if(live)setOpts(o=>({...o,[src]:toOptions(src,rows,withRetired,fr)}));}).catch(()=>{/* an unread list is marked, so the form does not call it empty */if(live)setOpts(o=>({...o,[src]:[],["unread:"+src]:[]}));});
  return ()=>{live=false;};
 },[key,withRetired,fr]);
 return opts;
}
const GAP_OF:Record<string,string>={items:"items",batches:"batch",bins:"bins",stores:"stores",departments:"units",suppliers:"suppliers",orders:"orders"};
const emptyHint=(src:string,unread:boolean,fr:boolean):string=>unread?gapWords("items","failed",fr)!.text:gapWords(GAP_OF[src]??"","empty",fr)?.text??(fr?"Cette liste est encore vide.":"This list is still empty.");
/** One drawn form of the stock office, sent as stock-form-wiring.ts says. The version of the record is read just before a step is sent. */
function Dialog({form:drawnForm,page,lang,refText,row,onClose,onSaved,title}:{title?:string;form:DrawnForm;page:string;lang:Lang;refText:string;row?:WireRow;onClose:()=>void;onSaved?:()=>void}){
 const extra=FORM_FIELDS[page+"/"+drawnForm.id];
 const form=extra?{...drawnForm,fields:(extra.replace??[...(extra.first??[]),...drawnForm.fields.map(f=>extra.lists?.[f.k]?{...f,source:extra.lists[f.k]}:f),...(extra.last??[])]) as DrawnForm["fields"]}:drawnForm;
 const currency=useCurrencyCode();
 /** One command id per opened dialog: a retry after a lost reply is recognised by the service, never recorded twice. */
 const [commandId]=useState(uuidV4);
 /** The version a step was sent with, kept while its answer is unknown: the repeat must be the same command, or the service refuses it. */
 const unanswered=useRef<number|undefined>(undefined);
 /** Who may not record a return to the supplier asks for it instead (stock-form-wiring wireForPerson). */
 const mayReturn=useCapabilities("operations",[isSupplierReturn(page,form.id)?RETURN_RIGHT:null]);
 const wire=wireForPerson(page,form.id,mayReturn.can(isSupplierReturn(page,form.id)?RETURN_RIGHT:null));const wid=wire?wireId(wire,row):null;
 const fr=lang==="fr";const fill=(s:string)=>s.replace(/\{ref\}/g,refText).replace(/\{currency\}/g,currency||"");
 const rules=page==="settings"&&form.id==="rules";
 /** The reasons and the cold limits of the hospital: the drawn choices stand while it kept the shipped ones. */
 const hospital=useStockSettings(),reasons=reasonChoices(page+"/"+form.id,hospital,fr),cold=coldLimits(hospital),reasonKey=form.id==="countok"?"code":"why";
 const loaded=useSourceOptions(wire&&wid!==null?form.fields.flatMap(f=>f.source?[String(f.source)]:[]):[],false,fr);
 /** New item: the class comes from the fixed list the service accepts; an item of the same name asks for one more tick. */
 const newItem=page==="items"&&form.id==="newitem";const [sameName,setSameName]=useState(false);
 /** Edit item: a corrected name or category is its own step of the service, with its own command; the category comes from the same fixed list. */
 const editItem=page==="items"&&form.id==="edititem";const [identityCommand]=useState(uuidV4);const identitySaved=useRef(false);
 /** New requisition: who has no department of their own names the one that pays here, so that the request goes to its approver at once. */
 const newReq=page==="purchase-requisitions"&&form.id==="newpr";const [payers,setPayers]=useState<Opt[]|null>(null);
 /** New requisition: the lines added after the two drawn ones (item 3, item 4 and so on). */
 const [moreLines,setMoreLines]=useState(0);
 /** Who may not ask the stores for goods has no department there: the question is not sent, only to be refused. */
 const asks=useCapabilities("operations",[newReq?"m22:request":null]),mayAsk=asks.can("m22:request"),asking=asks.phase==="loading";
 useEffect(()=>{if(!newReq||asking)return;let live=true;
  void (mayAsk===false?Promise.resolve([]):getRequestUnits().catch(()=>[])).then(own=>own.length?null:payingDepartments(fr)).then(list=>{if(live)setPayers(list);},()=>{/* saved as a draft, as the message then says */});
  return ()=>{live=false;};},[newReq,fr,asking,mayAsk]);
 /** Staff appear by name from the HR staff directory; the grant reference stays when the directory cannot be read. */
 const directory=useStaffDirectory();
 const named=(src:string,o:Opt[]):Opt[]=>src==="staff"?o.map(([id,l])=>[id,directory.find(id)?.displayName??l]):o;
 const [current,setCurrent]=useState<Record<string,RuleSetting>|null>(null);
 useEffect(()=>{if(!rules)return;let live=true;
  void Promise.all((["M22","M21"] as const).map(m=>call<{settings:RuleSetting[]}>(m+"/facility-settings").then(d=>d.settings.map(x=>({...x,module:m}))).catch(()=>[] as RuleSetting[])))
   .then(all=>{if(live)setCurrent(Object.fromEntries(all.flat().map(x=>[x.module+":"+x.key,x])));});
  return ()=>{live=false;};},[rules]);
 const prefill:Record<string,string>=rules&&current?Object.fromEntries(RULE_SETTINGS.flatMap(r=>{const x=current[r.module+":"+r.key];return x?[[r.field,r.toField(x.value)]]:[];}))
  :wire?.prefill&&row?wire.prefill(row):{};
 /** A value chosen beforehand stands first in its list, so it is chosen even while the list is still being read. */
 const known=(id:string,all:Opt[]):Opt[]=>[all.find(o=>o[0]===id)??[id,String(row?.title??"")],...all.filter(o=>o[0]!==id)];
 const fields:FieldSpec[]=form.fields.filter(f=>f.type!=="note").map(f=>({name:f.k,label:fill(fr?f.fr:f.en),
  type:f.type==="area"?"textarea":f.type==="check"?"checkbox":f.type==="select"?"select":f.type==="number"?"number":f.type==="date"?"date":f.k==="tel"?"tel":"text", // the supplier's telephone: the one phone box
  value:prefill[f.k],
  // A drawn choice is [English word, French word]; the English word is also the value the wiring reads.
  required:newItem&&["code","n","cs","unit"].includes(f.k),
  options:reasons&&f.k===reasonKey?reasons:page==="items"&&f.k==="cond"?f.opts?.map(([en,frw])=>[en,/°C/.test(en)?storageWords(en,cold,fr):fr?frw:en] as [string,string]):editItem&&f.k==="cs"?STOCK_CLASSES.map(([v,en,frw])=>[v,fr?frw:en] as Opt):f.type==="select"&&prefill[f.k]&&f.source?known(prefill[f.k],loaded[f.source]??[]):newItem&&f.k==="cs"?STOCK_CLASSES.map(([v,en,frw])=>[v,fr?frw:en] as Opt):f.source&&loaded[f.source]?named(f.source,loaded[f.source]):f.opts?.map(([en,frw])=>[en,fr?frw:en] as [string,string]),
  // An empty list says so and where it is filled; it is normal in a new hospital.
  hint:f.source&&!((newItem||editItem)&&f.k==="cs")&&loaded[f.source]?.length===0&&emptyHint(f.source,!!loaded["unread:"+f.source],fr)||(f.source&&!((newItem||editItem)&&f.k==="cs")?(fr?"Choisissez dans la liste : ":"Pick from the list: ")+SOURCE[f.source][fr?1:0]:undefined)}));
 if((newItem||editItem)&&sameName)fields.push({name:"same",label:fr?"Un article porte déjà ce nom : celui-ci est différent":"An item already has this name: this one is different",type:"checkbox"});
 // The service cannot tell from a reason of the hospital whether the stock goes up or down: the person says it.
 if(reasons&&form.id==="newadj")fields.push({name:"dir",label:fr?"Le stock":"The stock",type:"select",required:true,options:[["DECREASE",fr?"Diminue":"Goes down"],["INCREASE",fr?"Augmente":"Goes up"]]});
 if(newReq&&moreLines>0){
  // Added lines stand after the second item, before the reason; they are picked and written as the two drawn lines are.
  const at=fields.findIndex(f=>f.name==="price2")+1,items=loaded.items,empty=items?.length===0&&emptyHint("items",!!loaded["unread:items"],fr)||undefined;
  fields.splice(at||fields.length,0,...Array.from({length:moreLines},(_,i)=>i+3).flatMap((n):FieldSpec[]=>[
   {name:"item"+n,label:(fr?"Article ":"Item ")+n,type:"select",options:items,hint:empty},
   {name:"packs"+n,label:fr?`Colis d’achat de l’article ${n}`:`Purchase packs of item ${n}`,type:"number"},
   {name:"price"+n,label:fill(fr?`Prix estimé par colis de l’article ${n}, {currency}`:`Estimated price per pack of item ${n}, {currency}`),type:"number"}]));
 }
 /** Add a line, take the last one away: a requisition holds as many items as are needed, up to what the service takes. */
 const lineButtons=newReq?<p className="fnote" data-requisition-lines="">
  <button type="button" className="button-secondary b" disabled={moreLines+2>=REQUISITION_LINES} onClick={()=>setMoreLines(n=>n+1)}><Plus aria-hidden="true"/><span>{fr?"Ajouter une ligne":"Add line"}</span></button>{" "}
  {moreLines>0&&<button type="button" className="button-secondary b" onClick={()=>setMoreLines(n=>n-1)}><X aria-hidden="true"/><span>{fr?`Retirer la ligne ${moreLines+2}`:`Remove line ${moreLines+2}`}</span></button>}{" "}
  <span>{fr?`${moreLines+2} lignes ; une ligne laissée vide n’est pas envoyée.`:`${moreLines+2} lines; a line left empty is not sent.`}</span></p>:undefined;
 if(payers?.length)fields.push({name:"centre",label:fr?"Service qui paie":"Department that pays",type:"select",required:true,options:payers});
 const sources=[...new Set(form.fields.map(f=>f.source).filter(Boolean))] as string[];
 const why=fr?"ce formulaire ne peut pas encore être enregistré"+(sources.length?" ; listes non lues : "+sources.map(s=>SOURCE[s][1]).join(", "):"")+"."
  :"this form cannot be saved yet"+(sources.length?"; lists not read: "+sources.map(s=>SOURCE[s][0]).join(", "):"")+".";
 /** The drawn line under the pop-up's title, then any note among the fields. */
 const notes=[fr?form.introFr??form.intro:form.intro,extra?.note?.[fr?1:0],
  form.id==="countok"&&row?.recountSuggested===true&&(fr?"Écart important : un nouveau comptage est conseillé avant d’approuver.":"Large difference: a recount is suggested before you approve."),...form.fields.filter(f=>f.type==="note").map(f=>fill(fr?f.fr:f.en))].filter((x):x is string=>!!x);
 const okWord=form.ok?(fr?form.ok[1]:form.ok[0]):(fr?"Enregistrer":"Save");
 if(rules){
  /** Change rules writes the hospital's facility settings (M22/M21), only the values changed, each with its current version; the service audits each. */
  if(!current)return <Dw7 className={narrow.sheet}><FormDialog lang={lang} title={fill(fr?form.fr:form.en)} intro={fr?"Lecture des règles…":"Reading the rules…"} fields={[]} ok={okWord} close={fr?"Fermer":"Close"} notConnected={fr?"lecture en cours":"loading"} onClose={onClose}/></Dw7>;
  const unmapped=form.fields.filter(f=>f.type!=="note"&&!RULE_SETTINGS.some(r=>r.field===f.k)).map(f=>fr?f.fr:f.en);
  const submit=async(v:Record<string,string>):Promise<string|null>=>{
   const changes=ruleChanges(v,current);if(typeof changes==="string")return wireSay(changes,fr);
   try{for(const c of changes)await call(c.module+"/facility-settings/"+c.key,{method:"POST",body:{value:c.value,expectedVersion:c.version,reason:fr?"Règles du magasin (formulaire Modifier les règles)":"Stores rules (Change rules form)",commandId:uuidV4()}});
    onSaved?.();onClose();return null;}catch(e){return wireSay(e instanceof OperationsError?e.message:"operations_unavailable",fr);}
  };
  return <Dw7 className={narrow.sheet}><FormDialog key="rules" lang={lang} title={fill(fr?form.fr:form.en)} intro={[...notes,unmapped.length?(fr?"Pas encore de paramètre pour : ":"No setting yet for: ")+unmapped.join(", "):""].filter(Boolean).join(" ")||undefined}
   fields={fields} ok={okWord} close={fr?"Fermer":"Close"} onSubmit={submit} onClose={onClose}/></Dw7>;
 }
 if(wire&&wid!==null){
  const submit=async(v:Record<string,string>):Promise<string|null>=>{
   let sent=false,version=unanswered.current;
   try{
    if(wire.transition&&version===undefined){const item=await call<{version?:number}>(wire.path(wid).replace(/\/transitions$/,""));version=typeof item.version==="number"?item.version:undefined;}
    /** The hospital currency travels with the values ("$currency") for the forms that record an amount. */
    /** Picked list labels travel too ("$label:<field>"), for forms that keep the name of what was picked (supplier category coverage). */
    const labels=Object.fromEntries(fields.filter(f=>f.options).map(f=>["$label:"+f.name,f.options!.find(o=>o[0]===v[f.name])?.[1]??""]));
    const req=wireRequest(wire,wid,{...v,...labels,"$currency":currency||""},row??{},commandId,version);
    // A number that cannot be read is named, with the way to write it.
    if(typeof req==="string"&&req.startsWith(UNREAD))return numberUnread(lang,fields.find(f=>UNREAD+f.name===req)?.label??"",true);
    if(typeof req==="string")return wireSay(req,fr);
    // Edit item: the corrected name or category first. Saved once; a second press after a later refusal does not send it again.
    if(editItem&&!identitySaved.current){
     const identity=itemIdentity(v,row??{});
     if(typeof identity==="string")return wireSay(identity,fr);
     if(identity){await call(OFFICE_ITEMS+wid+"/identity",{method:"POST",body:{...identity,commandId:identityCommand}});identitySaved.current=true;onSaved?.();}
    }
    // Sent on its own line: inside "wire.after?.( … )" the save was skipped for every form without an "after", and the window closed as if it had worked.
    sent=true;const answer=await call<WireRow>(req.path,{method:"POST",body:req.body});unanswered.current=undefined;const left=wire.after?.(answer);
    // Something is still to be done: the form stays open to say so. Pressing again repeats the same command, which the service recognises.
    onSaved?.();if(left)return left[fr?1:0];onClose();return null;
   }catch(e){if((newItem||editItem)&&e instanceof OperationsError&&e.message==="item_name_exists")setSameName(true);
    const code=e instanceof OperationsError?e.message:"operations_unavailable";
    // Sent, but no readable answer: it may be saved. The same command is sent again, so a second press never saves it twice.
    if(sent&&NO_ANSWER.has(code)){unanswered.current=version;return wireSay("answer_unread",fr);}
    unanswered.current=undefined;return wireSay(code,fr);}
  };
  return <Dw7 className={narrow.sheet}><FormDialog lang={lang} title={title??fill(fr?form.fr:form.en)} intro={notes.join(" ")||undefined} notice={lineButtons} fields={fields} ok={okWord} close={fr?"Fermer":"Close"} onSubmit={submit} onClose={onClose}/></Dw7>;
 }
 return <Dw7 className={narrow.sheet}><FormDialog lang={lang} title={fill(fr?form.fr:form.en)} intro={[...notes,(fr?"Pas encore disponible : ":"Not available yet: ")+why].join(" ")}
  fields={fields} ok={okWord} close={fr?"Fermer":"Close"} notConnected={why} onClose={onClose}/></Dw7>;
}

/** What the web answers when the service was asked but its answer did not come back or could not be read. */
const NO_ANSWER:ReadonlySet<string>=new Set(["operations_answer_lost","operations_unavailable","operations_upstream_unavailable","operations_protocol_error","response_too_large"]);
const OFFICE_ITEMS="M22/stores/office/items/";
const WIRE_MSG:Record<string,[string,string]>={item_not_read:["The item could not be read whole: close this form, open the item again and correct the name there.","L’article n’a pas pu être lu en entier : fermez ce formulaire, rouvrez l’article et corrigez le nom."],
 stale_version:["Somebody else changed this item in the meantime: close this form and open the item again.","Quelqu’un d’autre a modifié cet article entre-temps : fermez ce formulaire et rouvrez l’article."],item_on_two_lines:["The same item is on two lines: write it once, with all its packs.","Le même article est sur deux lignes : écrivez-le une seule fois, avec tous ses colis."],
 invalid_lines:["A line cannot be read: check the item, the packs and the price of each line, and that no item is written twice.","Une ligne ne peut pas être lue : vérifiez l’article, les colis et le prix de chaque ligne, et qu’aucun article n’est écrit deux fois."],department_not_found:["Choose the department that pays from the list.","Choisissez dans la liste le service qui paie."],confirm_required:["Tick the box to confirm.","Cochez la case pour confirmer."],
 reported_to_required:["Name the authority.","Indiquez l’autorité."],outcome_required:["Write the outcome.","Indiquez la conclusion."],
 reason_required:["Give the reason.","Indiquez le motif."],invalid_transition:["This record has changed: close and open it again.","Ce dossier a changé : fermez et rouvrez-le."],
 capability_denied:["You do not have permission for this step.","Vous n’avez pas la permission pour cette étape."],
 permission_denied:["You do not have permission for this step.","Vous n’avez pas la permission pour cette étape."],
 already_matched:["This invoice is already matched. There is nothing more to do here.","Cette facture est déjà rapprochée. Il n’y a plus rien à faire ici."],
 second_person_required:["Another person must approve this.","Une autre personne doit approuver."],
 level_order:["Keep the minimum, the reorder point and the maximum in that order.","Respectez l’ordre minimum, seuil de commande, maximum."],
 item_code_exists:["This code already belongs to an item.","Ce code appartient déjà à un article."],
 item_name_exists:["An item already has this name. Tick the last box if this is another item.","Un article porte déjà ce nom. Cochez la dernière case s’il s’agit d’un autre article."],
 item_retired:["This item is out of use: it cannot be ordered, requested or received.","Cet article est inactif : il ne peut être ni commandé, ni demandé, ni réceptionné."],
 bin_retired:["This store or bin is out of use.","Ce magasin ou ce casier est inactif."],
 supplier_documents_expired:["A document of this supplier has expired: renew it first.","Un document de ce fournisseur est expiré : renouvelez-le d’abord."],
 change_waiting_confirmation:["A change already waits for another person.","Une modification attend déjà une autre personne."],
 m22_medication_item_refused:["Medicines belong to the pharmacy.","Les médicaments relèvent de la pharmacie."],
 currency_missing:["The hospital currency is not set in the hospital profile. Nothing was saved.","La devise de l’hôpital n’est pas définie dans le profil. Rien n’a été enregistré."],
 not_found:["Not found.","Introuvable."],stock_lot_not_found:["This batch is no longer in this bin.","Ce lot n’est plus dans ce casier."],stock_not_released:["This item is not in use for stock work.","Cet article n’est pas ouvert aux mouvements de stock."],
 stock_balance_not_found:["This batch is no longer in this bin.","Ce lot n’est plus dans ce casier."],
 insufficient_available_stock:["There is not that much of this batch in stock.","Il n’y a pas autant de ce lot en stock."],
 invalid_stock_form:["Some details are not valid. Check the quantity and the department.","Des informations ne sont pas valides. Vérifiez la quantité et le service."],
 recall_already_open:["This batch is already held.","Ce lot est déjà bloqué."],subject_required:["Pick the record from the list.","Choisissez l’élément dans la liste."],
 witness_required:["Pick the witness from the staff list.","Choisissez le témoin dans la liste du personnel."],witness_not_staff:["The witness must be staff of this facility.","Le témoin doit faire partie du personnel de cet établissement."],
 fields_required:["Fill in the required fields.","Renseignez les champs obligatoires."],select_row_first:["Select a row in the list first.","Sélectionnez d’abord une ligne de la liste."],answer_unread:["We could not read the answer. Press again, it is saved once.","Nous n’avons pas pu lire la réponse. Appuyez à nouveau, l’enregistrement ne se fait qu’une fois."],operations_unavailable:["The service could not be reached. Nothing was saved.","Le service est injoignable. Rien n’a été enregistré."]};
const wireSay=(c:string,fr:boolean)=>{const m=WIRE_MSG[c];return m?(fr?m[1]:m[0]):officeRefusal(fr?"fr":"en",c);};

/** Drawn page buttons that open no form in the drawing; each runs its service step (StockStepActions). */
const PAGE_STEPS:Record<string,[string,string][]>={"ward-par-levels":[["Request what is below par","Demander ce qui est sous le niveau"]],reorder:[["Create requisition for all","Créer une demande d’achat pour tout"]],
 "count-reconciliation":[["Record reason","Noter le motif"]],"ward-consumption":[["Record reason","Noter le motif"]]};
/** Worded buttons for the drawn forms of a page (or of one record when refText is given). */
export function StockFormBar({page,lang,refText,record=false,row,omit,onSaved,start}:{page:string;lang:Lang;refText?:string;record?:boolean;row?:WireRow;
 /** A form to open at once, for a person who pressed its button on another page. */
 start?:string;
 /** Forms the page already draws elsewhere (its head or its cards): not repeated here. */
 omit?:readonly string[];onSaved?:()=>void}){
 /** On a requisition's comparison the drawn "Choose" sits on each quotation row (QuoteRows), not in the bar. */
 const may=useStockRights(stockForms(page,record).map(f=>FORM_RIGHT[page+"/"+f.id]));
 const list=stockForms(page,record).filter(f=>may.can(FORM_RIGHT[page+"/"+f.id])!==false&&!(record&&page==="quotations"&&f.id==="choose")&&!omit?.includes(f.id));const [open,setOpen]=useState<DrawnForm|null>(()=>start?list.find(f=>f.id===start)??null:null);
 const quotes=record&&page==="quotations"&&typeof row?.itemId==="string"?<QuoteRows itemId={row.itemId} lang={lang} row={row}/>:null;
 const steps=record||omit?.includes("steps")?[]:PAGE_STEPS[page]??[];
 // A form still open stays, for what it has to say after the save, even when its button is no longer offered.
 if(!list.length&&!steps.length&&!quotes&&!open)return null;
 const fr=lang==="fr";const ref=refText??"";
 return <Dw7><div className="cx-acts" role="group" aria-label={fr?"Formulaires":"Forms"}>
  {list.map(f=>{const I=iconOf(f.en);const t=(fr?f.fr:f.en).replace(/\{ref\}/g,ref).replace(/\{currency\}/g,"").trim();
   return <button key={f.id+f.en} type="button" className="button-secondary b" onClick={()=>setOpen(f)}><I aria-hidden="true" strokeWidth={2}/><span>{t}</span></button>;})}
  {steps.map(([en,frw])=><StockStepButton key={en} page={page} en={en} frw={frw} lang={lang}/>)}
  {open&&<Dialog form={open} page={page} lang={lang} refText={ref} row={row} onSaved={onSaved} onClose={()=>setOpen(null)}/>}
 </div>{quotes}</Dw7>;
}

/** The drawn "Register supplier" for a supplier already in the list: the same form without the name, which the record already has. */
const listedSupplier=():DrawnForm|undefined=>{const f=(STOCK_FORMS.suppliers??[]).find(x=>x.id==="newsup");return f&&{...f,id:"listedsup",fields:f.fields.filter(x=>x.k!=="n")};};
/** One drawn form behind its own button, for the page head and the cards the drawing puts a button in. Nothing is drawn for an unknown form. */
export function StockFormButton({page,id,lang,label,primary,row,refText,onSaved,title,start}:{title?:string;/** Opens at once. */start?:boolean;page:string;id:string;lang:Lang;label:string;primary?:boolean;row?:WireRow;refText?:string;onSaved?:()=>void}){
 const [open,setOpen]=useState(!!start);const form=page==="suppliers"&&id==="listedsup"?listedSupplier():(STOCK_FORMS[page]??[]).find(f=>f.id===id);const right=FORM_RIGHT[page+"/"+id],may=useStockRights([right]);
 if(!form||may.can(right)===false)return null;
 const I=iconOf(form.en);
 return <><button type="button" className={(primary?"button-primary":"button-secondary")+" b"} onClick={()=>setOpen(true)}><I aria-hidden="true" strokeWidth={2}/><span>{label}</span></button>
  {open&&<Dialog form={form} page={page} lang={lang} refText={refText??""} row={row} title={title} onSaved={onSaved} onClose={()=>setOpen(false)}/>}</>;
}

/** Steps of one supplier that fit its state (drawing 7): approve, confirm or refuse, edit, documents, and suspension or reinstatement on request. */
export function SupplierSteps({row,lang,onSaved}:{row:WireRow;lang:Lang;onSaved?:()=>void}){
 /** The hospital lets one person ask for and confirm a supplier decision: no other person is announced. */
 const alone=useStockRuleOff("supplier_approval_needs_second_person","M21"),by=alone?(lang==="fr"?"à confirmer":"still to be confirmed"):lang==="fr"?"à confirmer par une autre personne":"another person must confirm";
 const fr=lang==="fr",name=String(row.title??""),step=supplierStatusStep(row),unregistered=supplierNeedsRegistration(row),orders=Number(row.openOrders??0);
 const ask=step==="reinstate"?(fr?"Demander la réintégration":"Request reinstatement"):(fr?"Demander la suspension":"Request suspension");
 return <>{row.statusRequested?<p role="status">{(row.statusRequested==="SUPPLIER_SUSPENDED"?(fr?"Suspension demandée, ":"Suspension requested, ")+by+(fr?". Motif : ":". Reason: ")
   :(fr?"Réintégration demandée, ":"Reinstatement requested, ")+by+(fr?". Motif : ":". Reason: "))+String(row.statusReason??"")}</p>
   :row.status==="SUPPLIER_SUSPENDED"&&row.statusReason?<p>{(fr?"Suspendu. Motif : ":"Suspended. Reason: ")+String(row.statusReason)}</p>:null}
  {step==="suspend"&&orders>0&&<p>{fr?`${orders} commande(s) en cours chez ce fournisseur : elles restent à recevoir ou à annuler.`:`${orders} open order(s) with this supplier: still to be received or cancelled.`}</p>}
  {unregistered&&<><p>{alone?(fr?"Pas encore enregistré : enregistrez ce fournisseur, puis approuvez-le. Ensuite on peut lui commander.":"Not registered yet: register this supplier, then approve it. After that it can be ordered from."):fr?"Pas encore enregistré : enregistrez ce fournisseur, puis une autre personne l’approuve. Ensuite on peut lui commander.":"Not registered yet: register this supplier, then another person approves it. After that it can be ordered from."}</p>
   <Dw7><div className="cx-acts"><StockFormButton page="suppliers" id="listedsup" lang={lang} primary label={fr?"Enregistrer ce fournisseur":"Register this supplier"} title={(fr?"Enregistrer : ":"Register: ")+name} row={row} refText={name} onSaved={onSaved}/></div></Dw7></>}
  <StockFormBar page="suppliers" lang={lang} record row={row} refText={name} omit={supplierOmit(row)} onSaved={onSaved}/>
  {step&&<Dw7><div className="cx-acts"><StockFormButton page="suppliers" id="supst" lang={lang} label={ask} title={ask+" : "+name} row={row} refText={name} onSaved={onSaved}/></div></Dw7>}</>;
}

/** A day in words, as in the list of quotations under it (the service sends a full time stamp). */
const dayWords=(v:unknown,fr:boolean)=>{const d=new Date(String(v??""));return Number.isNaN(d.getTime())?"—":new Intl.DateTimeFormat(fr?"fr-FR":"en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(d);};
type Quote={supplier_ref?:string;quote_ref?:string;amount_minor?:number;currency?:string;valid_until?:string;expired?:boolean};
/** The quotations of one requisition (GET M21/procurement/{itemId}/quotations), one row each with the drawn "Choose" (form choose). */
function QuoteRows({itemId,lang,row}:{itemId:string;lang:Lang;row:WireRow}){
 const fr=lang==="fr";const [rows,setRows]=useState<Quote[]|null>(null);const [names,setNames]=useState<Record<string,string>>({});
 const [pick,setPick]=useState<string|null>(null);const [tick,setTick]=useState(0);
 // The request itself: undefined while it is read, null when it cannot be read (the service then decides alone, nothing is blocked here).
 const [asked,setAsked]=useState<AskedFor|undefined>(undefined);
 useEffect(()=>{let live=true;
  void call<AskedFor>("M21/items/"+itemId).then(r=>{if(live)setAsked(r??null);}).catch(()=>{if(live)setAsked(null);});
  void call<Quote[]>("M21/procurement/"+itemId+"/quotations").then(r=>{if(live)setRows(Array.isArray(r)?r:[]);}).catch(()=>{if(live)setRows([]);});
  void listRows(OPTION_SOURCES.suppliers.path).then(r=>{if(live)setNames(Object.fromEntries(toOptions("suppliers",r)));}).catch(()=>{});
  return ()=>{live=false;};},[itemId,tick]);
 const form=(STOCK_FORMS.quotations??[]).find(f=>f.id==="choose");
 if(!rows||!form||asked===undefined)return null;
 // The amount the order must keep stands beside every price, so nobody learns only at "Mark sent" that a quotation cannot be ordered.
 const money=(n:number|null,c?:unknown)=>amountText(n,c,fr?"fr":"en"),limit=askedAmount(asked);
 const verdicts=rows.map(q=>whyNotOrdered(q,asked)),noneFits=rows.length>0&&verdicts.every(v=>v!==null&&v!==""),otherPrice=verdicts.includes("amount");
 const amountName=asked?.status==="DRAFT"||asked?.status==="SUBMITTED"?(fr?"Montant demandé":"Requested amount"):(fr?"Montant approuvé":"Approved amount");
 return <section aria-label={fr?"Comparaison des devis":"Quotation comparison"}>
  {rows.length===0?<p>{fr?"Aucun devis pour l’instant":"No quotation yet"}</p>:
  <table className="list-rows"><caption>{fr?"Comparaison des devis":"Quotation comparison"}</caption>
   <thead><tr><th scope="col">{fr?"Fournisseur":"Supplier"}</th><th scope="col">{fr?"Total":"Total"}</th>{limit!==null&&<th scope="col">{amountName}</th>}<th scope="col">{fr?"Valable jusqu’au":"Valid until"}</th><th scope="col"><span className="visually-hidden">{fr?"Action":"Action"}</span></th></tr></thead>
   <tbody>{rows.map(q=>{const sup=String(q.supplier_ref??"");return <tr key={sup+String(q.quote_ref??"")}>
    <td>{names[sup]??(fr?"Fournisseur non nommé":"Supplier not named")}</td><td>{money(typeof q.amount_minor==="number"?q.amount_minor:null,q.currency)}</td>
    {limit!==null&&<td>{money(limit,asked?.fields?.currency)}</td>}
    <td>{dayWords(q.valid_until,fr)}</td>
    <td>{quoteWords(q,asked,fr)&&<p style={{margin:"0 0 4px"}}>{quoteWords(q,asked,fr)}</p>}<button type="button" className="button-secondary b" disabled={q.expired===true||!!whyNotOrdered(q,asked)} onClick={()=>setPick(sup)}><Check aria-hidden="true" strokeWidth={2}/>{/* The supplier stands in the same row: the button says the act alone, never the "{ref}" of the drawing. */}<span>{(fr?form.fr:form.en).replace("{ref}","").trim()}</span></button></td></tr>;})}</tbody>
  </table>}
  {/* The service cannot take an approved request back to change its amount: another price goes through a new request, approved in its turn. */}
  {noneFits&&otherPrice&&<p role="status">{fr?"Aucun devis n’a le montant de la demande. Pour commander à un autre prix, faites une nouvelle demande d’achat au prix du devis : elle sera approuvée à ce montant. "
   :"No quotation has the amount of the request. To order at another price, make a new purchase requisition at the quoted price: it is then approved at that amount. "}
   <Link href="/workforce/procurement/purchase-requisitions">{fr?"Demandes d’achat":"Purchase requisitions"}</Link></p>}
  {pick&&<Dialog form={form} page="quotations" lang={lang} refText={names[pick]??""} row={{...row,supplierId:pick}} onClose={()=>{setPick(null);setTick(x=>x+1);}}/>}
 </section>;
}

