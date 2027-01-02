"use client";
/**
 * Price list, as drawn (PAGES["Price list"] + INSIGHT): New item and Print list in the head, the tariff list (Code, Item, Unit, Price,
 * Insurance, State; 12 a page), and the chosen item's panel: price, State, In use since, Tax, Insurers may cover, Change price, Retire,
 * "Second person: approve" and Refuse. Every change is the service's maker-checker step (the proposer cannot approve: the service refuses).
 * A real list has about 1,800 lines, so the page never reads it whole: the service searches (code, French or English name, accents ignored),
 * filters by category, sorts and pages, and gives the counts; only "Print list" reads every page. Contract: GET price-list, price-list/new-item.
 * An item is a charge code of the service with its prices: "New item" proposes both, and the second person approves both.
 * The words of an item in use (name, French name, category, unit) change the same way: "Edit item" proposes, another person approves or refuses
 * (price-list/items/{key}/change, price-list/item-changes, price-list/item-changes/{id}/decision). The name is shown in the page language.
 */
import {useEffect,useState} from "react";
import {Archive,CheckCheck,Clock,Pencil,Plus,Printer,Send,Tags,X} from "lucide-react";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {PageMore} from "../../dashboards/doctor/PageMore";
import {reportJob} from "../DrawnPages";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {call} from "../../../lib/billing-and-cashier/client";
import {everyPage,itemName,priceStands} from "../../../lib/billing-and-cashier/price-list";
import type {Page as Paged,PriceItem} from "../../../lib/billing-and-cashier/price-list";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {facilityInstant,facilityToday,useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow} from "../ui";
import {PriceListPrint} from "../PriceListPrint";
import {Actions,Amount,Badge,Btn,Chart,Grid2,HBars,Head,KV,List,Note,Page,Row,Who,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {CATS,CAT_ICON,catOf,isClosed,listOf,numv,stateWord,str,useCursorList,useFmt,useGet,useStartView} from "./data";
import type {Cat,Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {WithoutPrice} from "./BillingGaps";
import {useFeeAct} from "./ConsultationFee";
import type {FeeSetup} from "../../../lib/billing-and-cashier/consultation-fee";
import {useW} from "./words";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

/** The drawn units and the codes a charge code keeps for them. */
const UNITS:[string,string][]=[["EACH","each"],["PER_DAY","per day"],["PER_UNIT","per unit"]];
/** What the service calls the drawn category, and the order it can give each column (null: not sortable, as drawn). */
const groupOf=(c:string)=>c.toUpperCase();
const SORTS=["code","name",null,"price",null,"state"] as const;
const PROPOSED="Proposed";
/** When a new price starts: at once when the day is today, else as that day begins at the hospital. */
export const startOf=(day:string)=>day===facilityToday()?new Date().toISOString():facilityInstant(day,"00:00")??day+"T00:00:00Z";
/** A change of an item's words that waits for a decision (GET price-list/item-changes). */
type ItemChange={changeId:string;chargeCode:string;description:string;descriptionFr?:string|null;category?:string|null;unit?:string|null;proposedBy?:string;proposedByMe?:boolean;ownDecisionAllowed?:boolean;
 currentDescription?:string|null;currentDescriptionFr?:string|null};
type NewItem={nextCode:string;revenueAccountCode:string|null;sameName:{chargeCode:string;currency:string;status:string;hasPrice:boolean}|null};

export function PriceListPage(){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);const [headOpen,setHeadOpen]=useState<string|null>(null);
 const [chip,setChip]=useState("All");const [sort,setSort]=useState(0);
 // "Proposed" is not a category: it shows the prices that wait for a second person, and only while some wait.
 const view=useStartView();useEffect(()=>{if(view==="proposed")setChip(PROPOSED);},[view]);
 const list=useCursorList<PriceItem>("price-list",{group:chip==="All"||chip===PROPOSED?undefined:groupOf(chip),status:chip===PROPOSED?"DRAFT":undefined,sort:sort?SORTS[Math.abs(sort)-1]??undefined:undefined,dir:sort<0?"desc":undefined},[tick]);
 // The two charts describe the whole list, whatever is searched above: the counts of the service, no rows.
 const whole=useGet<Paged<PriceItem>>("price-list",{limit:1},[tick]).data;
 const ledger=useGet<R[]>("config/ledger-accounts");const currencies=useGet<R[]>("config/currencies");
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[];closedToYou?:string[]}>("settings");const dir=useStaffDirectory();const [newCat,setNewCat]=useState("");
 // What the service would give a new item of the chosen category: its income account is asked only when the hospital's own set-up does not settle it.
 const fresh=useGet<NewItem>(newCat?"price-list/new-item":null,{group:groupOf(newCat)},[tick]);
 // M19 setting, default 0: a new item is drawn without an approved tariff reference; the service then records "New item" as the basis.
 const askBasis=numv((cfg.data?.settings??[]).find(x=>x.key==="tariff_basis_reference_required")?.value)===1;
 // One person may decide a price (M19 price_needs_second_person = 0): the form does not speak of a second person.
 const oneDecides=(cfg.data?.settings??[]).some(x=>x.key==="price_needs_second_person"&&numv(x.value)===0);
 const nm=(r:PriceItem)=>itemName(r,lang)||r.chargeCode||"—";
 const cat=(r:PriceItem):Cat=>catOf(r.group);
 const unit=(r:PriceItem)=>{const kept=UNITS.find(u=>u[0]===r.unit);return kept?w(kept[1]):"—";};
 const tax=(r:PriceItem)=>!r.taxCode?"0%":r.taxRateBp!=null?r.taxRateBp/100+"%":"—";
 // Whether insurers may cover an item is not recorded on the price list and no read carries it: the drawn "Insurance" column and the panel's
 // "Insurers may cover" line showed a dash on every row, on screen and on paper. They are left out until a read gives the answer.
 const price=(r:PriceItem)=>numv(r.unitPriceMinor)===0?w("Free"):f.money(r.unitPriceMinor,r.currency);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 // The changes of an item's words that wait for a second person: shown above the list and in the item's panel, as a proposed price is.
 const changes=useGet<ItemChange[]>("price-list/item-changes",undefined,[tick]).data;const itemChanges=Array.isArray(changes)?changes:[];
 const canDecide=flow.can("m19:config_approve")||flow.can("m19:price_approve");
 const decideChange=async(g:ItemChange,decision:"APPROVE"|"REFUSE",reason?:string):Promise<string>=>{
  const x=await call("POST","price-list/item-changes/"+encodeURIComponent(g.changeId)+"/decision",{body:reason?{decision,reason}:{decision}});
  if(!x.ok){setTick(t=>t+1);return refusal(w,x.code);}done(w("Saved"));return "";};
 // A price replaced by a newer one has reached its end: it is not "Active" any more, whatever its stored state.
 const st=(r:{status:string;effectiveUntil?:string|null})=>r.status==="DRAFT"?"Proposed":r.status==="ACTIVE"&&!priceStands(r)?"Ended":stateWord(r.status);
 const cols:Col<PriceItem>[]=[{t:w("Code"),f:r=><code>{r.chargeCode||"—"}</code>,sort:r=>r.chargeCode},
  {t:w("Item"),f:r=><Who n={nm(r)} sub={w(cat(r))} sq icon={CAT_ICON[cat(r)]}/>,sort:r=>nm(r)},{t:w("Unit"),f:unit},
  {t:w("Price"),num:true,f:r=><b>{price(r)}</b>,sort:r=>numv(r.unitPriceMinor)},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 const canConfig=flow.can("m19:config"),cashier=reportJob(flow.can,useSidebarRoutes())==="C";
 const noPropose=!canConfig?w("Your job does not change prices."):isClosed(cfg.data,"finance_manager_may_propose_price")?w("The hospital has switched off Propose new for the finance manager"):undefined;
 const income=listOf(ledger.data).filter(x=>str(x.status)==="ACTIVE"&&str(x.account_type)==="REVENUE");const curs=listOf(currencies.data).filter(x=>str(x.status)==="ACTIVE");
 const newItem:Act={id:"newp",label:w("New item"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:noPropose,
  form:{title:w("New item"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,onChange:(k,v)=>{if(k==="c")setNewCat(v);},
   fields:[{k:"n",label:w("Name"),type:"text"},{k:"c",label:w("Category"),type:"select",options:CATS.map(c=>({v:c,l:w(c)}))},{k:"p",label:w("Price"),type:"money"},
    {k:"u",label:w("Unit"),type:"select",options:UNITS.map(([v,l])=>({v,l:w(l)})),def:"EACH"},
    // Asked only when the hospital's own set-up does not settle them: the income account of a category used for the first time, and one of several currencies.
    ...(newCat&&fresh.data&&!fresh.data.revenueAccountCode?[{k:"acct",label:w("Income account"),type:"select" as const,options:income.map(x=>({v:str(x.code),l:str(x.code)+" "+str(x.name)}))}]:[]),
    ...(curs.length>1?[{k:"cur",label:w("Currency"),type:"select" as const,options:curs.map(x=>({v:str(x.code),l:str(x.code)}))}]:[]),
    ...(askBasis?[{k:"why",label:w("Approved tariff reference"),type:"text" as const}]:[])],
   run:async v=>{const name=v.n.trim(),basis=askBasis?v.why.trim():"New item";
    const next=await call<NewItem>("GET","price-list/new-item",{query:{group:groupOf(v.c),name}});if(!next.ok)return refusal(w,next.code);
    // A name whose charge code has no price yet (or whose price failed to save a moment ago) gets its price; it is not created twice.
    const same=next.data.sameName;if(same)return same.hasPrice?w("An item with this name exists"):propose(same,v.p,new Date().toISOString(),basis);
    const cur=curs.length>1?str(v.cur):str(curs[0]?.code);if(!cur)return w("Fill in:")+" "+w("Currency");
    const m=toMinor(v.p,decimalsFor(digits,cur));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Price");
    const account=next.data.revenueAccountCode||str(v.acct);if(!account)return w("Fill in:")+" "+w("Income account");
    const item={code:next.data.nextCode,description:name,currency:cur,revenueAccountCode:account,category:groupOf(v.c),unit:v.u};
    const r=await call("POST","config/charge-codes",{body:item});if(!r.ok)return refusal(w,r.code);
    const refused=await propose({chargeCode:item.code,currency:cur},v.p,new Date().toISOString(),basis);if(refused)setTick(x=>x+1);return refused;}}};
 const propose=async(cc:{chargeCode:string;currency:string},p:string,from:string,why:string):Promise<string>=>{
  const m=toMinor(p,decimalsFor(digits,cc.currency));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Price");
  const r=await call("POST","config/tariff-prices",{body:{chargeCode:cc.chargeCode,currency:cc.currency,unitPriceMinor:m.minor,effectiveFrom:new Date(from).toISOString().replace(/\.\d{3}Z$/,"Z"),basisRef:why}});
  if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";};
 const step=async(r:PriceItem,op:"approve"|"retire")=>{
  // The price of a new item can only be used with its charge code: the second person approves the item first, then its price.
  if(op==="approve"&&r.chargeCodeStatus==="DRAFT"){const c=await call("POST","config/charge-codes/"+encodeURIComponent(r.chargeCode)+"/approve");if(!c.ok){toast.fail(refusal(w,c.code));return;}}
  // Approving a changed price ends the old one in the same step; without this the service refuses two prices for the same time.
  const x=await call("POST","config/tariff-prices/"+encodeURIComponent(r.priceId)+"/"+op,op==="approve"?{body:{replacesCurrent:true}}:undefined);if(!x.ok){/* The item may be approved by now: a second press must not approve it again. */setTick(t=>t+1);toast.fail(refusal(w,x.code));return;}
  // Refusing the first price of a new item refuses the item too: nothing of it was ever in use, and it may be proposed again.
  if(op==="retire"&&r.status==="DRAFT"&&r.chargeCodeStatus==="DRAFT"){const c=await call("POST","config/charge-codes/"+encodeURIComponent(r.chargeCode)+"/retire");if(!c.ok){setTick(t=>t+1);toast.fail(refusal(w,c.code));return;}}
  done(w("Saved"));};
 /** The whole list for the print and for Excel; null when it could not be read to its end. */
 const printLines=async()=>{const all=await everyPage<PriceItem>("price-list");return all.ok?all.items.map(r=>({key:r.priceId,cells:[r.chargeCode||"—",nm(r),unit(r),price(r),w(st(r))]})):null;};
 // The new price waiting for an active item stands on another line, perhaps on another page: it is read for the item that is open.
 const chosen=list.rows.find(r=>r.priceId===sel);
 const waiting=useGet<Paged<PriceItem>>(chosen&&priceStands(chosen)?"price-list":null,{chargeCode:chosen?.chargeCode,status:"DRAFT",limit:1},[tick]).data?.items?.[0];
 // "This item is the consultation fee": the consultation points are read when an item in use is open, for a job that may propose it.
 const feeSetup=useGet<FeeSetup>(canConfig&&chosen&&priceStands(chosen)?"consultation-fees/setup":null,undefined,[tick]).data??null;
 const fee=useFeeAct({chargeCode:chosen?.chargeCode,setup:feeSetup,done});
 /** The two buttons for a proposed price: the second person's, or the proposer's own where the hospital allows one person. The price of a new item also
  *  approves the item, which has its own setting (ownItemAllowed). */
 const decide=(r:PriceItem)=>{const alone=r.proposedByMe===true&&r.ownDecisionAllowed===true&&(r.chargeCodeStatus!=="DRAFT"||r.ownItemAllowed===true);const barred=r.proposedByMe===true&&!alone;
  return <>{alone&&flow.can("m19:config_approve")&&<Note>{w("You decide your own request: this hospital allows one person")}</Note>}<Row><Btn kind="p" label={w(alone?"Approve":"Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} disabled={barred||!flow.can("m19:config_approve")} reason={barred?w("You proposed it: another person approves"):w("Your job does not approve prices.")} onClick={()=>void step(r,"approve")}/>
  <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve prices.")} onClick={()=>void step(r,"retire")}/></Row></>;};
 const panel=(r:PriceItem)=>{const active=priceStands(r);const prop=r.status==="DRAFT";
  const next=active&&waiting?.chargeCode===r.chargeCode?waiting:undefined;
  const by=next?.proposedByMe===true?w("You"):dir.find(str(next?.createdBy))?.displayName?.trim()||w("Another person");
  const change:Act={id:"price",label:w("Change price"),icon:<Pencil aria-hidden="true"/>,kind:"p",disabled:noPropose,
   form:{title:w("Propose a new price"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w(oneDecides?"The old price stays in use until the new one is approved.":"The old price stays in use until a second person approves."),
    fields:[{k:"p",label:w("New price"),type:"money"},{k:"from",label:w("Starts on"),type:"date",def:facilityToday()},{k:"why",label:w("Reason"),type:"area"}],
    run:async v=>{if(v.from<facilityToday())return w("The start date has passed");return propose(r,v.p,startOf(v.from),v.why);}}};
  const retire:Act={id:"retire",label:w("Retire"),icon:<Archive aria-hidden="true"/>,disabled:flow.can("m19:config_approve")?undefined:w("Your job does not approve prices."),
   form:{title:w("Retire this item"),ok:w("Retire"),info:w("It can no longer be charged. Its past bills stay as they are."),fields:[],run:async()=>{await step(r,"retire");return "";}}};
  // The words of the item: proposed here, decided by another person, as a price is.
  const wait=itemChanges.find(g=>g.chargeCode===r.chargeCode);
  const edit:Act={id:"words",label:w("Edit item"),icon:<Pencil aria-hidden="true"/>,disabled:noPropose??(wait?w("A change of this item already waits for a decision"):undefined),
   form:{title:w("Edit item"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w(oneDecides?"The item stays as it is until the change is approved.":"The item stays as it is until a second person approves."),
    fields:[{k:"n",label:w("Name"),type:"text",def:r.description||""},{k:"nf",label:w("French name"),type:"text",def:r.descriptionFr||"",optional:true},
     {k:"c",label:w("Category"),type:"select",options:CATS.map(c=>({v:c,l:w(c)})),def:cat(r)},{k:"u",label:w("Unit"),type:"select",options:UNITS.map(([v,l])=>({v,l:w(l)})),def:r.unit||"EACH"}],
    run:async v=>{const x=await call("POST","price-list/items/"+encodeURIComponent(r.chargeCode)+"/change",{body:{description:v.n.trim(),descriptionFr:v.nf?.trim()||null,category:groupOf(v.c),unit:v.u}});
     if(!x.ok){setTick(t=>t+1);return x.code==="nothing_changed"?w("Nothing was changed"):x.code==="item_change_waiting"?w("A change of this item already waits for a decision"):refusal(w,x.code);}return "";}}};
  const mine=wait?.proposedByMe===true,aloneW=mine&&wait?.ownDecisionAllowed===true;
  const whoW=mine?w("You"):dir.find(str(wait?.proposedBy))?.displayName?.trim()||w("Another person");
  const refuseW:Act={id:"refw",label:w("Refuse"),icon:<X aria-hidden="true"/>,disabled:canDecide?undefined:w("Your job does not approve prices."),
   form:{title:w("Refuse this change"),ok:w("Refuse"),fields:[{k:"why",label:w("Reason"),type:"area"}],run:async v=>wait?decideChange(wait,"REFUSE",v.why.trim()):""}};
  return <>
   <div className="cx-who"><span className="cx-mark" aria-hidden="true">{CAT_ICON[cat(r)]}</span><div><h2>{nm(r)}</h2><small>{r.chargeCode} · {w(cat(r))}</small></div></div>
   <Amount label={unit(r)==="—"?w("Price"):w("Price")+", "+unit(r)}>{price(r)}</Amount>
   <KV rows={[[w("State"),<Badge key="s" s={st(r)}/>],[w(str(r.status)==="DRAFT"?"Starts on":"In use since"),f.day(r.effectiveFrom)||"—"],...(st(r)==="Ended"?[[w("In use until"),f.day(r.effectiveUntil)||"—"] as [string,string]]:[]),[w("Tax"),tax(r)]]}/>
   {next&&<Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("New price")} {price(next)} {w("from")} {f.day(next.effectiveFrom)||"—"}, {w("proposed by")} {by}.</Note>}
   {next?decide(next):prop?decide(r):null}
   {wait&&<><Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("Item change")}: {[wait.description,wait.descriptionFr,wait.category?w(catOf(wait.category)):null,UNITS.find(u=>u[0]===wait.unit)?w(UNITS.find(u=>u[0]===wait.unit)![1]):null].filter(Boolean).join(" · ")}, {w("proposed by")} {whoW}.</Note>
    {aloneW&&canDecide&&<Note>{w("You decide your own request: this hospital allows one person")}</Note>}
    <Row><Btn kind="p" label={w(aloneW?"Approve":"Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} disabled={(mine&&!aloneW)||!canDecide} reason={mine&&!aloneW?w("You proposed it: another person approves"):w("Your job does not approve prices.")} onClick={()=>void decideChange(wait,"APPROVE").then(e=>{if(e)toast.fail(e);})}/></Row>
    <Actions items={[refuseW]} open={open} setOpen={setOpen} onDone={done}/></>}
   <Actions items={[canConfig&&active&&change,active&&r.chargeCodeStatus==="ACTIVE"&&edit,canConfig&&active&&fee,(canConfig||flow.can("m19:config_approve"))&&active&&retire]} open={open} setOpen={setOpen} onDone={done}/>
  </>;};
 const proposed=whole?.counts?.byState?.DRAFT??0;const groups=(chip===PROPOSED?whole:list)?.counts?.byGroup??{};const chipCounts={All:Object.values(groups).reduce((n,x)=>n+x,0),...Object.fromEntries(CATS.map(c=>[c,groups[groupOf(c)]??0])),[PROPOSED]:proposed};
 const byState=Object.entries(whole?.counts?.byState??{}).map(([k,n])=>[w(st({status:k})),n] as [string,number]);
 const byCat=CATS.map(c=>[w(c),whole?.counts?.byGroup?.[groupOf(c)]??0] as [string,number]).filter(x=>x[1]>0);
 return <Page>
  <Head icon={<Tags/>} title={w("Price list")} sub={w("Hospital tariff · each hospital sets its own")}>
   {/* Drawn for billing and finance only. A cashier whose account may change prices finds it under More; without that permission it is not shown. */}
   {canConfig&&(!cashier||headOpen==="newp")&&<Actions items={[newItem]} open={headOpen} setOpen={setHeadOpen} onDone={done}/>}
   <PrintListLink list="billing-prices" className="button-secondary b" label={["Print by department","Imprimer par service"]}/><PriceListPrint lang={lang==="fr"?"fr":"en"} label={w("Print list")} title={w("Price list")+" · "+(profile.values.hospitalName??"")} head={[w("Code"),w("Item"),w("Unit"),w("Price"),w("State")]} empty={!whole?.total} load={printLines}/>
   {canConfig&&cashier&&headOpen!=="newp"&&<PageMore always lang={lang==="fr"?"fr":"en"} items={[{key:"newp",icon:Plus,label:w("New item"),onClick:()=>setHeadOpen("newp")}]}/>}
  </Head>
  {list.failure&&<Note tone="urg">{w(readFailed(list.failure))}</Note>}
  {/* What waits beside the proposed prices: the items whose words a second person must decide. The button finds the item; its panel decides. */}
  {itemChanges.length>0&&<Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("Item changes waiting for a second person")}: {itemChanges.length}
   <Row>{itemChanges.slice(0,12).map(g=><Btn key={g.changeId} label={g.chargeCode+" · "+(itemName({description:g.currentDescription,descriptionFr:g.currentDescriptionFr},lang)||g.description)} icon={<Pencil aria-hidden="true"/>} onClick={()=>{setChip("All");list.setTyped(g.chargeCode);}}/>)}</Row></Note>}
  <List label={w("Price list")} rows={list.rows} cols={cols} rowKey={r=>r.priceId} search={()=>""} per={12}
   chips={[...(proposed||chip===PROPOSED?[{key:PROPOSED,label:w(PROPOSED)}]:[]),...CATS.map(k=>({key:k,label:w(k)}))]} chipIcons={{...CAT_ICON,[PROPOSED]:<Clock aria-hidden="true"/>}}
   server={{q:list.typed,onQ:list.setTyped,chip,onChip:setChip,counts:chipCounts,sort,onSort:setSort,page:list.page,onPage:list.onPage,total:list.total,all:whole?.total,hasNext:list.hasNext,busy:list.busy}}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel}/>
  {/* What the hospital still has to price: an outpatient is refused these. The hospital sets the price; none is proposed here. */}
  <WithoutPrice tick={tick} onlyGaps/>
  <Grid2 insight>
   <Chart title={w("Items by category")} sub={w("Number of items")}><HBars rows={byCat} fmt={String} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Price state")} sub={w("Number of items")}><HBars rows={byState} fmt={String} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
export {Printer};
