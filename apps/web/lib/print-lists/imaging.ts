/**
 * Printable lists of imaging, the blood bank and the theatre: the answers of the services turned into sheets. Pure, so they are tested without a browser.
 * Nothing is made up: a value the service does not hold stays empty, and a column that could not be read is left out with a sentence.
 */
import type {Bi,Cell,Col,Lang,Section,Sheet} from "../../components/print-lists/types.ts";
import {facilityDay,showDateTime} from "../facility-format.ts";
import {formatMinor} from "../billing-and-cashier/format.ts";
import {currencyNameNow} from "../currency-words.ts";
import {decimalsFor,decimalsFromCurrencyList} from "../billing-and-cashier/amount.ts";

/** How the hospital writes dates, and its time zone. now is the moment of the read. */
export type Fmt={dateFormat:string;timeFormat:string;zone:string|null;now:number};
const at=(lang:Lang,b:Bi)=>b[lang==="fr"?1:0];
const text=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim():null;
const alpha=(lang:Lang)=>(a:string|null,b:string|null)=>a===null?(b===null?0:1):b===null?-1:a.localeCompare(b,lang,{sensitivity:"base",numeric:true});
/** The name in the reader's language, or the other one when only that is recorded. */
const named=(lang:Lang,en:unknown,fr:unknown)=>lang==="fr"?text(fr)??text(en):text(en)??text(fr);
const other=(lang:Lang,en:unknown,fr:unknown)=>lang==="fr"?(text(fr)?text(en):null):(text(en)?text(fr):null);
/** A hospital's own code as words: MAIN_FRIDGE becomes MAIN FRIDGE. */
const spaced=(v:unknown)=>text(v)?.replaceAll("_"," ")??null;
/** The day of a moment, in the hospital's zone and format. */
const dayOf=(v:unknown,f:Fmt)=>text(v)&&!Number.isNaN(Date.parse(String(v)))?showDateTime(String(v),f,{part:"date"},f.zone):null;
/** A calendar day (YYYY-MM-DD) in the hospital's format: it has no time, so no zone moves it. */
const plainDay=(v:unknown,f:Fmt)=>{const s=text(v);return s&&/^\d{4}-\d{2}-\d{2}/.test(s)?showDateTime(s.slice(0,10)+"T12:00:00Z",f,{part:"date"},"UTC"):null;};
const clock=(v:unknown,f:Fmt)=>text(v)&&!Number.isNaN(Date.parse(String(v)))?showDateTime(String(v),f,{part:"time"},f.zone).replace(f.zone?" "+f.zone:"\u0000",""):null;
const today=(f:Fmt)=>facilityDay(f.now,f.zone);
/** Rows put under their group, the groups in the given order and then by name. */
function grouped<T>(lang:Lang,rows:T[],key:(r:T)=>string,title:(k:string)=>string,order:readonly string[],row:(r:T)=>Cell[]):Section[]{
 const by=new Map<string,T[]>();for(const r of rows){const k=key(r);by.set(k,[...(by.get(k)??[]),r]);}
 const rank=(k:string)=>{const i=order.indexOf(k);return i<0?order.length:i;};
 return [...by.keys()].sort((a,b)=>rank(a)-rank(b)||alpha(lang)(title(a),title(b))).map(k=>({title:title(k),rows:by.get(k)!.map(row)}));
}
const LINES:Bi=["Number of lines","Nombre de lignes"];
const DATE:Bi=["State on","État au"];
const cut=(lang:Lang,n:number)=>at(lang,["The service gives the first "+n+" lines only: this list may not be complete.","Le service ne donne que les "+n+" premières lignes : cette liste est peut-être incomplète."]);

// ---- imaging -------------------------------------------------------------------------------------------------------------------------------------------
const MODALITY:Record<string,Bi>={Radiography:["X-ray","Radiographie"],"Contrast radiography":["X-ray with contrast","Radiographie avec produit de contraste"],Fluoroscopy:["Fluoroscopy","Radioscopie"],
 "Urography (technique unspecified)":["Urography","Urographie"],Ultrasound:["Ultrasound","Échographie"],"Doppler ultrasound":["Doppler ultrasound","Échographie Doppler"],Echocardiography:["Heart ultrasound","Échographie du cœur"],
 Elastography:["Elastography","Élastographie"],CT:["CT scan","Scanner"],"CT angiography":["CT scan of the vessels","Angioscanner"],MRI:["MRI","IRM"],Mammography:["Mammography","Mammographie"],Angiography:["Angiography","Angiographie"],
 "Interventional radiology":["Interventional radiology","Radiologie interventionnelle"],"Nuclear medicine":["Nuclear medicine","Médecine nucléaire"],"Dental imaging":["Dental imaging","Imagerie dentaire"],
 "Bone densitometry":["Bone densitometry","Ostéodensitométrie"],"Ophthalmic imaging":["Eye imaging","Imagerie de l’œil"]};
/** The short codes a machine or a set of questions carries. */
const MACHINE:Record<string,Bi>={DX:["X-ray","Radiographie"],CR:["X-ray","Radiographie"],XR:["X-ray","Radiographie"],US:["Ultrasound","Échographie"],CT:["CT scan","Scanner"],MR:["MRI","IRM"],MG:["Mammography","Mammographie"],
 RF:["Fluoroscopy","Radioscopie"],XA:["Angiography","Angiographie"],NM:["Nuclear medicine","Médecine nucléaire"],PT:["PET scan","TEP"],IO:["Dental imaging","Imagerie dentaire"],PX:["Dental panoramic X-ray","Panoramique dentaire"],
 BMD:["Bone densitometry","Ostéodensitométrie"],OP:["Eye imaging","Imagerie de l’œil"]};
const OTHER_EXAMS:Bi=["Other examinations","Autres examens"];
const machineWord=(lang:Lang,code:unknown)=>at(lang,MACHINE[String(code??"").toUpperCase()]??["Other","Autre"]);

export type Exam={refCode:string;examEn:string;examFr:string|null;modality:string;modalityCode:string};
export type Price={chargeCode:string;description:string|null;descriptionFr:string|null;unit:string|null;currency:string;unitPriceMinor:number;taxRateBp?:number|null;effectiveFrom?:string|null;sourceCodes?:string[]};
/** 15 000, as at the cash desk. null when the hospital's currency list does not say how many decimals the currency has. */
export function amount(lang:Lang,minor:number|null|undefined,currency:string,currencies:unknown):string|null{
 const d=decimalsFor(decimalsFromCurrencyList(currencies),currency);
 if(d===null||typeof minor!=="number"||!Number.isFinite(minor))return null;
 return formatMinor(Math.round(minor),d,"",lang);
}
/** The amount heading carries the currency when there is one; with several, each amount carries its own. */
const priceCol=(currencies:string[]):Col=>({label:currencies.length===1?["Price ("+currencyNameNow(currencies[0],"en")+")","Prix ("+currencyNameNow(currencies[0],"fr")+")"]:["Price","Prix"],align:"right",nowrap:true,width:"17%"});

const noPrice=(lang:Lang):Cell=>({text:at(lang,["No price","Sans prix"]),tone:"danger"});
/** The price exists, but the currency list that says how to write it could not be read. */
const unreadPrice=(lang:Lang):Cell=>({text:at(lang,["Price not read","Prix non lu"]),tone:"high"});

export function examSheet(lang:Lang,f:Fmt,exams:Exam[],prices:Price[]|null,currencies:unknown):Sheet{
 const money=[...new Set((prices??[]).map(p=>p.currency))],priced=new Map<string,Set<string>>(),unread=new Set<string>();
 for(const p of prices??[]){
  const a=amount(lang,p.unitPriceMinor,p.currency,currencies);if(a===null){for(const code of p.sourceCodes??[])unread.add(code);continue;}
  for(const code of p.sourceCodes??[]){const s=priced.get(code)??new Set<string>();s.add(money.length===1?a:a+" "+currencyNameNow(p.currency,lang));priced.set(code,s);}
 }
 const shown=prices!==null&&exams.some(e=>priced.has(e.refCode)||unread.has(e.refCode));
 const rows=[...exams].sort((a,b)=>alpha(lang)(named(lang,a.examEn,a.examFr),named(lang,b.examEn,b.examFr)));
 const kind=(e:Exam)=>MODALITY[e.modality]?e.modality:"";
 const notes:string[]=[];
 if(prices===null)notes.push(at(lang,["Prices could not be read for your job: they are not on this list.","Les prix n’ont pas pu être lus pour votre poste : ils ne figurent pas sur cette liste."]));
 else if(!shown&&exams.length)notes.push(at(lang,["No price is linked to these examinations yet. See the imaging price list.","Aucun prix n’est encore lié à ces examens. Voir la liste des prix de l’imagerie."]));
 const cols:Col[]=[{label:["Code","Code"],width:"12%",nowrap:true},{label:["Examination","Examen"]},{label:["Name in French","Nom en anglais"],width:shown?"33%":"41%"},...(shown?[priceCol(money)]:[])];
 const sections=grouped(lang,rows,kind,k=>at(lang,MODALITY[k]??OTHER_EXAMS),Object.keys(MODALITY),e=>[e.refCode||null,named(lang,e.examEn,e.examFr),other(lang,e.examEn,e.examFr),
  ...(shown?[priced.has(e.refCode)?[...priced.get(e.refCode)!].join(" / "):unread.has(e.refCode)?unreadPrice(lang):noPrice(lang)]:[])]);
 return {cols,sections,notes,facts:[[at(lang,["What it covers","Contenu"]),at(lang,["Examinations this hospital offers","Examens proposés par cet hôpital"])],[at(lang,DATE),plainDay(today(f),f)??""],
  [at(lang,["Number of examinations","Nombre d’examens"]),String(exams.length)],[at(lang,["Types of examination","Types d’examen"]),String(sections.length)]]};
}

export function imagingPriceSheet(lang:Lang,f:Fmt,prices:Price[],currencies:unknown):Sheet{
 const money=[...new Set(prices.map(p=>p.currency))],taxed=prices.some(p=>typeof p.taxRateBp==="number"&&p.taxRateBp>0);
 const rows=[...prices].sort((a,b)=>alpha(lang)(named(lang,a.description,a.descriptionFr),named(lang,b.description,b.descriptionFr))).map(p=>{
  const a=amount(lang,p.unitPriceMinor,p.currency,currencies);
  return [p.chargeCode,named(lang,p.description,p.descriptionFr),a===null?unreadPrice(lang):money.length===1?a:a+" "+currencyNameNow(p.currency,lang),
   ...(taxed?[typeof p.taxRateBp==="number"?new Intl.NumberFormat(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:2}).format(p.taxRateBp/100)+" %":null]:[]),dayOf(p.effectiveFrom,f)] as Cell[];});
 return {cols:[{label:["Code","Code"],width:"14%",nowrap:true},{label:["Examination","Examen"]},priceCol(money),...(taxed?[{label:["Tax","Taxe"],align:"right",nowrap:true,width:"10%"} as Col]:[]),{label:["In force since","En vigueur depuis"],width:"16%",nowrap:true}],
  sections:[{rows}],facts:[[at(lang,["What it covers","Contenu"]),at(lang,["Imaging prices in force","Prix de l’imagerie en vigueur"])],[at(lang,DATE),plainDay(today(f),f)??""],
   [at(lang,["Number of prices","Nombre de prix"]),String(prices.length)],[at(lang,["Currency","Monnaie"]),money.map(c=>currencyNameNow(c,lang)).join(", ")]],
  notes:taxed?[at(lang,["Prices are shown before tax.","Les prix sont indiqués hors taxe."])]:[]};
}

export type Machine={name:string;room:string;modalityCode:string;model:string|null;serialNumber:string|null;stateCode:string;nextServiceDate:string|null};
export function machineSheet(lang:Lang,f:Fmt,machines:Machine[]):Sheet{
 const state=(s:string):Cell=>s==="IN_SERVICE"?{text:at(lang,["In service","En service"]),tone:"normal"}:s==="RESTRICTED"?{text:at(lang,["Restricted use","Usage limité"]),tone:"high"}
  :s==="OUT_OF_SERVICE"?{text:at(lang,["Out of service","Hors service"]),tone:"danger"}:null;
 const now=today(f),count=(s:string)=>machines.filter(m=>m.stateCode===s).length;
 const rows=[...machines].sort((a,b)=>alpha(lang)(a.name,b.name));
 const due=(d:string|null):Cell=>{const t=plainDay(d,f);return t&&d!<now?{text:t+" ("+at(lang,["overdue","en retard"])+")",tone:"high"}:t;};
 const sections=grouped(lang,rows,m=>m.room,k=>k,[],m=>[m.name,machineWord(lang,m.modalityCode),m.model,m.serialNumber,due(m.nextServiceDate),state(m.stateCode)]);
 return {cols:[{label:["Machine","Appareil"]},{label:["Type","Type"],width:"14%"},{label:["Model","Modèle"],width:"17%"},{label:["Serial number","Numéro de série"],width:"15%"},{label:["Next service","Prochain entretien"],width:"16%"},{label:["State","État"],width:"14%",nowrap:true}],
  sections,facts:[[at(lang,["Rooms","Salles"]),String(sections.length)],[at(lang,["Machines","Appareils"]),String(machines.length)],
   [at(lang,["In service","En service"]),String(count("IN_SERVICE"))],[at(lang,["Restricted use","Usage limité"]),String(count("RESTRICTED"))],
   [at(lang,["Out of service","Hors service"]),String(count("OUT_OF_SERVICE"))],[at(lang,DATE),plainDay(now,f)??""]],alerts:machines.length>=200?[cut(lang,200)]:[]};
}

export type ConfigItem={configKey:string;status:string;content:Record<string,unknown>|null};
/** The questions asked before an examination: only the version in force of each type. Content: {questions:[code | {code,en,fr}]}, or a map of codes. */
export function safetySheet(lang:Lang,f:Fmt,items:ConfigItem[]):Sheet{
 const word=(v:unknown,code:string):string=>{
  if(typeof v==="string"&&v.trim()&&v!==code)return v.trim();
  if(v&&typeof v==="object"){const o=v as Record<string,unknown>;for(const k of [lang,"label","text","question",lang==="fr"?"en":"fr"]){const t=text(o[k]);if(t)return t;}}
  return code.replaceAll("_"," ");
 };
 const active=items.filter(i=>i.status==="ACTIVE");
 const sections=active.map(i=>{
  const q=i.content?.questions;
  const rows=Array.isArray(q)?q.map((x,n)=>[word(x,typeof x==="string"?x:text((x as Record<string,unknown>|null)?.code)??String(n+1))])
   :Object.entries(i.content??{}).filter(([k])=>!["title","source","questions"].includes(k)).map(([k,v])=>[word(v,k)]);
  return {title:machineWord(lang,i.configKey),rows};
 }).filter(s=>s.rows.length).sort((a,b)=>alpha(lang)(a.title,b.title));
 return {cols:[{label:["Question asked before the examination","Question posée avant l’examen"]}],sections,facts:[[at(lang,["Types of examination","Types d’examen"]),String(sections.length)],
  [at(lang,["Number of questions","Nombre de questions"]),String(sections.reduce((n,s)=>n+s.rows.length,0))],[at(lang,DATE),plainDay(today(f),f)??""]]};
}

export type StockItem={name:string;kind:string;lot:string;expiryDate:string|null;onHand:number;minimum:number};
export function imagingStockSheet(lang:Lang,f:Fmt,items:StockItem[]):Sheet{
 const now=today(f),KIND:Record<string,Bi>={CONTRAST:["Contrast products","Produits de contraste"],CONSUMABLE:["Consumables","Consommables"]};
 const expired=(i:StockItem)=>!!i.expiryDate&&i.expiryDate<now;
 const state=(i:StockItem):Cell=>expired(i)?{text:at(lang,["Expired","Périmé"]),tone:"danger"}:i.onHand===0?{text:at(lang,["None left","Épuisé"]),tone:"danger"}
  :i.onHand<=i.minimum?{text:at(lang,["Low","Stock bas"]),tone:"high"}:{text:at(lang,["Enough","Suffisant"]),tone:"normal"};
 const rows=[...items].sort((a,b)=>alpha(lang)(a.name,b.name)||(a.expiryDate??"9").localeCompare(b.expiryDate??"9"));
 return {cols:[{label:["Item","Article"]},{label:["Batch","Lot"],width:"16%"},{label:["Expiry","Péremption"],width:"13%",nowrap:true},{label:["In stock","En stock"],width:"11%",align:"right"},{label:["Minimum","Minimum"],width:"11%",align:"right"},{label:["State","État"],width:"14%",nowrap:true}],
  sections:grouped(lang,rows,i=>i.kind,k=>at(lang,KIND[k]??["Other","Autres"]),Object.keys(KIND),i=>[i.name,i.lot,plainDay(i.expiryDate,f),i.onHand,i.minimum,state(i)]),
  facts:[[at(lang,LINES),String(items.length)],[at(lang,DATE),plainDay(now,f)??""],[at(lang,["At or below the minimum","Au minimum ou en dessous"]),String(items.filter(i=>i.onHand<=i.minimum).length)],
   [at(lang,["Expired","Périmés"]),String(items.filter(expired).length)]],alerts:items.length>=200?[cut(lang,200)]:[]};
}

// ---- blood bank ----------------------------------------------------------------------------------------------------------------------------------------
const PRODUCT:Record<string,Bi>={WHOLE_BLOOD:["Whole blood","Sang total"],PACKED_RED_CELLS:["Packed red cells","Culot globulaire"],PLASMA:["Plasma","Plasma"],PLATELETS:["Platelets","Plaquettes"]};
const BLOOD_GROUPS=["O+","O-","A+","A-","B+","B-","AB+","AB-"];
const SHELF:Record<string,string>={WHOLE_BLOOD:"blood_shelf_life_days_whole_blood",PACKED_RED_CELLS:"blood_shelf_life_days_red_cells",PLASMA:"blood_shelf_life_days_plasma",PLATELETS:"blood_shelf_life_days_platelets"};
/** Still in the blood bank: an issued or given bag is not. */
const IN_BANK=["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","RETURNED"];
const productWord=(lang:Lang,code:string)=>PRODUCT[code]?at(lang,PRODUCT[code]):code.replaceAll("_"," ");
/** No patient, no donor: the origin and the reservation of a bag are never read here. */
export type BloodUnit={unitId:string;unitRef:string;productCode:string;groupCode:string;state:string;storageCode:string|null;intakeStorageCode?:string|null;collectedAt?:string|null;expiresAt:string;expired:boolean;expiringSoon?:boolean};
/** A bag that moved while the pages were read is counted once. */
const once=(units:BloodUnit[])=>[...new Map(units.map(u=>[u.unitId,u])).values()];

export function bloodStockSheet(lang:Lang,f:Fmt,all:BloodUnit[]):Sheet{
 const read=once(all),units=read.filter(u=>IN_BANK.includes(u.state)),out=read.filter(u=>u.state==="ISSUED").length;
 const STATE:Record<string,Bi>={RECEIVED:["Being tested","En cours d’analyse"],QUARANTINED:["Held: do not use","Bloquée : ne pas utiliser"],AVAILABLE:["Available","Disponible"],RESERVED:["Reserved","Réservée"],RETURNED:["Returned: to check","Retournée : à vérifier"]};
 const group=(u:BloodUnit)=>{const i=BLOOD_GROUPS.indexOf(u.groupCode);return i<0?99:i;};
 const rows=[...units].sort((a,b)=>group(a)-group(b)||a.groupCode.localeCompare(b.groupCode)||a.expiresAt.localeCompare(b.expiresAt)||a.unitRef.localeCompare(b.unitRef));
 const state=(u:BloodUnit):Cell=>u.expired?{text:at(lang,["Expired: do not use","Périmée : ne pas utiliser"]),tone:"danger"}
  :{text:at(lang,STATE[u.state]),tone:u.state==="AVAILABLE"?"normal":u.state==="RESERVED"?"low":"high"};
 const expiry=(u:BloodUnit):Cell=>{const d=dayOf(u.expiresAt,f);return d&&!u.expired&&u.expiringSoon?{text:d+" ("+at(lang,["soon","bientôt"])+")",tone:"high"}:d;};
 return {cols:[{label:["Unit number","Numéro de poche"],width:"21%"},{label:["Group","Groupe"],width:"10%",nowrap:true},{label:["Collected","Prélevée le"],width:"13%",nowrap:true},{label:["Expiry","Péremption"],width:"18%",nowrap:true},{label:["Storage place","Lieu de conservation"]},{label:["State","État"],width:"22%"}],
  sections:grouped(lang,rows,u=>u.productCode,k=>productWord(lang,k),Object.keys(PRODUCT),u=>[u.unitRef,{text:u.groupCode,bold:true},dayOf(u.collectedAt,f),expiry(u),spaced(u.storageCode)??spaced(u.intakeStorageCode),state(u)]),
  facts:[[at(lang,["Units in the blood bank","Poches à la banque de sang"]),String(units.length)],[at(lang,DATE),dayOf(new Date(f.now).toISOString(),f)??""],
   [at(lang,["Available","Disponibles"]),String(units.filter(u=>u.state==="AVAILABLE"&&!u.expired).length)],[at(lang,["Reserved","Réservées"]),String(units.filter(u=>u.state==="RESERVED"&&!u.expired).length)],
   [at(lang,["Expiring soon","Bientôt périmées"]),String(units.filter(u=>u.expiringSoon&&!u.expired).length)],[at(lang,["Expired, to discard","Périmées, à éliminer"]),String(units.filter(u=>u.expired).length)]],
  notes:out?[at(lang,["Units already issued to the wards are not on this list: "+out+".","Les poches déjà remises aux services ne figurent pas sur cette liste : "+out+"."])]:[]};
}

export function bloodProductSheet(lang:Lang,f:Fmt,all:BloodUnit[],settings:{key:string;value:unknown}[]|null):Sheet{
 const units=once(all).filter(u=>IN_BANK.includes(u.state)&&!u.expired),ready=units.filter(u=>u.state==="AVAILABLE"),stray=ready.filter(u=>!BLOOD_GROUPS.includes(u.groupCode)).length;
 const products=[...Object.keys(PRODUCT),...[...new Set(units.map(u=>u.productCode))].filter(p=>!PRODUCT[p]).sort()];
 const days=(p:string)=>{const v=settings?.find(s=>s.key===SHELF[p])?.value;return typeof v==="number"?v+" "+at(lang,["days","jours"]):null;};
 const rows=products.map(p=>{const here=units.filter(u=>u.productCode===p),free=here.filter(u=>u.state==="AVAILABLE"),n=(k:(u:BloodUnit)=>boolean)=>here.filter(k).length;
  return [{text:productWord(lang,p),bold:true},...(settings?[days(p)]:[]),...BLOOD_GROUPS.map(g=>free.filter(u=>u.groupCode===g).length),{text:String(free.length),bold:true},n(u=>u.state==="RESERVED"),n(u=>u.state!=="RESERVED"&&u.state!=="AVAILABLE")] as Cell[];});
 const notes=[at(lang,["The figures under each blood group count the available units only. Expired units are not counted.","Les chiffres sous chaque groupe sanguin comptent uniquement les poches disponibles. Les poches périmées ne sont pas comptées."])];
 if(stray)notes.push(at(lang,["Available units with another group written on them, counted in the total only: "+stray+".","Poches disponibles portant un autre groupe, comptées dans le total seulement : "+stray+"."]));
 if(!settings)notes.push(at(lang,["The keeping time of each product could not be read for your job.","La durée de conservation de chaque produit n’a pas pu être lue pour votre poste."]));
 return {cols:[{label:["Product","Produit"]},...(settings?[{label:["Keeps for","Se conserve"],width:"10%",nowrap:true} as Col]:[]),...BLOOD_GROUPS.map(g=>({label:[g,g],align:"right",width:"6%",nowrap:true}) as Col),
   {label:["Available","Disponibles"],align:"right",width:"10%"},{label:["Reserved","Réservées"],align:"right",width:"9%"},{label:["Held or in tests","Bloquées ou en analyse"],align:"right",width:"11%"}],
  sections:[{rows}],facts:[[at(lang,["Products","Produits"]),String(products.length)],[at(lang,DATE),dayOf(new Date(f.now).toISOString(),f)??""],[at(lang,["Units available","Poches disponibles"]),String(ready.length)],[at(lang,["Units in the blood bank","Poches à la banque de sang"]),String(units.length)]],notes};
}

// ---- theatre -------------------------------------------------------------------------------------------------------------------------------------------
export type TheatreEntry={kind:string;code:string;labelEn:string;labelFr:string;requiresLaterality:boolean;usualMinutes:number|null;status:string};
const waiting=(lang:Lang,rows:TheatreEntry[]):[string,string]=>[at(lang,["Waiting for approval, not printed","En attente d’approbation, non imprimés"]),String(rows.filter(r=>r.status==="DRAFT").length)];
export function procedureSheet(lang:Lang,f:Fmt,entries:TheatreEntry[]):Sheet{
 const all=entries.filter(e=>e.kind==="PROCEDURE"),used=all.filter(e=>e.status==="ACTIVE").sort((a,b)=>alpha(lang)(named(lang,a.labelEn,a.labelFr),named(lang,b.labelEn,b.labelFr)));
 return {cols:[{label:["Procedure","Intervention"]},{label:["Name in French","Nom en anglais"],width:"33%"},{label:["Side to be marked","Côté à marquer"],width:"14%"},{label:["Usual time","Durée habituelle"],width:"14%",align:"right",nowrap:true}],
  sections:[{rows:used.map(e=>[named(lang,e.labelEn,e.labelFr),other(lang,e.labelEn,e.labelFr),e.requiresLaterality?at(lang,["Yes","Oui"]):at(lang,["No","Non"]),typeof e.usualMinutes==="number"?e.usualMinutes+" min":null])}],
  facts:[[at(lang,["Procedures in use","Interventions en usage"]),String(used.length)],[at(lang,DATE),plainDay(today(f),f)??""],waiting(lang,all)],alerts:all.length>=500?[cut(lang,500)]:[]};
}
export function theatreRoomSheet(lang:Lang,f:Fmt,entries:TheatreEntry[]):Sheet{
 const all=entries.filter(e=>e.kind==="ROOM"),rank=["ACTIVE","DRAFT","RETIRED"];
 const state=(s:string):Cell=>s==="ACTIVE"?{text:at(lang,["In use","En usage"]),tone:"normal"}:s==="DRAFT"?{text:at(lang,["Waiting for approval","En attente d’approbation"]),tone:"high"}:{text:at(lang,["No longer used","N’est plus utilisée"]),tone:"muted"};
 const rows=[...all].sort((a,b)=>rank.indexOf(a.status)-rank.indexOf(b.status)||alpha(lang)(named(lang,a.labelEn,a.labelFr),named(lang,b.labelEn,b.labelFr)));
 return {cols:[{label:["Theatre room","Salle d’opération"]},{label:["Name in French","Nom en anglais"],width:"36%"},{label:["State","État"],width:"24%"}],
  sections:[{rows:rows.map(e=>[named(lang,e.labelEn,e.labelFr),other(lang,e.labelEn,e.labelFr),state(e.status)])}],
  facts:[[at(lang,["Rooms in use","Salles en usage"]),String(all.filter(e=>e.status==="ACTIVE").length)],[at(lang,DATE),plainDay(today(f),f)??""]],alerts:all.length>=500?[cut(lang,500)]:[]};
}

export type TheatreCase={caseId:string;patientRef:string;procedureCode:string;laterality:string;surgeonId:string|null;priority:string;roomCode:string|null;scheduledStart:string|null;scheduledEnd:string|null;state:string};
export type PatientName={patientId:string;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;patientNumber?:unknown};
export type StaffPerson={practitionerId:string;displayName:string};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const isPatientId=(v:string)=>UUID.test(v);
/** The hospital patient number the registry gave with the name; a reference from outside is printed as it was written. */
const record=(ref:string,p:PatientName|undefined)=>isPatientId(ref)?text(p?.patientNumber)??"—":ref;
const patientOf=(names:PatientName[]|null,ref:string)=>names?.find(n=>String(n.patientId).toLowerCase()===ref.toLowerCase());
const unnamed=(lang:Lang)=>at(lang,["Some patient names could not be read for your job.","Certains noms de patients n’ont pas pu être lus pour votre poste."]);
const label=(lang:Lang,entries:TheatreEntry[],kind:string,code:string|null)=>{const e=code?entries.find(x=>x.kind===kind&&x.code===code):undefined;return e?named(lang,e.labelEn,e.labelFr):spaced(code);};

export function programmeSheet(lang:Lang,f:Fmt,day:string,cases:TheatreCase[],entries:TheatreEntry[],names:PatientName[]|null,staff:StaffPerson[]|null):Sheet{
 const STATE:Record<string,Bi>={PROPOSED:["Proposed","Proposée"],BOOKED:["Booked, not ready yet","Réservée, pas encore prête"],PRE_OP_VERIFIED:["Ready for theatre","Prête pour le bloc"],IN_PROCEDURE:["In theatre","Au bloc"],RECOVERY:["In recovery","En salle de réveil"],COMPLETED:["Completed","Terminée"]};
 const SIDE:Record<string,Bi>={LEFT:["Left","Gauche"],RIGHT:["Right","Droite"],BILATERAL:["Both sides","Les deux côtés"],MIDLINE:["Midline","Ligne médiane"],NOT_APPLICABLE:["No side","Sans côté"]};
 const urgency=(p:string):Cell=>p==="EMERGENCY"?{text:at(lang,["Emergency","Urgence vitale"]),tone:"danger"}:p==="URGENT"?{text:at(lang,["Urgent","Urgent"]),tone:"high"}:p==="ELECTIVE"?at(lang,["Planned","Programmée"]):null;
 const kept=[...new Map(cases.map(c=>[c.caseId,c])).values()].filter(c=>c.state!=="CANCELLED").sort((a,b)=>(a.scheduledStart??"9").localeCompare(b.scheduledStart??"9")),off=cases.length-cases.filter(c=>c.state!=="CANCELLED").length;
 const born=(p:PatientName|undefined)=>plainDay(p?.dateOfBirth,f)??(typeof p?.estimatedAgeYears==="number"?at(lang,["about "+p.estimatedAgeYears+" years","environ "+p.estimatedAgeYears+" ans"]):null);
 const surgeon=(id:string|null)=>id?text(staff?.find(s=>s.practitionerId.toLowerCase()===id.toLowerCase())?.displayName):null;
 const noRoom=at(lang,["No room yet","Pas encore de salle"]);
 const sections=grouped(lang,kept,c=>c.roomCode??"",k=>k?label(lang,entries,"ROOM",k)??noRoom:noRoom,[],c=>{const p=patientOf(names,c.patientRef),end=clock(c.scheduledEnd,f);
  return [(clock(c.scheduledStart,f)??"–")+(end?" – "+end:""),{text:text(p?.legalName)??"",bold:true},record(c.patientRef,p),born(p),label(lang,entries,"PROCEDURE",c.procedureCode),SIDE[c.laterality]?at(lang,SIDE[c.laterality]):null,urgency(c.priority),surgeon(c.surgeonId),STATE[c.state]?at(lang,STATE[c.state]):null];});
 const notes:string[]=[];
 if(off)notes.push(at(lang,["Cancelled operations are not printed: "+off+".","Les interventions annulées ne sont pas imprimées : "+off+"."]));
 if(kept.some(c=>!text(patientOf(names,c.patientRef)?.legalName)))notes.push(unnamed(lang));
 if(kept.some(c=>c.surgeonId&&!surgeon(c.surgeonId)))notes.push(at(lang,["Some surgeons’ names could not be read.","Le nom de certains chirurgiens n’a pas pu être lu."]));
 return {cols:[{label:["Time","Heure"],width:"10%",nowrap:true},{label:["Patient","Patient"],width:"17%"},{label:["Record no.","N° de dossier"],width:"9%"},{label:["Born","Né(e) le"],width:"9%"},{label:["Procedure","Intervention"]},{label:["Side","Côté"],width:"7%"},{label:["Urgency","Urgence"],width:"9%"},{label:["Surgeon","Chirurgien"],width:"13%"},{label:["State","État"],width:"11%"}],
  sections,facts:[[at(lang,["Day","Jour"]),plainDay(day,f)??day],[at(lang,["Operations","Interventions"]),String(kept.length)],[at(lang,["Rooms used","Salles utilisées"]),String(new Set(kept.map(c=>c.roomCode).filter(Boolean)).size)],[at(lang,["Emergencies","Urgences vitales"]),String(kept.filter(c=>c.priority==="EMERGENCY").length)]],notes};
}

export type Tray={setId:string;code:string;name:string;pieces:number;state:string;sterileUntil:string|null};
export const TRAY_STATES=["STERILE","ISSUED","DIRTY","CLEAN","PACKED","LOADED","QUARANTINE"] as const;
/** day is the hospital's today as the service answers it. full: a state whose first 100 sets only were given. */
export function traySheet(lang:Lang,f:Fmt,all:Tray[],day:string,full:boolean):Sheet{
 const STATE:Record<string,Bi>={STERILE:["Sterile: ready","Stérile : prête"],ISSUED:["Issued to theatre","Remise au bloc"],DIRTY:["Used: to clean","Utilisée : à nettoyer"],CLEAN:["Cleaned: to pack","Nettoyée : à emballer"],PACKED:["Packed: to sterilise","Emballée : à stériliser"],LOADED:["In the steriliser","Dans le stérilisateur"],QUARANTINE:["Held: do not use","Bloquée : ne pas utiliser"]};
 const trays=[...new Map(all.map(t=>[t.setId,t])).values()].sort((a,b)=>alpha(lang)(a.name,b.name)||a.code.localeCompare(b.code)),expired=(t:Tray)=>t.state==="STERILE"&&(!t.sterileUntil||t.sterileUntil.slice(0,10)<day);
 const state=(t:Tray):Cell=>expired(t)?{text:at(lang,["Sterility expired","Stérilité périmée"]),tone:"danger"}:STATE[t.state]?{text:at(lang,STATE[t.state]),tone:t.state==="STERILE"?"normal":t.state==="QUARANTINE"?"danger":t.state==="ISSUED"?"low":"high"}:null;
 return {cols:[{label:["Instrument set","Boîte d’instruments"]},{label:["Number","Numéro"],width:"15%",nowrap:true},{label:["Pieces","Pièces"],width:"10%",align:"right"},{label:["Sterile until","Stérile jusqu’au"],width:"16%",nowrap:true},{label:["State","État"],width:"26%"}],
  sections:[{rows:trays.map(t=>[t.name,t.code,t.pieces,plainDay(t.sterileUntil,f),state(t)])}],
  facts:[[at(lang,["Instrument sets","Boîtes d’instruments"]),String(trays.length)],[at(lang,DATE),plainDay(day,f)??""],[at(lang,["Sterile and ready","Stériles et prêtes"]),String(trays.filter(t=>t.state==="STERILE"&&!expired(t)).length)],[at(lang,["Sterility expired","Stérilité périmée"]),String(trays.filter(expired).length)]],
  notes:full?[at(lang,["The service gives the first 100 sets of each state only: this list may not be complete.","Le service ne donne que les 100 premières boîtes de chaque état : cette liste est peut-être incomplète."])]:[]};
}

export type Steriliser={name:string;state:string;dailyTestOn:string|null;dailyTestResult:string|null;maintenanceDue:string|null};
export function steriliserSheet(lang:Lang,f:Fmt,items:Steriliser[],day:string):Sheet{
 const late=(m:Steriliser)=>!!m.maintenanceDue&&m.maintenanceDue.slice(0,10)<day;
 return {cols:[{label:["Steriliser","Stérilisateur"]},{label:["State","État"],width:"17%",nowrap:true},{label:["Last daily test","Dernier test du jour"],width:"17%",nowrap:true},{label:["Result","Résultat"],width:"14%",nowrap:true},{label:["Maintenance due","Entretien prévu le"],width:"24%"}],
  sections:[{rows:[...items].sort((a,b)=>alpha(lang)(a.name,b.name)).map(m=>[m.name,
   m.state==="IN_SERVICE"?{text:at(lang,["In service","En service"]),tone:"normal"}:m.state==="OUT_OF_SERVICE"?{text:at(lang,["Out of service","Hors service"]),tone:"danger"}:null,plainDay(m.dailyTestOn,f),
   m.dailyTestResult==="PASS"?{text:at(lang,["Passed","Réussi"]),tone:"normal"}:m.dailyTestResult==="FAIL"?{text:at(lang,["Failed","Échoué"]),tone:"danger"}:null,
   late(m)?{text:plainDay(m.maintenanceDue,f)+" ("+at(lang,["overdue","en retard"])+")",tone:"high"}:plainDay(m.maintenanceDue,f)])}],
  facts:[[at(lang,["Sterilisers","Stérilisateurs"]),String(items.length)],[at(lang,DATE),plainDay(day,f)??""],[at(lang,["In service","En service"]),String(items.filter(m=>m.state==="IN_SERVICE").length)],[at(lang,["Tested today","Testés aujourd’hui"]),String(items.filter(m=>m.dailyTestOn?.slice(0,10)===day).length)]]};
}

export type Implant={implantId:string;description:string;lotOrSerial:string|null;recordedAt:string;corrected:boolean;patientRef:string;procedureCode:string};
/** The implants recorded in one month of the hospital's calendar. A line replaced by a correction is left out: its correction is printed. */
export const implantsOf=(items:Implant[],month:string,f:Fmt)=>[...new Map(items.map(i=>[i.implantId,i])).values()].filter(i=>!i.corrected&&facilityDay(i.recordedAt,f.zone).startsWith(month));
export function implantSheet(lang:Lang,f:Fmt,month:string,items:Implant[],entries:TheatreEntry[],names:PatientName[]|null):Sheet{
 const rows=[...items].sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt));
 const [y,m]=month.split("-").map(Number),words=new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(Date.UTC(y,m-1,1)));
 return {cols:[{label:["Recorded on","Enregistré le"],width:"11%",nowrap:true},{label:["Implant","Implant"]},{label:["Batch or serial number","Lot ou numéro de série"],width:"18%"},{label:["Patient","Patient"],width:"20%"},{label:["Record no.","N° de dossier"],width:"11%"},{label:["Procedure","Intervention"],width:"20%"}],
  sections:[{rows:rows.map(i=>[dayOf(i.recordedAt,f),i.description,i.lotOrSerial,text(patientOf(names,i.patientRef)?.legalName),record(i.patientRef,patientOf(names,i.patientRef)),label(lang,entries,"PROCEDURE",i.procedureCode)])}],
  facts:[[at(lang,["Month","Mois"]),words],[at(lang,["Implants recorded","Implants enregistrés"]),String(rows.length)]],notes:rows.some(i=>!text(patientOf(names,i.patientRef)?.legalName))?[unnamed(lang)]:[]};
}
