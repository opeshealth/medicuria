"use client";
/**
 * Price list, as drawn (PAGES["Price list"] + INSIGHT): New item and Print list in the head, the tariff list (Code, Item, Unit, Price,
 * Insurance, State; 12 a page), and the chosen item's panel: price, State, In use since, Tax, Insurers may cover, Change price, Retire,
 * "Second person: approve" and Refuse. Every change is the service's maker-checker step (the proposer cannot approve: the service refuses).
 */
import {useMemo,useState} from "react";
import {Archive,Check,Pencil,Plus,Printer,Send,Tags,X} from "lucide-react";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow} from "../ui";
import {PriceListPrint} from "../PriceListPrint";
import {Actions,Amount,Badge,Btn,Chart,Grid2,HBars,Head,KV,List,Note,Page,Row,Who,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {listOf,numv,stateWord,str,useFmt,useGet} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";

export function PriceListPage(){
 const w=useW();const f=useFmt();const {digits,lang}=useBilling();const flow=useBillingFlow();const toast=useToast();const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);const [headOpen,setHeadOpen]=useState<string|null>(null);
 const prices=useGet<R[]>("config/tariff-prices",undefined,[tick]);const codes=useGet<R[]>("config/charge-codes");
 const name=useMemo(()=>new Map(listOf(codes.data).map(x=>[str(x.code),str(x.description)])),[codes.data]);
 const rows=listOf(prices.data);const nm=(r:R)=>name.get(str(r.charge_code))||str(r.charge_code)||"—";
 const price=(r:R)=>numv(r.unit_price_minor??r.unitPriceMinor)===0?w("Free"):f.money(r.unit_price_minor??r.unitPriceMinor,r.currency);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const st=(r:R)=>str(r.status)==="DRAFT"?"Proposed":stateWord(r.status);
 const cols:Col<R>[]=[{t:w("Code"),f:r=><code>{str(r.charge_code)||"—"}</code>,sort:r=>str(r.charge_code)},
  {t:w("Item"),f:r=><Who n={nm(r)} sq icon={<Tags aria-hidden="true"/>}/>,sort:r=>nm(r)},{t:w("Unit"),f:()=>"—"},
  {t:w("Price"),num:true,f:r=><b>{price(r)}</b>,sort:r=>numv(r.unit_price_minor??r.unitPriceMinor)},{t:w("Insurance"),f:()=>"—"},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 const canConfig=flow.can("m19:config");
 const newItem:Act={id:"newp",label:w("New item"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:canConfig?undefined:w("Your job does not change prices."),
  form:{title:w("New item"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"code",label:w("Name"),type:"select",options:listOf(codes.data).filter(x=>str(x.status)==="ACTIVE").map(x=>({v:str(x.code),l:str(x.description)||str(x.code)}))},
    {k:"cat",label:w("Category"),type:"select",options:[],optional:true,disabled:w("Not recorded yet: the tariff keeps no category.")},
    {k:"p",label:w("Price"),type:"money"},{k:"u",label:w("Unit"),type:"select",options:[],optional:true,disabled:w("Not recorded yet: the tariff keeps no unit.")},
    /* Not in the drawing: the service records the approved tariff reference of every price (audit basis, never invented). CONFLICT 9. */
    {k:"why",label:w("Approved tariff reference"),type:"text"}],
   run:async v=>propose(v.code,v.p,new Date().toISOString(),v.why.trim())}};
 const propose=async(code:string,p:string,from:string,why:string):Promise<string>=>{
  const cc=listOf(codes.data).find(x=>str(x.code)===code);const cur=str(cc?.currency);const m=toMinor(p,decimalsFor(digits,cur));if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Price");
  const r=await call("POST","config/tariff-prices",{body:{chargeCode:code,currency:cur,unitPriceMinor:m.minor,effectiveFrom:new Date(from).toISOString().replace(/\.\d{3}Z$/,"Z"),basisRef:why}});
  if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";};
 const step=async(r:R,op:"approve"|"retire")=>{const x=await call("POST","config/tariff-prices/"+encodeURIComponent(str(r.price_id))+"/"+op);if(!x.ok)toast.show(refusal(w,x.code));else done(w("Saved"));};
 const printLines=rows.map(r=>({key:str(r.price_id),cells:[str(r.charge_code)||"—",nm(r),"—",price(r),"—",w(st(r))]}));
 const panel=(r:R)=>{const active=str(r.status)==="ACTIVE";const prop=str(r.status)==="DRAFT";
  const change:Act={id:"price",label:w("Change price"),icon:<Pencil aria-hidden="true"/>,kind:"p",disabled:canConfig?undefined:w("Your job does not change prices."),
   form:{title:w("Propose a new price"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w("The old price stays in use until a second person approves."),
    fields:[{k:"p",label:w("New price"),type:"money"},{k:"from",label:w("Starts on"),type:"date"},{k:"why",label:w("Reason"),type:"area"}],
    run:async v=>{if(v.from<new Date().toISOString().slice(0,10))return w("The start date has passed");return propose(str(r.charge_code),v.p,v.from+"T00:00:00Z",v.why);}}};
  const retire:Act={id:"retire",label:w("Retire"),icon:<Archive aria-hidden="true"/>,disabled:canConfig?undefined:w("Your job does not change prices."),
   form:{title:w("Retire this item"),ok:w("Retire"),fields:[{k:"why",label:w("Why"),type:"area"}],run:async()=>{await step(r,"retire");return "";}}};
  return <>
   <div className="cx-who"><span className="cx-mark" aria-hidden="true"><Tags/></span><div><h2>{nm(r)}</h2><small>{str(r.charge_code)}</small></div></div>
   <Amount label={w("Price")}>{price(r)}</Amount>
   <KV rows={[[w("State"),<Badge key="s" s={st(r)}/>],[w("In use since"),f.day(r.effective_from??r.effectiveFrom)||"—"],[w("Tax"),"—"],[w("Insurers may cover"),"—"]]}/>
   {prop&&<Row><Btn kind="p" label={w("Second person: approve")} icon={<Check aria-hidden="true"/>} disabled={r.proposedByMe===true||!flow.can("m19:config_approve")} reason={w("You proposed it: another person approves")} onClick={()=>void step(r,"approve")}/>
    <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve prices.")} onClick={()=>void step(r,"retire")}/></Row>}
   <Actions items={[active&&change,active&&retire]} open={open} setOpen={setOpen} onDone={done}/>
  </>;};
 const byState=Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=w(st(r));m[k]=(m[k]||0)+1;return m;},{}));
 return <Page>
  <Head icon={<Tags/>} title={w("Price list")} sub={w("Hospital tariff · each hospital sets its own")}>
   <Actions items={[newItem]} open={headOpen} setOpen={setHeadOpen} onDone={done}/>
   <PriceListPrint lang={lang==="fr"?"fr":"en"} label={w("Print list")} title={w("Price list")+" · "+(profile.values.hospitalName??"")} head={[w("Code"),w("Item"),w("Unit"),w("Price"),w("Insurance"),w("State")]} lines={printLines}/>
  </Head>
  {prices.failure&&<Note tone="urg">{prices.failure.kind==="forbidden"?w("You do not have permission"):w("The billing service is not answering")}</Note>}
  <List label={w("Price list")} rows={rows} cols={cols} rowKey={r=>str(r.price_id)} search={r=>str(r.charge_code)+" "+nm(r)} per={12}
   chips={["Consultation","Laboratory","Imaging","Pharmacy","Procedures","Ward","Theatre","Maternity","Other"].map(k=>({key:k,label:w(k)}))} chipOf={()=>["Other"]}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel}/>
  <Grid2 insight>
   <Chart title={w("Items by category")} sub={w("Number of items")}><HBars rows={[]} fmt={String} none={w("Not available yet: the tariff keeps no category.")}/></Chart>
   <Chart title={w("Price state")} sub={w("Number of items")}><HBars rows={byState} fmt={String} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
export {Printer};
