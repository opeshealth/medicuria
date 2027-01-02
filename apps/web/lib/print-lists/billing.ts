/**
 * The printable lists of billing and insurance: the services' answers turned into the paper's rows. Pure, so it is tested without a browser.
 * Money: whole numbers in the smallest unit of their currency. Sums are made only inside one currency; two currencies are never added together.
 */
import type {Bi,Cell,Col,Lang,Section,Sheet,Tone} from "../../components/print-lists/types.ts";
import {decimalsFor,decimalsFromCurrencyList} from "../billing-and-cashier/amount.ts";
import {currencyDisplayName,formatMinor} from "../billing-and-cashier/format.ts";

export type Row=Record<string,unknown>;
/** How dates are written: the hospital's format and time zone. day = YYYY-MM-DD at the hospital, for choosing a month. */
export type When={date:(v:unknown)=>string|null;time:(v:unknown)=>string|null;day:(v:unknown)=>string};
export type Money={known:(cur:string)=>boolean;name:(cur:string)=>string;text:(minor:unknown,cur:unknown,withName:boolean)=>string|null;/** An exact sum, which may be larger than one amount. */sum:(minor:bigint,cur:string)=>string|null};
type Ctx={lang:Lang;money:Money;when:When};

const at=(b:Bi,lang:Lang)=>b[lang==="fr"?1:0];
const s=(v:unknown):string|null=>{const x=v===null||v===undefined?"":String(v).trim();return x||null;};
const cur=(v:unknown):string=>s(v)??"";
/** A whole number of the service, or null when it is not one: an amount that is missing is never read as 0. */
const whole=(v:unknown):number|null=>{if(v===null||v===undefined||v==="")return null;const n=Number(v);return Number.isSafeInteger(n)?n:null;};
const listOf=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-/i;
const words=(code:string)=>{const t=code.replace(/[_.]+/g," ").trim();return /^[A-Z0-9 ]+$/.test(t)&&t.length>4?t[0]+t.slice(1).toLowerCase():t;};
/** Alphabetical as a reader of that language expects: accents and capitals do not count, numbers in order. */
export const byText=(lang:Lang)=>{const c=new Intl.Collator(lang,{sensitivity:"base",numeric:true});return (a:string|null|undefined,b:string|null|undefined)=>c.compare(a??"",b??"");};
/** Month YYYY-MM as words: December 2026, décembre 2026. */
export const monthName=(m:string,lang:Lang)=>/^\d{4}-\d{2}$/.test(m)?new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(m+"-01T00:00:00Z")):m;
/** First and last day of a month, YYYY-MM-DD. */
export function monthDays(m:string):[string,string]{const [y,k]=m.split("-").map(Number);return [m+"-01",new Date(Date.UTC(y,k,0)).toISOString().slice(0,10)];}

/** The number of decimals: the hospital's approved currency list; for a job that may not read it, the ISO 4217 number. Unknown: no amount is printed. */
export function moneyOf(currencies:unknown,settings:unknown,lang:Lang):Money{
 const map=decimalsFromCurrencyList(currencies);
 const digits=(c:string):number|null=>{
  const own=decimalsFor(map,c);if(own!==null)return own;
  try{return /^[A-Z]{3}$/.test(c)&&Intl.supportedValuesOf("currency").includes(c)?new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??null:null;}catch{return null;}
 };
 const name=(c:string)=>currencyDisplayName(settings,c,lang);
 return {name,known:c=>digits(c)!==null,text:(minor,c,withName)=>{const n=whole(minor),k=cur(c),d=digits(k);return n===null||d===null?null:formatMinor(n,d,withName?name(k):"",lang);},
  sum:(minor,c)=>{const d=digits(c);return d===null?null:formatMinor(minor,d,name(c),lang);}};
}
/** Exact sums, one for each currency. */
export class Sums{
 private by=new Map<string,bigint>();
 add(c:unknown,minor:unknown){const n=whole(minor),k=cur(c);if(n!==null&&k)this.by.set(k,(this.by.get(k)??0n)+BigInt(n));return this;}
 text(money:Money):string|null{return [...this.by].sort((a,b)=>a[0]<b[0]?-1:1).map(([c,n])=>money.sum(n,c)).filter(Boolean).join(" · ")||null;}
}
/** One currency on the whole list: its name stands in the heading. Several: beside every amount. */
function amounts(rows:Row[],money:Money){
 const all=new Set(rows.map(r=>cur(r.currency)).filter(Boolean)),one=all.size===1?[...all][0]:null;
 return {col:(label:Bi,width?:string):Col=>({label:one?[label[0]+" ("+money.name(one)+")",label[1]+" ("+money.name(one)+")"]:label,align:"right",nowrap:true,width}),
  of:(minor:unknown,r:Row)=>money.text(minor,r.currency,!one)};
}
const percentOf=(bp:unknown,lang:Lang):string|null=>{const n=whole(bp);return n===null?null:new Intl.NumberFormat(lang==="fr"?"fr":"en-GB",{maximumFractionDigits:2}).format(n/100)+(lang==="fr"?" %":"%");};
const cutNote=(n:number,lang:Lang,what:Bi)=>at(["Not the whole list: the service gives the "+n+" most recent "+what[0]+" only, and older ones of this period may be missing.","Liste incomplète : le service donne seulement les "+n+" "+what[1]+" ; de plus anciens de cette période peuvent manquer."],lang);

// ---------------------------------------------------------------- departments, units, states
export const GROUPS=["CONSULTATION","LABORATORY","IMAGING","PHARMACY","PROCEDURES","WARD","THEATRE","MATERNITY","OTHER"] as const;
const GROUP:Record<string,Bi>={CONSULTATION:["Consultation","Consultation"],LABORATORY:["Laboratory","Laboratoire"],IMAGING:["Imaging","Imagerie"],PHARMACY:["Pharmacy","Pharmacie"],PROCEDURES:["Procedures","Actes"],
 WARD:["Wards","Hospitalisation"],THEATRE:["Theatre","Bloc opératoire"],MATERNITY:["Maternity","Maternité"],OTHER:["Other services","Autres prestations"]};
export const groupName=(g:unknown,lang:Lang)=>at(GROUP[String(g)]??GROUP.OTHER,lang);
const UNIT:Record<string,Bi>={EACH:["each","l’unité"],PER_DAY:["per day","par jour"],PER_UNIT:["per unit","par unité"]};
const unit=(u:unknown,lang:Lang)=>s(u)?at(UNIT[String(u)]??UNIT.EACH,lang):null;
const STATE:Record<string,[Bi,Tone|undefined]>={DRAFT:[["Waiting for approval","À approuver"],"high"],ACTIVE:[["In use","En service"],"normal"],RETIRED:[["Ended","Arrêté"],"muted"],SUSPENDED:[["Suspended","Suspendu"],"high"],
 PROPOSED:[["Waiting for approval","À approuver"],"high"],APPROVED:[["Approved","Approuvé"],"normal"]};
const state=(v:unknown,lang:Lang):Cell=>{const x=STATE[String(v)];return x?{text:at(x[0],lang),tone:x[1]}:null;};
/** An installation made before December 2026 kept the set-up marker in some French names; staff read them without it. */
const clean=(v:unknown)=>s(v)?.replace(/\s*\((?:SYNTHETIC(?:-DEMO tariff)?)\)$/,"")||null;
const nameOf=(r:Row,lang:Lang,fr:unknown)=>(lang==="fr"?clean(fr):null)??clean(r.description);

// ---------------------------------------------------------------- 1. price list
/** The latest price in force of each charge code and currency: the one a bill takes. */
export function latestPrices(rows:Row[]):Row[]{
 const best=new Map<string,Row>();
 for(const r of rows){const k=r.chargeCode+"|"+cur(r.currency),old=best.get(k);if(!old||Date.parse(String(r.effectiveFrom))>Date.parse(String(old.effectiveFrom)))best.set(k,r);}
 return [...best.values()];
}
export function priceSheet(read:Row[],{lang,money,when}:Ctx,department:string,narrow=false):Sheet{
 const rows=latestPrices(read),m=amounts(rows,money),cmp=byText(lang);
 const line=(r:Row):Cell[]=>[s(r.chargeCode),nameOf(r,lang,r.descriptionFr),...(narrow?[]:[unit(r.unit,lang),s(r.taxCode)?percentOf(r.taxRateBp,lang):at(["none","aucune"],lang)]),m.of(r.unitPriceMinor??r.amountMinor,r),when.date(r.effectiveFrom)];
 const sorted=(of:Row[])=>of.sort((a,b)=>cmp(nameOf(a,lang,a.descriptionFr),nameOf(b,lang,b.descriptionFr))||cmp(s(a.chargeCode),s(b.chargeCode))).map(line);
 const sections:Section[]=narrow?[{rows:sorted(rows)}]:GROUPS.map(g=>({title:groupName(g,lang),rows:sorted(rows.filter(r=>((GROUPS as readonly string[]).includes(String(r.group))?r.group:"OTHER")===g))})).filter(x=>x.rows.length);
 const taxed=!narrow&&rows.some(r=>s(r.taxCode)),english=lang==="fr"&&(narrow||rows.some(r=>!clean(r.descriptionFr)));
 return {cols:[{label:["Code","Code"],nowrap:true,width:"14%"},{label:["Service or item","Prestation ou article"]},...(narrow?[]:[{label:["Unit","Unité"] as Bi,nowrap:true,width:"10%"},{label:["Tax","Taxe"] as Bi,align:"right" as const,nowrap:true,width:"9%"}]),
   m.col(["Price","Prix"],"15%"),{label:["In force since","En vigueur depuis"],nowrap:true,width:"13%"}],sections,
  facts:[[at(["Department","Service"],lang),GROUP[department]?groupName(department,lang):at(["All departments","Tous les services"],lang)],[at(["Prices in force","Prix en vigueur"],lang),String(rows.length)]],
  notes:[...(taxed?[at(["Prices are before tax. The tax shown is added on the bill.","Les prix sont hors taxe. La taxe indiquée est ajoutée sur la facture."],lang)]:[]),
   ...(english?[at(["",narrow?"Les noms sont ceux de la liste de base ; ils peuvent être en anglais.":"Un nom resté en anglais n’a pas encore de nom français enregistré."],lang)]:[]),
   ...(narrow?[at(["Your job reads the prices without departments, units and taxes, so these are not shown.","Votre poste lit les prix sans les services, les unités ni les taxes : ils ne sont pas indiqués."],lang)]:[])]};
}

// ---------------------------------------------------------------- 2. without a price, 10. charge codes
const KIND_GROUP:Record<string,string>={CONSULTATION:"CONSULTATION",REGISTRATION:"CONSULTATION",TRIAGE_ARRIVAL:"CONSULTATION",LAB_TEST:"LABORATORY",IMAGING:"IMAGING",DISPENSE:"PHARMACY",EMAR_DOSE:"PHARMACY",PROCEDURE:"PROCEDURES",BED:"WARD",BED_DAY:"WARD",WARD_ROUND:"WARD"};
/** The department of a charge code, by the rule of the price list (PriceListSql): what the hospital recorded, else the service it is used for, else its code (LAB-101), else other. */
export function groupFinder(mappings:Row[]|null):(code:Row)=>string{
 const mapped=new Map<string,string>();
 for(const x of mappings??[])if(x.status==="ACTIVE"){const g=KIND_GROUP[String(x.source_kind)]??"OTHER",k=String(x.charge_code),old=mapped.get(k);if(!old||g<old)mapped.set(k,g);}
 return c=>s(c.category)??mapped.get(String(c.code))??GROUPS.find(g=>g.slice(0,3)===/^([A-Z]{3})-\d{3,}$/.exec(String(c.code))?.[1])??"OTHER";
}
function byGroup(codes:Row[],mappings:Row[]|null,lang:Lang,line:(r:Row)=>Cell[]):Section[]{
 const of=groupFinder(mappings),cmp=byText(lang),by=new Map<string,Row[]>();
 for(const c of codes){const g=of(c);by.set(g,[...(by.get(g)??[]),c]);}
 return GROUPS.filter(g=>by.has(g)).map(g=>({title:groupName(g,lang),rows:by.get(g)!.sort((a,b)=>cmp(nameOf(a,lang,a.description_fr),nameOf(b,lang,b.description_fr))||cmp(s(a.code),s(b.code))).map(line)}));
}
export function unpricedSheet(codes:Row[],prices:Row[],mappings:Row[]|null,given:Row[]|null,{lang,when}:Ctx):Sheet{
 const priced=new Set(prices.map(p=>String(p.chargeCode))),without=codes.filter(c=>c.status==="ACTIVE"&&!priced.has(String(c.code)));
 const met=new Map<string,{r:Row;n:number;last:string}>();
 for(const g of given??[]){const k=g.sourceKind+"|"+g.sourceCode,old=met.get(k),t=String(g.occurredAt??"");if(!old)met.set(k,{r:g,n:1,last:t});else{old.n++;if(Date.parse(t)>Date.parse(old.last))old.last=t;}}
 const noPrice:Cell={text:at(["No price","Sans prix"],lang),tone:"danger"},cmp=byText(lang),human=(v:unknown)=>{const x=s(v);return x&&!UUID.test(x)?x:null;};
 const done=[...met.values()].map(x=>({name:human(x.r.sourceLabel)??human(x.r.sourceCode)??groupName(KIND_GROUP[String(x.r.sourceKind)],lang),x})).sort((a,b)=>cmp(a.name,b.name));
 return {cols:[{label:["Code","Code"],nowrap:true,width:"18%"},{label:["Service or item","Prestation ou article"]},{label:["Times given","Fois donnée"],align:"right",nowrap:true,width:"12%"},{label:["Last given","Dernière fois"],nowrap:true,width:"14%"},{label:["Price","Prix"],align:"right",nowrap:true,width:"12%"}],
  sections:[...(done.length?[{title:at(["Already given to patients, not billed for lack of a price","Déjà données à des patients, non facturées faute de prix"],lang),rows:done.map(({name,x}):Cell[]=>[human(x.r.sourceCode),name,x.n,when.date(x.last),noPrice])}]:[]),
   ...byGroup(without,mappings,lang,c=>[s(c.code),nameOf(c,lang,c.description_fr),null,null,noPrice])],
  facts:[[at(["On the list without a price in force","Sur la liste sans prix en vigueur"],lang),String(without.length)],[at(["Given without a price","Données sans prix"],lang),given?String(given.length):""]],
  notes:given?undefined:[at(["Your job may not read the services already given without a price.","Votre poste ne peut pas lire les prestations déjà données sans prix."],lang)]};
}
export function chargeCodeSheet(codes:Row[],mappings:Row[]|null,taxes:Row[]|null,accounts:Row[]|null,shown:string,{lang}:Ctx):Sheet{
 const tax=new Map((taxes??[]).map(t=>[String(t.code),t.rate_bp])),account=new Map((accounts??[]).map(a=>[String(a.code),s(a.name)]));
 return {cols:[{label:["Code","Code"],nowrap:true,width:"14%"},{label:["Service or item","Prestation ou article"]},{label:["Unit","Unité"],nowrap:true,width:"10%"},{label:["Tax","Taxe"],align:"right",nowrap:true,width:"9%"},{label:["Income account","Compte de produits"],width:"26%"}],
  sections:byGroup(codes,mappings,lang,c=>[s(c.code),nameOf(c,lang,c.description_fr),unit(c.unit,lang),s(c.tax_code)?percentOf(tax.get(String(c.tax_code)),lang)??s(c.tax_code):at(["none","aucune"],lang),[s(c.revenue_account_code),account.get(String(c.revenue_account_code))].filter(Boolean).join(" ")||null]),
  facts:[[at(["State","État"],lang),STATE[shown]?at(STATE[shown][0],lang):""],[at(["Charge codes","Codes de facturation"],lang),String(codes.length)]]};
}

// ---------------------------------------------------------------- 3. ways to pay
const WAY:Record<string,Bi>={CASH:["Cash","Espèces"],CARD:["Card","Carte"],MOBILE_MONEY:["Mobile money","Mobile money"],BANK_TRANSFER:["Bank transfer","Virement bancaire"],OTHER:["Other","Autre"]};
const wayKind=(k:unknown,lang:Lang)=>at(WAY[String(k)]??WAY.OTHER,lang);
/** "Cash", "Mobile money (Orange money)": the kind, and the hospital's own name when it says more. */
export function wayName(t:Row|undefined,code:unknown,lang:Lang):string|null{
 const c=s(code);if(!t)return c?(WAY[c]?at(WAY[c],lang):words(c)):null;
 const kind=String(t.kind),own=String(t.code);
 return own===kind?wayKind(kind,lang):kind==="OTHER"?words(own):wayKind(kind,lang)+" ("+words(own)+")";
}
export function waysSheet(tenders:Row[],accounts:Row[]|null,{lang}:Ctx):Sheet{
 const cmp=byText(lang),name=new Map((accounts??[]).map(a=>[String(a.code),s(a.name)]));
 const line=(t:Row):Cell[]=>[wayName(t,t.code,lang),wayKind(t.kind,lang),t.kind==="CASH"?at(["Counted at the end of the shift","Comptées à la fin du poste"],lang):t.requires_gateway===true?at(["Confirmed by the payment service","Confirmé par le service de paiement"],lang):at(["Checked by a second person","Vérifié par une deuxième personne"],lang),
  [s(t.ledger_account_code),name.get(String(t.ledger_account_code))].filter(Boolean).join(" ")||null,state(t.status,lang)];
 const rows=tenders.filter(t=>t.status!=="RETIRED").sort((a,b)=>(a.status==="ACTIVE"?0:1)-(b.status==="ACTIVE"?0:1)||cmp(wayName(a,a.code,lang),wayName(b,b.code,lang)));
 return {cols:[{label:["Way to pay","Mode de paiement"],width:"24%"},{label:["Kind","Type"],width:"16%"},{label:["How it is checked","Contrôle"]},{label:["Money goes to","Compte crédité"],width:"24%"},{label:["State","État"],nowrap:true,width:"15%"}],
  sections:[{rows:rows.map(line)}],facts:[[at(["In use","En service"],lang),String(rows.filter(t=>t.status==="ACTIVE").length)],[at(["Waiting for approval","À approuver"],lang),String(rows.filter(t=>t.status==="DRAFT").length)]]};
}

// ---------------------------------------------------------------- 4. insurers, 5. rules
const PAYER_LIMIT=100;
const share=(v:unknown,lang:Lang)=>{const x=s(v);if(x===null)return null;const n=Number(x);return Number.isFinite(n)?percentOf(Math.round(n*100),lang):null;};
const days=(v:unknown,lang:Lang)=>{const n=whole(v);return n===null?null:n+" "+at(n===1?["day","jour"]:["days","jours"],lang);};
export function payersSheet(payers:Row[],{lang}:Ctx):Sheet{
 const cmp=byText(lang),kept=payers.filter(p=>p.status!=="REFUSED"),refused=payers.length-kept.length;
 const line=(p:Row):Cell[]=>[s(p.name),s(p.payer_code),s(p.plan_name),s(p.covers),share(p.patient_share_percent,lang),days(p.claim_days,lang),s(p.needs_authorization_note),s(p.exclusions)];
 const T:[string,Bi][]=[["ACTIVE",["In use","En service"]],["DRAFT",["Waiting for approval","À approuver"]],["SUSPENDED",["Suspended","Suspendus"]]];
 return {cols:[{label:["Insurer or payer","Assureur ou payeur"],width:"17%"},{label:["Code","Code"],width:"8%"},{label:["Plan","Formule"],width:"12%"},{label:["What it covers","Ce qui est couvert"]},{label:["Patient pays","Part du patient"],align:"right",width:"8%"},{label:["Time to claim","Délai de demande"],align:"right",width:"8%"},{label:["Needs permission for","Accord préalable pour"],width:"15%"},{label:["Not covered","Non couvert"],width:"15%"}],
  sections:T.map(([k,t])=>({title:at(t,lang),rows:kept.filter(p=>p.status===k).sort((a,b)=>cmp(s(a.name),s(b.name))||cmp(s(a.plan_name),s(b.plan_name))).map(line)})).filter(x=>x.rows.length),
  facts:[[at(["Insurers and payers","Assureurs et payeurs"],lang),String(kept.length)],[at(["In use","En service"],lang),String(kept.filter(p=>p.status==="ACTIVE").length)]],
  notes:[...(refused?[at([refused+" refused proposal(s) are left out.",refused+" proposition(s) refusée(s) non reprise(s)."],lang)]:[]),],
  alerts:payers.length>=PAYER_LIMIT?[cutNote(PAYER_LIMIT,lang,["insurers","assureurs les plus récents"])]:[]};
}
export function rulesSheet(payer:Row|undefined,rules:Row[],{lang,when}:Ctx):Sheet{
 const cmp=byText(lang),live=rules.filter(r=>!r.retired_at&&r.review_status!=="REFUSED");
 const T:[string,Bi][]=[["CODE",["Services the insurer accepts","Prestations acceptées par l’assureur"]],["AUTH_REQUIRED",["Permission before the service","Accord avant la prestation"]],["APPEAL_GROUND",["Reasons accepted for an appeal","Motifs de recours acceptés"]]];
 return {cols:[{label:["Code","Code"],nowrap:true,width:"16%"},{label:["Service or rule","Prestation ou règle"]},{label:["List of codes","Liste de codes"],width:"15%"},{label:["Permission","Accord préalable"],nowrap:true,width:"14%"},{label:["Since","Depuis"],nowrap:true,width:"11%"},{label:["State","État"],nowrap:true,width:"16%"}],
  sections:T.map(([k,t])=>({title:at(t,lang),rows:live.filter(r=>r.rule_kind===k).sort((a,b)=>cmp(s(a.code_system),s(b.code_system))||cmp(s(a.code),s(b.code))).map((r):Cell[]=>[s(r.code),s(r.description),s(r.code_system),
   k!=="AUTH_REQUIRED"?null:r.requires_authorization===true?{text:at(["Needed","Nécessaire"],lang),tone:"high"}:r.requires_authorization===false?at(["Not needed","Pas nécessaire"],lang):null,when.date(r.created_at),state(r.review_status,lang)])})).filter(x=>x.rows.length),
  facts:payer?[[at(["Insurer","Assureur"],lang),s(payer.name)??""],[at(["Plan","Formule"],lang),s(payer.plan_name)??""],[at(["Patient pays","Part du patient"],lang),share(payer.patient_share_percent,lang)??""],[at(["Time to claim","Délai de demande"],lang),days(payer.claim_days,lang)??""],
   [at(["What it covers","Ce qui est couvert"],lang),s(payer.covers)??""],[at(["Not covered","Non couvert"],lang),s(payer.exclusions)??""],[at(["Rules","Règles"],lang),String(live.length)]]:[]};
}

// ---------------------------------------------------------------- 6. payments received
/** One confirmed payment, from its own journal (never cut), with the details of the payments list when it still holds it (the newest 200). */
export type Paid={id:string;at:unknown;currency:string;amountMinor:number;account:string|null;detail?:Row};
export function paymentsOf(journals:Row[],details:Row[]|null):Paid[]{
 const known=new Map((details??[]).map(d=>[String(d.paymentId),d])),seen=new Set<string>(),out:Paid[]=[];
 for(const j of journals){
  const id=String(j.sourceId);if(j.kind!=="PAYMENT"||seen.has(id))continue;
  const got=listOf(j.lines).find(l=>(whole(l.debitMinor)??0)>0),amount=whole(got?.debitMinor);if(amount===null)continue;
  seen.add(id);out.push({id,at:j.postedAt,currency:cur(j.currency),amountMinor:amount,account:s(got?.accountCode),detail:known.get(id)});
 }
 return out.sort((a,b)=>Date.parse(String(a.at))-Date.parse(String(b.at)));
}
/** The way to pay of an account of the books. Two ways that go to the same account cannot be told apart there: both are named. */
export function wayOfAccount(tenders:Row[],lang:Lang):(account:string|null)=>string{
 const by=new Map<string,Row[]>();
 for(const t of tenders)if(t.status!=="DRAFT"){const k=String(t.ledger_account_code);by.set(k,[...(by.get(k)??[]),t]);}
 return a=>{const all=by.get(a??"")??[],use=all.filter(t=>t.status==="ACTIVE"),from=use.length?use:all;
  return [...new Set(from.map(t=>wayName(t,t.code,lang)))].sort(byText(lang)).join(at([" or "," ou "],lang))||at(["Not known","Non connu"],lang);};
}
const BILL:Record<string,Bi>={CONSULTATION:GROUP.CONSULTATION,LAB_TEST:GROUP.LABORATORY,IMAGING:GROUP.IMAGING,MEDICATION:GROUP.PHARMACY,PROCEDURE:GROUP.PROCEDURES,WARD:["Ward","Hospitalisation"],THEATRE:GROUP.THEATRE,MATERNITY:GROUP.MATERNITY,OTHER:["Other","Autre"]};
const billFor=(categories:unknown,lang:Lang)=>listOf(categories).map(c=>at(BILL[String(c.category)]??BILL.OTHER,lang)).join(", ")||null;
const PAID_NOTE:Bi=["Confirmed payments of bills. Deposits taken in advance are not included, and refunds are not taken off.","Paiements de factures confirmés. Les avances reçues ne sont pas comprises et les remboursements ne sont pas déduits."];
export function dayPaymentsSheet(paid:Paid[],tenders:Row[],{lang,money,when}:Ctx,day:string):Sheet{
 const tender=new Map(tenders.map(t=>[String(t.code),t])),of=wayOfAccount(tenders,lang),m=amounts(paid,money),cmp=byText(lang);
 const way=(p:Paid)=>p.detail?wayName(tender.get(String(p.detail.tenderCode)),p.detail.tenderCode,lang)!:of(p.account);
 const by=new Map<string,Paid[]>(),all=new Sums();
 for(const p of paid){by.set(way(p),[...(by.get(way(p))??[]),p]);all.add(p.currency,p.amountMinor);}
 const ways=[...by].sort((a,b)=>cmp(a[0],b[0])),sum=(of:Paid[])=>of.reduce((t,p)=>t.add(p.currency,p.amountMinor),new Sums()).text(money);
 const older=paid.filter(p=>!p.detail).length,line=(p:Paid):Cell[]=>[when.time(p.at),s(p.detail?.receiptNumber),s(p.detail?.patientName),billFor(p.detail?.categories,lang),m.of(p.amountMinor,p),
  !p.detail?null:p.detail.verified===false?{text:at(["To check","À vérifier"],lang),tone:"high"}:p.detail.verified===true?at(["Checked","Vérifié"],lang):null];
 return {cols:[{label:["Time","Heure"],nowrap:true,width:"9%"},{label:["Receipt","Reçu"],nowrap:true,width:"10%"},{label:["Patient","Patient"]},{label:["For","Pour"],width:"24%"},m.col(["Amount","Montant"],"17%"),{label:["Check","Contrôle"],nowrap:true,width:"11%"}],
  sections:ways.map(([title,of])=>({title:title+(sum(of)?" · "+sum(of):""),rows:of.map(line)})),
  facts:[[at(["Day","Jour"],lang),when.date(day+"T12:00:00Z")??day],[at(["Payments","Paiements"],lang),String(paid.length)],[at(["Received in all","Total reçu"],lang),all.text(money)??""],...ways.map(([k,of]):[string,string]=>[k,sum(of)??""])],
  notes:[at(PAID_NOTE,lang),...(older?[at(["The service gives the receipt, the patient and the check of its 200 most recent payments only: "+older+" payment(s) of this day show the time, the way to pay and the amount.","Le service donne le reçu, le patient et le contrôle de ses 200 derniers paiements seulement : "+older+" paiement(s) de ce jour indiquent l’heure, le mode et le montant."],lang)]:[])]};
}
export function monthPaymentsSheet(paid:Paid[],tenders:Row[],{lang,money,when}:Ctx,month:string):Sheet{
 const of=wayOfAccount(tenders,lang),cmp=byText(lang),ways=[...new Set(paid.map(p=>of(p.account)))].sort(cmp),currencies=[...new Set(paid.map(p=>p.currency))].sort(),m=amounts(paid,money);
 const all=new Sums();for(const p of paid)all.add(p.currency,p.amountMinor);
 const sum=(x:Paid[])=>x.length?m.of(x.reduce((n,p)=>n+p.amountMinor,0),x[0]):null;
 const sections=currencies.map(c=>{const mine=paid.filter(p=>p.currency===c),byDay=new Map<string,Paid[]>();
  for(const p of mine){const d=when.day(p.at);byDay.set(d,[...(byDay.get(d)??[]),p]);}
  return {title:currencies.length>1?money.name(c):undefined,rows:[...byDay].sort((a,b)=>a[0]<b[0]?-1:1).map(([d,x]):Cell[]=>[when.date(d+"T12:00:00Z")??d,x.length,...ways.map(w=>sum(x.filter(p=>of(p.account)===w))),{text:sum(x)??"",bold:true}])};});
 return {cols:[{label:["Day","Jour"],nowrap:true,width:"12%"},{label:["Payments","Paiements"],align:"right",nowrap:true,width:"9%"},...ways.map((w):Col=>({label:[w,w],align:"right",nowrap:true})),m.col(["Total","Total"],"16%")],sections,
  facts:[[at(["Month","Mois"],lang),monthName(month,lang)],[at(["Payments","Paiements"],lang),String(paid.length)],[at(["Received in all","Total reçu"],lang),all.text(money)??""],
   ...ways.map((w):[string,string]=>[w,paid.filter(p=>of(p.account)===w).reduce((t,p)=>t.add(p.currency,p.amountMinor),new Sums()).text(money)??""])],
  notes:[at(PAID_NOTE,lang),at(["A day without a payment is not listed. An empty box (–) means nothing was received that way.","Un jour sans paiement n’est pas indiqué. Une case vide (–) signifie que rien n’a été reçu par ce mode."],lang)]};
}

// ---------------------------------------------------------------- 7. shifts
const SHIFT:Record<string,[Bi,Tone|undefined]>={OPEN:[["Open","Ouvert"],"high"],SUBMITTED:[["To be counted","À compter"],"high"],CLOSED:[["Closed","Fermé"],"normal"]};
export type ShiftRead={state:string;rows:Row[]|null};
export function shiftsSheet(reads:ShiftRead[],nameOfStaff:(id:unknown)=>string|null,{lang,money,when}:Ctx,month:string):Sheet{
 const seen=new Set<string>(),all=reads.flatMap(r=>r.rows??[]).filter(r=>!seen.has(String(r.shiftId))&&!!seen.add(String(r.shiftId)));
 const rows=all.filter(r=>when.day(r.openedAt).startsWith(month)).sort((a,b)=>Date.parse(String(a.openedAt))-Date.parse(String(b.openedAt))),m=amounts(rows,money);
 const cut=reads.some(r=>(r.rows?.length??0)>=100&&when.day(r.rows![r.rows!.length-1].openedAt)>=month+"-01"),refused=reads.some(r=>!r.rows);
 const gap=(r:Row):Cell=>{const n=whole(r.varianceMinor),t=m.of(r.varianceMinor,r);return n===null||t===null?null:n===0?{text:at(["none","aucun"],lang),tone:"normal"}:n<0?{text:t+" "+at(["short","manque"],lang),tone:"danger"}:{text:"+"+t+" "+at(["over","en trop"],lang),tone:"high"};};
 const short=new Sums(),over=new Sums();for(const r of rows){const n=whole(r.varianceMinor);if(n!==null&&n<0)short.add(r.currency,n);if(n!==null&&n>0)over.add(r.currency,n);}
 return {cols:[{label:["Shift","Poste"],nowrap:true,width:"8%"},{label:["Cashier","Caissier"]},{label:["Opened","Ouvert"],nowrap:true,width:"12%"},{label:["Closed","Fermé"],nowrap:true,width:"12%"},m.col(["Start money","Fonds de caisse"]),m.col(["Refunds paid","Remboursé"]),m.col(["Expected","Attendu"]),m.col(["Counted","Compté"]),{label:["Difference","Écart"],align:"right",nowrap:true},{label:["State","État"],nowrap:true,width:"9%"}],
  sections:[{rows:rows.map((r):Cell[]=>[s(r.shiftNumber),nameOfStaff(r.cashierId),when.time(r.openedAt)?when.date(r.openedAt)+" "+when.time(r.openedAt):null,when.time(r.closedAt)?when.date(r.closedAt)+" "+when.time(r.closedAt):null,m.of(r.openingFloatMinor,r),m.of(r.paidOutMinor,r),m.of(r.expectedCashMinor,r),m.of(r.countedCashMinor,r),gap(r),SHIFT[String(r.status)]?{text:at(SHIFT[String(r.status)][0],lang),tone:SHIFT[String(r.status)][1]}:null])}],
  facts:[[at(["Month","Mois"],lang),monthName(month,lang)],[at(["Shifts opened","Postes ouverts"],lang),String(rows.length)],[at(["Closed","Fermés"],lang),String(rows.filter(r=>r.status==="CLOSED").length)],[at(["Short in all","Total des manques"],lang),short.text(money)??""],[at(["Over in all","Total des excédents"],lang),over.text(money)??""]],
  alerts:cut?[cutNote(100,lang,["shifts","postes les plus récents"])]:[],
  notes:[...(refused?[at(["Your job reads closed shifts only: open shifts and shifts waiting for the count are not listed.","Votre poste lit seulement les postes fermés : les postes ouverts ou à compter ne sont pas indiqués."],lang)]:[]),
   ...(rows.some(r=>!nameOfStaff(r.cashierId))?[at(["A cashier shown as – could not be named from the staff list.","Un caissier indiqué par – n’a pas pu être nommé d’après la liste du personnel."],lang)]:[])]};
}

// ---------------------------------------------------------------- 8. unpaid bills
const VISIT:Record<string,Bi>={INPATIENT:["Admitted","Hospitalisé"],EMERGENCY:["Emergency","Urgence"],OUTPATIENT:["Outpatient","Externe"]};
export function unpaidSheet(rows:Row[],{lang,money,when}:Ctx):Sheet{
 const m=amounts(rows,money),due=new Sums();for(const r of rows)due.add(r.currency,r.patientDueMinor);
 const line=(r:Row):Cell[]=>[s(r.patientName),s(r.invoiceNumber),when.date(r.createdAt),VISIT[String(r.visitKind)]?at(VISIT[String(r.visitKind)],lang)+(s(r.wardName)?" · "+s(r.wardName):""):null,billFor(r.categories,lang),m.of(r.totalMinor,r),{text:m.of(r.patientDueMinor,r)??"",bold:true}];
 const part=(k:string,t:Bi):Section=>({title:at(t,lang),rows:rows.filter(r=>r.billState===k).sort((a,b)=>Date.parse(String(a.createdAt))-Date.parse(String(b.createdAt))).map(line)});
 return {cols:[{label:["Patient","Patient"]},{label:["Bill","Facture"],nowrap:true,width:"9%"},{label:["Since","Depuis"],nowrap:true,width:"10%"},{label:["Visit","Visite"],width:"16%"},{label:["For","Pour"],width:"20%"},m.col(["Bill total","Total de la facture"],"13%"),m.col(["Still to pay","Reste à payer"],"13%")],
  sections:[part("ISSUED",["Bills issued","Factures émises"]),part("TO_ISSUE",["Services not on a bill yet","Prestations pas encore facturées"])].filter(x=>x.rows.length),
  facts:[[at(["Lines","Lignes"],lang),String(rows.length)],[at(["Still to pay by patients","Reste à payer par les patients"],lang),due.text(money)??""]],
  notes:[at(["The part an insurer pays is not in “still to pay”. This paper names patients: keep it in the billing office.","La part payée par un assureur n’est pas dans « reste à payer ». Ce papier nomme des patients : gardez-le au service de facturation."],lang)]};
}

// ---------------------------------------------------------------- 9. refunds, discounts, write-offs
export type Given={refunds:Row[];deposits:Row[]|null;credits:Row[]|null;discounts:Row[]|null;writeOffs:Row[]|null;payers:Row[]|null};
const DECISION:Record<string,[Bi,Tone|undefined]>={REQUESTED:[["Waiting","En attente"],"high"],APPROVED:[["Approved","Approuvé"],"normal"],REJECTED:[["Refused","Refusé"],"muted"],SETTLED:[["Paid back","Remboursé"],"normal"],ISSUED:[["Issued","Émis"],"normal"]};
export function givenSheet(g:Given,{lang,money,when}:Ctx,month:string):Sheet{
 const payer=new Map((g.payers??[]).map(p=>[String(p.id),s(p.name)]));
 type Part={title:Bi;rows:Row[]|null;limit:number;date:string;amount:string;ref:(r:Row)=>string|null;reason:string;status?:string;ended?:string;what:Bi;oldestLast:boolean};
 const parts:Part[]=[
  {title:["Refunds of payments","Remboursements de paiements"],rows:g.refunds,limit:200,date:"requestedAt",amount:"amountMinor",ref:()=>null,reason:"reason",ended:"settledAt",what:["refunds","remboursements les plus récents"],oldestLast:true},
  {title:["Deposits given back","Avances rendues"],rows:g.deposits,limit:200,date:"requestedAt",amount:"amountMinor",ref:r=>s(r.depositReceiptNumber),reason:"reason",ended:"settledAt",what:["deposits given back","avances rendues les plus récentes"],oldestLast:true},
  {title:["Credit notes (bills reduced)","Avoirs (factures réduites)"],rows:g.credits,limit:200,date:"creditedAt",amount:"amountMinor",ref:r=>s(r.creditNoteNumber),reason:"reason",status:"ISSUED",ended:"creditedAt",what:["credit notes","avoirs les plus récents"],oldestLast:true},
  {title:["Discounts waiting for a decision","Remises en attente de décision"],rows:g.discounts,limit:200,date:"requestedAt",amount:"discountRequestedMinor",ref:r=>s(r.description),reason:"discountRequestBasis",status:"REQUESTED",what:["discounts","remises"],oldestLast:false},
  {title:["Insurance claims given up","Demandes d’assurance abandonnées"],rows:g.writeOffs,limit:100,date:"requested_at",amount:"amount_minor",ref:r=>payer.get(String(r.payer_id))??null,reason:"reason",ended:"decided_at",what:["insurance claims given up","demandes abandonnées les plus récentes"],oldestLast:false}];
 const kept=parts.map(p=>({...p,mine:(p.rows??[]).filter(r=>when.day(r[p.date]).startsWith(month)).sort((a,b)=>Date.parse(String(a[p.date]))-Date.parse(String(b[p.date])))}));
 const m=amounts(kept.flatMap(p=>p.mine),money),alerts:string[]=[],notes:string[]=[at(["Listed by the day of the request. A refused request is not counted in the totals above.","Liste d’après le jour de la demande. Une demande refusée n’est pas comptée dans les totaux ci-dessus."],lang),
  at(["Discounts already granted are part of each bill; the service keeps no separate list of them.","Les remises déjà accordées sont dans chaque facture ; le service n’en tient pas de liste à part."],lang)];
 for(const p of kept){const r=p.rows;
  if(!r)notes.push(at(["Not shown, your job may not read it or it is not switched on: "+p.title[0]+".","Non indiqué, votre poste ne peut pas le lire ou ce n’est pas activé : "+p.title[1]+"."],lang));
  else if(r.length>=p.limit&&(!p.oldestLast||when.day(r[r.length-1][p.date])>=month+"-01"))alerts.push(cutNote(p.limit,lang,p.what));}
 const status=(p:Part,r:Row)=>p.status??String(r.status);
 return {cols:[{label:["Asked on","Demandé le"],nowrap:true,width:"11%"},{label:["Reference","Référence"],width:"22%"},{label:["Reason","Motif"]},m.col(["Amount","Montant"],"14%"),{label:["State","État"],nowrap:true,width:"11%"},{label:["Done on","Fait le"],nowrap:true,width:"11%"}],
  sections:kept.map(p=>({title:at(p.title,lang),rows:p.mine.map((r):Cell[]=>{const d=DECISION[status(p,r)];return [when.date(r[p.date]),p.ref(r),s(r[p.reason]),m.of(r[p.amount],r),d?{text:at(d[0],lang),tone:d[1]}:null,p.ended?when.date(r[p.ended]):null];})})).filter(x=>x.rows.length),
  facts:[[at(["Month","Mois"],lang),monthName(month,lang)],...kept.filter(p=>p.rows).map((p):[string,string]=>{const live=p.mine.filter(r=>status(p,r)!=="REJECTED"),t=live.reduce((x,r)=>x.add(r.currency,r[p.amount]),new Sums()).text(money);return [at(p.title,lang),live.length+(t?" · "+t:"")];})],notes,alerts};
}

// ---------------------------------------------------------------- 12. left unpaid at night
/** The billing words of the state of an account (lib/beds/discharge-payment.mjs says the same on the screen) come with the caller, so there is one set of words. */
export function leftAtNightSheet(left:Row[],more:boolean,nameOfStaff:(id:unknown)=>string|null,stateWords:(state:string,lang:Lang)=>string,{lang,money,when}:Ctx,month:string|null):Sheet{
 const rows=left.filter(r=>r.ground==="NIGHT_RELEASE").sort((a,b)=>Date.parse(String(a.leftAt))-Date.parse(String(b.leftAt))),m=amounts(rows,money),then=new Sums(),now=new Sums();
 for(const r of rows){then.add(r.currencyAtLeaving,r.owedAtLeavingMinor);now.add(r.currency,r.owedMinor);}
 const one=new Set(rows.flatMap(r=>[cur(r.currency),cur(r.currencyAtLeaving)]).filter(Boolean)).size<=1;
 const line=(r:Row):Cell[]=>[s(r.patientName),[s(r.wardName)??s(r.wardCode),s(r.bedCode)].filter(Boolean).join(" · ")||null,when.date(r.leftAt)?when.date(r.leftAt)+" "+(when.time(r.leftAt)??""):null,
  money.text(r.owedAtLeavingMinor,r.currencyAtLeaving,!one),{text:money.text(r.owedMinor,r.currency,!one)??"",bold:true},stateWords(String(r.state),lang),nameOfStaff(r.allowedBy),s(r.reason)];
 return {cols:[{label:["Patient","Patient"],width:"16%"},{label:["Ward and bed","Service et lit"],width:"13%"},{label:["Left on","Sorti le"],nowrap:true,width:"12%"},m.col(["Owed at leaving","Dû à la sortie"],"11%"),m.col(["Owed now","Dû maintenant"],"11%"),{label:["State","État"],width:"11%"},{label:["Allowed by","Autorisé par"],width:"12%"},{label:["Reason","Motif"]}],
  sections:[{rows:rows.map(line)}],
  facts:[[at(["Shown","Affichage"],lang),month?monthName(month,lang)+at([", also those who paid since",", y compris ceux qui ont payé depuis"],lang):at(["Everybody who still owes","Tous ceux qui doivent encore"],lang)],[at(["Patients","Patients"],lang),String(rows.length)],
   [at(["Owed at leaving in all","Total dû à la sortie"],lang),then.text(money)??""],[at(["Owed now in all","Total dû maintenant"],lang),now.text(money)??""]],
  alerts:more?[cutNote(200,lang,["departures","sorties les plus récentes"])]:[],
  notes:[at(["The ward let these patients leave at night with a written reason. The debt stays on the account. This paper names patients: keep it in the finance office.","Le service a laissé sortir ces patients la nuit avec un motif écrit. La somme reste due sur le compte. Ce document nomme des patients : gardez-le au service financier."],lang),
   ...(rows.some(r=>whole(r.owedMinor)===null||whole(r.owedAtLeavingMinor)===null)?[at(["An amount shown as – is not known, or is in several currencies; it is not in the totals.","Un montant indiqué par – n’est pas connu, ou est en plusieurs devises ; il n’est pas dans les totaux."],lang)]:[]),
   ...(rows.some(r=>!nameOfStaff(r.allowedBy))?[at(["A person shown as – could not be named from the staff list.","Une personne indiquée par – n’a pas pu être nommée d’après la liste du personnel."],lang)]:[])]};
}

// ---------------------------------------------------------------- 11. budgets
export function budgetsSheet(rows:Row[],{lang,money}:Ctx):Sheet{
 const m=amounts(rows,money),cmp=byText(lang),limit=new Sums(),left=new Sums();
 for(const r of rows){limit.add(r.currency,r.limitMinor);left.add(r.currency,r.remainingMinor);}
 const used=(r:Row):{minor:number|null;cell:Cell}=>{const c=whole(r.committedMinor),l=whole(r.limitMinor);if(c===null)return {minor:null,cell:null};
  const minor=c-(whole(r.releasedMinor)??0);if(!l)return {minor,cell:null};const bp=Math.floor(minor*10000/l),t=percentOf(Math.floor(bp/100)*100,lang)??"";
  return {minor,cell:bp>=10000?{text:t+" "+at(["full","épuisé"],lang),tone:"danger"}:bp>=8000?{text:t+" "+at(["nearly full","presque épuisé"],lang),tone:"high"}:t};};
 return {cols:[{label:["Budget","Budget"]},m.col(["Limit","Montant prévu"],"18%"),m.col(["Ordered","Engagé"],"18%"),m.col(["Left","Reste"],"18%"),{label:["Used","Utilisé"],align:"right",nowrap:true,width:"17%"}],
  sections:[{rows:[...rows].sort((a,b)=>cmp(s(a.costCentre),s(b.costCentre))||cmp(cur(a.currency),cur(b.currency))).map((r):Cell[]=>{const u=used(r);return [s(r.costCentre)?words(String(r.costCentre)):null,m.of(r.limitMinor,r),m.of(u.minor,r),m.of(r.remainingMinor,r),u.cell];})}],
  facts:[[at(["Budgets","Budgets"],lang),String(rows.length)],[at(["Limit in all","Total prévu"],lang),limit.text(money)??""],[at(["Left in all","Total restant"],lang),left.text(money)??""]],
  notes:[at(["Buying budgets: orders cancelled are given back to the budget.","Budgets d’achat : les commandes annulées sont rendues au budget."],lang)],
  alerts:rows.length>=100?[at(["Not the whole list: the service gives the first 100 budgets only.","Liste incomplète : le service donne seulement les 100 premiers budgets."],lang)]:[]};
}
