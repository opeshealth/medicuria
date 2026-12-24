"use client";
import {useEffect,useRef} from "react";
import type {ReactNode} from "react";
import {createPortal} from "react-dom";
import {Printer,X} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {useLetterhead} from "../print-bound/useLetterhead";
import type {Letterhead} from "../../lib/print-bound/bindings";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import styles from "./pharmacy.module.css";
import actions from "../shared-pickers/actions.module.css";
import "./pharmacy-print.css";
import drawn from "./pharmacy-drawn.module.css";
import {printWithRelease} from "../print/print-release";
/**
 * M13 print views. Both print only what the pharmacy service already returned for the rows shown: nothing is looked up, invented or suggested here.
 * The dispense label has no dosing, frequency or storage wording; a detail the record does not carry is left out, never filled in.
 * Printing uses the browser's own print (window.print) with print rules in pharmacy-print.css, the same mechanism as the other screens.
 */
type Row=Record<string,unknown>;
type Lang="en"|"fr";
const s=(v:unknown)=>v==null?"":String(v);
/** A quantity as recorded, without trailing zeros of the stored scale ("500.0000" reads "500"). */
const qty=(v:unknown)=>{const x=typeof v==="string"?v.trim():"";if(!/^-?\d+(\.\d+)?$/.test(x))return x;return x.includes(".")?x.replace(/0+$/,"").replace(/\.$/,""):x;};
export const PRINT_TEXT={
 en:{printLabel:"Print label",printList:"Print restock list",print:"Print",close:"Close",labelTitle:"Dispense label",listTitle:"Restock list",
  patient:"Patient",medicine:"Medicine",quantity:"Quantity",batch:"Batch",expiry:"Expiry",dispensed:"Dispensed",dispenser:"Dispensed by",ref:"Ref.",printed:"Printed",
  labelNote:"Recorded dispense details only.",
  product:"Product",location:"Storage location",available:"Available",reserved:"Reserved",status:"Status",level:"Reorder level",shown:"Shown",selection:"Selection",items:"batches",
  noLevel:"Your hospital has not set a reorder level for these items. The list shows the batches chosen with the filter above.",
  atLevel:"Batches at or below their reorder level.",noneAtLevel:"No batch is at or below its reorder level.",empty:"Nothing to show."},
 fr:{printLabel:"Imprimer l’étiquette",printList:"Imprimer la liste de réapprovisionnement",print:"Imprimer",close:"Fermer",labelTitle:"Étiquette de dispensation",listTitle:"Liste de réapprovisionnement",
  patient:"Patient",medicine:"Médicament",quantity:"Quantité",batch:"Lot",expiry:"Péremption",dispensed:"Dispensé",dispenser:"Dispensé par",ref:"Réf.",printed:"Imprimé",
  labelNote:"Détails de dispensation enregistrés uniquement.",
  product:"Produit",location:"Emplacement de stockage",available:"Disponible",reserved:"Réservé",status:"État",level:"Seuil de réapprovisionnement",shown:"Affichage",selection:"Sélection",items:"lots",
  noLevel:"Aucun seuil de réapprovisionnement n’est défini pour ces articles. La liste présente les lots retenus par le filtre ci-dessus.",
  atLevel:"Lots au seuil de réapprovisionnement ou en dessous.",noneAtLevel:"Aucun lot n’est au seuil de réapprovisionnement ou en dessous.",empty:"Rien à afficher."},
} as const;

/** Fields of the dispense label, in print order. A field the record does not carry is omitted. Pure, so it can be tested. */
export function labelFields(d:Row,lang:Lang,names:{patient:string;medicine:string;who:(id:string)=>string}):[string,string][]{
 const t=PRINT_TEXT[lang];
 const handover=Array.isArray(d.handover)?(d.handover[0] as Row|undefined):undefined;
 const by=s(handover?.actorId)||s(d.handedOverBy);
 const at=s(handover?.occurredAt);
 const out:[string,string][]=[
  [t.patient,s(d.patientRef)?names.patient:""],
  [t.medicine,s(d.productCode)?names.medicine:""],
  [t.quantity,s(d.quantity)?qty(s(d.quantity))+(s(d.unit)?" "+s(d.unit):""):""],
  [t.batch,s(d.batchNo)],
  [t.expiry,s(d.expiryDate)],
  [t.dispensed,at?showTime(at,{zone:true}):""],
  [t.dispenser,by?names.who(by):""],
  [t.ref,s(d.dispenseId).slice(0,8)],
 ];
 return out.filter(([,v])=>v!=="");
}
/** Batches to print: those at or below a reorder level the server itself reports on the row; without any such level, the rows of the current filter. */
export function restockRows(all:Row[],view:Row[]):{mode:"level"|"view";rows:Row[]}{
 const level=(r:Row)=>{const v=r.reorderLevel;return v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;};
 if(!all.some(r=>level(r)!==null))return {mode:"view",rows:view};
 return {mode:"level",rows:all.filter(r=>{const l=level(r);return l!==null&&Number(s(r.available)||0)<=l;})};
}
/** Preview on screen plus a copy directly under <body> that is the only thing the printed page holds. */
function Sheet({kind,lang,title,onClose,children}:{kind:"label"|"manifest";lang:Lang;title:string;onClose:()=>void;children:(sheetClass:string)=>ReactNode}){
 const t=PRINT_TEXT[lang];const ref=useRef<HTMLElement>(null);
 useEffect(()=>{document.body.dataset.pharmacyPrint=kind;ref.current?.focus();return()=>{delete document.body.dataset.pharmacyPrint;};},[kind]);
 const cls="pharmacy-sheet pharmacy-sheet-"+(kind==="label"?"label":"manifest");
 return <>
  <section className={styles.panel+" "+drawn.sec} aria-label={title} tabIndex={-1} ref={ref}>
   <div className={styles.actions+" "+drawn.bar}>
    <button type="button" className={styles.primaryAction+" "+drawn.b+" "+drawn.p} onClick={()=>void printWithRelease({documentKind:("PHARMACY_"+kind).toUpperCase().replace(/[^A-Z0-9_]/g,"_"),documentRef:"",documentTitle:title})}><Printer size={20} aria-hidden="true"/>{t.print}</button>
    <button type="button" className={actions.secondary+" "+drawn.b} onClick={onClose}><X size={20} aria-hidden="true"/>{t.close}</button>
   </div>
   {children(cls)}
  </section>
  {typeof document!=="undefined"&&createPortal(<div className="pharmacy-print-root" data-kind={kind} lang={lang} aria-hidden="true">{children(cls)}</div>,document.body)}
 </>;
}
function Head({h,title}:{h:Letterhead;title:string}){
 return <div className="pharmacy-sheet-head">{h.logo&&<img src={h.logo} alt=""/>}<div><strong>{h.name??""}</strong><h2>{title}</h2></div></div>;
}
export function LabelSheet({d,lang,patient,medicine,onClose}:{d:Row;lang:Lang;patient:string;medicine:string;onClose:()=>void}){
 const t=PRINT_TEXT[lang];const staff=useStaffNames(),h=useLetterhead(lang);
 const fields=labelFields(d,lang,{patient,medicine,who:id=>staffName(staff,id,lang)});
 return <Sheet kind="label" lang={lang} title={t.labelTitle} onClose={onClose}>{cls=><article className={cls}>
  <Head h={h} title={t.labelTitle}/>
  <dl className="pharmacy-sheet-fields">{fields.map(([k,v])=><div key={k} style={{display:"contents"}}><dt>{k}</dt><dd className={k===t.medicine?"pharmacy-sheet-main":undefined}>{v}</dd></div>)}<div style={{display:"contents"}}><dt>{t.printed}</dt><dd>{showTime(new Date(),{zone:true})}</dd></div></dl>
  <p className="pharmacy-sheet-note">{t.labelNote}</p>
 </article>}</Sheet>;
}
/** The stock or restock list on paper, with the same filter as the screen. */
export function ManifestSheet({all,view,lang,filterText,med,expiryNote,statusText,onClose}:{all:Row[];view:Row[];lang:Lang;filterText:string;med:(code:unknown)=>string;expiryNote:(r:Row)=>string;statusText:(r:Row)=>string;onClose:()=>void}){
 const t=PRINT_TEXT[lang],h=usePrintLetterhead(lang);
 const {mode,rows}=restockRows(all,view);
 const head=[t.product,t.batch,t.location,t.available,t.reserved,t.expiry,t.status,...(mode==="level"?[t.level]:[])];
 return <Sheet kind="manifest" lang={lang} title={t.listTitle} onClose={onClose}>{cls=><article className={cls+" mc-lh-paper"}>
  {/* Universal letterhead (owner's drawing) on the A4 restock list; the list itself is unchanged. */}
  <PrintWatermark model={h}/><PrintLetterhead model={h} lang={lang}/><PrintTitle title={t.listTitle} lang={lang}/>
  <p className="pharmacy-sheet-note">{t.printed}: {showTime(new Date(),{zone:true})} · {t.shown}: {rows.length} {t.items}{mode==="view"&&filterText?" · "+t.selection+": "+filterText:""}</p>
  <p className="pharmacy-sheet-note">{mode==="level"?t.atLevel:t.noLevel}</p>
  {rows.length===0?<p>{mode==="level"?t.noneAtLevel:t.empty}</p>
   :<div className="pharmacy-sheet-scroll"><table><thead><tr>{head.map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={s(r.batchId)+":"+s(r.locationCode)+":"+i}><td>{med(r.productCode)}</td><td>{s(r.batchNo)}</td><td>{s(r.locationCode)||"—"}</td><td data-num>{qty(s(r.available))||"0"}</td><td data-num>{qty(s(r.reserved))||"0"}</td><td>{s(r.expiryDate)}{expiryNote(r)?" · "+expiryNote(r):""}</td><td>{statusText(r)}</td>{mode==="level"&&<td>{s(r.reorderLevel)}</td>}</tr>)}</tbody></table></div>}
  <PrintFooter model={h} lang={lang}/>
 </article>}</Sheet>;
}
