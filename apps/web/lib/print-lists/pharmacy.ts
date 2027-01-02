/**
 * The pharmacy's printable lists: service answers in, a paper out. Pure (no React, no fetch), so every list is tested without a browser.
 * Stock figures come from medicineRows, the same sums as the pharmacy's own Hospital medicines page, so paper and screen never disagree.
 * Nothing is made up: what is not recorded is null and prints as a dash; quantities of different units are never added together.
 */
import type {Cell,Lang,Section,Sheet,Tone} from "../../components/print-lists/types";
import {batchCodes} from "../pharmacy/medicine-codes.mjs";
import {expiresSoon} from "../pharmacy/expired-stock.mjs";
import {dispensePrices,medicineRows,type Entry,type MedicinePrice,type MedicineRow} from "../pharmacy/medicine-list.ts";
import {sellingUnitLabel} from "../pharmacy/selling-unit.mjs";
import {routeWords} from "../medication/route-words.mjs";
import {amountOf} from "../list-output.ts";

export type Row=Record<string,unknown>;
/** GET /api/content/proxy/formulary, every page. GET /api/pharmacy/proxy/stock: one row for each batch and place. */
export type Read={lang:Lang;/** YYYY-MM-DD at the hospital. */today:string;/** The hospital's days of warning before an expiry; null: not read, and nothing is called "expires soon". */soonDays?:number|null;formulary:Row[];stock:Row[];/** The approved reference (class, strength, reorder level); null when it was not read. */references?:Row[]|null;
 /** Null when this job may not read the prices. */prices?:MedicinePrice[]|null;/** The PRODUCT_CONTROL rules. */rules?:Row[]};
const s=(v:unknown)=>v===null||v===undefined?"":String(v).trim(),up=(v:unknown)=>s(v).toUpperCase();
const n=(v:unknown)=>{const x=Number(s(v)||"0");return Number.isFinite(x)?x:0;};
const say=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const day=(iso:unknown)=>{const d=s(iso).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?d:"";};
/** An expiry is a day of the calendar, not a moment: 31/12/2027. */
export const dayWords=(iso:unknown):string|null=>day(iso)?day(iso).split("-").reverse().join("/"):null;
// One formatter for each language: making one for every cell of 2,000 lines takes seconds.
const FORMAT={en:new Intl.NumberFormat("en-GB",{maximumFractionDigits:4}),fr:new Intl.NumberFormat("fr-FR",{maximumFractionDigits:4})};
const number=(x:number,lang:Lang)=>FORMAT[lang].format(x).replace(/,(?=\d{3})|\u00a0/g,lang==="fr"?"$&":"\u202f");
export const daysBetween=(from:string,to:string)=>Math.round((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/864e5);
const inOrder=(lang:Lang)=>{const c=new Intl.Collator(lang,{sensitivity:"base",numeric:true});return c.compare;};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The hospital's code of a medicine; an internal identifier is never printed. */
const codeOf=(c:unknown):string|null=>s(c)&&!UUID.test(s(c))?s(c):null;
const tone=(text:string,t:Tone):Cell=>({text,tone:t});

const UNITS:Record<string,[string,string]>={UNIT:["unit","unité"],BOX:["box","boîte"],TABLET:["tablet","comprimé"],TAB:["tablet","comprimé"],CAPSULE:["capsule","gélule"],VIAL:["vial","flacon"],AMPOULE:["ampoule","ampoule"],AMP:["ampoule","ampoule"],
 INHALER:["inhaler","inhalateur"],SACHET:["sachet","sachet"],TUBE:["tube","tube"],BOTTLE:["bottle","bouteille"],PACKET:["packet","paquet"],PACK:["pack","paquet"],SUPPOSITORY:["suppository","suppositoire"],ML:["ml","ml"]};
const two=(w:[string,string]|undefined,lang:Lang)=>w?w[lang==="fr"?1:0]:null;
const unitWord=(u:unknown,lang:Lang):string|null=>two(UNITS[up(u)]??UNITS[up(u).replace(/S$/,"")],lang)??(s(u)||null);
const PLACES:Record<string,[string,string]>={MAIN_SHELVES:["Main shelves","Rayons principaux"],FRIDGE:["Fridge","Réfrigérateur"]};
/** A place the hospital named itself is shown in its own words, without the underscores. */
export const placeWord=(code:unknown,lang:Lang):string|null=>{const c=s(code);if(!c)return null;const w=two(PLACES[up(c)],lang);if(w)return w;const t=c.replace(/_/g," ");return c.includes("_")&&c===up(c)?t[0]+t.slice(1).toLowerCase():t;};
/** "sold per box of 30" starts a cell: "Sold per box of 30". A pack that is not stated is not recorded. */
const packWord=(form:unknown,lang:Lang):string|null=>{const f=s(form);if(!f||/^(?:pack )?not stated$|^pack not stated$|^to confirm$/i.test(f))return null;const t=sellingUnitLabel(f,lang);return t[0].toUpperCase()+t.slice(1);};

// The hospital's own price list gives each medicine a category; the import kept it in the entry's text.
const CATEGORIES:Record<string,[string,string]>={"TABLETS, CAPSULES, SACHETS":["Tablets, capsules and sachets","Comprimés, gélules et sachets"],"SYRUPS AND SUSPENSIONS":["Syrups and suspensions","Sirops et suspensions"],"INJECTIONS":["Injections","Injectables"],
 "CREAMS & LOTIONS":["Creams and lotions","Crèmes et lotions"],"OVULES & SUPPOSITORIES":["Pessaries and suppositories","Ovules et suppositoires"],"ANTISEPTICS & DISINFECTANTS SOLUTIONS":["Antiseptics and disinfectants","Antiseptiques et désinfectants"]};
const categoryOf=(use:unknown,lang:Lang):string|null=>{const c=/\bCategory: ([^.]+)\./.exec(s(use))?.[1].trim();return c?two(CATEGORIES[up(c)],lang)??c[0].toUpperCase()+c.slice(1).toLowerCase():null;};
/** What the import wrote until the hospital decides (its source, a price, a reference number) is not a permitted use. */
const useOf=(use:unknown):string|null=>{const u=s(use);return !u||/Selling price\b.*\d|^Stocked by this hospital|^Standard default, to be confirmed|^SYNTHETIC/i.test(u)?null:u;};
const doseIn=(name:string):string|null=>/\d[\d.,]*\s*(?:mcg|µg|mg|ui|iu|mu|g|ml|%)(?![a-z])(?:\s*[/+]\s*\d*[\d.,]*\s*(?:mcg|µg|mg|ui|iu|mu|g|ml|%)(?![a-z]))*/i.exec(name)?.[0].trim()??null;

type Known=Entry&{category:string|null;use:string|null;route:string;restrictions:string[]};
type Book={entries:Known[];waiting:number;/** The medicine of a batch: its name, or plain words when it is not on the list. */of:(batch:Row)=>{name:string;form:string;listed:boolean;code:string|null}};
/** The medicines in force. Older versions only give their name to a batch that was saved with them. */
export function bookOf(formulary:Row[],lang:Lang):Book{
 const t=say(lang),name=(e:Row)=>(lang==="fr"&&s(e.productDisplayFr))||s(e.productDisplayEn)||s(e.productCode);
 const entries=formulary.filter(e=>s(e.status)==="APPROVED").map(e=>({id:up(e.id),code:up(e.productCode),name:name(e),form:s(e.formulation),category:categoryOf(e.permittedUse,lang),use:useOf(e.permittedUse),route:up(e.route),
  restrictions:Array.isArray(e.restrictions)?e.restrictions.map(s).filter(Boolean):[]}));
 const times=new Map<string,number>();for(const e of entries)times.set(e.code,(times.get(e.code)??0)+1);
 const by=new Map<string,Known>();for(const e of entries){by.set(e.id,e);if(e.code&&times.get(e.code)===1)by.set(e.code,e);}
 const old=new Map(formulary.map(e=>[up(e.id),{name:name(e),form:s(e.formulation)}]));
 return {entries,waiting:formulary.filter(e=>["DRAFT","SUBMITTED"].includes(s(e.status))).length,of:b=>{
  const codes=batchCodes(b),e=codes.map(c=>by.get(c)).find(Boolean);
  if(e)return {name:e.name,form:e.form,listed:true,code:codeOf(e.code)};
  const o=codes.map(c=>old.get(c)).find(Boolean),code=s(b.productCode);
  if(o)return {...o,listed:false,code:codeOf(code)};
  return {name:t("Not on the medicines list","Absent de la liste des médicaments")+(code&&!UUID.test(code)?" ("+code+")":""),form:"",listed:false,code:codeOf(code)};
 }};
}
type Line=MedicineRow&{group:string|null};
function linesOf(r:Read,book:Book):Line[]{
 const byId=new Map(book.entries.map(e=>[e.id,e])),sort=inOrder(r.lang);
 const prices=r.prices?dispensePrices(r.prices,(m,c)=>amountOf(m,c,r.lang)):null;
 return medicineRows({entries:book.entries.map(({id,code,name,form})=>({id,code,name,form})),batches:r.stock,references:r.references??[],prices,today:r.today,expiresSoon:d=>expiresSoon(d,r.today,r.soonDays),nameOf:c=>book.of({productCode:c}).name,rules:r.rules??null})
  .map(x=>({...x,group:x.listed?byId.get(x.id)?.category??null:null})).sort((a,b)=>sort(a.name,b.name));
}
const some=(q:Record<string,number>)=>Object.values(q).some(x=>x>0);
const quantity=(x:MedicineRow,q:Record<string,number>,lang:Lang):string=>{const l=Object.entries(q).filter(([,v])=>v!==0);return l.length?l.map(([u,v])=>number(v,lang)+(x.units.length>1&&u?" "+unitWord(u,lang):"")).join(" + "):"0";};
const unitsOf=(x:MedicineRow,lang:Lang)=>x.units.map(u=>unitWord(u,lang)).filter(Boolean).join(", ")||null;
function stateOf(x:MedicineRow,lang:Lang):Cell{const t=say(lang);
 return x.state==="OK"?tone(t("In stock","En stock"),"normal"):x.state==="Low"?tone(t("Low stock","Stock bas"),"high"):x.state==="Expiring"?tone(t("Expires soon","Bientôt périmé"),"high"):x.expiredOnly?tone(t("Expired only","Périmé seulement"),"danger")
  :some(x.total)?tone(t("None usable","Rien d’utilisable"),"danger"):tone(t("Out of stock","En rupture"),"danger");}
/** Groups in alphabetical order, what has no group last. One single group without a name needs no title. */
function grouped<T>(items:T[],of:(x:T)=>string|null,none:string,row:(x:T)=>Cell[],lang:Lang):Section[]{
 const m=new Map<string,T[]>();for(const x of items){const g=of(x)??"";const l=m.get(g);if(l)l.push(x);else m.set(g,[x]);}
 const sort=inOrder(lang),keys=[...m.keys()].sort((a,b)=>a===""?1:b===""?-1:sort(a,b));
 return keys.map(k=>({...(k===""&&keys.length===1?{}:{title:k||none}),rows:m.get(k)!.map(row)}));
}
const noPrice=(lang:Lang):Cell=>tone(say(lang)("No price","Sans prix"),"danger");
/** The price; "Price not read" when it exists but the currency list could not be read; "No price" only when there is none. */
const priceCell=(price:{text:string|null}|null|undefined,lang:Lang):Cell=>price?price.text??tone(say(lang)("Price not read","Prix non lu"),"high"):noPrice(lang);
const notes=(...l:(string|false|null|undefined)[]):string[]=>l.filter((x):x is string=>!!x);

/** 1. The medicines of the pharmacy. pick: "available" (something usable on the shelf) or "all"; group: "form", "class" or "letter". */
export function medicinesSheet(r:Read,pick:string,group:string):Sheet{
 const {lang}=r,t=say(lang),book=bookOf(r.formulary,lang),all=linesOf(r,book),rows=pick==="all"?all:all.filter(x=>some(x.available)),priced=!!r.prices;
 const refs=new Map((r.references??[]).map(y=>[up(y.productCode),y]));
 const first=(x:Line)=>{const c=x.name.normalize("NFD")[0]?.toUpperCase()??"";return /[A-Z]/.test(c)?c:"0–9";};
 const sections=grouped(rows,x=>group==="letter"?first(x):group==="class"?x.medicineClass||null:x.group,group==="class"?t("Class not recorded","Classe non renseignée"):t("Other medicines","Autres médicaments"),
  x=>[codeOf(x.code),x.name,refStrength(x,refs)??doseIn(x.name),packWord(x.form,lang),quantity(x,x.available,lang),unitsOf(x,lang),x.reorder?number(n(x.reorder),lang):null,dayWords(x.nearest),...(priced?[x.price||x.listed?priceCell(x.price,lang):null]:[]),stateOf(x,lang)],lang);
 return {cols:[{label:["Code","Code"],nowrap:true,width:"8%"},{label:["Medicine","Médicament"],width:priced?"23%":"32%"},{label:["Strength","Dosage"],width:"9%"},{label:["Form and pack","Forme et conditionnement"],width:"14%"},{label:["Available","Disponible"],align:"right",width:"8%"},{label:["Unit","Unité"],width:"6%"},
   {label:["Minimum","Minimum"],align:"right",width:"7%"},{label:["Nearest expiry","Péremption la plus proche"],nowrap:true,width:"8%"},...(priced?[{label:["Selling price","Prix de vente"] as [string,string],align:"right" as const,nowrap:true,width:"9%"}]:[]),{label:["State","État"],width:"8%"}],sections,
  facts:[[t("Covers","Contenu"),pick==="all"?t("All medicines, with or without stock","Tous les médicaments, avec ou sans stock"):t("Medicines available now","Médicaments disponibles maintenant")],[t("Stock on","Stock au"),dayWords(r.today)!],
   [t("Medicines on this list","Médicaments sur cette liste"),number(rows.length,lang)],[t("Available now, of all medicines","Disponibles maintenant, sur tous"),number(all.filter(x=>some(x.available)).length,lang)+" / "+number(all.length,lang)]],
  notes:notes(t("Available: on the shelf, not expired, not held back and not reserved for a prescription.","Disponible : en rayon, non périmé, non bloqué et non réservé pour une ordonnance."),
   priced&&t("The price is for one pack as listed.","Le prix est celui d’un conditionnement tel qu’indiqué."),!priced&&t("Prices are left out: they were not available to this job.","Les prix sont omis : ils n’étaient pas accessibles à ce poste."),
   !r.references&&t("The approved medicine reference could not be read: classes, some strengths and reorder levels are missing.","La référence approuvée des médicaments n’a pas pu être lue : les classes, certains dosages et seuils manquent."),
   rows.some(x=>!x.listed)&&t("Some stock belongs to no medicine on the hospital’s list; it has a line of its own.","Du stock ne correspond à aucun médicament de la liste ; il a sa propre ligne."))};
}
/** The strength of the approved reference; the row's own field may be only words cut from the name. */
function refStrength(x:MedicineRow,refs:Map<string,Row>):string|null{return s((refs.get(up(x.id))??(x.ref===x.code?refs.get(up(x.code)):undefined))?.strength)||null;}

type Batch={b:Row;code:string|null;name:string;form:string;exp:string;left:number|null;past:boolean;hand:number};
function batchesOf(r:Read,keep:(x:Batch)=>boolean):Batch[]{
 const book=bookOf(r.formulary,r.lang),sort=inOrder(r.lang);
 return r.stock.map(b=>{const m=book.of(b),exp=day(b.expiryDate);return {b,code:m.code,name:m.name,form:m.form,exp,left:exp?daysBetween(r.today,exp):null,past:exp!==""&&exp<=r.today,hand:n(b.onHand)};}).filter(keep)
  .sort((x,y)=>sort(x.name,y.name)||x.exp.localeCompare(y.exp)||sort(s(x.b.batchNo),s(y.b.batchNo)));
}
/** A batch is given only while its last day is after today, as the pharmacy service counts it. */
function batchState(x:Batch,lang:Lang,soonDays?:number|null):Cell{const t=say(lang),st=up(x.b.status);
 return st==="RECALLED"?tone(t("Recalled","Rappelé"),"danger"):st==="QUARANTINED"?tone(t("In quarantine","En quarantaine"),"danger"):x.past?tone(t("Expired","Périmé"),"danger"):x.hand<0?tone(t("Negative stock, to correct","Stock négatif, à corriger"),"danger"):x.hand===0?tone(t("No stock","Sans stock"),"muted")
  :typeof soonDays==="number"&&x.left!==null&&x.left<=soonDays?tone(t("Expires soon","Bientôt périmé"),"high"):tone(t("Good","Bon"),"normal");}
const medicines=(l:Batch[])=>new Set(l.map(x=>batchCodes(x.b).sort().join("|"))).size;

/** 2. Every batch. pick: "stock" (something on the shelf) or "all". */
export function batchesSheet(r:Read,pick:string):Sheet{
 const {lang}=r,t=say(lang),l=batchesOf(r,x=>pick==="all"||x.hand!==0);
 return {cols:[{label:["Code","Code"],nowrap:true,width:"8%"},{label:["Medicine","Médicament"],width:"24%"},{label:["Batch","Lot"],width:"12%"},{label:["Expiry","Péremption"],nowrap:true,width:"9%"},{label:["Place","Emplacement"],width:"12%"},{label:["On the shelf","En rayon"],align:"right",width:"8%"},{label:["Reserved","Réservé"],align:"right",width:"8%"},{label:["Unit","Unité"],width:"7%"},{label:["State","État"],width:"12%"}],
  sections:[{rows:l.map(x=>[x.code,x.name,s(x.b.batchNo)||null,dayWords(x.exp),placeWord(x.b.locationCode,lang),s(x.b.onHand)?number(x.hand,lang):null,s(x.b.reserved)?number(n(x.b.reserved),lang):null,unitWord(x.b.unit,lang),batchState(x,lang,r.soonDays)])}],
  facts:[[t("Covers","Contenu"),pick==="all"?t("All batches, also those without stock","Tous les lots, même sans stock"):t("Batches with stock on the shelf","Lots avec du stock en rayon")],[t("Stock on","Stock au"),dayWords(r.today)!],[t("Batches / medicines","Lots / médicaments"),number(l.length,lang)+" / "+number(medicines(l),lang)],
   [t("Expired, still on the shelf","Périmés, encore en rayon"),number(l.filter(x=>x.past&&x.hand>0).length,lang)]],
  notes:notes(t("A batch kept in two places has one line for each place.","Un lot rangé à deux endroits a une ligne par endroit."),typeof r.soonDays==="number"?t(`Expires soon: within ${r.soonDays} days. A batch is no longer given on its last day.`,`Bientôt périmé : dans les ${r.soonDays} jours. Un lot n’est plus délivré le jour de sa péremption.`)
   :t("A batch is no longer given on its last day.","Un lot n’est plus délivré le jour de sa péremption."))};
}
/** 3. Expired, and expiring within the chosen days, only what is still on the shelf. */
export function expirySheet(r:Read,within:number):Sheet{
 const {lang}=r,t=say(lang),l=batchesOf(r,x=>x.hand>0&&x.left!==null&&(x.past||x.left<=within)).sort((a,b)=>a.exp.localeCompare(b.exp)),steps=[0,30,60,90,180].filter(d=>d<=within);
 const left=(x:Batch):Cell=>x.left===0?tone(t("Last day today","Dernier jour aujourd’hui"),"danger"):x.past?tone(t(`Expired ${-x.left!} ${x.left===-1?"day":"days"} ago`,`Périmé depuis ${-x.left!} j`),"danger"):tone(t(`${x.left} ${x.left===1?"day":"days"} left`,`${x.left} j restants`),"high");
 const held=(x:Batch):Cell=>up(x.b.status)==="ACTIVE"?t("In use","En service"):batchState(x,lang);
 const row=(x:Batch):Cell[]=>[x.name,s(x.b.batchNo)||null,placeWord(x.b.locationCode,lang),dayWords(x.exp),left(x),number(x.hand,lang),unitWord(x.b.unit,lang),x.past&&up(x.b.status)==="ACTIVE"?t("To remove","À retirer"):held(x)];
 const sections:Section[]=[{title:t("Expired","Périmés"),rows:l.filter(x=>x.past).map(row)},...steps.slice(1).map((d,i)=>({title:t(`Expires in ${steps[i]+1} to ${d} days`,`Périme dans ${steps[i]+1} à ${d} jours`),rows:l.filter(x=>!x.past&&x.left!>steps[i]&&x.left!<=d).map(row)}))];
 return {cols:[{label:["Medicine","Médicament"],width:"30%"},{label:["Batch","Lot"],width:"13%"},{label:["Place","Emplacement"],width:"12%"},{label:["Expiry","Péremption"],nowrap:true,width:"9%"},{label:["Time left","Délai"],width:"14%"},{label:["On the shelf","En rayon"],align:"right",width:"7%"},{label:["Unit","Unité"],width:"6%"},{label:["Batch state","État du lot"]}],sections,
  facts:[[t("Covers","Contenu"),t(`Expired, or expiring within ${within} days`,`Périmés, ou périmant dans les ${within} jours`)],[t("Counted on","Calculé au"),dayWords(r.today)!],[t("Expired batches","Lots périmés"),number(sections[0].rows.length,lang)],[t("Expiring batches","Lots bientôt périmés"),number(l.length-sections[0].rows.length,lang)]],
  notes:notes(t("Only batches with stock on the shelf. A batch is no longer given on its last day, so it counts as expired that day.","Seulement les lots avec du stock en rayon. Un lot n’est plus délivré le jour de sa péremption : il compte comme périmé ce jour-là."))};
}
/** 4. Nothing usable left, and at or below the approved reorder level. */
export function lowStockSheet(r:Read):Sheet{
 const {lang}=r,t=say(lang),all=linesOf(r,bookOf(r.formulary,lang)).filter(x=>x.listed),out=all.filter(x=>!some(x.available)),low=all.filter(x=>some(x.available)&&x.low);
 const row=(x:Line):Cell[]=>[x.name,packWord(x.form,lang),quantity(x,x.available,lang),unitsOf(x,lang),x.reorder?number(n(x.reorder),lang):null,some(x.expired)?quantity(x,x.expired,lang):null,stateOf(x,lang)];
 return {cols:[{label:["Medicine","Médicament"],width:"34%"},{label:["Form and pack","Forme et conditionnement"],width:"18%"},{label:["Available","Disponible"],align:"right",width:"9%"},{label:["Unit","Unité"],width:"8%"},{label:["Reorder level","Seuil de réappro"],align:"right",width:"10%"},{label:["Expired, to remove","Périmé, à retirer"],align:"right",width:"9%"},{label:["State","État"]}],
  sections:[{title:t("Nothing usable left","Plus rien d’utilisable"),rows:out.map(row)},{title:t("At or below the reorder level","Au seuil de réappro ou en dessous"),rows:low.map(row)}],
  facts:[[t("Stock on","Stock au"),dayWords(r.today)!],[t("Medicines checked","Médicaments vérifiés"),number(all.length,lang)],[t("Nothing usable left","Plus rien d’utilisable"),number(out.length,lang)],[t("At or below the reorder level","Au seuil ou en dessous"),number(low.length,lang)]],
  notes:notes(all.some(x=>!x.reorder)&&t(`Medicines without an approved reorder level: ${number(all.filter(x=>!x.reorder).length,lang)}. They are listed only when nothing usable is left.`,`Médicaments sans seuil de réappro approuvé : ${number(all.filter(x=>!x.reorder).length,lang)}. Ils ne figurent ici que s’il ne reste rien d’utilisable.`))};
}
/** 5. Only what the hospital itself classified as controlled. */
export function controlledSheet(r:Read):Sheet{
 const {lang}=r,t=say(lang),all=linesOf({...r,rules:r.rules??[]},bookOf(r.formulary,lang)).filter(x=>x.listed),l=all.filter(x=>x.control?.state==="controlled"),none=all.filter(x=>x.control?.state==="none").length;
 return {cols:[{label:["Code","Code"],nowrap:true,width:"8%"},{label:["Medicine","Médicament"],width:"25%"},{label:["Form and pack","Forme et conditionnement"],width:"15%"},{label:["Available","Disponible"],align:"right",width:"9%"},{label:["Unit","Unité"],width:"8%"},{label:["Nearest expiry","Péremption la plus proche"],nowrap:true,width:"11%"},{label:["Most given at once","Maximum par délivrance"],align:"right",width:"12%"},{label:["Witness","Témoin"]}],
  sections:[{rows:l.map(x=>{const b=x.control!.body,max=s(b?.maxDispenseQuantity);return [codeOf(x.code),x.name,packWord(x.form,lang),quantity(x,x.available,lang),unitsOf(x,lang),dayWords(x.nearest),max?[number(n(max),lang),unitWord(b?.unit,lang)].filter(Boolean).join(" × "):null,b?.witnessRequired===true?t("Required","Obligatoire"):b?.witnessRequired===false?t("Not required","Non obligatoire"):null];})}],
  facts:[[t("Controlled medicines","Médicaments contrôlés"),number(l.length,lang)],[t("Stock on","Stock au"),dayWords(r.today)!]],
  notes:notes(t("Only medicines the hospital classified as controlled, with an approved rule in force.","Seulement les médicaments classés comme contrôlés par l’hôpital, avec une règle approuvée en vigueur."),none>0&&t(`Medicines not classified yet, not on this list: ${number(none,lang)}.`,`Médicaments pas encore classés, absents de cette liste : ${number(none,lang)}.`))};
}
/** Every medicine in force with its selling price; the ones without a price say so in red. */
export function medicinePricesSheet(r:Omit<Read,"stock">):Sheet{
 const {lang}=r,t=say(lang),l=linesOf({...r,stock:[]},bookOf(r.formulary,lang)).filter(x=>x.listed),known=l.filter(x=>x.price).length;
 return {cols:[{label:["Code","Code"],nowrap:true,width:"12%"},{label:["Medicine","Médicament"],width:"36%"},{label:["Strength","Dosage"],width:"13%"},{label:["Form and pack","Forme et conditionnement"],width:"21%"},{label:["Selling price","Prix de vente"],align:"right",nowrap:true,width:"16%"}],
  sections:grouped(l,x=>x.group,t("Other medicines","Autres médicaments"),x=>[codeOf(x.code),x.name,doseIn(x.name),packWord(x.form,lang),priceCell(x.price,lang)],lang),
  facts:[[t("Covers","Contenu"),t("Every medicine on the hospital’s list, at the price in force","Tous les médicaments de la liste de l’hôpital, au prix en vigueur")],[t("On","Au"),dayWords(r.today)!],[t("Medicines","Médicaments"),number(l.length,lang)],[t("Without a price","Sans prix"),number(l.length-known,lang)]],
  notes:[t("The price is for one pack as listed.","Le prix est celui d’un conditionnement tel qu’indiqué.")]};
}
/** 6. The formulary in force. */
export function formularySheet({formulary,lang,today}:Pick<Read,"formulary"|"lang"|"today">):Sheet{
 const t=say(lang),book=bookOf(formulary,lang),sort=inOrder(lang),l=[...book.entries].sort((a,b)=>sort(a.name,b.name)),used=l.some(e=>e.use),unset=l.filter(e=>!e.use).length;
 const rule=(e:Known):Cell=>{const other=e.restrictions.filter(x=>!/^(?:NOT_)?HIGH_ALERT$/.test(x)),high=e.restrictions.includes("HIGH_ALERT"),text=[high?t("High alert","Haut risque"):"",...other].filter(Boolean).join("; ");return text?high?tone(text,"high"):text:e.restrictions.length?t("None","Aucune"):null;};
 const route=(e:Known)=>{if(!e.route||e.route==="TO_CONFIRM")return null;const w=routeWords(e.route,lang);return w[0].toUpperCase()+w.slice(1);};
 return {cols:[{label:["Code","Code"],nowrap:true,width:"11%"},{label:["Medicine","Médicament"],width:used?"23%":"30%"},{label:["Strength","Dosage"],width:"10%"},{label:["Form and pack","Forme et conditionnement"],width:"16%"},{label:["Route","Voie"],width:used?"13%":"18%"},...(used?[{label:["Permitted use","Usage autorisé"] as [string,string]}]:[]),{label:["Restriction","Restriction"],width:used?"11%":undefined}],
  sections:grouped(l,e=>e.category,t("Other medicines","Autres médicaments"),e=>[codeOf(e.code),e.name,doseIn(e.name)??doseIn(e.form),packWord(e.form,lang),route(e),...(used?[e.use]:[]),rule(e)],lang),
  facts:[[t("Medicines in force","Médicaments en vigueur"),number(l.length,lang)],[t("On","Au"),dayWords(today)!]],
  notes:notes(unset>0&&t(`Permitted use not set yet by the hospital, medicines: ${number(unset,lang)}.`,`Usage autorisé pas encore fixé par l’hôpital, médicaments : ${number(unset,lang)}.`),
   book.waiting>0&&t(`Waiting for approval, not on this list: ${number(book.waiting,lang)}.`,`En attente d’approbation, absents de cette liste : ${number(book.waiting,lang)}.`))};
}
const SUPPLIER:Record<string,[string,string,Tone]>={SUPPLIER_QUALIFIED:["Approved","Approuvé","normal"],SUPPLIER_DRAFT:["Waiting for approval","En attente d’approbation","high"],SUPPLIER_SUSPENDED:["Suspended","Suspendu","danger"]};
const CONTRACT:Record<string,[string,string]>={UNDER_CONTRACT:["Under contract","Sous contrat"],ENDING_SOON:["Contract ending soon","Contrat bientôt échu"],NO_CONTRACT:["No contract","Sans contrat"]};
/** 7. GET /api/operations/proxy/M21/procurement/office/suppliers, every page. */
export function suppliersSheet({rows,lang,today}:{rows:Row[];lang:Lang;today:string}):Sheet{
 const t=say(lang),sort=inOrder(lang),l=[...rows].sort((a,b)=>sort(s(a.title),s(b.title)));
 const count=(v:unknown)=>s(v)?number(n(v),lang):null;
 return {cols:[{label:["Supplier","Fournisseur"],width:"27%"},{label:["Telephone","Téléphone"],nowrap:true,width:"13%"},{label:["Email","E-mail"],width:"20%"},{label:["State","État"],width:"14%"},{label:["Contract","Contrat"],width:"12%"},{label:["Orders","Commandes"],align:"right",width:"7%"},{label:["Expired documents","Documents périmés"],align:"right"}],
  sections:[{rows:l.map(x=>{const st=SUPPLIER[s(x.status)],old=n(x.expiredDocuments);return [s(x.title)||null,s(x.phone)||null,s(x.email)||null,st?tone(st[lang==="fr"?1:0],st[2]):null,two(CONTRACT[s(x.contractState)],lang),count(x.orders),old>0?tone(number(old,lang)+" "+t("expired","périmés"),"danger"):count(x.expiredDocuments)];})}],
  facts:[[t("Suppliers","Fournisseurs"),number(l.length,lang)],[t("Approved","Approuvés"),number(l.filter(x=>s(x.status)==="SUPPLIER_QUALIFIED").length,lang)],[t("On","Au"),dayWords(today)!]],
  notes:[t("Every supplier of the hospital: the supplier’s record does not say which ones deliver medicines.","Tous les fournisseurs de l’hôpital : la fiche du fournisseur ne dit pas lesquels livrent des médicaments.")]};
}
/** The places that hold stock, to count one place at a time. */
export function placesOf(stock:Row[],lang:Lang):{value:string;label:string}[]{
 const sort=inOrder(lang);
 return [{value:"",label:say(lang)("All places","Tous les emplacements")},...[...new Set(stock.filter(b=>n(b.onHand)>0).map(b=>s(b.locationCode)).filter(Boolean))].map(c=>({value:c,label:placeWord(c,lang)!})).sort((a,b)=>sort(a.label,b.label))];
}
/** A cell the counter writes in: not a dash, which would read as "not recorded". */
export const BLANK="\u00a0";
/** 8. The count sheet. Blind unless asked: the counter does not see the figure to find. */
export function countSheet(r:Read,place:string,shown:boolean):Sheet{
 const {lang}=r,t=say(lang),l=batchesOf(r,x=>x.hand>0&&(!place||s(x.b.locationCode)===place));
 return {cols:[{label:["Medicine","Médicament"],width:"31%"},{label:["Batch","Lot"],width:"13%"},{label:["Expiry","Péremption"],nowrap:true,width:"9%"},{label:["Unit","Unité"],width:"7%"},...(shown?[{label:["In the system","Dans le système"] as [string,string],align:"right" as const,width:"9%"}]:[]),{label:["Counted","Compté"],width:"11%"},{label:["Remarks","Remarques"]}],
  sections:grouped(l,x=>placeWord(x.b.locationCode,lang),t("Place not recorded","Emplacement non renseigné"),x=>[x.name,s(x.b.batchNo)||null,x.past?tone(dayWords(x.exp)+" "+t("expired","périmé"),"danger"):dayWords(x.exp),unitWord(x.b.unit,lang),...(shown?[number(x.hand,lang)]:[]),BLANK,BLANK],lang),
  facts:[[t("Place","Emplacement"),place?placeWord(place,lang)!:t("All places","Tous les emplacements")],[t("Stock on","Stock au"),dayWords(r.today)!],[t("Batches to count","Lots à compter"),number(l.length,lang)],[t("Medicines","Médicaments"),number(medicines(l),lang)]],
  notes:notes(!shown&&t("The quantity in the system is left out on purpose, so the count is independent.","La quantité du système est omise volontairement, pour un comptage indépendant."),t("Batches with no stock in the system are not listed: write any other box found under the table.","Les lots sans stock dans le système ne figurent pas : notez sous le tableau toute autre boîte trouvée."))};
}
