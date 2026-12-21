"use client";
/**
 * Price list, as drawn (PAGES["Price list"] + INSIGHT): New item and Print list in the head, the tariff list (Code, Item, Unit, Price,
 * Insurance, State; 12 a page), and the chosen item's panel: price, State, In use since, Tax, Insurers may cover, Change price, Retire,
 * "Second person: approve" and Refuse. Every change is the service's maker-checker step (the proposer cannot approve: the service refuses).
 * An item is a charge code of the service with its prices: "New item" proposes both, and the second person approves both.
 */
import {useMemo,useState} from "react";
import {Archive,CheckCheck,Clock,Pencil,Plus,Printer,Send,ShieldCheck,Tags,X} from "lucide-react";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow} from "../ui";
import {PriceListPrint} from "../PriceListPrint";
import {Actions,Amount,Badge,Btn,Chart,Grid2,HBars,Head,KV,List,Note,Page,Row,Who,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {CATS,CAT_ICON,catOf,listOf,numv,stateWord,str,useFmt,useGet} from "./data";
import type {Cat,Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";

/** "Laboratory" -> "LAB": the drawn code of a new item is its category and a number (LAB-101), so such a code also tells its category. */
const prefixOf=(c:Cat)=>c.slice(0,3).toUpperCase();
/** The drawn units and the codes a charge code keeps for them. */
const UNITS:[string,string][]=[["EACH","each"],["PER_DAY","per day"],["PER_UNIT","per unit"]];

export function PriceListPage(){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);const [headOpen,setHeadOpen]=useState<string|null>(null);
 const prices=useGet<R[]>("config/tariff-prices",undefined,[tick]);const codes=useGet<R[]>("config/charge-codes",undefined,[tick]);
 const services=useGet<R[]>("config/service-tariffs");const taxes=useGet<R[]>("config/tax-rates");const ledger=useGet<R[]>("config/ledger-accounts");const currencies=useGet<R[]>("config/currencies");
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[]}>("settings");const dir=useStaffDirectory();const [newCat,setNewCat]=useState("");
 // M19 setting, default 0: a new item is drawn without an approved tariff reference; the service then records "New item" as the basis.
 const askBasis=numv((cfg.data?.settings??[]).find(x=>x.key==="tariff_basis_reference_required")?.value)===1;
 const byCode=useMemo(()=>new Map(listOf(codes.data).map(x=>[str(x.code),x])),[codes.data]);
 /** What the hospital's own service list says each charge code is used for (LAB_TEST, IMAGING, BED...). */
 const kindOf=useMemo(()=>new Map(listOf(services.data).filter(x=>str(x.status)==="ACTIVE").map(x=>[str(x.charge_code),str(x.source_kind)])),[services.data]);
 const rows=listOf(prices.data);const nm=(r:R)=>str(byCode.get(str(r.charge_code))?.description)||str(r.charge_code)||"—";
 /** The category kept on the charge code, else what the service list says, else the drawn code itself; otherwise "Other". */
 const catOfCode=(code:string):Cat=>{const kept=str(byCode.get(code)?.category);if(kept)return catOf(kept);const kind=kindOf.get(code);if(kind)return catOf(kind);
  const p=/^([A-Z]{3})-\d{3,}$/.exec(code)?.[1];return CATS.find(c=>prefixOf(c)===p)??"Other";};
 const cat=(r:R)=>catOfCode(str(r.charge_code));
 /** A bed is billed per day; any other unit is shown only when the charge code keeps one. */
 const unit=(r:R)=>{const kept=UNITS.find(u=>u[0]===str(byCode.get(str(r.charge_code))?.unit).toUpperCase());return kept?w(kept[1]):kindOf.get(str(r.charge_code))==="BED"?w("per day"):"—";};
 const tax=(r:R)=>{const cc=byCode.get(str(r.charge_code));if(!cc)return "—";const code=str(cc.tax_code);if(!code)return "0%";
  const rate=listOf(taxes.data).find(x=>str(x.code)===code);return rate?numv(rate.rate_bp)/100+"%":"—";};
 /** Whether insurers may cover the item: only what the charge code says, null when it says nothing. */
 const covered=(r:R)=>{const v=byCode.get(str(r.charge_code))?.insurer_covered;return typeof v==="boolean"?v:null;};
 const coverWord=(r:R)=>{const v=covered(r);return v===null?"—":w(v?"Covered":"Not covered");};
 const price=(r:R)=>numv(r.unit_price_minor??r.unitPriceMinor)===0?w("Free"):f.money(r.unit_price_minor??r.unitPriceMinor,r.currency);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const st=(r:R)=>str(r.status)==="DRAFT"?"Proposed":stateWord(r.status);
 const cols:Col<R>[]=[{t:w("Code"),f:r=><code>{str(r.charge_code)||"—"}</code>,sort:r=>str(r.charge_code)},
  {t:w("Item"),f:r=><Who n={nm(r)} sub={w(cat(r))} sq icon={CAT_ICON[cat(r)]}/>,sort:r=>nm(r)},{t:w("Unit"),f:unit},
  {t:w("Price"),num:true,f:r=><b>{price(r)}</b>,sort:r=>numv(r.unit_price_minor??r.unitPriceMinor)},{t:w("Insurance"),f:r=>covered(r)?<><ShieldCheck aria-hidden="true"/> {w("Covered")}</>:coverWord(r)},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 const canConfig=flow.can("m19:config");
 /** True once the service keeps a category and a unit on its charge codes; until then neither is sent. */
 const keepsDetails=listOf(codes.data).some(x=>"category" in x);
 const income=listOf(ledger.data).filter(x=>str(x.status)==="ACTIVE"&&str(x.account_type)==="REVENUE");const curs=listOf(currencies.data).filter(x=>str(x.status)==="ACTIVE");
 /** The income account a new item of this category is posted to: the one its category already uses most, or the only one there is. "" = ask. */
 const incomeFor=(c:string)=>{const used=listOf(codes.data).filter(x=>str(x.status)==="ACTIVE"&&catOfCode(str(x.code))===c).map(x=>str(x.revenue_account_code));
  const most=Object.entries(used.reduce<Record<string,number>>((m,x)=>{m[x]=(m[x]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0];return most??(income.length===1?str(income[0].code):"");};
 const newItem:Act={id:"newp",label:w("New item"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:canConfig?undefined:w("Your job does not change prices."),
  form:{title:w("New item"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,onChange:(k,v)=>{if(k==="c")setNewCat(v);},
   fields:[{k:"n",label:w("Name"),type:"text"},{k:"c",label:w("Category"),type:"select",options:CATS.map(c=>({v:c,l:w(c)}))},{k:"p",label:w("Price"),type:"money"},
    {k:"u",label:w("Unit"),type:"select",options:UNITS.map(([v,l])=>({v,l:w(l)})),optional:!keepsDetails,disabled:keepsDetails?undefined:w("Not recorded yet: the tariff keeps no unit.")},
    // Asked only when the hospital's own set-up does not settle them: the income account of a category used for the first time, and one of several currencies.
    ...(newCat&&!incomeFor(newCat)?[{k:"acct",label:w("Income account"),type:"select" as const,options:income.map(x=>({v:str(x.code),l:str(x.code)+" "+str(x.name)}))}]:[]),
    ...(curs.length>1?[{k:"cur",label:w("Currency"),type:"select" as const,options:curs.map(x=>({v:str(x.code),l:str(x.code)}))}]:[]),
    ...(askBasis?[{k:"why",label:w("Approved tariff reference"),type:"text" as const}]:[])],
   run:async v=>{const name=v.n.trim(),basis=askBasis?v.why.trim():"New item";
    const same=listOf(codes.data).find(x=>str(x.status)!=="RETIRED"&&str(x.description).trim().toLowerCase()===name.toLowerCase());
    // A name whose charge code has no price yet (or whose price failed to save a moment ago) gets its price; it is not created twice.
    if(same)return rows.some(r=>str(r.charge_code)===str(same.code)&&str(r.status)!=="RETIRED")?w("An item with this name exists"):propose(same,v.p,new Date().toISOString(),basis);
    const cur=curs.length>1?str(v.cur):str(curs[0]?.code);if(!cur)return w("Fill in:")+" "+w("Currency");
    const m=toMinor(v.p,decimalsFor(digits,cur));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Price");
    const account=incomeFor(v.c)||str(v.acct);if(!account)return w("Fill in:")+" "+w("Income account");
    const prefix=prefixOf(v.c as Cat);const last=listOf(codes.data).reduce((top,x)=>{const n=new RegExp("^"+prefix+"-(\\d+)$").exec(str(x.code));return n?Math.max(top,Number(n[1])):top;},99);
    const item={code:prefix+"-"+(last+1),description:name,currency:cur,revenueAccountCode:account,...(keepsDetails?{category:v.c.toUpperCase(),unit:v.u}:{})};
    const r=await call("POST","config/charge-codes",{body:item});if(!r.ok)return refusal(w,r.code);
    const refused=await propose(item,v.p,new Date().toISOString(),basis);if(refused)setTick(x=>x+1);return refused;}}};
 const propose=async(cc:R|undefined,p:string,from:string,why:string):Promise<string>=>{
  const code=str(cc?.code),cur=str(cc?.currency);const m=toMinor(p,decimalsFor(digits,cur));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Price");
  const r=await call("POST","config/tariff-prices",{body:{chargeCode:code,currency:cur,unitPriceMinor:m.minor,effectiveFrom:new Date(from).toISOString().replace(/\.\d{3}Z$/,"Z"),basisRef:why}});
  if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";};
 const step=async(r:R,op:"approve"|"retire")=>{
  // The price of a new item can only be used with its charge code: the second person approves the item first, then its price.
  if(op==="approve"&&str(byCode.get(str(r.charge_code))?.status)==="DRAFT"){const c=await call("POST","config/charge-codes/"+encodeURIComponent(str(r.charge_code))+"/approve");if(!c.ok){toast.show(refusal(w,c.code));return;}}
  const x=await call("POST","config/tariff-prices/"+encodeURIComponent(str(r.price_id))+"/"+op);if(!x.ok)toast.show(refusal(w,x.code));else done(w("Saved"));};
 const printLines=rows.map(r=>({key:str(r.price_id),cells:[str(r.charge_code)||"—",nm(r),unit(r),price(r),coverWord(r),w(st(r))]}));
 /** The second person's two buttons for a proposed price. */
 const decide=(r:R)=><Row><Btn kind="p" label={w("Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} disabled={r.proposedByMe===true||!flow.can("m19:config_approve")} reason={w("You proposed it: another person approves")} onClick={()=>void step(r,"approve")}/>
  <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve prices.")} onClick={()=>void step(r,"retire")}/></Row>;
 const panel=(r:R)=>{const active=str(r.status)==="ACTIVE";const prop=str(r.status)==="DRAFT";
  const next=active?rows.find(x=>str(x.status)==="DRAFT"&&str(x.charge_code)===str(r.charge_code)):undefined;
  const by=next?.proposedByMe===true?w("You"):dir.find(str(next?.created_by))?.displayName?.trim()||w("Another person");
  const change:Act={id:"price",label:w("Change price"),icon:<Pencil aria-hidden="true"/>,kind:"p",disabled:canConfig?undefined:w("Your job does not change prices."),
   form:{title:w("Propose a new price"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w("The old price stays in use until a second person approves."),
    fields:[{k:"p",label:w("New price"),type:"money"},{k:"from",label:w("Starts on"),type:"date"},{k:"why",label:w("Reason"),type:"area"}],
    run:async v=>{if(v.from<new Date().toISOString().slice(0,10))return w("The start date has passed");return propose(byCode.get(str(r.charge_code)),v.p,v.from+"T00:00:00Z",v.why);}}};
  const retire:Act={id:"retire",label:w("Retire"),icon:<Archive aria-hidden="true"/>,disabled:canConfig?undefined:w("Your job does not change prices."),
   form:{title:w("Retire this item"),ok:w("Retire"),fields:[{k:"why",label:w("Why"),type:"area"}],run:async()=>{await step(r,"retire");return "";}}};
  return <>
   <div className="cx-who"><span className="cx-mark" aria-hidden="true">{CAT_ICON[cat(r)]}</span><div><h2>{nm(r)}</h2><small>{str(r.charge_code)} · {w(cat(r))}</small></div></div>
   <Amount label={unit(r)==="—"?w("Price"):w("Price")+", "+unit(r)}>{price(r)}</Amount>
   <KV rows={[[w("State"),<Badge key="s" s={st(r)}/>],[w("In use since"),f.day(r.effective_from??r.effectiveFrom)||"—"],[w("Tax"),tax(r)],[w("Insurers may cover"),covered(r)===null?"—":w(covered(r)?"Yes":"No")]]}/>
   {next&&<Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("New price")} {price(next)} {w("from")} {f.day(next.effective_from)||"—"}, {w("proposed by")} {by}.</Note>}
   {next?decide(next):prop?decide(r):null}
   <Actions items={[active&&change,active&&retire]} open={open} setOpen={setOpen} onDone={done}/>
  </>;};
 const byState=Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=w(st(r));m[k]=(m[k]||0)+1;return m;},{}));
 const byCat=CATS.map(c=>[w(c),rows.filter(r=>cat(r)===c).length] as [string,number]).filter(x=>x[1]>0);
 return <Page>
  <Head icon={<Tags/>} title={w("Price list")} sub={w("Hospital tariff · each hospital sets its own")}>
   <Actions items={[newItem]} open={headOpen} setOpen={setHeadOpen} onDone={done}/>
   <PriceListPrint lang={lang==="fr"?"fr":"en"} label={w("Print list")} title={w("Price list")+" · "+(profile.values.hospitalName??"")} head={[w("Code"),w("Item"),w("Unit"),w("Price"),w("Insurance"),w("State")]} lines={printLines}/>
  </Head>
  {prices.failure&&<Note tone="urg">{prices.failure.kind==="forbidden"?w("You do not have permission"):w("The billing service is not answering")}</Note>}
  <List label={w("Price list")} rows={rows} cols={cols} rowKey={r=>str(r.price_id)} search={r=>str(r.charge_code)+" "+nm(r)+" "+w(cat(r))} per={12}
   chips={CATS.map(k=>({key:k,label:w(k)}))} chipOf={r=>[cat(r)]} chipIcons={CAT_ICON}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel}/>
  <Grid2 insight>
   <Chart title={w("Items by category")} sub={w("Number of items")}><HBars rows={byCat} fmt={String} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Price state")} sub={w("Number of items")}><HBars rows={byState} fmt={String} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
export {Printer};
