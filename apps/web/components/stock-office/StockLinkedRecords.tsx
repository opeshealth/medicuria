"use client";
/**
 * Drawing 7 record appendix, card "Linked records" (parity 7-1472, 7-1508): read only, from
 * GET /api/v1/operations/M22/stores/office/linked-records (existing keys only: the M21 procurement chain and the request's issue notes).
 */
import Link from "next/link";
import {useEffect,useState} from "react";
import {Link2} from "lucide-react";
import {call} from "../../lib/facility-configuration/api";
import {Empty,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";

export type LinkKind="REQUISITION"|"ORDER"|"RECEIPT"|"RETURN"|"REQUEST"|"ISSUE";
type Linked={kind:LinkKind;id:string;reference:string;status?:string|null;at?:string|null};
type Reply={links:Linked[];buyingHidden:boolean};

const LABEL:Record<LinkKind,[string,string]>={REQUISITION:["Purchase requisition","Demande d’achat"],ORDER:["Purchase order","Bon de commande"],
 RECEIPT:["Goods received note","Bon de réception"],RETURN:["Supplier return","Retour fournisseur"],REQUEST:["Department request","Demande du service"],ISSUE:["Issue note","Bon de sortie"]};
const T={en:{title:"Linked records",none:"No linked record",loading:"Loading…",failed:"Linked records could not be read. This does not mean there are none.",hidden:"Buying records are not shown: your job does not include purchasing."},
 fr:{title:"Enregistrements liés",none:"Aucun enregistrement lié",loading:"Chargement…",failed:"Les enregistrements liés n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",hidden:"Les achats ne sont pas affichés : votre fonction n’inclut pas les achats."}};

/** The page of a linked record, or null when it has none. */
export function hrefOf(l:Linked):string|null{
 const e=encodeURIComponent;
 switch(l.kind){
  case "REQUISITION":return "/workforce/procurement/purchase-requisitions/"+e(l.id);
  case "ORDER":return "/workforce/procurement/purchase-orders/"+e(l.id);
  case "RECEIPT":return "/workforce/stores/receiving-queue/"+e(l.id)+"/"+e(l.reference);
  case "RETURN":return "/workforce/stores/supplier-returns";
  case "REQUEST":return "/workforce/stores/requests/"+e(l.reference);
  case "ISSUE":return "/workforce/stores/issue-notes/"+e(l.reference);
 }
 return null;
}

/** Everything connected with a record: request, order, receipt, invoice. */
export function StockLinkedRecords({kind,refValue,lang}:{kind:LinkKind;refValue:string;lang:Lang}){
 const w=T[lang];
 const [st,setSt]=useState<{phase:"loading"}|{phase:"failed"}|{phase:"ready";data:Reply}>({phase:"loading"});
 useEffect(()=>{let live=true;setSt({phase:"loading"});
  call<Reply>("M22/stores/office/linked-records?kind="+kind+"&ref="+encodeURIComponent(refValue))
   .then(d=>{if(live)setSt({phase:"ready",data:d});}).catch(()=>{if(live)setSt({phase:"failed"});});
  return()=>{live=false;};},[kind,refValue]);
 return <section className={cx(css.card)} aria-label={w.title}><h2 className={css.cardTitle}>{w.title}</h2>
  {st.phase==="loading"?<p className={css.line} role="status">{w.loading}</p>
   :st.phase==="failed"?<p className={css.line} role="alert">{w.failed}</p>
   :<>{st.data.links.length===0?<Empty>{w.none}</Empty>:<ul className="linked">{st.data.links.map(l=>{const h=hrefOf(l);const text=`${LABEL[l.kind][lang==="fr"?1:0]}: ${l.reference}`;
     return <li key={l.kind+l.id+l.reference}>{h?<Link className={cx("button-secondary",css.btn)} href={h}><Link2 aria-hidden="true"/><span>{text}</span></Link>:<span>{text}</span>}</li>;})}</ul>}
    {st.data.buyingHidden&&<p className={css.line}>{w.hidden}</p>}</>}
 </section>;
}
