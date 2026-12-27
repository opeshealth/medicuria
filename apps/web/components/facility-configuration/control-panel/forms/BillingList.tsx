"use client";
/** The lists billing works with: currencies, accounts, taxes, services, prices, ways to pay, and the payment rule with its credit limit.
 * Each new line waits until it is approved: by another person, or by the same one where the hospital allows it; the billing service holds that rule. */
import {useMemo,useRef,useState} from "react";
import {decimalsFromCurrencyList} from "../../../../lib/billing-and-cashier/amount";
import {currencyNameNow,useCurrencyNames} from "../../../../lib/currency-names";
import {billingBody,billingFields,billingKind,billingLine,secondPersonWords,type BillingContext,type Line,type Row} from "../../../../lib/facility-configuration/money-lists";
import {facilityInstant,facilityToday,showTime} from "../../../../lib/facility-profile";
import {words} from "../parts";
import {Unread,useRead,type FormProps} from "./governed";
import {ListEditor,type Show,type Step} from "./ListEditor";
import {get,usePages} from "./use-pages";
import {useSteps} from "./use-steps";

const BASE="/api/billing-and-cashier/proxy/",STATUS:Record<Show,string>={on:"ACTIVE",wait:"DRAFT",off:"RETIRED"};
type Paged={items:Row[];hasMore:boolean;nextCursor:string|null;counts?:{byState?:Record<string,number>}};
/** The name of each list's add button. */
const ADD:Record<string,[string,string]>={currencies:["Add a currency","Ajouter une devise"],"ledger-accounts":["Add an account","Ajouter un compte"],"system-accounts":["Choose an account for a use","Choisir un compte pour un usage"],"tax-rates":["Add a tax rate","Ajouter un taux de taxe"],
 "charge-codes":["Add a service","Ajouter une prestation"],"tariff-prices":["Set a price","Fixer un prix"],"tender-types":["Add a way to pay","Ajouter un mode de paiement"],"clearance-policies":["Write the payment rule","Rédiger la règle de paiement"]};

export function BillingList({s,locale,onSaved}:FormProps){
 const tr=words(locale),kind=billingKind(s.key),prices=kind==="tariff-prices",policy=kind==="clearance-policies";
 const {proposes,decides}=useSteps(s);
 const [q,setQ]=useState(""),[show,setShow]=useState<Show>("on");
 const money=useRead<Row[]>(BASE+"config/currencies"),accounts=useRead<Row[]>(BASE+"config/ledger-accounts"),taxes=useRead<Row[]>(BASE+"config/tax-rates");
 // Not read or refused: the words stay neutral and nothing is closed; the service decides.
 const rules=useRead<{settings?:{key?:string;value?:unknown}[];closedToYou?:string[]}>(BASE+"settings"),read=rules.answer?.ok?rules.answer.data:undefined;
 const rule=(key:string)=>{const v=read?.settings?.find(x=>x.key===key)?.value;return v===undefined?undefined:Number(v)===1;};
 // Currencies, accounts, taxes and the payment rule always take two people.
 const said=secondPersonWords(prices?rule("price_needs_second_person"):kind==="charge-codes"||kind==="tender-types"?rule("billing_setup_needs_second_person"):true,decides,locale);
 const askBasis=rule("tariff_basis_reference_required")===true,closed=read?.closedToYou?.includes("finance_manager_may_propose_price")===true,may=proposes&&!closed;
 const list=usePages(BASE+(prices?"price-list":"config/"+kind+"/page")+"?"+new URLSearchParams({limit:"50",status:STATUS[show],...(q?{q}:{})}),(from,mark)=>from+"&after="+encodeURIComponent(mark),
  a=>{const p=a as Paged;return {rows:p.items,next:p.hasMore?p.nextCursor??"":"",byState:p.counts?.byState};});
 const named=useCurrencyNames();// the lines are written again when the names of the currencies arrive
 const c=useMemo<BillingContext>(()=>{
  const active=(a:typeof money.answer)=>a?.ok?a.data.filter(r=>r.status==="ACTIVE"):[];
  return {askBasis,names:code=>currencyNameNow(code,locale),digits:decimalsFromCurrencyList(money.answer?.ok?money.answer.data:[]),currencies:active(money.answer).map(r=>({value:String(r.code),label:String(r.code)})),accounts:active(accounts.answer).map(r=>({value:String(r.code),label:r.code+" · "+r.name})),
   taxes:active(taxes.answer).map(r=>({value:String(r.code),label:r.code+" · "+Number(r.rate_bp)/100+" %"})),day:iso=>showTime(iso,{part:"date"})};
 },[money.answer,accounts.answer,taxes.answer,askBasis,locale,named]);
 // The moment a price is sent stays the same when it is sent again after a lost answer, so that it is never made twice.
 const sentAt=useRef({what:"",at:""});
 const lists=[money,accounts,taxes],unread=lists.find(l=>!l.answer?.ok);
 if(unread)return <Unread answer={unread.answer} locale={locale} retry={()=>lists.forEach(l=>void l.load())}/>;
 const path=BASE+"config/"+kind,lines=list.page.rows.map(r=>billingLine(kind,r,locale,c)),by=list.page.byState;
 const make=(v:Record<string,string>):Step|{bad:string}=>{
  const what=JSON.stringify(v);if(sentAt.current.what!==what)sentAt.current={what,at:new Date().toISOString()};
  const r=billingBody(kind,v,{digits:c.digits??{},askBasis,at:sentAt.current.at,today:facilityToday(),start:day=>facilityInstant(day,"00:00")??""});
  return "bad" in r?r:r.body.effectiveFrom===""?{bad:"from"}:{path,body:r.body};
 };
 // An approved line of these lists stays as it is for good; the person is told before sending it and before approving it.
 const last=prices||policy?"":kind==="system-accounts"?tr("Look at the account with care: once approved, this use can never be moved to another account.","Vérifiez bien le compte : une fois approuvé, cet usage ne pourra plus jamais passer à un autre compte."):tr("Once approved it cannot be changed, and its code is never given again.","Une fois approuvée, la ligne ne peut plus être modifiée et son code n’est jamais réattribué.");
 const key=(l:Line)=>path+"/"+encodeURIComponent(l.id);
 const inUse=lines.filter(l=>l.state!=="off").map(l=>l.id);
 const fields=billingFields(kind,locale,c).map(f=>f.name==="role"?{...f,options:f.options?.filter(o=>!inUse.includes(o.value))}:f);
 return <ListEditor locale={locale} answer={list.answer} retry={()=>void list.load()} lines={lines} counts={by&&{on:by.ACTIVE,wait:by.DRAFT,off:by.RETIRED}} show={show} onShow={setShow} onSearch={setQ} more={list.more}
  fields={fields} start={prices?{from:facilityToday()}:policy?{routineCheck:"1",acceptInsurance:"1",acceptCredit:"1",acceptExemption:"1"}:{}} make={make} addLabel={tr(...ADD[kind])} canAdd={may&&(!policy||(show==="on"&&!q&&!!list.answer?.ok&&lines.length===0))}
  formNote={policy?tr("The rule is kept as a whole. The credit limit and its currency are given together, or both left empty.","La règle forme un tout. Le plafond de crédit et sa devise sont donnés ensemble, ou laissés vides tous les deux."):prices?tr("When it is approved, the new price replaces the one in use from its first day.","Une fois approuvé, le nouveau prix remplace celui en vigueur à partir de son premier jour."):last}
  note={closed?tr("The hospital does not let the finance manager propose this.","L’hôpital ne permet pas au responsable financier de le proposer."):said.note}
  change={may&&(prices||policy)?{when:l=>l.raw.status==="ACTIVE",label:prices?tr("New price","Nouveau prix"):tr("Change","Modifier")}:undefined}
  approve={!decides?undefined:{ask:tr("It is used from then on.","Elle s’applique dès lors.")+(last?" "+last:""),steps:l=>[
   // A price of a service that itself still waits: the service is approved first, then its price.
   ...(prices&&l.raw.chargeCodeStatus==="DRAFT"?[{path:BASE+"config/charge-codes/"+encodeURIComponent(String(l.raw.chargeCode))+"/approve",body:{}}]:[]),{path:key(l)+"/approve",body:prices?{replacesCurrent:true}:{}}]}}
  refuse={!decides?undefined:{why:prices,ask:tr("It will not be used.","Elle ne sera pas utilisée."),steps:(l,why)=>[{path:key(l)+"/retire",body:prices?{reason:why}:{}}]}}
  end={!decides||policy||kind==="system-accounts"?undefined:{label:tr("End","Terminer"),ask:prices?tr("The service then has no price until a new one is approved.","La prestation n’a alors plus de prix jusqu’à l’approbation d’un nouveau."):tr("Nothing new can use it afterwards, and its code is never given again.","Rien de nouveau ne pourra l’utiliser, et son code ne sera jamais réattribué."),steps:l=>[{path:key(l)+"/retire",body:{}}]}}
  sent={said.sent}
  finder={prices?{label:tr("Find a service or item","Rechercher une prestation ou un article"),hint:tr("A few letters of its name or code.","Quelques lettres du nom ou du code."),load:async text=>{
   const r=await get<Paged>(BASE+"config/charge-codes/page?"+new URLSearchParams({limit:"30",status:"ACTIVE",...(text?{q:text}:{})}));
   return r.ok?{ok:true,data:r.data.items.map(x=>({value:x.code+"|"+x.currency,label:((locale==="fr"&&x.description_fr)||x.description)+" · "+x.code+" · "+x.currency}))}:r;}}:undefined}
  onDone={()=>{void list.load();if(kind==="currencies")void money.load();onSaved();}}/>;
}
