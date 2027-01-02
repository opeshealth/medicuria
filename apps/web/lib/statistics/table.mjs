// The flat statistics table: the single source of the screen table, the CSV, the XLSX and the printout, so that they always agree.
// Pure functions, no browser or framework imports (tests/statistics_data_layer.test.mjs).

import {currencyNameNow} from "../currency-words.ts";

/**
 * @typedef {import("./types").StatResponse} StatResponse
 * @typedef {import("./types").FlatRow} FlatRow
 * @typedef {import("./types").FlatTable} FlatTable
 * @typedef {import("./types").Agreement} Agreement
 * @typedef {import("./types").Difference} Difference
 */

/** Breakdown keys in the order of the contract; this is the order of the breakdown text and of the breakdown columns. */
export const BREAKDOWN_KEYS=Object.freeze(["service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem","modality","priority","product","unit","currency","payer","facility","status","date","rank"]);
/** The fixed columns before and after the breakdown columns. */
export const LEAD_COLUMNS=Object.freeze(["facility","periodStart","periodEnd","cutoff","area","indicatorKey","indicator","breakdown"]);
export const TAIL_COLUMNS=Object.freeze(["value","numerator","denominator","unit","counts","status","note"]);
const DIM="breakdown.";

const LABELS={
 OBSERVED:{en:"Recorded",fr:"Enregistré"},
 MISSING:{en:"Missing",fr:"Manquant"},
 NOT_APPLICABLE:{en:"Not applicable",fr:"Sans objet"},
 UNDEFINED:{en:"Undefined",fr:"Non défini"},
 NOT_CAPTURED:{en:"Not captured",fr:"Non saisi"}
};
const REASONS={
 NO_SOURCE_FIELD:{en:"Not recorded anywhere in the software",fr:"Non enregistré dans le logiciel"},
 RESTRICTED_SOURCE:{en:"Recorded, but protected from facility-wide reading",fr:"Enregistré, mais non consultable à l'échelle de la formation sanitaire"},
 MODULE_DISABLED:{en:"Module not enabled",fr:"Module non activé"},
 NEEDS_HOSPITAL_DEFINITION:{en:"Needs a list or rule approved by the hospital",fr:"Liste ou règle à faire approuver par l'hôpital"}
};

/** The words for a status. An unknown status reads as missing: it is never shown as a figure. @param {string} status @param {string} lang @returns {string} */
export function statusLabel(status,lang){
 const l=Object.hasOwn(LABELS,status)?LABELS[status]:LABELS.MISSING;
 return lang==="fr"?l.fr:l.en;
}
/** The words for the reason an indicator is not captured (the `note` of a NOT_CAPTURED row). @param {string} reason @param {string} lang @returns {string} */
export function reasonLabel(reason,lang){
 if(!Object.hasOwn(REASONS,reason))return String(reason??"");
 return lang==="fr"?REASONS[reason].fr:REASONS[reason].en;
}

const text=v=>v===null||v===undefined?"":String(v);

const PARTIAL="PARTIAL_WARDS";
const NOTES={
 PAPER_REGISTER:{en:"From the paper register",fr:"Repris du registre papier"},
 PAPER_REGISTER_UNREVIEWED:{en:"From the paper register, not yet reviewed",fr:"Repris du registre papier, pas encore vérifié"}
};
/** A facility total that lacks wards: the number of wards is not known, it is one, or it is `n`. */
const PARTIAL_WORDS={
 en:{some:"Partial: some wards not yet reported",one:"Partial: 1 ward not yet reported",many:n=>"Partial: "+n+" wards not yet reported"},
 fr:{some:"Partiel : des unités n'ont pas encore transmis leurs totaux",one:"Partiel : 1 unité n'a pas encore transmis ses totaux",many:n=>"Partiel : "+n+" unités n'ont pas encore transmis leurs totaux"}
};
/** The note of a figure row (lib/statistics/paper.mjs): a total entered from a paper register, or a facility total that lacks the wards that have not sent theirs. */
function figureNote(row,status){
 if(status==="OBSERVED"&&row.source==="PAPER_REGISTER")return row.reviewed===true?"PAPER_REGISTER":"PAPER_REGISTER_UNREVIEWED";
 if(row.partial===true)return Number.isInteger(row.notSubmitted)&&row.notSubmitted>0?PARTIAL+":"+row.notSubmitted:PARTIAL;
 return "";
}
/**
 * The words for the `note` of a flat row: the one function the screen, the printout, the CSV and the XLSX all use, so that they say the same
 * ("From the paper register", "Partial: 2 wards not yet reported", "Repris du registre papier"). The row itself holds a code (PAPER_REGISTER,
 * PAPER_REGISTER_UNREVIEWED, PARTIAL_WARDS[:n]), the same in every language, so that the digest of a document does not depend on its language.
 * The note of a NOT_CAPTURED row is its reason. Words that are no known code are returned as they are.
 * @param {string} note @param {string} lang @returns {string}
 */
export function noteWords(note,lang){
 const n=text(note),l=lang==="fr"?"fr":"en";
 if(Object.hasOwn(NOTES,n))return NOTES[n][l];
 if(n===PARTIAL)return PARTIAL_WORDS[l].some;
 const m=/^PARTIAL_WARDS:(\d+)$/.exec(n);
 if(m)return m[1]==="1"?PARTIAL_WORDS[l].one:PARTIAL_WORDS[l].many(m[1]);
 return reasonLabel(n,lang);
}
/** The same function as noteWords, under the name the screens and the printout first used. */
export const noteLabel=noteWords;
/** The words of a status when it is a known code; anything else as it is (a word read from a file). @param {unknown} status @param {string} lang @returns {string} */
function statusWords(status,lang){const s=text(status);return Object.hasOwn(LABELS,s)?statusLabel(s,lang):s;}
/**
 * The code of a status read from a file: the code itself, or the code whose English or French label it is. Anything else is returned as it is.
 * @param {unknown} words @returns {string}
 */
export function statusCode(words){
 const w=text(words);
 if(Object.hasOwn(LABELS,w))return w;
 return Object.keys(LABELS).find(k=>LABELS[k].en===w||LABELS[k].fr===w)??w;
}
/**
 * The code of a note read from a file: the code itself, or the code whose English or French words (noteLabel) it is. Anything else is returned as it is.
 * @param {unknown} words @returns {string}
 */
export function noteCode(words){
 // A French file edited by hand may have lost the no-break space before the colon.
 const w=text(words).replace(/^(Partiel) :/,"$1 :");
 if(w===""||Object.hasOwn(NOTES,w)||Object.hasOwn(REASONS,w))return w;
 for(const table of [NOTES,REASONS]){const hit=Object.keys(table).find(k=>table[k].en===w||table[k].fr===w);if(hit)return hit;}
 for(const l of ["en","fr"]){
  if(w===PARTIAL_WORDS[l].some)return PARTIAL;
  if(w===PARTIAL_WORDS[l].one)return PARTIAL+":1";
  const m=/\d+/.exec(w);
  if(m&&w===PARTIAL_WORDS[l].many(m[0]))return PARTIAL+":"+m[0];
 }
 return w;
}
function dimOrder(a,b){
 const i=BREAKDOWN_KEYS.indexOf(a),j=BREAKDOWN_KEYS.indexOf(b);
 if(i>=0&&j>=0)return i-j;
 if(i>=0)return -1;
 if(j>=0)return 1;
 return a<b?-1:a>b?1:0;
}
/** Stable text of a breakdown: `ward=MED; sex=female`, keys in contract order, empty for the total. @param {Record<string,unknown>|null|undefined} breakdown @returns {string} */
export function breakdownText(breakdown){
 return Object.keys(breakdown??{}).sort(dimOrder).map(k=>k+"="+text(breakdown[k])).join("; ");
}

/**
 * One row per facility, period, area, indicator and breakdown, plus one NOT_CAPTURED row per indicator a service cannot produce.
 * @param {StatResponse[]} responses @param {string} facility @param {string} [lang] language of the indicator label (default English)
 * @returns {FlatRow[]}
 */
export function flatRows(responses,facility,lang="en"){
 /** @type {FlatRow[]} */
 const out=[];
 for(const r of responses??[]){
  if(!r||typeof r!=="object")continue;
  const base={facility:text(facility),periodStart:text(r.from),periodEnd:text(r.to),cutoff:text(r.cutoff),area:text(r.area)};
  const byKey=new Map((r.indicators??[]).map(i=>[i.key,i]));
  const name=i=>i?text(lang==="fr"?i.fr:i.en):"";
  for(const row of r.rows??[]){
   const ind=byKey.get(row.indicator);
   const dims={};
   for(const k of Object.keys(row.breakdown??{}).sort(dimOrder))dims[k]=text(row.breakdown[k]);
   const status=Object.hasOwn(LABELS,row.status)&&row.status!=="NOT_CAPTURED"?row.status:"MISSING";
   out.push({...base,indicatorKey:text(row.indicator),indicator:name(ind)||text(row.indicator),breakdown:breakdownText(dims),dims,
    // Only a recorded figure has a value; a rate with a zero denominator keeps its numerator and denominator.
    value:status==="OBSERVED"?text(row.value):"",numerator:text(row.numerator),denominator:text(row.denominator),
    unit:text(ind?.unit),counts:text(ind?.counts),status,note:figureNote(row,status)});
  }
  for(const n of r.notCaptured??[])
   out.push({...base,indicatorKey:text(n.key),indicator:name(n)||text(n.key),breakdown:"",dims:{},value:"",numerator:"",denominator:"",unit:"",counts:"",status:"NOT_CAPTURED",note:text(n.reason)});
 }
 return out;
}

/** Column names of a set of flat rows: the fixed columns with one `breakdown.<key>` column per breakdown key that occurs. @param {FlatRow[]} rows @returns {string[]} */
export function tableColumns(rows){
 const keys=new Set();
 for(const r of rows)for(const k of Object.keys(r.dims??{}))keys.add(k);
 return [...LEAD_COLUMNS,...[...keys].sort(dimOrder).map(k=>DIM+k),...TAIL_COLUMNS];
}
/**
 * The flat rows as a header and rows of text cells, for the CSV and the XLSX. The status and the note are written in words, in the language of the file
 * (English when none is given), with the same functions as the screen and the printout: no internal code is written to a file.
 * @param {FlatRow[]} rows @param {string} [lang] @returns {FlatTable}
 */
export function tableCells(rows,lang="en"){
 const columns=tableColumns(rows);
 const cell=(r,c)=>c.startsWith(DIM)?text(r.dims?.[c.slice(DIM.length)]):c==="status"?statusWords(r.status,lang):c==="note"?noteLabel(r.note,lang):text(r[c]);
 return {columns,rows:rows.map(r=>columns.map(c=>cell(r,c)))};
}
/**
 * Flat rows from a header and rows of text cells (a file read back). Unknown columns are ignored; absent ones are empty.
 * The words of a status and of a note, in English or French, become their codes again, so the rows are those the file was written from.
 * @param {string[]} columns @param {string[][]} cells @returns {FlatRow[]}
 */
export function rowsFromCells(columns,cells){
 return rawRows(columns,cells).map(r=>({...r,status:statusCode(r.status),note:noteCode(r.note)}));
}
/** The rows of a file exactly as its cells read: the status and the note stay the words that were written. */
function rawRows(columns,cells){
 return (cells??[]).map(line=>{
  /** @type {any} */
  const row={dims:{}};
  for(const c of [...LEAD_COLUMNS,...TAIL_COLUMNS])row[c]="";
  (columns??[]).forEach((c,i)=>{
   const v=text(line?.[i]);
   if(typeof c!=="string")return;
   if(c.startsWith(DIM)){if(v!=="")row.dims[c.slice(DIM.length)]=v;}
   else if(LEAD_COLUMNS.includes(c)||TAIL_COLUMNS.includes(c))row[c]=v;
  });
  return row;
 });
}

const DECIMAL=/^(-?)(\d+)(?:\.(\d+))?$/;
function grouped(value,lang){
 const m=DECIMAL.exec(value);
 if(!m)return value;
 const int=m[2].replace(/\B(?=(\d{3})+(?!\d))/g,"\u202f");// a narrow space in both languages, as on every bill
 return m[1]+int+(m[3]?(lang==="fr"?",":".")+m[3]:"");
}
/**
 * What a cell shows. A real zero shows "0". A figure that is missing, not applicable, undefined or not captured shows its label: never 0, never blank.
 * A percentage carries the percent sign and an amount the currency of its row.
 * @param {FlatRow} row @param {string} lang @returns {string}
 */
export function displayValue(row,lang){
 if(row.status!=="OBSERVED")return statusLabel(row.status,lang);
 if(row.value===""||row.value===null||row.value===undefined)return statusLabel("MISSING",lang);
 const n=grouped(String(row.value),lang);
 if(row.unit==="PERCENT")return n+(lang==="fr"?" %":"%");
 // A waiting time says its unit: "21.5" alone could be hours.
 if(row.unit==="MINUTES")return n+" min";
 if(row.unit==="AMOUNT"){const currency=row.dims?.currency;return currency?n+" "+currencyNameNow(currency,lang):n;}
 return n;
}

/** The identity of a row inside a set. @param {FlatRow} r */
function rowKey(r){return JSON.stringify([text(r.facility),text(r.periodStart),text(r.periodEnd),text(r.area),text(r.indicatorKey),text(r.breakdown)]);}
/** "72.50" and "72.5" are the same number; an empty value is never a number. */
function sameNumber(a,b){
 const norm=v=>{const m=DECIMAL.exec(v);if(!m)return null;const int=m[2].replace(/^0+(?=\d)/,""),frac=(m[3]??"").replace(/0+$/,"");const zero=/^0*$/.test(int+frac);return (m[1]&&!zero?"-":"")+int+(frac?"."+frac:"");};
 const x=norm(a),y=norm(b);
 return x!==null&&x===y;
}
const COMPARED=["value","numerator","denominator","unit","counts","status","note"];
const NUMERIC=new Set(["value","numerator","denominator"]);
/**
 * Compares two sets of flat rows (the screen and a file read back, an export and a printout) row by row: facility, period, area, indicator key and breakdown
 * identify a row; value, numerator, denominator, unit, counts, status and note must be the same. The indicator label is not compared: it depends on the language.
 * @param {FlatRow[]} a @param {FlatRow[]} b @returns {Agreement}
 */
export function agreement(a,b){
 /** @type {Difference[]} */
 const differences=[];
 const where=r=>({area:text(r.area),indicatorKey:text(r.indicatorKey),breakdown:text(r.breakdown),periodStart:text(r.periodStart),periodEnd:text(r.periodEnd),facility:text(r.facility)});
 const index=(rows,side)=>{
  const map=new Map();
  for(const r of rows){
   const k=rowKey(r);
   if(map.has(k))differences.push({...where(r),field:"duplicate",a:side==="a"?"twice":"",b:side==="b"?"twice":""});
   else map.set(k,r);
  }
  return map;
 };
 const left=index(a??[],"a"),right=index(b??[],"b");
 for(const [k,r] of left){
  const o=right.get(k);
  if(!o){differences.push({...where(r),field:"row",a:"present",b:"absent"});continue;}
  for(const f of COMPARED){
   const x=text(r[f]),y=text(o[f]);
   if(x===y||(NUMERIC.has(f)&&sameNumber(x,y)))continue;
   differences.push({...where(r),field:f,a:x,b:y});
  }
 }
 for(const [k,r] of right)if(!left.has(k))differences.push({...where(r),field:"row",a:"absent",b:"present"});
 return {equal:differences.length===0,differences};
}

/** Records of a CSV text (RFC 4180: quoted cells may hold commas, quotes and line breaks). A leading byte order mark is dropped. @param {string} input @returns {string[][]} */
export function parseCsvRecords(input){
 const s=String(input??"").replace(/^\uFEFF/,"");
 const records=[];
 let record=[],cell="",quoted=false,open=false;
 for(let i=0;i<s.length;i++){
  const ch=s[i];
  if(quoted){
   if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++;}else quoted=false;}
   else cell+=ch;
   continue;
  }
  if(ch==='"'&&cell===""){quoted=true;open=true;}
  else if(ch===","){record.push(cell);cell="";open=true;}
  else if(ch==="\r"||ch==="\n"){
   if(ch==="\r"&&s[i+1]==="\n")i++;
   record.push(cell);records.push(record);record=[];cell="";open=false;
  }
  else{cell+=ch;open=true;}
 }
 if(open||cell!==""||record.length>0){record.push(cell);records.push(record);}
 return records;
}
/** Undoes the apostrophe put before a formula-like cell when the file was written. */
function plain(cell){return /^'[=+\-@\t\r]/.test(cell)?cell.slice(1):cell;}
/**
 * The parts of a statistics CSV: the lines above the table, the column names and the cells of the rows, as text.
 * @param {string} input @returns {{meta:string[][],columns:string[],cells:string[][]}}
 */
export function csvTable(input){
 const records=parseCsvRecords(input).map(r=>r.map(plain));
 const gap=records.findIndex(r=>r.length===1&&r[0]==="");
 return {meta:gap<0?[]:records.slice(0,gap),columns:records[gap+1]??[],cells:records.slice(gap+2).filter(r=>!(r.length===1&&r[0]===""))};
}

/**
 * @typedef {"csv"|"xlsx"|"print"} AgreementSource
 * @typedef {Difference&{source:AgreementSource}} SourceDifference
 * @typedef {{equal:boolean,counts:{screen:number,csv:number|null,xlsx:number|null,print:number|null,differences:number},
 *  languages:{csv:string|null,xlsx:string|null,print:string|null},skipped:AgreementSource[],differences:SourceDifference[]}} AgreementReport
 */
/**
 * Checks that the screen, the CSV, the XLSX and the printout of one document say the same, row by row and word by word.
 *  - `screenRows`: the flat rows on screen (status and note as codes).
 *  - `csvText`: the text of the CSV file as it was saved.
 *  - `xlsxRows`: the rows of the figures sheet read back from the workbook (readXlsx), the column names first.
 *  - `printRows`: the flat rows the printout was made from, or the cells it shows as rows of text with the column names first.
 * A row is identified by facility, period, area, indicator key and breakdown. Value, numerator, denominator, unit, counts, status and note must be the same;
 * the status and the note are compared as the words the screen shows (statusLabel, noteLabel), so a code left in a file, or other words, is a difference.
 * The language of a file is the one in which it differs least from the screen (null when that cannot be told). A source given as null or undefined is
 * not compared and is named in `skipped`. In a difference, `a` is the screen and `b` the source.
 * @param {FlatRow[]|null|undefined} screenRows @param {string|null|undefined} csvText
 * @param {string[][]|FlatRow[]|null|undefined} xlsxRows @param {FlatRow[]|string[][]|null|undefined} printRows
 * @returns {AgreementReport}
 */
export function agreementReport(screenRows,csvText,xlsxRows,printRows){
 const screen=Array.isArray(screenRows)?screenRows:[];
 const worded=(rows,lang)=>rows.map(r=>({...r,status:statusWords(r?.status,lang),note:noteLabel(r?.note,lang)}));
 /** Rows of a source: the cells of a file as they read, or flat rows whose codes are shown through the shared words. */
 const read=given=>{
  if(typeof given==="string"){const t=csvTable(given);return {rows:rawRows(t.columns,t.cells),codes:false};}
  const list=Array.isArray(given)?given:[];
  if(list.length===0||Array.isArray(list[0]))return {rows:rawRows(/** @type {any} */(list[0]??[]),/** @type {any} */(list.slice(1))),codes:false};
  return {rows:/** @type {FlatRow[]} */(list.filter(r=>r&&typeof r==="object")),codes:true};
 };
 /** @type {AgreementReport} */
 const report={equal:true,counts:{screen:screen.length,csv:null,xlsx:null,print:null,differences:0},languages:{csv:null,xlsx:null,print:null},skipped:[],differences:[]};
 /** @type {[AgreementSource,unknown][]} */
 const sources=[["csv",csvText],["xlsx",xlsxRows],["print",printRows]];
 for(const [source,given] of sources){
  if(given===null||given===undefined){report.skipped.push(source);continue;}
  const {rows,codes}=read(given);
  report.counts[source]=rows.length;
  const tries=["en","fr"].map(lang=>agreement(worded(screen,lang),codes?worded(rows,lang):rows).differences);
  const best=tries[1].length<tries[0].length?1:0;
  report.languages[source]=tries[0].length===tries[1].length?null:["en","fr"][best];
  for(const d of tries[best])report.differences.push({...d,source});
 }
 report.counts.differences=report.differences.length;
 report.equal=report.differences.length===0;
 return report;
}

const K=new Uint32Array([
 0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
 0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
 0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
 0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
/**
 * SHA-256 of a text (UTF-8), as lower-case hex. Written out here so that the digest is synchronous and the same in a browser, on a plain-http
 * local address (where Web Crypto is absent) and under node; the tests compare it with node:crypto. It identifies a document, it protects nothing.
 * @param {string} input @returns {string}
 */
export function sha256Hex(input){
 const data=new TextEncoder().encode(String(input));
 const size=((data.length+9+63)>>>6)<<6;
 const bytes=new Uint8Array(size);
 bytes.set(data);bytes[data.length]=0x80;
 const view=new DataView(bytes.buffer);
 view.setUint32(size-8,Math.floor(data.length/0x20000000));
 view.setUint32(size-4,(data.length<<3)>>>0);
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
 const w=new Uint32Array(64);
 const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
 for(let off=0;off<size;off+=64){
  for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4);
  for(let i=16;i<64;i++){
   const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3),s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);
   w[i]=(w[i-16]+s0+w[i-7]+s1)|0;
  }
  let [a,b,c,d,e,f,g,hh]=h;
  for(let i=0;i<64;i++){
   const t1=(hh+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0;
   const t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))|0;
   hh=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;
  }
  h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=hh;
 }
 return [...h].map(x=>x.toString(16).padStart(8,"0")).join("");
}

const DIGEST_FIELDS=["facility","periodStart","periodEnd","cutoff","area","indicatorKey","breakdown","value","numerator","denominator","unit","counts","status","note"];
/**
 * SHA-256 (hex) over a canonical serialisation of the rows: the rows in a fixed order, each as its figures and identity, without the indicator label.
 * The same rows in another order or another language give the same digest; it is printed on documents and stored with exports so a printout can be matched to an export.
 * @param {FlatRow[]} rows @returns {string}
 */
export function digest(rows){
 const lines=(rows??[]).map(r=>JSON.stringify(DIGEST_FIELDS.map(f=>text(r[f])))).sort();
 return sha256Hex("medicuria-statistics-v1\n"+lines.join("\n"));
}
