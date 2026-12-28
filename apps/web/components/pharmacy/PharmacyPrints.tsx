"use client";
/**
 * The dispense label and the restock list of the older pharmacy pages, in the one print preview (components/print). Both print only what the pharmacy
 * service already returned for the rows shown: nothing is looked up, invented or suggested here. The dispense label has no dosing, frequency or storage
 * wording; a detail the record does not carry is left out, never filled in.
 */
import {useMemo} from "react";
import {showTime} from "../../lib/facility-profile";
import {PrintPreview} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import type {PrintDoc} from "../print/print-doc";
import {staffName,useStaffNames} from "../notes/use-staff-names";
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
const now=()=>showTime(new Date().toISOString(),{zone:true});
/** The page builds these papers anew at each drawing: one is laid out again only when its words changed. */
function Shown({doc,lang,onClose}:{doc:PrintDoc;lang:Lang;onClose:()=>void}){
 const said=JSON.stringify(doc),kept=useMemo(()=>JSON.parse(said) as PrintDoc,[said]);
 return <PrintPreview doc={kept} lang={lang} onClose={onClose}/>;
}
/** The label of one dispense, 100 × 75 mm. */
export function LabelSheet({d,lang,patient,medicine,onClose}:{d:Row;lang:Lang;patient:string;medicine:string;onClose:()=>void}){
 const t=PRINT_TEXT[lang],staff=useStaffNames(),printed=useMemo(now,[]);
 const fields=labelFields(d,lang,{patient,medicine,who:id=>staffName(staff,id,lang)});
 return <Shown lang={lang} onClose={onClose} doc={{kind:"label",label:{width:100,height:75},title:t.labelTitle,record:{kind:"PHARMACY_LABEL",ref:s(d.dispenseId),title:t.labelTitle},
  sections:[{type:"facts",rows:[...fields.map(([k,v]):[string,{text:string;strong:boolean}]=>[k,{text:v,strong:k===t.medicine||k===t.patient}]),[t.printed,printed]]},{type:"text",text:t.labelNote}]}}/>;
}
/** The stock or restock list on paper, with the same filter as the screen. */
export function ManifestSheet({all,view,lang,filterText,med,expiryNote,statusText,onClose}:{all:Row[];view:Row[];lang:Lang;filterText:string;med:(code:unknown)=>string;expiryNote:(r:Row)=>string;statusText:(r:Row)=>string;onClose:()=>void}){
 const t=PRINT_TEXT[lang],printed=useMemo(now,[]),{mode,rows}=restockRows(all,view),level=mode==="level";
 return <Shown lang={lang} onClose={onClose} doc={docFromList({title:t.listTitle,filters:!level&&filterText?[t.selection+": "+filterText]:undefined,count:t.shown+": "+rows.length+" "+t.items+". "+(level?t.atLevel:t.noLevel),
  columns:[t.product,t.batch,t.location,t.available,t.reserved,t.expiry,t.status,...(level?[t.level]:[])],empty:level?t.noneAtLevel:t.empty,
  rows:rows.map(r=>[{text:med(r.productCode),strong:true},s(r.batchNo),s(r.locationCode),qty(s(r.available))||"0",qty(s(r.reserved))||"0",{text:s(r.expiryDate),note:expiryNote(r)||null},statusText(r),...(level?[s(r.reorderLevel)]:[])]),
  record:{kind:"PHARMACY_MANIFEST"},more:{date:printed}})}/>;
}
