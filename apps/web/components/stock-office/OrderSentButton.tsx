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
type Item={status?:string;version?:number;fields?:{purchaseRef?:unknown}};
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
