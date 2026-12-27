/**
 * The lists of billing, insurance, purchasing, stock and maintenance on the settings page: how one line reads, what its form asks, and the body each
 * service takes. Pure, so it is tested without a browser (tests/control_panel_controls_money.test.mjs names the Java check beside each body).
 */
import {toMinor,type DecimalsMap} from "../billing-and-cashier/amount.ts";
import {formatMinor,minorToMajorInput} from "../billing-and-cashier/format.ts";
import {serverMessage} from "../clinical/server-message.ts";
type Locale="en"|"fr";
export type Row=Record<string,unknown>;
export type Option={value:string;label:string};
/** on: in use. wait: proposed, a second person decides. off: ended or refused. */
export type LineState="on"|"wait"|"off";
export type Line={id:string;name:string;note:string;state:LineState;/** Proposed by the reader, who therefore does not decide it. */mine?:boolean;/** What its form opens with. */values:Record<string,string>;raw:Row};
export type FormField={name:string;label:string;type:"text"|"number"|"date"|"select"|"tick"|"find";options?:Option[];optional?:boolean;hint?:string;max?:number;/** It names the line, so it is not changed on an existing one. */names?:boolean};
export type Made={body:Record<string,unknown>}|{bad:string};
type Values=Record<string,string>;
const text=(v:unknown)=>v===null||v===undefined?"":String(v);
const said=(locale:Locale,pair:[string,string]|undefined,code:unknown)=>pair?pair[locale==="fr"?1:0]:text(code);
const CODE=/^[A-Za-z0-9_.:-]{1,40}$/;
/** A whole number between two bounds, or null. */
const whole=(v:string|undefined,min:number,max:number)=>{const s=(v??"").replace(/\s/g,"");return /^\d{1,10}$/.test(s)&&Number(s)>=min&&Number(s)<=max?Number(s):null;};

/** Words of the codes these services store. */
export const WORDS:Record<string,[string,string]>={
 ASSET:["What the hospital owns","Actif"],LIABILITY:["What the hospital owes","Passif"],EQUITY:["Own funds","Capitaux propres"],REVENUE:["Income","Produits"],EXPENSE:["Expense","Charges"],DEBIT:["Debit","Débit"],CREDIT:["Credit","Crédit"],
 PATIENT_RECEIVABLE:["Owed by patients","Dû par les patients"],PAYER_RECEIVABLE:["Owed by insurers","Dû par les assureurs"],PAYER_SETTLEMENT_CLEARING:["Insurer payments waiting to be matched","Règlements des assureurs à rapprocher"],
 TAX_PAYABLE:["Tax owed","Taxes dues"],PATIENT_DEPOSITS:["Patient deposits held","Avances des patients"],SUPPLIER_PAYABLE:["Owed to suppliers","Dû aux fournisseurs"],
 CASH:["Cash","Espèces"],CARD:["Card","Carte"],MOBILE_MONEY:["Mobile money","Mobile money"],BANK_TRANSFER:["Bank transfer","Virement bancaire"],OTHER:["Other","Autre"],
 CONSULTATION:["Consultation","Consultation"],LABORATORY:["Laboratory","Laboratoire"],IMAGING:["Imaging","Imagerie"],PHARMACY:["Pharmacy","Pharmacie"],PROCEDURES:["Procedures","Actes"],WARD:["Ward","Hospitalisation"],THEATRE:["Theatre","Bloc opératoire"],MATERNITY:["Maternity","Maternité"],
 EACH:["Each","À l’unité"],PER_DAY:["Per day","Par jour"],PER_UNIT:["Per measured unit","Par unité de mesure"],
 CODE:["Service the insurer covers","Prestation couverte par l’assureur"],AUTH_REQUIRED:["Permission needed first","Accord préalable nécessaire"],APPEAL_GROUND:["Reason accepted for an appeal","Motif de recours accepté"],
 URGENCY:["Urgency","Urgence"],DEPARTMENT:["Department","Service"],DELIVERY_NEED:["Delivery need","Besoin de livraison"],PAYMENT_TERMS:["Payment terms","Conditions de paiement"],
 CRITICAL:["Critical equipment","Équipement critique"],HIGH:["High-risk equipment","Équipement à risque élevé"],MEDIUM:["Medium-risk equipment","Équipement à risque moyen"],LOW:["Low-risk equipment","Équipement à faible risque"]};
export const word=(code:unknown,locale:Locale)=>said(locale,WORDS[text(code)],code);
const choices=(locale:Locale,codes:string[]):Option[]=>codes.map(value=>({value,label:word(value,locale)}));

const REFUSED:Record<string,[string,string]>={
 maker_checker_violation:["You proposed this. Another person decides.","Vous l’avez proposé. Une autre personne décide."],independent_checker_required:["You proposed this. Another person decides.","Vous l’avez proposé. Une autre personne décide."],
 maker_checker_denied:["You proposed this. Another person decides.","Vous l’avez proposé. Une autre personne décide."],
 config_name_in_use:["This code is or was already in use, and a used code is never given again. Choose another code.","Ce code est ou a déjà été utilisé, et un code utilisé n’est jamais réattribué. Choisissez un autre code."],
 duplicate_entry:["This line already exists.","Cette ligne existe déjà."],invalid_state:["A colleague has just decided this line. Read the list again.","Un collègue vient de décider cette ligne. Relisez la liste."],
 currency_not_active:["Its currency is not approved yet. Approve the currency first.","Sa devise n’est pas encore approuvée. Approuvez d’abord la devise."],ledger_account_not_active:["Its account is not approved yet. Approve the account first.","Son compte n’est pas encore approuvé. Approuvez d’abord le compte."],
 tax_rate_not_active:["Its tax rate is not approved yet. Approve the tax rate first.","Son taux de taxe n’est pas encore approuvé. Approuvez d’abord le taux."],charge_code_not_active:["Its service is not approved yet. Approve the service first.","Sa prestation n’est pas encore approuvée. Approuvez d’abord la prestation."],
 finance_manager_propose_off:["The hospital does not let the finance manager propose this.","L’hôpital ne permet pas au responsable financier de le proposer."],reason_required:["Give the reason.","Indiquez le motif."],
 payer_active_suspend_first:["Suspend this insurer first, on the page Insurers and rules. Its rules change only while it is suspended.","Suspendez d’abord cet assureur, dans la page Assureurs et règles. Ses règles ne changent que pendant la suspension."],
 policy_looser_than_safe_default:["These values are looser than the safe ones for this equipment. Choose a shorter time.","Ces valeurs sont moins strictes que les valeurs sûres pour cet équipement. Choisissez un délai plus court."],
 policy_decision_pending:["A change for this equipment already waits for a second person.","Une modification pour cet équipement attend déjà une seconde personne."],
 code_not_active:["This code is no longer in use.","Ce code n’est plus utilisé."],code_version_superseded:["A newer version is already in use.","Une version plus récente est déjà utilisée."],code_already_activated:["Another person already approved this.","Une autre personne l’a déjà approuvé."],
 invalid_reorder_level:["The largest quantity cannot be below the reorder point.","La quantité maximale ne peut pas être inférieure au seuil."],
 request_failed:["The answer was lost. Send it again: it will not be made twice.","La réponse s’est perdue. Renvoyez : rien ne sera fait deux fois."]};
/** Why a service refused, in words. */
export const refusedWords=(code:string,locale:Locale)=>REFUSED[code]?said(locale,REFUSED[code],code):serverMessage(code,locale).replace(/\s*\([^()]*\)\s*$/,"");

/* ---------------------------------------------------------------- billing */
/** What the billing forms and lines need to know: the approved currencies, accounts and tax rates, the decimals of each currency, and how a day is written.
 * askBasis: the hospital asks for the decision behind a price (M19 tariff_basis_reference_required). */
export type BillingContext={askBasis?:boolean;/** The hospital's name of a currency; without it the code is written. */names?:(code:string)=>string;digits?:DecimalsMap;currencies?:Option[];accounts?:Option[];taxes?:Option[];day?:(iso:string)=>string};
/** The billing list behind a setting's key. */
export const billingKind=(key:string)=>key.startsWith("m19.clearancePolicy.")?"clearance-policies":key.slice("m19.".length);
const ROLES=["PATIENT_RECEIVABLE","PAYER_RECEIVABLE","PAYER_SETTLEMENT_CLEARING","TAX_PAYABLE","PATIENT_DEPOSITS","SUPPLIER_PAYABLE"];
export function billingFields(kind:string,locale:Locale,c:BillingContext):FormField[]{
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 const code=(label:string):FormField=>({name:"code",label,type:"text",max:40,names:true,hint:tr("Letters, digits, dot, dash or underscore.","Lettres, chiffres, point, tiret ou soulignement.")});
 const account=(name:string,label:string):FormField=>({name,label,type:"select",options:c.accounts??[]}),currency=(name:string,label:string,optional=false):FormField=>({name,label,type:"select",options:c.currencies??[],optional});
 const basis:FormField={name:"basisRef",label:tr("Decision or document behind this change","Décision ou document à l’origine du changement"),type:"text",max:160};
 switch(kind){
  case "currencies":return [{name:"code",label:tr("Currency code, three letters","Code de la devise, trois lettres"),type:"text",max:3,names:true,hint:tr("The international code of the currency.","Le code international de la devise.")},
   {name:"minorDigits",label:tr("Digits after the decimal mark (0 to 4)","Chiffres après la virgule (0 à 4)"),type:"number",hint:tr("0 for the CFA franc.","0 pour le franc CFA.")}];
  case "ledger-accounts":return [code(tr("Account number","Numéro du compte")),{name:"name",label:tr("Name","Nom"),type:"text",max:160},{name:"accountType",label:tr("What it holds","Nature du compte"),type:"select",options:choices(locale,["ASSET","LIABILITY","EQUITY","REVENUE","EXPENSE"])},
   {name:"normalSide",label:tr("Side that increases it","Sens normal"),type:"select",options:choices(locale,["DEBIT","CREDIT"])}];
  case "system-accounts":return [{name:"role",label:tr("Used for","Utilisé pour"),type:"select",options:choices(locale,ROLES),names:true},account("accountCode",tr("Account","Compte"))];
  case "tax-rates":return [code(tr("Tax code","Code de la taxe")),{name:"rate",label:tr("Rate (%)","Taux (%)"),type:"text",max:7,hint:tr("For example 19.25","Par exemple 19,25")},basis];
  case "charge-codes":return [code(tr("Code","Code")),{name:"description",label:tr("Name in English","Nom en anglais"),type:"text",max:240},{name:"descriptionFr",label:tr("Name in French","Nom en français"),type:"text",max:240,optional:true},
   {name:"category",label:tr("Category","Catégorie"),type:"select",options:choices(locale,["CONSULTATION","LABORATORY","IMAGING","PHARMACY","PROCEDURES","WARD","THEATRE","MATERNITY","OTHER"]),optional:true},
   {name:"unit",label:tr("Charged","Facturé"),type:"select",options:choices(locale,["EACH","PER_DAY","PER_UNIT"]),optional:true},
   currency("currency",tr("Currency","Devise")),{name:"taxCode",label:tr("Tax","Taxe"),type:"select",options:c.taxes??[],optional:true},account("revenueAccountCode",tr("Income account","Compte de produits"))];
  case "tariff-prices":return [{name:"item",label:tr("Service or item","Prestation ou article"),type:"find",names:true},{name:"price",label:tr("New price","Nouveau prix"),type:"text",max:20},{name:"from",label:tr("Starts on","À partir du"),type:"date"},{...basis,optional:c.askBasis!==true}];
  case "tender-types":return [code(tr("Code","Code")),{name:"kind",label:tr("Way to pay","Mode de paiement"),type:"select",options:choices(locale,["CASH","CARD","MOBILE_MONEY","BANK_TRANSFER","OTHER"])},account("ledgerAccountCode",tr("Account that receives the money","Compte qui reçoit l’argent")),
   {name:"requiresGateway",label:tr("Needs a payment provider","Nécessite un prestataire de paiement"),type:"tick"}];
  default:return [{name:"routineCheck",label:tr("Check the payment before a routine call","Vérifier le règlement avant un appel de routine"),type:"tick"},{name:"acceptInsurance",label:tr("Insurance counts as paid","L’assurance vaut paiement"),type:"tick"},
   {name:"acceptCredit",label:tr("Approved credit counts as paid","Un crédit approuvé vaut paiement"),type:"tick"},{name:"acceptExemption",label:tr("Approved exemption counts as paid","Une exonération approuvée vaut paiement"),type:"tick"},
   {name:"maxCoverageDays",label:tr("Longest cover (days, 1 to 366)","Durée maximale de la prise en charge (jours, 1 à 366)"),type:"number"},
   currency("creditCurrency",tr("Currency of the credit limit","Devise du plafond de crédit"),true),{name:"maxCredit",label:tr("Credit limit per decision","Plafond de crédit par décision"),type:"text",max:20,optional:true,hint:tr("Leave both empty for no limit.","Laissez les deux vides pour ne pas fixer de plafond.")},basis];
 }
}
/** What the billing service is sent, or the name of the first field to correct. at: the moment the form was sent, kept for a second try. */
export function billingBody(kind:string,v:Values,c:{digits:DecimalsMap;askBasis?:boolean;at:string;today:string;start:(day:string)=>string}):Made{
 const body:Record<string,unknown>={},get=(k:string)=>(v[k]??"").trim();
 const need=(k:string,max:number,shape?:RegExp)=>{const s=get(k);if(!s||s.length>max||(shape&&!shape.test(s)))return k;body[k]=s;return "";};
 const may=(k:string,max:number,shape?:RegExp)=>get(k)?need(k,max,shape):"";
 const amount=(k:string,currency:string)=>{const m=toMinor(get(k),c.digits[currency]);return m.ok?m.minor:null;};
 const done=(...bad:string[]):Made=>{const first=bad.find(Boolean);return first?{bad:first}:{body};};
 switch(kind){
  case "currencies":{
   const code=get("code").toUpperCase(),n=whole(v.minorDigits,0,4);if(!/^[A-Z]{3}$/.test(code))return {bad:"code"};if(n===null)return {bad:"minorDigits"};
   return {body:{code,minorDigits:n}};}
  case "ledger-accounts":return done(need("code",40,CODE),need("name",160),need("accountType",10),need("normalSide",6));
  case "system-accounts":return done(need("role",32),need("accountCode",40,CODE));
  case "tax-rates":{
   // Written as a percentage, kept by the service in hundredths of a per cent (0 to 100000).
   const bad=need("code",40,CODE);if(bad)return {bad};
   const r=/^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(get("rate")),bp=r?Number(r[1])*100+Number((r[2]??"").padEnd(2,"0")):-1;if(bp<0||bp>100000)return {bad:"rate"};
   body.rateBp=bp;return done(need("basisRef",160));}
  case "charge-codes":return done(need("code",40,CODE),need("description",240),may("descriptionFr",240),need("currency",3,/^[A-Z]{3}$/),may("taxCode",40,CODE),need("revenueAccountCode",40,CODE),may("category",16),may("unit",16));
  case "tariff-prices":{
   const [chargeCode,currency]=get("item").split("|");if(!chargeCode||!currency)return {bad:"item"};
   const price=amount("price",currency);if(price===null)return {bad:"price"};
   const from=get("from");if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||from<c.today)return {bad:"from"};
   Object.assign(body,{chargeCode,currency,unitPriceMinor:price,effectiveFrom:from===c.today?c.at:c.start(from)});return done(c.askBasis?need("basisRef",160):may("basisRef",160));}
  case "tender-types":{const r=done(need("code",40,CODE),need("kind",16),need("ledgerAccountCode",40,CODE));body.requiresGateway=v.requiresGateway==="1";return r;}
  case "clearance-policies":{
   for(const k of ["routineCheck","acceptInsurance","acceptCredit","acceptExemption"])body[k]=v[k]==="1";
   const days=whole(v.maxCoverageDays,1,366);if(days===null)return {bad:"maxCoverageDays"};body.maxCoverageDays=days;
   // The service takes the limit and its currency together, or neither.
   if(get("creditCurrency")||get("maxCredit")){
    if(!get("creditCurrency"))return {bad:"creditCurrency"};
    const max=amount("maxCredit",get("creditCurrency"));if(!max)return {bad:"maxCredit"};
    body.creditCurrency=get("creditCurrency");body.maxCreditMinor=max;}
   return done(need("basisRef",160));}
  default:return {bad:"code"};
 }
}
/** Who approves a new line, in words. two: another person must; undefined while the setting is not read. decides: the reader may approve. */
export function secondPersonWords(two:boolean|undefined,decides:boolean,locale:Locale):{note:string;sent:string}{
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 if(two)return {note:tr("Every new line waits until another person approves it.","Chaque nouvelle ligne attend l’approbation d’une autre personne."),sent:tr("Sent. Another person approves it before it is used.","Envoyé. Une autre personne l’approuve avant son application.")};
 const later=tr("Sent. It is used once it is approved.","Envoyé. Elle s’applique une fois approuvée.");
 if(two===undefined)return {note:tr("Every new line waits until another person approves it, unless your hospital lets one person do both.","Chaque nouvelle ligne attend l’approbation d’une autre personne, sauf si votre hôpital permet à une seule personne de faire les deux."),sent:later};
 return {note:tr("A new line is used once it is approved. In this hospital the person who proposed it may approve it.","Une nouvelle ligne s’applique une fois approuvée. Dans cet hôpital, la personne qui l’a proposée peut l’approuver."),sent:decides?tr("Sent. Approve it to use it.","Envoyé. Approuvez-la pour l’appliquer."):later};
}
const stateOf=(status:unknown):LineState=>status==="ACTIVE"?"on":status==="DRAFT"?"wait":"off";
/** One line of a billing list, in words. */
export function billingLine(kind:string,r:Row,locale:Locale,c:BillingContext):Line{
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en,mark=(s:string)=>locale==="fr"?s.replace(".",","):s;
 const money=(minor:unknown,cur:unknown)=>{const d=c.digits?.[text(cur)];return d===undefined?tr("amount in ","montant en ")+text(cur):formatMinor(text(minor),d,c.names?.(text(cur))??text(cur),locale);};
 const code=text(r.code),join=(...x:unknown[])=>x.map(text).filter(Boolean).join(" · ");
 const line=(id:string,name:string,note:string,values:Values={},state=stateOf(r.status)):Line=>({id,name,note,state,mine:r.proposedByMe===true&&r.ownDecisionAllowed!==true,values,raw:r});
 switch(kind){
  case "currencies":return line(code,code,tr("Digits after the decimal mark: ","Chiffres après la virgule : ")+text(r.minor_digits));
  case "ledger-accounts":return line(code,join(code,r.name),join(word(r.account_type,locale),word(r.normal_side,locale)));
  case "system-accounts":return line(text(r.role),word(r.role,locale),tr("Account ","Compte ")+(c.accounts?.find(a=>a.value===r.account_code)?.label??text(r.account_code)));
  case "tax-rates":return line(code,code,join(mark(String(Number(r.rate_bp)/100))+" %",r.basis_ref));
  case "charge-codes":return line(code,(locale==="fr"&&text(r.description_fr))||text(r.description),join(code,r.category&&word(r.category,locale),r.currency,r.tax_code));
  case "tariff-prices":{
   const ended=r.status==="ACTIVE"&&!!r.effectiveUntil&&Date.parse(text(r.effectiveUntil))<=Date.now(),from=r.effectiveFrom?c.day?.(text(r.effectiveFrom)):"";
   return line(text(r.priceId),(locale==="fr"&&text(r.descriptionFr))||text(r.description)||text(r.chargeCode),join(money(r.unitPriceMinor,r.currency),r.chargeCode,from&&tr("from ","à partir du ")+from),{item:text(r.chargeCode)+"|"+text(r.currency)},ended?"off":stateOf(r.status));}
  case "tender-types":return line(code,word(r.kind,locale),join(code,tr("account ","compte ")+text(r.ledger_account_code),r.requires_gateway===true&&tr("needs a payment provider","nécessite un prestataire")));
  default:{
   const yes=(k:string,en:string,fr:string)=>tr(en,fr)+tr(": "," : ")+(r[k]===true?tr("yes","oui"):tr("no","non")),d=c.digits?.[text(r.credit_currency)];
   return line(text(r.policy_id),text(r.basis_ref)||tr("Payment rule","Règle de paiement"),join(yes("routine_check","payment checked before a routine call","règlement vérifié avant un appel de routine"),yes("accept_insurance","insurance counts","assurance acceptée"),yes("accept_credit","credit counts","crédit accepté"),
     yes("accept_exemption","exemption counts","exonération acceptée"),text(r.max_coverage_days)+tr(" days at most"," jours au plus"),r.max_credit_minor!==null&&r.max_credit_minor!==undefined?tr("credit up to ","crédit jusqu’à ")+money(r.max_credit_minor,r.credit_currency):tr("no credit limit","aucun plafond de crédit")),
    {...Object.fromEntries([["routineCheck","routine_check"],["acceptInsurance","accept_insurance"],["acceptCredit","accept_credit"],["acceptExemption","accept_exemption"]].map(([k,col])=>[k,r[col]===true?"1":""])),
     maxCoverageDays:text(r.max_coverage_days),creditCurrency:text(r.credit_currency),maxCredit:d===undefined?"":minorToMajorInput(text(r.max_credit_minor),d)});}
 }
}

/* ---------------------------------------------------------------- insurance */
/** The code list an insurer's money is named in: always offered, whatever lists the hospital keeps. */
export const CURRENCY_RULES=["CURRENCY"];
/** A rule of one insurer (insurance-core payer_rules). */
export function ruleLine(r:Row,payer:string,locale:Locale,me:string|null):Line{
 return {id:text(r.id),name:payer+" · "+(text(r.description)||text(r.code)),note:[word(r.rule_kind,locale),text(r.code_system),text(r.code)].filter(Boolean).join(" · "),
  state:r.retired_at||r.review_status==="REFUSED"?"off":r.review_status==="PROPOSED"?"wait":"on",mine:!!me&&r.created_by===me,values:{},raw:r};
}

/* ---------------------------------------------------------------- purchasing */
export const CODE_SETS=["URGENCY","DEPARTMENT","DELIVERY_NEED","PAYMENT_TERMS"];
/** The lists of words used in purchasing: what waits first, then what is in use. A proposal older than the version in use is left out: it can no longer be approved. */
export function codeSetLines(answer:{sets?:{codeSet:string;active:Row[]}[];versions?:Row[];/** One person may propose and approve (purchasing_rules_need_second_person = 0). */ownDecisionAllowed?:boolean},locale:Locale,me:string|null):Line[]{
 const line=(set:string,r:Row,state:LineState):Line=>({id:[set,r.code,r.version].map(text).join("|"),name:text(locale==="fr"?r.label_fr:r.label_en)||text(r.code),
  note:[word(set,locale),text(r.code),state==="wait"&&r.active===false?(locale==="fr"?"à retirer de la liste":"to be taken off the list"):"",text(r.reason)].filter(Boolean).join(" · "),state,mine:answer.ownDecisionAllowed!==true&&!!me&&r.proposed_by===me,
  values:{codeSet:set,code:text(r.code),labelEn:text(r.label_en),labelFr:text(r.label_fr)},raw:{...r,code_set:set}});
 const versions=answer.versions??[],newest=(r:Row)=>Math.max(0,...versions.filter(x=>x.activated===true&&x.code_set===r.code_set&&x.code===r.code).map(x=>Number(x.version)));
 return [...versions.filter(r=>r.activated!==true&&Number(r.version)>newest(r)).map(r=>line(text(r.code_set),r,"wait")),...(answer.sets??[]).flatMap(s=>s.active.map(r=>line(s.codeSet,r,"on")))];
}
export function codeSetBody(v:Values):{set:string;body:Record<string,unknown>}|{bad:string}{
 const get=(k:string)=>(v[k]??"").trim();
 if(!CODE_SETS.includes(get("codeSet")))return {bad:"codeSet"};
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(get("code")))return {bad:"code"};
 for(const k of ["labelEn","labelFr"])if(!get(k)||get(k).length>160)return {bad:k};
 if(!get("reason")||get("reason").length>500)return {bad:"reason"};
 return {set:get("codeSet"),body:{code:get("code"),active:true,labelEn:get("labelEn"),labelFr:get("labelFr"),reason:get("reason")}};
}

/* ---------------------------------------------------------------- stock */
/** The item of a stock level is kept with the version of its level (0: it has none yet), which the service compares. */
export const stockItem=(id:unknown,version:unknown)=>text(id)+"|"+(Number(version)||0);
export function reorderLine(r:Row,locale:Locale):Line{
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 return {id:text(r.itemId),name:text(r.title)||text(r.sku),state:"on",raw:r,
  note:[text(r.sku),tr("order at ","commander à ")+text(r.reorderPoint),tr("order ","quantité ")+text(r.reorderQuantity),r.maxLevel===null||r.maxLevel===undefined?"":tr("at most ","au plus ")+text(r.maxLevel),tr("usable now ","utilisable ")+text(r.usableAvailable)].filter(Boolean).join(" · "),
  values:{item:stockItem(r.itemId,r.version),reorderPoint:text(r.reorderPoint),reorderQuantity:text(r.reorderQuantity),maxLevel:text(r.maxLevel)}};
}
export function reorderBody(v:Values):{item:string;body:Record<string,unknown>}|{bad:string}{
 const [item,version]=(v.item??"").split("|"),most=1_000_000_000;if(!item)return {bad:"item"};
 const point=whole(v.reorderPoint,0,most);if(point===null)return {bad:"reorderPoint"};
 const quantity=whole(v.reorderQuantity,1,most);if(quantity===null)return {bad:"reorderQuantity"};
 const max=(v.maxLevel??"").trim()?whole(v.maxLevel,point,most):undefined;if(max===null)return {bad:"maxLevel"};
 return {item,body:{reorderPoint:point,reorderQuantity:quantity,maxLevel:max??null,expectedVersion:Number(version)||0}};
}

/* ---------------------------------------------------------------- maintenance */
export function intervalLines(rows:Row[],locale:Locale,me:string|null):Line[]{
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 const note=(p:Row)=>[tr("service every ","entretien tous les ")+text(p.intervalDays)+tr(" days"," jours"),p.calibrationIntervalDays===null||p.calibrationIntervalDays===undefined?"":tr("calibration every ","étalonnage tous les ")+text(p.calibrationIntervalDays)+tr(" days"," jours"),
  tr("late after ","en retard après ")+text(p.graceHours)+" h",tr("reported higher after ","signalé plus haut après ")+text(p.escalateAfterHours)+" h"].filter(Boolean).join(" · ");
 const values=(cls:string,p:Row):Values=>({safetyClass:cls,...Object.fromEntries(["intervalDays","calibrationIntervalDays","graceHours","escalateAfterHours"].map(k=>[k,text(p[k])]))});
 const waiting=rows.flatMap(r=>{const p=r.pending as Row|undefined,cls=text(r.safetyClass);return p?[{id:cls+"|"+text(p.version),name:word(cls,locale),note:note(p),state:"wait" as const,mine:!!me&&p.proposedBy===me,values:values(cls,p),raw:{...p,safetyClass:cls}}]:[];});
 return [...waiting,...rows.map(r=>({id:text(r.safetyClass),name:word(r.safetyClass,locale),note:note(r)+(r.source==="SAFE_DEFAULT"?" · "+tr("standard values","valeurs standard"):""),state:"on" as const,values:values(text(r.safetyClass),r),raw:r}))];
}
export function intervalBody(v:Values):Made{
 const body:Record<string,unknown>={safetyClass:v.safetyClass};
 for(const [k,min,max] of [["intervalDays",1,730],["calibrationIntervalDays",1,1095],["graceHours",0,720],["escalateAfterHours",1,2160]] as const){
  if(k==="calibrationIntervalDays"&&!(v[k]??"").trim()){body[k]=null;continue;}
  const n=whole(v[k],min,max);if(n===null)return {bad:k};body[k]=n;
 }
 return {body};
}
