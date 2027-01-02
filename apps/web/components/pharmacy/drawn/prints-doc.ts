/**
 * The pharmacy papers of prints-data.ts as papers of the one print preview (components/print): what each is (report, list, form, receipt, label), its
 * size, and where its words stand. The rows are those of docTable; nothing is added or left out.
 */
import type {Cell,Column,PrintDoc,PrintKind,Say,Section} from "../../print/print-doc";
import {escapeText} from "../../print/print-text";
import {showDay} from "../../record-detail/medicine-links.mjs";
import {docMeta,docRecord,docReference,docTable,shelfLines,type DocData,type DocId} from "./prints-data";

const KIND:Record<DocId,PrintKind>={label:"label",shelf:"label",slip:"receipt",restock:"list",calllist:"list",countsheet:"list",daily:"report",partial:"report",controlled:"report",moves:"report",expiry:"report",problems:"report",variance:"report",destroyed:"document",rxsheet:"document",drugsheet:"document"};
/** "Médicament · Medicine": the French and the English word, so a paper in one language shows one of them. Anything else stays as it is. */
export const twoWords=(v:string):Say=>{const x=v.split(" · ");return x.length===2?{fr:x[0],en:x[1]}:v;};
/** Every pharmacy paper names the department it comes from. */
const PHARMACY:Say={fr:"Pharmacie",en:"Pharmacy"};
const row=(r:string[],byHand:boolean):Cell[]=>r.map(c=>c===""?byHand?{blank:true}:null:c);
const drawn=(html:string):Section=>({type:"drawing",html});

/** A 100 × 75 mm label for a medicine box: who it is for, the medicine, how to take it, who gave it. */
export function medicineLabel(x:{patient?:string|null;facts:[string,string][];how?:{title:string;lines:string[]}|null;notes?:string[];/** Said first, in bold: a copy, a medicine not handed over yet. */warnings?:string[];ref?:string|null;record:string}):PrintDoc{
 return {kind:"label",label:{width:100,height:75},title:{fr:"Étiquette de dispensation",en:"Dispensing label"},department:PHARMACY,bilingual:true,
  sections:[...(x.warnings??[]).map(w=>drawn(`<p style="border:1.5px solid;padding:1px 6px;font-weight:700">${escapeText(w)}</p>`)),
   ...(x.patient?[drawn(`<p style="font-size:15px;font-weight:700">${escapeText(x.patient)}</p>`)]:[]),
   {type:"facts",rows:x.facts.map(([k,v],i):[Say,Cell]=>[twoWords(k),i?v:{text:v,strong:true}])},
   ...(x.how?[drawn(`<p style="font-weight:700">${escapeText(x.how.title)}</p>`+x.how.lines.map(l=>`<p style="font-size:13px">${escapeText(l)}</p>`).join(""))]:[]),
   ...(x.notes??[]).map(n=>drawn(`<p style="font-size:9.5px">${escapeText(n)}</p>`))],
  record:{kind:x.record,ref:x.ref,title:"Dispensing label"}};
}
/** Several medicine labels as ONE print job: each label on a sheet of its own (the engine starts a new label at every "sheet"), in the order given.
 *  A label that could not be read keeps its sheet and says so with the reference of its supply, so no box leaves without anyone noticing. */
export function labelsDoc(labels:{id:string;doc:PrintDoc|null}[]):PrintDoc{
 const first=labels.find(l=>l.doc)?.doc;
 const unread=(id:string)=>drawn(`<p style="border:1.5px solid;padding:1px 6px;font-weight:700">Étiquette non lue · Label not read</p><p style="font-size:13px">Réf. ${escapeText(id.slice(0,8).toUpperCase())}</p><p style="font-size:9.5px">Imprimez-la depuis la dispensation · Print it from the dispense</p>`);
 return {kind:"label",label:first?.label??{width:100,height:75},title:{fr:"Étiquette de dispensation",en:"Dispensing label"},department:PHARMACY,bilingual:true,
  sections:labels.flatMap((l,i):Section[]=>[...(i?[{type:"sheet"} as Section]:[]),...(l.doc?l.doc.sections:[unread(l.id)])]),
  record:{kind:"PHARMACY_LABELS",ref:labels[0]?.id,title:"Dispensing labels"}};
}
/** One paper. printed: how often it was printed in this session; from the second print it says so. */
export function pharmacyDoc(id:DocId,d:DocData,printed:number):PrintDoc{
 const meta=docMeta(id),table=docTable(id,d),reference=docReference(id,d),kind=("PHARMACY_"+id).toUpperCase(),ref=docRecord(id,d);
 const copy=printed>0?"DUPLICATA · DUPLICATE #"+printed:null,today=showDay(d.today),title:Say={fr:meta.fr,en:meta.en};
 const foot=[meta.code,reference&&"N° "+reference,today].filter(Boolean).join(" · ");
 if(id==="label")return medicineLabel({patient:table.lead,facts:table.rows.length?table.head.map((h,i)=>[h,table.rows[0][i]]):[["Médicament · Medicine","Néant · None"]],
  how:table.second?{title:table.second.head[0],lines:table.second.rows.map(r=>r[0])}:null,notes:[...(table.note?[table.note]:[]),foot],warnings:[copy,table.banner].filter((x):x is string=>!!x),ref,record:kind});
 if(id==="shelf"){
  const shelf=shelfLines(d),[name,...rest]=shelf.lines;
  return {kind:"label",label:{width:100,height:75},title,department:PHARMACY,bilingual:true,record:{kind,ref,title:meta.en},
   sections:[drawn(`${copy?`<p style="border:1.5px solid;padding:1px 6px;font-weight:700">${escapeText(copy)}</p>`:""}<p style="font-size:19px;font-weight:800;line-height:1.2">${escapeText(shelf.headline)}</p><p style="font-size:16px;font-weight:700">${escapeText(name??"")}</p>${rest.map(l=>`<p style="font-size:15px">${escapeText(l)}</p>`).join("")}<p style="font-size:9.5px">${escapeText(foot)}</p>`)]};
 }
 const byHand=id==="countsheet"||id==="calllist";
 const columns=(head:string[]):Column[]=>head.map(h=>({label:twoWords(h)}));
 const sections:Section[]=[...(table.figures?[{type:"figures" as const,items:table.figures.map(([label,value])=>({label:twoWords(label),value}))}]:table.lead&&!table.period?[{type:"text" as const,text:table.lead}]:[]),
  ...[table,...(table.second?[table.second]:[])].map((x):Section=>({type:"table",title:x.title&&twoWords(x.title),columns:columns(x.head),rows:x.rows.map(r=>row(r,byHand)),empty:{fr:"Néant",en:"None"},...(byHand?{byHand:true}:{})})),
  ...(table.note?[{type:"text" as const,text:twoWords(table.note)}]:[])];
 return {kind:KIND[id],title,department:PHARMACY,bilingual:true,number:reference||null,date:today,meta:[["Code",meta.code]],period:table.period,subject:table.subject?.map(([k,v]):[Say,Cell]=>[twoWords(k),v]),
  sections,mark:copy?"DUPLICATA · DUPLICATE":null,status:[copy,table.banner].filter(Boolean).join(" · ")||null,paper:meta.paper==="80mm"?"80mm":meta.paper==="A5"?"A5":"A4",
  ...(meta.paper==="A5"?{orientation:"portrait" as const}:{}),...(meta.paper==="80mm"?{}:{signs:"standard" as const}),record:{kind,ref,title:meta.en}};
}
