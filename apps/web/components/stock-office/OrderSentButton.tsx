"use client";
/**
 * One press sends the order of an approved requisition: POST M21/items/{id}/transitions, action ORDER. Shown only to people who hold m21:order;
 * the service checks the right, the supplier, the quotations and the budget again. A press repeated after a lost answer finds the order already
 * made and says so. The order can be cancelled with a reason while nothing has arrived.
 */
import {useRef,useState} from "react";
import {CircleCheck,Send} from "lucide-react";
import {useCapabilities} from "../ui/ActionButton";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {commandOnce} from "../../lib/operations/command-once";
import {facilityToday} from "../../lib/facility-profile";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {uuidV4} from "../../lib/uuid";
import {cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {SENT_REFUSAL,orderNumber} from "./order-sent";
import {OPTION_SOURCES,toOptions} from "./stock-form-options";
import {listRows} from "./stock-lists";
type Item={status?:string;version?:number;fields?:{purchaseRef?:unknown;costCentre?:unknown}};
export function OrderSentButton({itemId,name,lang,onSent}:{itemId:string;/** What is ordered, read by a screen reader with the button. */name?:string;lang:Lang;onSent?:()=>void}){
 const fr=lang==="fr",may=useCapabilities("operations",["m21:order"]);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[sent,setSent]=useState("");const running=useRef(false);
 if(sent)return <span role="status"><CircleCheck aria-hidden="true"/> {fr?"Commande envoyée : ":"Order sent: "}{sent}</span>;
 // Unknown rights leave the decision to the service, as everywhere; a known "no" shows no button.
 if(may.phase==="loading"||may.can("m21:order")===false)return null;
 const send=async()=>{
  if(running.current)return;running.current=true;setBusy(true);setProblem("");
  try{
   const now=await call<Item>("M21/items/"+itemId);let number=String(now.fields?.purchaseRef??"");
   if(now.status==="APPROVED"){
    number=number||orderNumber(itemId,facilityToday());
    await commandOnce("M21/items/"+itemId+"/transitions",{action:"ORDER",expectedVersion:now.version,fields:{purchaseRef:number},commandId:uuidV4()});
   }else if(now.status!=="ORDERED"){setProblem(fr?"Cette demande a changé. Rechargez la page.":"This request has changed. Reload the page.");return;}
   setSent(number);onSent?.();
  }catch(e){const code=e instanceof OperationsError?e.message:"operations_unavailable",known=SENT_REFUSAL[code];setProblem(known?known[fr?1:0]:officeRefusal(lang,code));}
  finally{running.current=false;setBusy(false);}
 };
 return <span><button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy} aria-busy={busy||undefined} aria-label={(fr?"Marquer envoyé":"Mark sent")+(name?": "+name:"")} onClick={()=>void send()}><Send aria-hidden="true"/>{fr?"Marquer envoyé":"Mark sent"}</button>
  {problem&&<small role="alert" className={css.crit} style={{display:"block"}}>{problem}</small>}</span>;
}
export async function payingDepartments(fr:boolean):Promise<[string,string][]>{
 const [budgets,units]=await Promise.all([listRows("M21/procurement/office/budgets?limit=100").catch(()=>[]),listRows(OPTION_SOURCES.departments.path).catch(()=>[])]);
 const names=toOptions("departments",units,false,fr),funded=[...new Set(budgets.map(x=>String(x.costCentre??"")).filter(Boolean))];
 // Departments with a budget first, then the others: an order needs no budget unless the hospital asks for one.
 return [...funded.map(c=>[c,names.find(n=>n[0]===c)?.[1]??c] as [string,string]),...names.filter(n=>!funded.includes(n[0]))];
}
/**
 * One press sends a draft requisition for approval (step SUBMIT, right m21:submit). Drafts come from "Create requisition for all" and from a
 * person without a department; without this button they could go no further on the buying pages. The step needs the department that pays:
 * when the request names none it is chosen here, those with a budget first.
 */
export function SubmitRequisitionButton({itemId,name,lang,onSent}:{itemId:string;/** What is asked for, read by a screen reader with the button. */name?:string;lang:Lang;onSent?:()=>void}){
 const fr=lang==="fr",may=useCapabilities("operations",["m21:submit"]);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[sent,setSent]=useState(false);const running=useRef(false);
 const [centres,setCentres]=useState<[string,string][]|null>(null),[centre,setCentre]=useState("");
 if(sent)return <span role="status"><CircleCheck aria-hidden="true"/> {fr?"Envoyée pour approbation":"Sent for approval"}</span>;
 if(may.phase==="loading"||may.can("m21:submit")===false)return null;
 const send=async()=>{
  if(running.current)return;running.current=true;setBusy(true);setProblem("");
  try{
   // A press repeated after a lost answer finds the request already sent.
   const now=await call<Item>("M21/items/"+itemId);
   if(now.status==="DRAFT"){
    let pays=String(now.fields?.costCentre??"").trim()||centre;
    if(!pays){
     const list=centres??await payingDepartments(fr);setCentres(list);
     if(!list.length){setProblem(fr?"Aucun service ne peut être lu. Réessayez.":"No department could be read. Try again.");return;}
     if(list.length>1){setProblem(fr?"Choisissez le service qui paie, puis envoyez.":"Choose the department that pays, then send.");return;}
     pays=list[0][0];
    }
    await commandOnce("M21/items/"+itemId+"/transitions",{action:"SUBMIT",expectedVersion:now.version,fields:now.fields?.costCentre?{}:{costCentre:pays},commandId:uuidV4()});
   }
   else if(now.status!=="SUBMITTED"){setProblem(fr?"Cette demande a changé. Rechargez la page.":"This request has changed. Reload the page.");return;}
   setSent(true);onSent?.();
  }catch(e){const code=e instanceof OperationsError?e.message:"operations_unavailable",known=SENT_REFUSAL[code];setProblem(known&&!code.endsWith("_denied")?known[fr?1:0]:officeRefusal(lang,code));}
  finally{running.current=false;setBusy(false);}
 };
 return <span>{centres&&centres.length>1&&<select className={css.select} aria-label={fr?"Service qui paie":"Department that pays"} value={centre} onChange={e=>{setCentre(e.target.value);setProblem("");}}>
   <option value="">{fr?"Service qui paie…":"Department that pays…"}</option>{centres.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>}
  <button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy} aria-busy={busy||undefined} aria-label={(fr?"Envoyer pour approbation":"Send for approval")+(name?": "+name:"")} onClick={()=>void send()}><Send aria-hidden="true"/>{fr?"Envoyer pour approbation":"Send for approval"}</button>
  {problem&&<small role="alert" className={css.crit} style={{display:"block"}}>{problem}</small>}</span>;
}
