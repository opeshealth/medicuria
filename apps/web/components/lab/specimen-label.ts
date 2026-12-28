/**
 * Specimen label for the bench printer: patient name with a second identifier (the record number, as on the patient banner), test names,
 * specimen type, collection time, the collector (the signed-in person when known, otherwise a line to initial at the bedside) and the accession
 * as a Code 39 barcode (ISO 15189 / CLSI GP33: two identifiers, collection time and collector on every primary sample). Code 39 needs no
 * check digit and covers every accession character (A-Z, 2-9), so any plain label printer or office printer can produce it. The label is
 * built in the browser from data the signed-in user already read; the one print preview shows and prints it (print-specimen-label.ts), nothing is stored.
 */
import type {PrintDoc,Section} from "../print/print-doc.ts";
const CODE39:Record<string,string>={
 "0":"nnnwwnwnn","1":"wnnwnnnnw","2":"nnwwnnnnw","3":"wnwwnnnnn","4":"nnnwwnnnw","5":"wnnwwnnnn","6":"nnwwwnnnn","7":"nnnwnnwnw","8":"wnnwnnwnn","9":"nnwwnnwnn",
 A:"wnnnnwnnw",B:"nnwnnwnnw",C:"wnwnnwnnn",D:"nnnnwwnnw",E:"wnnnwwnnn",F:"nnwnwwnnn",G:"nnnnnwwnw",H:"wnnnnwwnn",I:"nnwnnwwnn",J:"nnnnwwwnn",
 K:"wnnnnnnww",L:"nnwnnnnww",M:"wnwnnnnwn",N:"nnnnwnnww",O:"wnnnwnnwn",P:"nnwnwnnwn",Q:"nnnnnnwww",R:"wnnnnnwwn",S:"nnwnnnwwn",T:"nnnnwnwwn",
 U:"wwnnnnnnw",V:"nwwnnnnnw",W:"wwwnnnnnn",X:"nwnnwnnnw",Y:"wwnnwnnnn",Z:"nwwnwnnnn","*":"nwnnwnwnn"
};
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] as string));
/** SVG bars for the text, or null when a character cannot be encoded (the label then shows the accession in words only). */
function code39Svg(text:string):string|null{
 const chars=("*"+text.toUpperCase()+"*").split("");
 if(chars.some(c=>!CODE39[c]))return null;
 let x=0,bars="";const narrow=2,wide=5;
 chars.forEach((c,ci)=>{
  CODE39[c].split("").forEach((e,i)=>{const w=e==="w"?wide:narrow;if(i%2===0)bars+=`<rect x="${x}" y="0" width="${w}" height="46"/>`;x+=w;});
  if(ci<chars.length-1)x+=narrow;
 });
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} 46" width="${x}" height="46" role="img" aria-label="${esc(text)}" fill="#000">${bars}</svg>`;
}
export type LabelData={accession:string;patient:string;recordNo:string;tests:string;type:string;collectedAt:string;collector?:string;lang:"en"|"fr";recollect?:boolean};
const CSS=".lab-tube{width:66mm;margin:2mm;font:10px/1.2 Arial,sans-serif}.lab-tube .n{font-weight:700;font-size:13px}.lab-tube .a{font:700 14px/1.2 'Courier New',monospace;letter-spacing:.08em;text-align:center}.lab-tube .b{text-align:center;margin:2px 0}.lab-tube .b svg{width:62mm;height:10mm}.lab-tube .r{font-weight:700;border:1px solid #000;display:inline-block;padding:0 3px}";
/** The words and the barcode of one label. */
export function labelMarkup(d:LabelData):string{
 const fr=d.lang==="fr",svg=code39Svg(d.accession);
 return `<div class="lab-tube"><div class="n">${esc(d.patient)}</div><div>${fr?"N° dossier":"Record no."} ${esc(d.recordNo)}</div><div>${esc(d.tests)} · ${esc(d.type)}</div><div>${fr?"Prélevé":"Collected"} ${esc(d.collectedAt)} · ${fr?"par":"by"} ${d.collector?esc(d.collector):"________"}</div>${d.recollect?`<div class="r">${fr?"NOUVEAU PRÉLÈVEMENT":"RECOLLECTION"}</div>`:""}<div class="b">${svg??""}</div><div class="a">${esc(d.accession)}</div></div>`;
}
/** The labels of one print, one for each tube: 70 × 40 mm, as the bench printer takes them. */
export function labelDoc(labels:LabelData[]):PrintDoc{
 const fr=labels[0]?.lang==="fr";
 return {kind:"label",label:{width:70,height:40},bare:true,title:fr?"Étiquette d’échantillon":"Specimen label",
  sections:labels.flatMap((d,i):Section[]=>[...(i?[{type:"sheet" as const}]:[]),{type:"drawing",html:labelMarkup(d),css:i?undefined:CSS}]),
  record:{kind:"LAB_SPECIMEN_LABEL",ref:labels.map(d=>d.accession).join("_").slice(0,120),title:"Specimen label"}};
}
