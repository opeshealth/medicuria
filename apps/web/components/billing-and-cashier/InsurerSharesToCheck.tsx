"use client";
/** For finance (right to approve credit): insurer shares typed on an invoice that were not compared with the agreement, because the insurance service did
 *  not answer or no share is agreed, and those that differ from it, with who billed them and why. A share leaves the list when the insurer has paid it or
 *  it is released to the patient on the invoice. Draws nothing for anybody else, or when there is nothing to look at. */
import {useCallback,useEffect,useState} from "react";
import {call} from "../../lib/billing-and-cashier/client";
import {api as insApi} from "../../lib/insurance/client";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {showDate} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";

type Share={allocationId:string;invoiceNumber:number|null;patientName:string|null;payerRef:string;amountMinor:number;totalMinor:number;currency:string;outcome:"NOT_CHECKED"|"NO_AGREEMENT"|"DIFFERENT";agreedBp:number|null;reason:string|null;recordedBy:string;recordedAt:string};
export function InsurerSharesToCheck({lang,digitsOf}:{lang:"en"|"fr";digitsOf:(currency:string)=>number|undefined}){
 const fr=lang==="fr",staff=useStaffDirectory();
 const [items,setItems]=useState<Share[]>([]),[more,setMore]=useState(false),[insurers,setInsurers]=useState<Map<string,string>>(new Map());
 // A job that may not read this list never asks for it; one refused all the same is asked once, not again at every refresh.
 const mayRead=useMayRead("insurerShares"),[refused,setRefused]=useState(false);
 const load=useCallback(async()=>{
  const r=await call<{items?:Share[];more?:boolean}>("GET","worklists/insurer-shares");
  // A failed read keeps the list already shown; a refusal shows nothing.
  if(r.ok){setItems(Array.isArray(r.data.items)?r.data.items:[]);setMore(r.data.more===true);}else if(r.status===401||r.status===403){setItems([]);setRefused(true);}
 },[]);
 useEffect(()=>{if(mayRead)void load();},[load,mayRead]);
 useAutoRefresh(load,mayRead&&!refused);
 const any=items.length>0;
 useEffect(()=>{if(!any)return;let live=true;void insApi<{id?:unknown;name?:unknown}[]>("GET","payers",{query:{limit:100}}).then(r=>{if(live&&r.ok&&Array.isArray(r.data))setInsurers(new Map(r.data.map(p=>[String(p.id),String(p.name??"")])));});return()=>{live=false;};},[any]);
 if(!any)return null;
 const money=(minor:number,currency:string)=>{const c=currency.trim(),d=digitsOf(c);return typeof d!=="number"?"—":formatMinor(minor,d,c,lang);};
 const insurer=(ref:string)=>insurers.get(ref)||(/^[0-9a-f-]{36}$/i.test(ref)?(fr?"Assureur sans nom lu":"Insurer, name not read"):ref);
 const said=(x:Share)=>x.outcome==="DIFFERENT"?(fr?"Autre que la part convenue":"Not the agreed share")+` (${(x.agreedBp??0)/100} %)`:x.outcome==="NO_AGREEMENT"?(fr?"Aucune part convenue":"No share agreed"):(fr?"Part non vérifiée":"Share not checked");
 const title=fr?"Parts d’assureur à vérifier":"Insurer shares to check";
 const H=fr?["Facture","Patient","Assureur","Part facturée","Total","À vérifier","Saisie par","Motif"]:["Invoice","Patient","Insurer","Share billed","Total","To check","Entered by","Reason"];
 return <section className="cx-card" aria-labelledby="insurer-shares" data-insurer-shares="">
  <h2 id="insurer-shares">{title}</h2>
  <p>{fr?"Comparez chaque part avec le contrat. Une part fausse se libère sur la facture, puis se facture de nouveau.":"Compare each share with the contract. A wrong share is released on the invoice, then billed again."}</p>
  <table className="list-rows"><caption className="visually-hidden">{title}</caption>
   <thead><tr>{H.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{items.map(x=><tr key={x.allocationId}><td data-label={H[0]} className="tnum">{x.invoiceNumber??"—"}</td><td data-label={H[1]} data-primary="">{x.patientName||(fr?"Patient sans nom enregistré":"Patient without a recorded name")}</td>
    <td data-label={H[2]}>{insurer(x.payerRef)}</td><td data-label={H[3]} className="tnum">{money(x.amountMinor,x.currency)}</td><td data-label={H[4]} className="tnum">{money(x.totalMinor,x.currency)}</td><td data-label={H[5]}>{said(x)}</td>
    <td data-label={H[6]}>{staff.find(x.recordedBy)?.displayName??(staff.phase==="loading"?"…":fr?"Nom non disponible":"Name not available")}<br/><small className="tnum">{showDate(x.recordedAt,lang)}</small></td><td data-label={H[7]}>{x.reason||"—"}</td></tr>)}</tbody></table>
  {more&&<p className="cx-note">{fr?"Les 200 plus récentes sont affichées ; il y en a d’autres.":"The 200 most recent are shown; there are more."}</p>}
 </section>;
}
