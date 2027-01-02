/**
 * What a printed paper says, whatever it is: one model for documents, reports, lists, receipts and labels. An area describes its paper with it and hands
 * it to printDocument() (PrintPreview.tsx); the look, the page breaks, the letterhead and the footer are the engine's (print-engine.ts), never the area's.
 */
import type {LetterheadModel,PrintLang} from "./letterhead-model.ts";
import type {Tone} from "./print-colours.ts";

/** Words in one language, or in both. A paper whose words are all given in both can be printed in English, in French, or with both. */
export type Say=string|{en:string;fr:string};
/** The language a paper is printed in. */
export type PaperLang=PrintLang|"both";
export type PrintKind="document"|"report"|"list"|"receipt"|"label";
export type PaperSize="A4"|"A5"|"80mm"|"58mm";
export type Orientation="portrait"|"landscape";
/** A value. Nothing recorded (null or empty) prints as a dash; {blank:true} is a line to fill in by hand. A number is written in the paper's language. */
export type Cell=Say|number|null|undefined|{text:Say|number|null|undefined;/** Bold. */strong?:boolean;/** Smaller words under the value. */note?:Say|null;/** Outside the usual, to be noticed: bold, marked with ! and red (owner, 2 January 2027). A critical value says tone:"critical". */alert?:boolean;/** Struck through: a value that was corrected later. Say the word too, in `note`. */old?:boolean;/** What the value means (print-colours.ts), from its stored state: a coloured box round a word that says the same. */tone?:Tone;
 /** true: an amount or balance below zero, printed in red. false: its minus is no debt (a discount, the insurance part, a difference). Left out: a figure written with its currency, or in a money column, is red when it is below zero. */negative?:boolean}|{blank:true}|/** An empty square to tick by hand. */{box:true};
export type {Tone};
/** Words with a meaning of their own, for a warning or the state of the paper. */
export type Toned={text:Say;tone?:Tone};
/** A column. Without `align`, a column that holds only figures stands right and any other left. `width`: a share of the page in percent, for a drawn form. `nowrap`: kept on one line. `money`: true, amounts, so one below zero is red; false, never. Without it a column is one of money when its heading or a value names a currency. */
export type Column={label:Say;align?:"left"|"right"|"center";width?:number;nowrap?:boolean;money?:boolean};
export type Section=
 /** Names and values, in two columns (one on a roll), for example the facts of a record. */
 |{type:"facts";title?:Say;rows:[Say,Cell][];columns?:1|2}
 /** `empty`: what the paper says when there is no row. `totals`: last rows, in bold. `note`: a line under the table. */
 |{type:"table";title?:Say;columns:(Say|Column)[];rows:Cell[][];totals?:Cell[][];empty?:Say;note?:Say;
   /** Headings between the rows: each stands before row `before` (0 = the first) and stays with it. */groups?:{before:number;label:Say}[];
   /** What the coloured words mean, above the table. */legend?:{tone:Tone;text:Say}[];
   /** A sheet to fill in by hand: higher rows, a box round every cell. */byHand?:boolean;
   /** A list to verify by hand: rows high enough to write in, a line round every cell. */check?:boolean}
 /** A new line starts a new paragraph. */
 |{type:"text";title?:Say;text:Say}
 /** The key figures of a report, side by side. */
 |{type:"figures";title?:Say;items:{label:Say;value:Cell;note?:Say|null}[]}
 /** One measure over a few groups or days. A missing value stays a gap. `kind`: bars (default) or a line for a course over time. */
 |{type:"chart";title:Say;kind?:"bars"|"line";/** The figures are amounts: one below zero is red. */money?:boolean;points:{label:Say;value:number|null;/** What this part means; its label or `said` says the same in words. */tone?:Tone;/** The value in words, when it is not the plain number. */said?:Say}[];
   /** A second measure of the same unit, for example the period before: its `name`, and the name of the first (`firstName`) for the key. */other?:{name:Say;firstName:Say;values:(number|null)[]}}
 /** Sums at the right, under a table; it stays on one page with the last rows of that table. */
 |{type:"totals";title?:Say;rows:{label:Say;value:Cell;strong?:boolean}[]}
 |{type:"notes";title?:Say;items:Say[]}
 /** Markup an area drew itself (a partograph, a barcode, a body chart). It is escaped already by the area; scripts never run in the print frame.
  *  Each outer element stays whole on one page. `html`: one for all, or one for each language. `css`: its own rules, under a class of its own. */
 |{type:"drawing";title?:Say;html:string|Record<PaperLang,string>;css?:string}
 /** What follows starts on a new sheet with the whole letterhead: one slip for each person, for example. */
 |{type:"sheet";/** With a title of its own: another list in the same print, with its own title box, warnings and running head. */title?:Say;number?:string|null;status?:Say|Toned|null;warnings?:(Say|Toned)[]}
 /** Places to sign in the middle of a print, for example at the end of each list. They stay with the last rows before them. */
 |{type:"signs";signs:Sign[]};
/** A place to sign. With a name it shows who signed and when; without one it is an empty line to sign by hand. */
export type Sign={label:Say;name?:string|null;at?:Say|null;/** Under the empty line; "Name, signature, date" when absent. */hint?:Say;/** Lines to fill in by hand, each after its word. Always printed, whatever the hospital chose for empty signature lines. */lines?:Say[]};
/** How this print is recorded (print-release.ts): the service counts the copies and gives the check code. */
export type PrintRecordOf={kind:string;ref?:string|null;version?:number;title?:string|null;purpose?:string|null};

export type PrintDoc={
 kind:PrintKind;title:Say;
 /** The department the paper comes from ("Pharmacy"), under the title; on a label under the name of the hospital. */department?:Say|null;
 number?:string|null;/** Already in hospital time. */date?:string|null;
 /** More lines beside the title, after the number and the date. */
 meta?:[Say,Cell][];
 /** The patient, or whom the paper is about. The first two values stand again on every following page, so a loose page is never without its patient. */
 subject?:[Say,Cell][];
 /** Report and list: the period, and the filters the reader had chosen. */
 period?:Say|null;filters?:Say[];
 /** Not final, not released, confidential: printed in a box above the content, in the colour of attention unless it says another meaning. */
 warnings?:(Say|Toned)[];
 /** A word under the title box, for example "Working copy"; with a tone when the state has a meaning (cancelled: "off"). */
 status?:Say|Toned|null;
 /** Large pale words across each page, and the same in full ink in its foot: "DUPLICATA · DUPLICATE", "DRAFT". */
 mark?:string|null;
 /** Puts the duplicate mark on the second and later recorded copies. */
 markCopies?:boolean;
 sections:Section[];
 /** "standard": the two drawn boxes (Prepared by; Signature and stamp). */
 signs?:Sign[]|"standard";
 /** All words are given in both languages. */
 bilingual?:boolean;
 paper?:PaperSize;orientation?:Orientation;/** Size of a label, in millimetres. */label?:{width:number;height:number};
 /** The hospital's own letterhead is left out (a label, a form of the health authority with its own head). */
 plain?:boolean;
 /** Only the sections: no title, no letterhead, no footer (a wall poster, a door card, a card with its own drawing). */
 bare?:boolean;
 /** How the print is recorded. Without it the kind of the paper and the day are used. "stored": the copy was numbered and recorded before.
  * "none": printed by someone who has no staff account (a patient, a visitor), so there is nobody to record it for: no copy number and no check code. */
 record?:PrintRecordOf|"stored"|"none";
 copyNumber?:number|null;checkCode?:string|null;verifyUrl?:string|null;
 /** Who printed, when the area knows it; else the signed-in person's own staff name. */
 printedBy?:string|null;
 /** When it was printed, for a copy the service keeps: already in hospital time. */printedAt?:string|null;
 /** A stored copy: its words are in this language only, and the paper opens in it. */
 lang?:PaperLang;
 /** A stored copy: the hospital's name, address, numbers and image (logo or seal) as they stood when it was made. They replace today's. */
 issuer?:Partial<Pick<LetterheadModel,"name"|"altName"|"address"|"phone"|"email"|"taxNumber"|"licenceNumber"|"emblem"|"seal">>;
 /** More lines in the footer: a legal notice, the number and code of a stored copy to type. */
 footLines?:string[];
 /** A paper without any patient that leaves the hospital (an order to a supplier): no line about medical information. Its print is recorded and carries its code all the same. */
 business?:boolean;
 /** Name of the file when it is saved as PDF; the title when absent. */
 file?:string;
};

/** Words in the paper's language. Both: French first, as on the drawing. */
export function words(v:Say|null|undefined,lang:PaperLang,between=" / "):string{
 if(v===null||v===undefined)return "";
 if(typeof v==="string")return v;
 return lang==="en"?v.en:lang==="fr"||v.fr===v.en||!v.en?v.fr:v.fr?v.fr+between+v.en:v.en;
}
/** The words and the meaning of something that may carry one. */
export const toned=(v:Say|Toned):Toned=>typeof v==="object"&&"text" in v?v:{text:v};
/** A figure as it is written in the paper's language, with spaces that never break. */
export const figure=(n:number,lang:PaperLang):string=>new Intl.NumberFormat(lang==="en"?"en-GB":"fr-FR",{maximumFractionDigits:2}).format(n).replace(/[\u202f ]/g,"\u00a0");
const isPlain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
/** One paper from the same paper made in English and in French: words that differ are kept in both. Two papers of another shape cannot be joined, and the
 *  English one is kept as it is (`bilingual` stays off, so the preview offers no other language). */
export function inBoth(en:PrintDoc,fr:PrintDoc):PrintDoc{
 let same=true;
 const join=(a:unknown,b:unknown):unknown=>{
  if(typeof a==="string"&&typeof b==="string")return a===b?a:{en:a,fr:b};
  if(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length)return a.map((x,i)=>join(x,b[i]));
  if(isPlain(a)&&isPlain(b)&&Object.keys(a).join()===Object.keys(b).join())return Object.fromEntries(Object.keys(a).map(k=>[k,FIXED.has(k)?a[k]:join(a[k],b[k])]));
  if(a!==b)same=false;
  return a;
 };
 const out=join(en,fr) as PrintDoc;
 return same?{...out,bilingual:true}:en;
}
/** Not words of the paper: they are never written twice. */
const FIXED=new Set(["type","kind","tone","align","paper","orientation","html","css","number","date","record","file","mark","printedBy","printedAt","lang","checkCode","verifyUrl"]);
