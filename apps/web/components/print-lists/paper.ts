/** The paper of a printable list, for the one print engine (components/print): what it covers, the lines numbered through, the meaning of its colours, notes. */
import type {Cell as PaperCell,PrintDoc,Say,Section,Sign} from "../print/print-doc.ts";
import {DASH} from "./read.ts";
import type {Bi,Cell,Col,Lang,Sheet} from "./types.ts";

export const cellText=(c:Cell):string=>c===null||c===undefined||c===""?DASH:typeof c==="object"?c.text||DASH:String(c);
export const countRows=(s:Sheet):number=>s.sections.reduce((n,x)=>n+x.rows.length,0);
/** Columns whose figures are quantities or amounts: below zero they are red. A target of a control or a temperature is not one. */
const COUNTED=/quantity|stock|available|balance|amount|price|value|total|\bleft\b|difference|reserved|on hand|on the shelf|paid|owed|\bdue\b/i;
const MINUS=/^[-−–]\s?\d/;
const onPaper=(c:Cell,col:Col):PaperCell=>{
 const less=typeof c==="number"?c<0:col.align==="right"&&COUNTED.test(col.label[0])&&MINUS.test(cellText(c));
 if(c&&typeof c==="object")return {text:c.text||DASH,strong:c.bold,tone:c.tone,...(less&&!c.tone?{negative:true}:{})};
 return less?{text:typeof c==="number"?c:cellText(c),negative:true}:cellText(c);
};
/** The words of a copy to verify by hand. */
const VERIFY={title:["Verification copy","Exemplaire de vérification"],correct:["Correct","Correct"],correction:["Correction","Correction"],by:["Checked by","Vérifié par"],second:["Second check by","Deuxième vérification par"],
 how:["Tick the square when the line is right. Strike through what is wrong and write the right value under “Correction”. Add what is missing under the table.","Cochez la case si la ligne est juste. Barrez ce qui est faux et écrivez la bonne valeur sous « Correction ». Ajoutez sous le tableau ce qui manque."]} satisfies Record<string,Bi>;
const LINES:Bi[]=[["Name","Nom"],["Job","Fonction"],["Date","Date"],["Signature","Signature"]];
/** Shares of the width, in percent, of the two columns to write in. */
const CORRECT=7,CORRECTION=17;
const verifySigns=(i:0|1):Sign[]=>[VERIFY.by,VERIFY.second].map(x=>({label:x[i],lines:LINES.map(l=>l[i])}));
const warningsOf=(s:Sheet)=>s.alerts?.length?s.alerts.map(text=>({text,tone:"critical" as const})):undefined;
/** The parts of one list. check: with the columns, the room and the boxes to verify it by hand. */
function listSections(sheet:Sheet,check:boolean,lang:Lang):Section[]{
 const rows:PaperCell[][]=[],groups:{before:number;label:string}[]=[],i=lang==="fr"?1:0;
 // The numbering runs through the groups.
 for(const s of sheet.sections){if(s.title&&s.rows.length)groups.push({before:rows.length,label:s.title+(sheet.plainGroups?"":" ("+s.rows.length+")")});
  for(const r of s.rows)rows.push([rows.length+1,...sheet.cols.map((c,k)=>{const v=r[k];return check&&v&&typeof v==="object"&&v.write?"\u00a0":onPaper(v,c);}),...(check?[{box:true as const},"\u00a0"]:[])]);}
 const share=check?(100-CORRECT-CORRECTION)/100:1,width=(w?:string)=>w&&/%$/.test(w)?Math.round(parseFloat(w)*share*100)/100:undefined;
 const notes:Section[]=sheet.notes?.length?[{type:"notes",items:sheet.notes}]:[];
 return [...(sheet.facts?.length?[{type:"facts" as const,rows:sheet.facts}]:[]),...(check?[{type:"text" as const,text:VERIFY.how[i]},...notes]:[]),
  {type:"table",columns:[{label:i?"N°":"No.",align:"right",nowrap:true},...sheet.cols.map(c=>({label:c.label[i],align:c.align??"left" as const,width:width(c.width),nowrap:c.nowrap})),
    ...(check?[{label:VERIFY.correct[i],align:"center" as const,width:CORRECT},{label:VERIFY.correction[i],align:"left" as const,width:CORRECTION}]:[])],
   rows,groups,legend:sheet.legend,byHand:sheet.blank,...(check?{check:true}:{}),
   ...(rows.length&&!sheet.plainGroups?{note:(i?"Total : ":"Total: ")+rows.length+(i?rows.length<2?" ligne":" lignes":rows.length===1?" line":" lines")}:{}),
   empty:i?"Rien n’est encore enregistré dans cette liste.":"Nothing is recorded in this list yet."},
  ...(check?[{type:"signs" as const,signs:verifySigns(i)}]:notes)];
}

export function listPaper({sheet,title,id,reference,date,lang,landscape,signs,check=false}:{sheet:Sheet;title:string;/** The list, for the record of its prints. */id:string;reference:string;date:string;lang:Lang;landscape?:boolean;signs?:boolean;/** A copy to verify by hand. */check?:boolean}):PrintDoc{
 const word=VERIFY.title[lang==="fr"?1:0],name=title+(check?" · "+word:"");
 return {kind:"list",title,number:reference,date,sections:listSections(sheet,check,lang),...(landscape?{orientation:"landscape" as const}:{}),signs:signs&&!check?"standard":undefined,file:name+" "+reference,
  ...(check?{status:word,paper:"A4" as const}:{}),warnings:warningsOf(sheet),record:{kind:"LIST_"+id.toUpperCase().replace(/[^A-Z0-9]/g,"_").slice(0,42),ref:reference,title:name+" "+reference}};
}

/** One list of a print of several: its sheet, or why it is not there, in words. */
export type Part={id:string;title:string;group:string;reference:string;landscape?:boolean;/** What was chosen for this list, e.g. the ward: said on the cover and above the list. */choice?:string}&({sheet:Sheet}|{reason:string});
/** Several lists as one print: a cover that names every list asked for, then each list from a new sheet with its own title. One that could not be read is named, never printed as empty. */
export function togetherPaper({parts,reference,date,lang,check}:{parts:Part[];reference:string;date:string;lang:Lang;check:boolean}):PrintDoc{
 const i=lang==="fr"?1:0,t=(en:string,fr:string)=>i?fr:en,status:Say|undefined=check?VERIFY.title[i]:undefined;
 const read=parts.filter((p):p is Extract<Part,{sheet:Sheet}>=>"sheet" in p),missing=parts.length-read.length,lines=read.reduce((n,p)=>n+countRows(p.sheet),0);
 const title=t("Lists of the hospital","Listes de l’hôpital"),name=title+(check?" · "+VERIFY.title[i]:"");
 const cover:Section[]=[{type:"facts",rows:[[t("Lists asked for","Listes demandées"),parts.length],[t("Lists in this print","Listes imprimées ici"),read.length],[t("Lines in all","Lignes en tout"),lines],[t("Lists not printed","Listes non imprimées"),missing?{text:missing,tone:"urgent"}:0]]},
  {type:"table",title:t("What this print holds","Contenu de cette impression"),columns:[{label:t("No.","N°"),align:"right",nowrap:true},{label:t("List","Liste"),width:33},{label:t("Department","Service"),width:20},{label:t("Reference","Référence"),width:18},{label:t("Lines","Lignes"),align:"right",width:7},{label:t("State","État"),width:18}],
   rows:parts.map((p,k):PaperCell[]=>"sheet" in p?[k+1,{text:p.title+(p.choice?" ("+p.choice+")":""),strong:true},p.group,p.reference,countRows(p.sheet),p.sheet.alerts?.length?{text:t("Printed, not complete","Imprimée, incomplète"),tone:"urgent"}:t("Printed","Imprimée")]
    :[k+1,{text:p.title,strong:true},p.group,null,null,{text:t("Not printed. ","Non imprimée. ")+p.reason,tone:"critical"}])}];
 return {kind:"list",title,number:reference,date,status,...(check?{paper:"A4" as const}:{}),...(read.some(p=>p.landscape)?{orientation:"landscape" as const}:{}),file:name+" "+reference,
  warnings:missing?[{text:t(missing===1?"One list is not in this print. It is named below.":missing+" lists are not in this print. They are named below.",missing===1?"Une liste manque dans cette impression. Elle est nommée ci-dessous.":missing+" listes manquent dans cette impression. Elles sont nommées ci-dessous."),tone:"critical"}]:undefined,
  sections:[...cover,...read.flatMap((p):Section[]=>[{type:"sheet",title:p.title+(p.choice?" · "+p.choice:""),number:p.reference,status,warnings:warningsOf(p.sheet)},...listSections(p.sheet,check,lang)])],
  record:{kind:"LIST_SET",ref:reference,title:name+" "+reference}};
}
