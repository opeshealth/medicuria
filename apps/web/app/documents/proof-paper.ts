/** A template of the hospital's documents as a paper of the print engine: blank or with sample values, always marked as not valid. */
import type {Cell,PrintDoc,Section} from "../../components/print/print-doc";

export type ProofField={label:string;/** Absent: a blank line to fill in. */value?:string|null;/** A table: its columns, and its rows; without rows it is blank. */columns?:string[];rows?:string[][]};
export type ProofSection={title:string;fields:ProofField[]};
export const PROOF_MARK={sample:{en:"SAMPLE · NOT VALID",fr:"MODÈLE · NON VALIDE"},preview:{en:"PREVIEW · NOT VALID",fr:"APERÇU · NON VALIDE"}};
const BLANK_ROWS=3,MANY_COLUMNS=7,LONG=90;

/** The fields of the sections in their order: short ones as names and values, a table as a table, a long text under its own heading. */
export function proofSections(all:ProofSection[]):Section[]{
 return all.flatMap(s=>{
  const out:Section[]=[];let facts:[string,Cell][]=[],title:string|undefined=s.title;
  const name=(own?:string)=>{const t=title;title=undefined;return [t,own].filter(Boolean).join(" · ")||undefined;};
  const flush=()=>{if(facts.length)out.push({type:"facts",title:name(),rows:facts});facts=[];};
  for(const f of s.fields){
   if(f.columns){flush();out.push({type:"table",title:name(f.label),columns:f.columns.map(label=>({label,align:"left"})),rows:f.rows??Array.from({length:BLANK_ROWS},()=>f.columns!.map(():Cell=>({blank:true}))),byHand:!f.rows});}
   else if(f.value&&(f.value.length>LONG||f.value.includes("\n"))){flush();out.push({type:"text",title:name(f.label),text:f.value});}
   else facts.push([f.label,f.value?f.value:{blank:true}]);
  }
  flush();
  return out;
 });
}
export type Proof={id:string;title:string;lang:"en"|"fr";media:string;sections:Section[];kind?:keyof typeof PROOF_MARK;/** Beside the title, for example the reference and the version. */meta?:[string,string][];warnings:string[];status?:string|null;number?:string|null;signs?:PrintDoc["signs"];record?:PrintDoc["record"]};
/** The paper of a template. Cards and labels are proofed on a sheet of A5: nothing real is ever printed from here. */
export function proofPaper({id,title,lang,media,sections,kind="sample",meta,warnings,status,number,signs,record}:Proof):PrintDoc{
 const receipt=media.startsWith("receipt"),small=/^(a5|label|card)/.test(media),wide=/landscape/.test(media)||sections.some(s=>s.type==="table"&&s.columns.length>=MANY_COLUMNS);
 const mark=PROOF_MARK[kind],other=lang==="fr"?"en":"fr";
 return {kind:receipt?"receipt":"document",title,number,meta,warnings,status,mark:mark[lang]+" / "+mark[other],sections,signs,record:record??{kind:"TEMPLATE_PROOF",ref:id,title},
  paper:receipt?"80mm":small&&!wide?"A5":"A4",orientation:wide&&!receipt?"landscape":"portrait"};
}
