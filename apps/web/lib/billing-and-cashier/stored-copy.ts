/**
 * The copy of a money paper that the billing service made, numbered and stored (BillingPrintService.java), read as a paper of the one print engine
 * (components/print/print-doc.ts). The service's copy stays the record: every word and figure is taken from it, in its order and its language, and nothing
 * is added; a code of the service (ORANGE_MONEY, POSTED) is written as its words. Only the layout is the engine's: names and values, tables with aligned figures, sums at the right, one letterhead and one footer.
 */
import {codeInWords} from "./paper-codes.ts";
import type {Cell,Column,PaperLang,PaperSize,PrintDoc,Section} from "../../components/print/print-doc.ts";

export type StoredCopyFacts={documentId?:string;docCode?:string;copyNo?:number;locale?:string;/** The paper the hospital prints this document on. */paper?:string;title?:string};
/** day: writes 2026-12-27 as the hospital writes its dates; origin: the address of this web app, for the check code. */
export type ReadWith={day?:(iso:string)=>string;origin?:string};

const REPORTS=new Set(["DOC-M19-03","DOC-M19-09","DOC-M19-13","DOC-M19-20","DOC-M19-23","DOC-M19-24","DOC-M19-25","DOC-M19-26","DOC-M19-27","DOC-M19-28","DOC-M19-29","DOC-M20-07"]);
/** What the service writes where a person counts or fills in by hand. */
const BLANK="……";
const MONEY=/^[-−]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?[\s\u00a0\u202f]\p{L}[\p{L}\p{Sc} ().-]{0,40}$/u,NUMBER=/^[-−]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?$/;
const STAMP=/\b(\d{4}-\d{2}-\d{2})(?=(?: \d{2}:\d{2})?(?:$|\s))/g;
/** Sums a person looks for first. */
const MAIN=/^(total|total owed|total dû|total counted|total compté|amount due|montant dû|net payable|net à payer|amount|montant|authorized amount|montant autorisé|amount deposited|montant versé|variance|écart|difference)$/i;
/** Who or what a paper is about, for the box under its title. */
const ABOUT=/^(patient reference|référence patient|encounter reference|référence de la rencontre|account|compte|insurer|assureur|claim|demande|till \/ shift|caisse \/ poste|cashier|caissier|invoice number|numéro de facture|receipt number|numéro de reçu)$/i,PATIENT=/^(patient reference|référence patient)$/i;
/** Who did something. An older stored copy can hold the start of an account reference there: it is shown as words, never as a code. */
const PERSON=/^(cashier|caissier|closed by|clôturé par|requested by|demandé par|approved by|approuvé par|settled by|réglé par)$/i,ACCOUNT=/^[0-9a-f]{8}(?:-[0-9a-f-]{27})?$/i;
const personOr=(v:string,lang:PaperLang)=>!ACCOUNT.test(v)?v:lang==="en"?"name not available":lang==="fr"?"nom non disponible":"nom non disponible · name not available";
/** An account or a visit has no number of its own: the paper says the short reference that the billing desk shows, never the long one of the service. */
const REFERENCE=/^(account|compte|encounter reference|référence de la rencontre)$/i,LONG_REFERENCE=/^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** Values the service writes as a code. */
const CODED=/^(status|statut|payment method|mode de paiement|account type|type de compte)$/i;
const CODE=/code|réf|n°|number|numéro|reference|référence|journal/i;

/** Headings of the tables the service prints without any, by the title above them and their number of columns. */
const W={desc:["Description","Désignation"],qty:["Quantity","Quantité"],net:["Net","Net"],tax:["Tax","Taxe"],status:["Status","Statut"],invoice:["Invoice number","Numéro de facture"],receipt:["Receipt number","Numéro de reçu"],
 method:["Payment method","Mode de paiement"],amount:["Amount","Montant"],used:["Applied","Imputé"],count:["Count","Nombre"],currency:["Currency","Monnaie"],shift:["Till / shift","Caisse / poste"],cashier:["Cashier","Caissier"],variance:["Variance","Écart"],
 total:["Total","Total"],debit:["Debit","Débit"],credit:["Credit","Crédit"]} as const;
type Word=keyof typeof W;
const HEADS:[title:RegExp,columns:number,Word[]][]=[
 [/^(charges|prestations)$/i,5,["desc","qty","net","tax","status"]],[/^(invoices|factures)$/i,3,["invoice","status","total"]],[/^(payments|paiements)$/i,3,["receipt","method","amount"]],[/^(refunds|remboursements)$/i,2,["invoice","amount"]],
 [/^(shifts|postes de caisse)$/i,4,["shift","cashier","status","variance"]],[/^(refunds|remboursements|deposits given back|dépôts rendus|invoices issued|factures émises)$/i,3,["currency","count","amount"]],[/^total$/i,4,["currency","debit","credit","status"]]];

type Block={kind:"pair";label:string;value:string}|{kind:"line";text:string}|{kind:"table";heads:string[];rows:string[][];sums:string[][]};
type Pair=Extract<Block,{kind:"pair"}>;
type Group={title:string;blocks:Block[];/** Values that stood above the first title. */lead?:boolean};
const said=(e:Element|null|undefined)=>(e?.textContent??"").replace(/[ \t\r\n]+/g," ").trim();
/** One word of a bilingual copy ("Montant · Amount") is enough to know what it names. */
const names=(rule:RegExp,label:string)=>label.split(" · ").some(x=>rule.test(x.trim()));

function blockOf(e:Element):Block|null{
 if(e.tagName==="TABLE"){
  const rows=[...e.querySelectorAll("tbody tr")],cells=(r:Element)=>[...r.children].map(said);
  return {kind:"table",heads:[...e.querySelectorAll("thead th")].map(said),rows:rows.filter(r=>r.firstElementChild?.tagName!=="TH").map(cells),sums:rows.filter(r=>r.firstElementChild?.tagName==="TH").map(cells)};
 }
 const [a,b]=[...e.children],text=said(e);
 if(e.tagName==="P"&&e.children.length===2&&a.tagName==="SPAN"&&b.tagName==="SPAN"&&text.startsWith(said(a)+":"))return {kind:"pair",label:said(a),value:said(b)};
 return text?{kind:"line",text}:null;
}

/** The paper, or null when the page is not a copy of the billing service. */
export function storedCopyDoc(html:string,facts:StoredCopyFacts,{day=x=>x,origin=""}:ReadWith={}):PrintDoc|null{
 const page=new DOMParser().parseFromString(html,"text/html"),root=page.querySelector("article[data-doc]");
 if(!root)return null;
 const code=root.getAttribute("data-doc")??facts.docCode??"",copy=Number(root.getAttribute("data-copy"))||facts.copyNo||1;
 const lang:PaperLang=facts.locale==="bi"||/ · /.test(said(root.querySelector(".lh-foot b")))?"both":page.documentElement.lang==="fr"?"fr":"en";
 const say=(k:Word)=>lang==="both"?(W[k][0]===W[k][1]?W[k][0]:W[k][1]+" · "+W[k][0]):W[k][lang==="fr"?1:0];
 const dated=(v:string)=>v.replace(STAMP,(_,d:string)=>day(d));
 const plain=(label:string|undefined,v:string)=>label&&names(CODED,label)?codeInWords(v,lang):label&&names(PERSON,label)?personOr(v,lang):label&&names(REFERENCE,label)&&LONG_REFERENCE.test(v)?v.slice(0,8).toUpperCase():v;
 const cellOf=(v:string,strong=false):Cell=>v===BLANK?{blank:true}:strong?{text:dated(v),strong}:dated(v)||null;

 const title=said(root.querySelector(".lh-title h1"))||facts.title||code,number=said(root.querySelector(".lh-title p")).replace(/^N°\s*/,"")||null;
 const warnings=[said(page.querySelector("[data-not-official]")),said(root.querySelector("[data-not-final]"))].filter(Boolean);
 const {issuer,series}=issuerOf(root);

 // The body: names and values, tables and lines, under the titles the service gave them.
 const groups:Group[]=[{title:"",blocks:[]}];let status="",words="";
 for(const e of [...root.children]){
  if(e.matches("header,footer,.lh-rule,.lh-title,.lh-signs,.lh-band,.lh-mark,[data-not-final]"))continue;
  if(e.tagName==="SECTION"){groups.push({title:said(e.querySelector("h2")),blocks:[...e.children].filter(x=>x.tagName!=="H2").map(blockOf).filter((b):b is Block=>!!b)});groups.push({title:"",blocks:[]});continue;}
  const b=blockOf(e);if(!b)continue;
  // "DUPLICATE 2" stands before the letterhead; the amount in words stands last.
  if(copy>1&&e.nextElementSibling?.matches(".lh-mark"))status=said(e);
  else if(e.getAttribute("lang")==="fr"&&b.kind==="line")words=b.text;
  else groups[groups.length-1].blocks.push(b);
 }
 let body=groups.filter(g=>g.blocks.length);
 const roll=facts.paper==="80mm",report=REPORTS.has(code);

 // Whom or what the paper is about: the values above the first title, the patient first, because the first two stand again on every following page.
 let period:string|null=null,subject:Pair[]=[];
 const first=body[0];
 if(first&&(!first.title||body.length>1)&&first.blocks.every(b=>b.kind==="pair")){
  body=body.slice(1);
  // The number stands in the title box already, and the period of a report under it.
  let lead=(first.blocks as Pair[]).filter(p=>!(number&&p.value===number));
  const when=report?lead.find(p=>names(/^(period|période)$/i,p.label)):undefined;
  if(when){period=dated(when.value).replace(" / "," – ");lead=lead.filter(p=>p!==when);}
  // A paper that says its sums here, or nothing else, keeps them as its content.
  const other=lead.filter(p=>!names(ABOUT,p.label));
  if(!body.length||other.some(p=>MONEY.test(p.value))){subject=lead.filter(p=>!other.includes(p));if(other.length)body=[{title:"",blocks:other,lead:true},...body];}
  else subject=lead;
  subject=[...subject.filter(p=>names(PATIENT,p.label)),...subject.filter(p=>!names(PATIENT,p.label))];
 }

 const sections:Section[]=[];
 const factsOf=(pairs:{label:string;value:string}[],heading?:string):Section=>({type:"facts",title:heading,rows:pairs.map(p=>[p.label,cellOf(plain(p.label,p.value),names(MAIN,p.label)&&MONEY.test(p.value))])});
 const sums=(pairs:{label:string;value:string}[],heading?:string):Section=>({type:"totals",title:heading,rows:pairs.map(p=>({label:p.label,value:p.value,strong:names(MAIN,p.label)}))});
 body.forEach((g,at)=>{
  const heading=g.title&&g.title!==title?g.title:undefined;let used=false;const own=()=>{if(used)return undefined;used=true;return heading;};
  const pairs=g.blocks.filter(b=>b.kind==="pair"),table=g.blocks.some(b=>b.kind==="table");
  // The key figures of a report stand side by side; the values that are not sums follow them.
  if(report&&!table&&pairs.length>=2&&pairs.length===g.blocks.length&&pairs.filter(p=>MONEY.test(p.value)).length>=2){
   sections.push({type:"figures",title:own(),items:pairs.filter(p=>MONEY.test(p.value)).map(p=>({label:p.label,value:p.value}))});
   const other=pairs.filter(p=>!MONEY.test(p.value));if(other.length)sections.push(factsOf(other));
   return;
  }
  // Values without a table keep together, unless they are the closing sums of a statement.
  if((heading||g.lead)&&pairs.length===g.blocks.length){sections.push(!g.lead&&pairs.every(p=>MONEY.test(p.value))?sums(pairs,own()):factsOf(pairs,own()));return;}
  let run:{label:string;value:string}[]=[],money=false;
  const flush=()=>{if(run.length)sections.push(money?sums(run,own()):factsOf(run,own()));run=[];};
  const lines:string[]=[];
  for(const b of g.blocks){
   if(b.kind==="pair"){const m=MONEY.test(b.value);if(run.length&&m!==money)flush();money=m;run.push(b);continue;}
   flush();
   if(b.kind==="line"){
    // "RC-12 - CASH - 5 000 FCFA": one payment of an invoice.
    const paid=b.text.match(/^(.+) - (.+) - (.+)$/);
    if(paid&&MONEY.test(paid[3])){money=true;run.push({label:paid[1]+" · "+codeInWords(paid[2],lang),value:paid[3]});continue;}
    lines.push(b.text);continue;
   }
   const last=sections[sections.length-1];
   // The totals of a ledger are the last rows of its table.
   if(/^total$/i.test(g.title.split(" · ")[0])&&last?.type==="table"&&last.columns.length===6&&b.rows.length&&b.rows[0].length===4){last.totals=b.rows.map(([cur,debit,credit,state])=>[cur,g.title,state,null,debit,credit]);used=true;continue;}
   sections.push(tableOf(b,g.title,own()));
  }
  flush();
  // The sums of an aged balance, one line a currency: "1 000 FCFA / 2 000 FCFA".
  const list=sections.find((s):s is Extract<Section,{type:"table"}>=>s.type==="table");
  if(code==="DOC-M19-23"&&at===body.length-1&&list){
   const end=sections[sections.length-1];
   if(end.type==="facts"&&end.rows.every(r=>typeof r[1]==="string"&&r[1].includes(" / "))){sections.pop();list.totals=end.rows.map(([cur,v])=>[say("total"),null,cur as string,null,...String(v).split(" / ")]);}
  }
  for(const text of lines)sections.push({type:"text",title:own(),text});
 });
 // The daily report opens with what came in: the sums of its one currency, which the service prints under its lists.
 const net=sections.findIndex(s=>s.type==="table"&&s.columns.length===5&&names(/^(net collected|net encaissé)$/i,String(s.title??"")));
 if(net>=0){const [t]=sections.splice(net,1) as Extract<Section,{type:"table"}>[];
  sections.unshift(t.rows.length===1?{type:"figures",title:t.title,items:t.columns.slice(1).map((c,i)=>({label:(c as Column).label,value:t.rows[0][i+1]}))}:t);}
 for(const s of sections)if(s.type==="table")oneCurrency(s);
 // The amount in words is the French legal sentence on every copy: an English one says so.
 if(words)sections.push({type:"text",...(lang==="en"?{title:"Amount in words, in French"}:{}),text:words});

 const check=checkOf(root),wide=sections.some(s=>s.type==="table"&&s.columns.length>8);
 const signs=[...root.querySelectorAll(".lh-signs>div")].map(d=>({label:said(d.querySelector("b")),hint:said(d.querySelector("span"))}));
 return {kind:roll?"receipt":code==="DOC-M19-30"?"list":report?"report":"document",title,number,lang,issuer,
  meta:series?[series]:undefined,subject:subject.length?subject.map(p=>[p.label,cellOf(plain(p.label,p.value))]):undefined,period,warnings:warnings.length?warnings:undefined,status:status||null,mark:copy>1?"DUPLICATA · DUPLICATE":null,
  sections,signs:signs.length?signs:undefined,
  // On a roll the hospital's own width decides; a wide table turns the sheet.
  ...(roll?{}:{paper:(facts.paper==="A5"?"A5":"A4") as PaperSize}),...(wide&&!report?{orientation:"landscape" as const}:{}),
  record:"stored",copyNumber:copy,checkCode:check.code,verifyUrl:check.path?origin+check.path:null,printedBy:check.by&&personOr(check.by,lang),printedAt:check.at?dated(check.at):null,footLines:check.lines,
  file:[title,number].filter(Boolean).join(" ")};

 function tableOf(b:Extract<Block,{kind:"table"}>,name:string,heading?:string):Extract<Section,{type:"table"}>{
  const width=Math.max(b.heads.length,...b.rows.map(r=>r.length),...b.sums.map(r=>r.length));
  // The deposits of the daily report have the method, those of an account their receipt.
  const deposits=names(/^(deposits|dépôts)$/i,name)&&width===4?(code==="DOC-M19-09"?["currency","method","count","amount"]:["receipt","method","amount","used"]) as Word[]:null;
  const given=b.heads.length?b.heads:(deposits??HEADS.find(([rule,n])=>n===width&&names(rule,name))?.[2]??[]).map(say);
  const heads=Array.from({length:width},(_,i)=>/^cur\.$/i.test(given[i]??"")?say("currency"):given[i]??"");
  // "Imputé 2 000 FCFA": the word is the heading of its column.
  const rows=b.rows.map(r=>r.map((v,i)=>deposits&&i===3&&code!=="DOC-M19-09"?v.replace(/^\p{L}+(?: · \p{L}+)?\s+(?=[-−\d])/u,""):v));
  const columns:Column[]=heads.map((label,i)=>{const all=rows.map(r=>r[i]??"").filter(x=>x&&x!==BLANK);
   return {label,align:i===0||names(CODE,label)?"left":all.length&&all.every(x=>MONEY.test(x)||NUMBER.test(x))||i===width-1&&rows.some(r=>r[i]===BLANK)?"right":"left"};});
  return {type:"table",title:heading,columns,rows:rows.map(r=>r.map((v,i)=>cellOf(plain(heads[i],v)))),totals:b.sums.length?b.sums.map(r=>r.map(v=>cellOf(v))):undefined};
 }
 /** One currency in the whole table: each amount names it already, so its column goes. */
 function oneCurrency(s:Extract<Section,{type:"table"}>){
  const at=s.columns.findIndex(c=>(c as Column).label===say("currency"));if(at<0)return;
  const all=[...s.rows,...(s.totals??[])],cur=String(all[0]?.[at]??"");
  if(!cur||!all.every(r=>r[at]===cur&&r.some((v,i)=>i!==at&&typeof v==="string"&&v.endsWith(cur))))return;
  const less=<T,>(r:T[])=>r.filter((_,i)=>i!==at);
  s.columns=less(s.columns);s.rows=s.rows.map(less);if(s.totals)s.totals=s.totals.map(less);
 }
}

/** The one image the service keeps in a copy: the seal, else the logo, of that day. */
const IMAGE=/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
/** The hospital as it stood when the copy was made. */
function issuerOf(root:Element):{issuer:PrintDoc["issuer"];series:[string,string]|null}{
 const ids=[...root.querySelectorAll(".lh-ids")].map(said),numbers=ids.find(x=>/^NIU : |^(?:Licence|Autorisation)[^:]* : /.test(x))??"",other=ids.find(x=>x!==numbers)??"";
 const m=numbers.match(/^(?:NIU : (.*?))?\s*(?:(?:Licence|Autorisation)(?: · Licence)? : (.*))?$/),name=said(root.querySelector(".lh-name"));
 const contact=(kind:"pin"|"tel"|"mail")=>said([...root.querySelectorAll(".lh-ct>span")].find(s=>(s.querySelector("rect")?"mail":s.querySelector("circle")?"pin":"tel")===kind))||null;
 // Its own image stands in the head and faintly behind the sheet. A copy that holds none leaves both out of here, so the paper keeps today's.
 const image=root.querySelector(".lh-head img")?.getAttribute("src")??"",marks=IMAGE.test(image)?{emblem:image,seal:image}:{};
 const official=!root.ownerDocument.querySelector("[data-not-official]")||!/^(NOT OFFICIAL|NON OFFICIEL)/.test(name),at=other.indexOf(": ");
 return {issuer:{...(name&&official?{name,altName:said(root.querySelector(".lh-alt"))||null}:{}),taxNumber:m?.[1]?.trim()||null,licenceNumber:m?.[2]?.trim()||null,address:contact("pin"),phone:contact("tel"),email:contact("mail"),...marks},
  series:at>0?[other.slice(0,at),other.slice(at+2)]:null};
}
/** The number and code to check the copy with, who printed it and when, the notices of its template and its line about medical information. */
function checkOf(root:Element):{path:string|null;code:string|null;by:string|null;at:string|null;lines:string[]}{
 const box=root.querySelector(".lh-foot>div:not(.lh-m):not(.lh-pg)"),lines=[...root.querySelectorAll(".lh-m p")].map(said),printed=lines.find(x=>/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(x)&&/(Printed by|Imprimé par)/.test(x));
 const m=(box?.textContent??"").match(/\/verify\?doc=([0-9a-f-]{36})&sig=([\w-]+)/i),who=printed?.replace(/^.*?(?:Imprimé par · Printed by|Printed by|Imprimé par)\s*/,"").match(/^(?:(.*) · )?(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/);
 // "Document number: … / Verification code: …", without the address below them, which the check code carries.
 const typed=box?[...box.childNodes].filter(n=>n.nodeType===3).map(n=>(n.textContent??"").trim()).filter(x=>/: /.test(x)):[];
 const notices=lines.filter(x=>x!==printed);
 return {path:m?`/verify?doc=${m[1]}&sig=${m[2]}`:null,code:m?.[2]??null,by:who?.[1]??null,at:who?.[2]??null,lines:[...notices,...typed]};
}
