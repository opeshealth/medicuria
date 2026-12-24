"use client";
/** Reception's way to "Stock requests" (?desk=stock), which uses the shared department page in components/stock-requests. A hospital setting can hide
 * the page for reception. */
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {Home} from "./reception-home";
import {useEffect} from "react";
import {useRouter} from "next/navigation";
import {LoaderCircle,Package,RefreshCw,ShieldX} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {Head,List,Pill,useRead,type Col} from "./reception-kit";

/**
 * Reception's "Stock requests". The drawn page (list, New / Edit form, request, receipt, printed sheet) is the shared department page
 * (components/stock-requests, /workforce/stock-requests), as in every other drawing: several items on one request, every line kept when a
 * draft is edited or reordered. This file keeps what is reception's own: the old address (?desk=stock), which obeys the hospital setting
 * that hides the page and then opens the shared one, and the requests recorded before the stores request service.
 */
type Lang="en"|"fr";
const isList=<T,>(v:unknown):v is T[]=>Array.isArray(v);
/** Earlier requests made on the generic M22 items store (before 2026-12-20): kept visible, read only. */
type OldItem={id:string;recordType?:string;status:string;fields?:Record<string,unknown>};
const OLD="/api/operations/proxy/M22/items?limit=100";
const of=(i:OldItem,k:string)=>{const v=i.fields?.[k];return typeof v==="string"||typeof v==="number"?String(v):"";};
const W={
 en:{title:"Stock requests",sub:"Reception · requests sent to the stock office",item:"Item",quantity:"Quantity",reason:"Reason",state:"State",none:"No stock request yet",
  notAllowed:"Not allowed",denied:"Your job does not include this screen. Ask your head of department.",off:"Stock requests are switched off for this hospital. An administrator can switch them on in the reception settings.",loading:"Loading…",retry:"Retry",
  earlier:"Earlier requests",earlierSub:"Requests made before this page moved to the stores request service. Read only."},
 fr:{title:"Demandes de stock",sub:"Accueil · demandes envoyées au magasin",item:"Article",quantity:"Quantité",reason:"Motif",state:"État",none:"Aucune demande de stock",
  notAllowed:"Non autorisé",denied:"Votre poste ne comprend pas cet écran. Adressez-vous à votre chef de service.",off:"Les demandes de stock sont désactivées pour cet hôpital. Un administrateur peut les activer dans les réglages de la réception.",loading:"Chargement…",retry:"Réessayer",
  earlier:"Demandes antérieures",earlierSub:"Demandes faites avant le passage de cette page au service des demandes du magasin. Lecture seule."}
};

/** known: the reception settings were read; hidden: m01.reception.stockRequestsScreen = HIDDEN; on: shown and this session may open M22-S03.
 *  While the setting is unknown, hidden or the role has no stock page, nothing is fetched and no request action is offered. */
export function StockPage({lang,on,known=true,hidden=false}:{lang:Lang;on:boolean;known?:boolean;hidden?:boolean}){
 const t=W[lang];
 const router=useRouter();
 useEffect(()=>{if(on)router.replace("/workforce/stock-requests");},[on,router]);
 // The drawing's STATES card: loading while the settings are read or the page opens, otherwise not allowed (or switched off by the hospital).
 const waiting=on||!known;
 const [I,title,text]:[LucideIcon,string,string]=waiting?[LoaderCircle,t.loading,""]:hidden?[ShieldX,t.title,t.off]:[ShieldX,t.notAllowed,t.denied];
 return <><Head icon={Package} title={t.title} sub={t.sub}/>
  <div className="cx-card cx-empty" role="status" data-stock-off={on?undefined:!known?"loading":hidden?"hidden":"denied"}><I aria-hidden="true"/><b>{title}</b>{text&&<span>{text}</span>}
   {!on&&!hidden&&<button type="button" className="button-primary" onClick={()=>window.location.reload()}><RefreshCw aria-hidden="true"/><span>{t.retry}</span></button>}</div></>;
}

/** The same switched-off (or still loading) page for the shared addresses under /workforce/stock-requests (ReceptionStockGate), on the reception sheet. */
export function ReceptionStockOff({lang,known}:{lang:Lang;known:boolean}){
 return <Home data-stock-gate="reception"><StockPage lang={lang} known={known} hidden={known} on={false}/></Home>;
}

/** Read-only list of the earlier STOCK_REQUEST records on M22/items (the call the page used before), so nothing recorded disappears.
 *  Shown under the front desk's list on the shared page (StockRequestList). */
export function EarlierRequests({lang,on}:{lang:Lang;on:boolean}){
 const t=W[lang];
 const may=useMayRead("stockItems");
 const {state}=useRead<OldItem[]>(on&&may?OLD:null,0,isList<OldItem>);
 const rows=state.phase==="ready"?state.data.filter(i=>i.recordType==="STOCK_REQUEST"):[];
 if(!rows.length)return null;
 const old:Record<string,[string,string]>={STOCK_REQUESTED:["Submitted","Transmis"],STOCK_APPROVED:["Approved","Approuvé"],STOCK_FULFILLED:["Issued","Délivré"],STOCK_CANCELLED:["Cancelled","Annulé"]};
 const cols:Col<OldItem>[]=[{t:t.item,f:i=><><b>{of(i,"title")||of(i,"sku")||"—"}</b><small>{of(i,"sku")}</small></>,sort:i=>of(i,"title")},
  {t:t.quantity,f:i=>[of(i,"quantity"),of(i,"unit")].filter(Boolean).join(" ")||"—"},
  {t:t.state,f:i=><Pill tone="off">{old[i.status]?.[lang==="en"?0:1]??i.status}</Pill>,sort:i=>i.status},
  {t:t.reason,f:i=>of(i,"description")||"—"}];
 return <section aria-labelledby="stock-earlier" data-stock-earlier><h2 id="stock-earlier">{t.earlier}</h2><p className="cx-note">{t.earlierSub}</p>
  <List rows={rows} cols={cols} rowKey={i=>i.id} lang={lang} empty={t.none} data="stock-earlier" search={i=>of(i,"title")+" "+of(i,"sku")+" "+of(i,"description")}/></section>;
}