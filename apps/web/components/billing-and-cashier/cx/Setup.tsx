"use client";
/**
 * Billing setup, as drawn (PAGES["Billing setup"] of 1-cashier-billing-finance.html): the drawn tabs, "Propose new" (one person proposes),
 * the list (Code, Name or value, State; chips Active, Proposed, Retired) and the row panel (a second person approves or refuses; an active
 * entry is retired, never deleted). The fields of each proposal are the service's own (CONFIG_FIELDS); nothing is pre-filled.
 */
import {useState} from "react";
import {Archive,Checks as CheckCheck,Plus,Send,Settings,X} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {CONFIG_FIELDS,buildConfigBody} from "../../../lib/billing-and-cashier/i18n";
import {useBilling,useBillingFlow,useOptionLabel} from "../ui";
import {Actions,Badge,Btn,Head,KV,List,Note,Page,Row,Tabs,useToast} from "./Kit";
import type {Act,Col,Field,FormDef} from "./Kit";
import {listOf,str,useGet} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";

export const SETUP_TABS=[["currencies","Currencies"],["ledger-accounts","Ledger accounts"],["system-accounts","System accounts"],["tax-rates","Tax rates"],
 ["charge-codes","Charge codes"],["tender-types","Ways to pay"],["clearance-policies","Clearance rules"],["print-templates","Print templates"]] as const;
type Kind=typeof SETUP_TABS[number][0];
const pathOf=(k:string)=>k==="print-templates"?"print/templates":"config/"+k;
const keyOf=(k:string,r:R)=>str(k==="system-accounts"?r.role:k==="clearance-policies"?r.policy_id:k==="print-templates"?r.templateId:r.code);
const valueOf=(k:string,r:R,opt:(s:string)=>string)=>k==="system-accounts"?opt(str(r.role))+" · "+str(r.account_code??r.accountCode):
 k==="print-templates"?opt(str(r.docCode))+" · "+opt(str(r.locale))+" · "+str(r.issuerName):str(r.description??r.name??r.label??r.rate_basis_points??r.basis_ref)||"—";
const stateOf=(r:R)=>str(r.status)==="ACTIVE"?"Active":str(r.status)==="DRAFT"?"Proposed":"Retired";

/** The propose form of one setup kind, from the service's own field list; the body is built by buildConfigBody (shared with the old screen). */
export function proposeForm(kind:string,lang:"en"|"fr",w:(s:string)=>string,opt:(s:string)=>string,done:(m:string)=>void,title:string):FormDef{
 const fields:Field[]=(CONFIG_FIELDS[kind]??[]).map(f=>({k:f.name,label:f.label[lang],optional:f.optional,
  type:f.type==="select"||f.type==="bool"?"select":"text",options:f.type==="select"?(f.options??[]).map(o=>({v:o,l:opt(o)})):f.type==="bool"?[{v:"true",l:w("Yes")},{v:"false",l:w("No")}]:undefined}));
 return {title,ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,fields,
  run:async v=>{const b=buildConfigBody(kind,Object.fromEntries(Object.entries(v).map(([k,x])=>[k,x.trim()])));if(!b.ok)return w("Fill in:")+" "+(CONFIG_FIELDS[kind]?.find(f=>f.name===b.field)?.label[lang]??b.field);
   const r=await call("POST",pathOf(kind),{body:b.body});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}};
}

export function BillingSetup(){
 const w=useW();const {lang,reloadDigits}=useBilling();const flow=useBillingFlow();const opt=useOptionLabel();const toast=useToast();
 const [kind,setKind]=useState<Kind>("currencies");const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 const list=useGet<R[]>(pathOf(kind),undefined,[kind,tick]);const rows=listOf(list.data);
 const done=(m:string)=>{setTick(x=>x+1);if(kind==="currencies")reloadDigits();toast.show(m);};
 const label=w(SETUP_TABS.find(t=>t[0]===kind)![1]);
 const add:Act={id:"sadd",label:w("Propose new"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:config")?undefined:w("Your job does not change billing setup."),
  form:proposeForm(kind,lang,w,opt,done,w("Propose:")+" "+label.toLowerCase())};
 const step=async(r:R,op:"approve"|"retire")=>{const x=await call("POST",pathOf(kind)+"/"+encodeURIComponent(keyOf(kind,r))+"/"+op);done(x.ok?w("Saved"):refusal(w,x.code));};
 const cols:Col<R>[]=[{t:w("Code"),f:r=><code>{keyOf(kind,r)}</code>,sort:r=>keyOf(kind,r)},{t:w("Name or value"),f:r=><b>{valueOf(kind,r,opt)}</b>},{t:w("State"),f:r=><Badge s={stateOf(r)}/>}];
 return <Page>
  <Head icon={<Settings aria-hidden="true"/>} title={w("Billing setup")} sub={w("Set once by the hospital. One person proposes, another approves.")}><Actions items={[add]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Tabs label={w("Billing setup")} items={SETUP_TABS.map(([k,l])=>({key:k,label:w(l)}))} value={kind} onChange={k=>{setKind(k);setOpen(null);setSel(null);}}/>
  {list.failure&&<Note tone="urg">{w("The billing service is not answering")}</Note>}
  <List label={label} rows={rows} cols={cols} rowKey={r=>keyOf(kind,r)} search={r=>keyOf(kind,r)+" "+valueOf(kind,r,opt)} chips={["Active","Proposed","Retired"].map(k=>({key:k,label:w(k)}))} chipOf={r=>[stateOf(r)]}
   sel={sel} onSel={setSel} empty={w("Nothing to show.")}
   panel={r=><><h2>{valueOf(kind,r,opt)}</h2><KV rows={[[w("Code"),keyOf(kind,r)],[w("State"),<Badge key="s" s={stateOf(r)}/>]]}/>
    {stateOf(r)==="Proposed"&&<Row><Btn kind="p" label={w("Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} onClick={()=>void step(r,"approve")}
      disabled={r.proposedByMe===true||!flow.can("m19:config_approve")} reason={r.proposedByMe===true?w("You proposed it: another person must approve"):w("Your job does not approve billing setup.")}/>
     <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve billing setup.")} onClick={()=>void step(r,"retire")}/></Row>}
    {stateOf(r)==="Active"&&<Row><Btn label={w("Retire")} icon={<Archive aria-hidden="true"/>} disabled={!flow.can("m19:config")} reason={w("Your job does not change billing setup.")} onClick={()=>void step(r,"retire")}/></Row>}</>}/>
  {toast.node}
 </Page>;
}
