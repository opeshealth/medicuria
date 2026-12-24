/**
 * Identity card numbers brought in by Human Resources from a CSV file. Pure: reads the text, finds the people, says what each line would do.
 * Nothing here sends, stores or logs anything; the screen shows a number only through mask().
 */
export const MAX_ROWS=2000,MAX_BYTES=1_000_000;
export type FileRow={line:number;ref:string;card:string};
export type FileProblem="empty"|"header"|"too_many";
export type Parsed={rows:FileRow[];problem:FileProblem|null;/** a type or an expiry column was in the file: HR's record has no place for them */extra:boolean};
export type Person={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string};
/** What the service holds now for one person. */
export type Held={version:number;card:string|null};
export type LineState="ready"|"filled"|"same"|"not_found"|"repeated_person"|"repeated_number"|"bad_number"|"no_number"|"unread";
export type Checked=FileRow&{person:Person|null;held:Held|null;state:LineState};

const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const REF=new Set(["staff number","staff no","staff id","old staff id","employee number","matricule","ancien matricule","numero de personnel","numero du personnel"]);
const CARD=new Set(["id card number","id card","id number","identity card number","identity card","identity number","cni","numero cni","numero de cni","numero de carte d identite","numero de la carte d identite","carte d identite"]);
const EXTRA=new Set(["type","id card type","card type","type de piece","expiry","expiry date","id card expiry","expires","expiration","date d expiration","valable jusqu au"]);

/** A file saved by Excel is UTF-8 or, more often on Windows, the Western European table. */
export function decode(bytes:ArrayBuffer):string{
 try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return new TextDecoder("windows-1252").decode(bytes);}
}
function cells(line:string,sep:string):string[]{
 const out:string[]=[];let cur="",quoted=false;
 for(let i=0;i<line.length;i++){const c=line[i];
  if(quoted){if(c!=='"')cur+=c;else if(line[i+1]==='"'){cur+='"';i++;}else quoted=false;}
  else if(c==='"')quoted=true;else if(c===sep){out.push(cur.trim());cur="";}else cur+=c;}
 out.push(cur.trim());return out;
}
export function parse(text:string):Parsed{
 const lines=text.replace(/^\uFEFF/,"").split(/\r\n|\n|\r/).map((raw,i)=>({raw,line:i+1})).filter(x=>x.raw.replace(/[\s,;"]/g,"")!=="");
 const none=(problem:FileProblem):Parsed=>({rows:[],problem,extra:false});
 if(!lines.length)return none("empty");
 const sep=[";","\t",","].map(s=>({s,n:lines[0].raw.split(s).length})).sort((a,b)=>b.n-a.n)[0].s;
 const head=cells(lines[0].raw,sep).map(plain),ref=head.findIndex(h=>REF.has(h)),card=head.findIndex(h=>CARD.has(h));
 if(ref<0||card<0)return none("header");
 if(lines.length===1)return none("empty");
 if(lines.length-1>MAX_ROWS)return none("too_many");
 return {problem:null,extra:head.some(h=>EXTRA.has(h)),rows:lines.slice(1).map(x=>{const c=cells(x.raw,sep);return {line:x.line,ref:c[ref]??"",card:(c[card]??"").replace(/\s+/g," ")};})};
}
/** The number as the old system wrote it on the person's note when the hospital's data was loaded: "[ID 17: ...]". */
export function oldIds(notes:readonly {on:string;note:string}[]):Map<string,string|null>{
 const out=new Map<string,string|null>();
 for(const n of notes)for(const m of n.note.matchAll(/\[ID (\d{1,10}):/g))out.set(m[1],out.has(m[1])&&out.get(m[1])!==n.on?null:n.on);
 return out;
}
/** Our number first, then the old ID kept on the person. An old ID that names two people names nobody. */
export function finder(people:readonly Person[],old:ReadonlyMap<string,string|null>):(ref:string)=>Person|null{
 const by=new Map<string,Person>(),ids=new Map(people.map(p=>[p.id,p]));
 for(const p of people)for(const n of [p.staffNumber,p.staffId])if(n)by.set(n.toUpperCase(),p);
 return ref=>by.get(ref.toUpperCase())??ids.get(old.get(ref.replace(/^0+(?=\d)/,""))??"")??null;
}
const same=(s:string)=>s.replace(/[^\p{L}\p{N}]/gu,"").toUpperCase();
/** Letters, digits and simple separators. "1,23E+11" is a number Excel shortened: the digits are lost, so it is refused. */
const good=(s:string)=>s.length>=4&&s.length<=40&&/^[\p{L}\p{N} ./-]+$/u.test(s)&&/\d/.test(s)&&!/^\d+[.,]?\d*E\+?\d+$/i.test(s);
export function check(rows:readonly FileRow[],find:(ref:string)=>Person|null,held:ReadonlyMap<string,Held>):Checked[]{
 const found=rows.map(r=>({r,p:find(r.ref)}));
 const people=new Map<string,number>(),numbers=new Map<string,Set<string>>();
 for(const {r,p} of found){
  if(p)people.set(p.id,(people.get(p.id)??0)+1);
  if(good(r.card)){const k=same(r.card);numbers.set(k,(numbers.get(k)??new Set()).add(p?.id??"line "+r.line));}
 }
 // Also a number that another person of the file already has on record.
 for(const [id,h] of held)if(h.card){const k=same(h.card);if(numbers.has(k))numbers.get(k)!.add(id);}
 return found.map(({r,p})=>{
  const h=p?held.get(p.id)??null:null;
  const state:LineState=!p?"not_found":people.get(p.id)!>1?"repeated_person":!r.card?"no_number":!good(r.card)?"bad_number":numbers.get(same(r.card))!.size>1?"repeated_number"
   :!h?"unread":!h.card?"ready":same(h.card)===same(r.card)?"same":"filled";
  return {...r,person:p,held:h,state};
 });
}
/** The lines that would be sent: the empty ones, and a filled one only with its own tick. */
export const toSend=(rows:readonly Checked[],ticked:ReadonlySet<string>)=>rows.filter(r=>r.state==="ready"||(r.state==="filled"&&!!r.person&&ticked.has(r.person.id)));
/** Only the last three characters are ever shown. */
export const mask=(s:string|null|undefined)=>!s?"":s.length<=3?"•".repeat(s.length):"•".repeat(Math.min(s.length-3,8))+s.slice(-3);
