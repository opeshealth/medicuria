"use client";
/**
 * Billing setup, as drawn (PAGES["Billing setup"] of 1-cashier-billing-finance.html): the drawn tabs, "Propose new" (one person proposes),
 * the list (Code, Name or value, State; chips Active, Proposed, Retired) and the row panel (a second person approves or refuses; an active
 * entry is retired, never deleted). The fields of each proposal are the service's own (CONFIG_FIELDS); only a payment rule opens with the values in force.
 */
import {useEffect,useState} from "react";
import {Checks as CheckCheck,Plus,Send,Settings,X} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {CONFIG_FIELDS,buildConfigBody} from "../../../lib/billing-and-cashier/i18n";
import {useBilling,useBillingFlow,useOptionLabel} from "../ui";
import {ModuleSettingsPanel} from "../../settings/ModuleSettingsPanel";
import {Actions,Badge,Btn,Card,Head,KV,List,Note,Page,Pager,Row,Tabs,useToast} from "./Kit";
import type {Act,Col,Field,FormDef} from "./Kit";
import {RetireAsk} from "./RetireAsk";
import {isClosed,listOf,str,useCursorList,useGet,useStartView} from "./data";
import {WithoutPrice} from "./BillingGaps";
import {facilityCurrencyCode} from "../../../lib/facility-profile";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {papersToApprove,papersWithoutTemplate} from "../../../lib/billing-and-cashier/print-papers";
import {clearanceStart} from "../../../lib/billing-and-cashier/clearance-now";
import {overlappingServices} from "../../../lib/billing-and-cashier/overlapping-services";
import {ConsultationFeeCard} from "./ConsultationFee";
import {useW} from "./words";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

export const SETUP_TABS=[["currencies","Currencies"],["ledger-accounts","Ledger accounts"],["system-accounts","System accounts"],["tax-rates","Tax rates"],
 ["charge-codes","Charge codes"],["tender-types","Ways to pay"],["clearance-policies","Clearance rules"],["print-templates","Print templates"]] as const;
type Kind=typeof SETUP_TABS[number][0];
const pathOf=(k:string)=>k==="print-templates"?"print/templates":"config/"+k;
const keyOf=(k:string,r:R)=>str(k==="system-accounts"?r.role:k==="clearance-policies"?r.policy_id:k==="print-templates"?r.templateId:k==="service-tariffs"?r.mapping_id:r.code);
const valueOf=(k:string,r:R,opt:(s:string)=>string)=>k==="system-accounts"?opt(str(r.role))+" · "+str(r.account_code??r.accountCode):
 k==="print-templates"?opt(str(r.docCode))+" · "+opt(str(r.locale))+" · "+str(r.issuerName):str(r.description??r.name??r.label??r.rate_basis_points??r.basis_ref)||"—";
const stateOf=(r:R)=>str(r.status)==="ACTIVE"?"Active":str(r.status)==="DRAFT"?"Proposed":"Retired";

/** The propose form of one setup kind, from the service's own field list; the body is built by buildConfigBody (shared with the old screen). */
export function proposeForm(kind:string,lang:"en"|"fr",w:(s:string)=>string,opt:(s:string)=>string,done:(m:string)=>void,title:string,/** The ledger accounts in use: an account is chosen, not typed from memory. */accounts:{v:string;l:string}[]=[],/** The values the form opens with. */start:Record<string,string>={}):FormDef{
 const isAccount=(n:string)=>accounts.length>0&&/^(ledger|revenue)?accountCode$/i.test(n);
 const fields:Field[]=(CONFIG_FIELDS[kind]??[]).map(f=>({k:f.name,label:f.label[lang],optional:f.optional,def:start[f.name],
  type:f.type==="select"||f.type==="bool"||isAccount(f.name)?"select":"text",options:isAccount(f.name)?accounts:f.type==="select"?(f.options??[]).map(o=>({v:o,l:opt(o)})):f.type==="bool"?[{v:"true",l:w("Yes")},{v:"false",l:w("No")}]:undefined}));
 return {title,ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,fields,
  run:async v=>{const b=buildConfigBody(kind,Object.fromEntries(Object.entries(v).map(([k,x])=>[k,x.trim()])));if(!b.ok)return w("Fill in:")+" "+(CONFIG_FIELDS[kind]?.find(f=>f.name===b.field)?.label[lang]??b.field);
   const r=await call("POST",pathOf(kind),{body:b.body});if(!r.ok)return refusal(w,r.code);done(w("Saved"));return "";}};
}

export function BillingSetup(){
 const w=useW();const {lang,reloadDigits}=useBilling();const flow=useBillingFlow();const opt=useOptionLabel();const toast=useToast();
 const [kind,setKind]=useState<Kind>("currencies");const view=useStartView();
 // "Setup proposals" on Approvals opens the list that has the proposal, with the proposals only.
 const asked=SETUP_TABS.find(t=>t[0]===view)?.[0];
 useEffect(()=>{if(asked){setKind(asked);setChip("Proposed");}},[asked]);
const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 // Charge codes are as many as the price list has lines (about 1,800): the service searches and pages them. The other lists are short and are read whole.
 const long=kind==="charge-codes";const [chip,setChip]=useState("All");
 const paged=useCursorList(long?pathOf(kind)+"/page":null,{status:({Active:"ACTIVE",Proposed:"DRAFT",Retired:"RETIRED"} as Record<string,string>)[chip]},[tick]);
 const short=useGet<R[]>(long?null:pathOf(kind),undefined,[kind,tick]);// The answer of the tab before is not drawn under this one: its rows had no code and no value here, and stayed as two empty "Active" lines.
 const own=short.of===pathOf(kind);const rows=long?paged.rows:own?listOf(short.data):[];const failure=long?paged.failure:own?short.failure:undefined;
 const states=paged.counts?.byState??{};const inAll=Object.values(states).reduce((n,x)=>n+x,0);
  // The drawn extra cards (EXTRA["Billing setup"]): services charged automatically and the receipt/invoice templates, read the same way as the older setup screen; module settings open the shared settings panel.
  const auto=useCursorList("config/service-tariffs/page",{},[tick]);const autoWaiting=useCursorList("config/service-tariffs/page",{status:"DRAFT"},[tick]);
  // The list has a line for every medicine: what waits for a second person stands first, not on the fortieth page.
  const autoRows=[...autoWaiting.rows,...auto.rows.filter(r=>str(r.status)!=="DRAFT")];const tpl=useGet<R[]>("print/templates",undefined,[tick]);
 const done=(m:string)=>{setTick(x=>x+1);if(kind==="currencies")reloadDigits();toast.show(m);};
 // The current cashier settings, read on load so "Change settings" opens with today's values filled in (the drawn form shows them).
 const cfgNow=useGet<{settings?:{key?:string;value?:unknown}[];closedToYou?:string[]}>("settings",undefined,[tick]);const closed=(key:string)=>isClosed(cfgNow.data,key);
 const nowOf=(k:string)=>cfgNow.data?.settings?.find(x=>x?.key===k)?.value;
 const denNow=Array.isArray(nowOf("cash_denominations"))?(nowOf("cash_denominations") as unknown[]).map(x=>String(x)).join(", "):"";
 const curCode=facilityCurrencyCode();
 const curNow=curCode&&Array.isArray(nowOf("currency_display_names"))?str((nowOf("currency_display_names") as {code?:string;en?:string;fr?:string}[]).find(e=>e?.code===curCode)?.[lang==="fr"?"fr":"en"]):"";
 const chart=useGet<R[]>("config/ledger-accounts",undefined,[tick]);
 const accounts=listOf(chart.data).filter(r=>str(r.status)==="ACTIVE").map(r=>({v:str(r.code),l:str(r.code)+" "+str(r.name)}));
 const rolesLeft=kind==="system-accounts"?(CONFIG_FIELDS["system-accounts"]?.find(x=>x.name==="role")?.options??[]).filter(o=>!rows.some(r=>str(r.role)===o&&str(r.status)==="ACTIVE")):[];
 const label=w(SETUP_TABS.find(t=>t[0]===kind)![1]);
 const add:Act={id:"sadd",label:w("Propose new"),icon:<Plus aria-hidden="true"/>,kind:"p",disabled:!flow.can("m19:config")?w("Your job does not change billing setup."):closed("finance_manager_may_propose_price")?w("The hospital has switched off Propose new for the finance manager"):kind==="clearance-policies"&&(!own||failure)?w(failure?readFailed(failure):"Working…"):undefined,// A payment rule is not proposed without the one in force: its other choices would be lost.
  form:proposeForm(kind,lang,w,opt,done,w("Propose:")+" "+label.toLowerCase(),accounts,kind==="clearance-policies"?clearanceStart(rows):{})};
 // The drawn "Change settings" (EXTRA["Billing setup"]): the "Cashier settings" form, saved to the M19 facility settings; the other settings stay in the panel below.
 const mod:Act={id:"mod",label:w("Change settings"),icon:<Settings aria-hidden="true"/>,disabled:!flow.can("m19:config")?w("Your job does not change billing setup."):closed("finance_manager_may_change_settings")?w("The hospital has switched off Change settings for the finance manager"):closed("cashier_may_change_settings")?w("A cashier does not change the billing settings here. Ask the billing officer."):undefined,
  form:{title:w("Cashier settings"),ok:w("Save settings"),fields:[{k:"den",label:w("Cash notes and coins counted"),type:"text",def:denNow},{k:"cur",label:w("Currency shown as"),type:"text",def:curNow},{k:"why",label:w("Reason for the change"),type:"text"}],
   // M19 settings "cash_denominations" and "currency_display_names" (operations-core FacilitySettings), each saved with its version and the reason.
   run:async v=>{
    const reason=(v.why??"").trim();if(reason.length<5)return w("Fill in:")+" "+w("Reason for the change");
    const cfg=await call<{settings?:{key?:string;value?:unknown;version?:number}[]}>("GET","settings");if(!cfg.ok)return refusal(w,cfg.code);
    const row=(k:string)=>cfg.data?.settings?.find(x=>x?.key===k);
    const den=(v.den??"").split(/[,;]/).map(x=>x.replace(/\s+/g,"")).filter(Boolean);
    if(den.length&&den.join(",")!==denNow.replace(/\s+/g,"")){ // unchanged values are not saved again
     if(den.some(x=>!/^\d{1,13}$/.test(x)))return w("Fill in:")+" "+w("Cash notes and coins counted");
     const r=await call("POST","settings/cash_denominations",{body:{value:den.map(Number),expectedVersion:row("cash_denominations")?.version??0,reason,commandId:crypto.randomUUID()}});
     if(!r.ok)return refusal(w,r.code);
    }
    const name=(v.cur??"").trim();const code=facilityCurrencyCode();
    if(name&&name!==curNow){
     if(!code)return w("The hospital profile has no currency yet.");
     const kept=(Array.isArray(row("currency_display_names")?.value)?row("currency_display_names")!.value as {code?:string}[]:[]).filter(e=>e?.code!==code);
     const r=await call("POST","settings/currency_display_names",{body:{value:[...kept,{code,en:name,fr:name}],expectedVersion:row("currency_display_names")?.version??0,reason,commandId:crypto.randomUUID()}});
     if(!r.ok)return refusal(w,r.code);
    }
    done(w("Saved"));return "";}}};
 // Services charged automatically have the same steps as the lists above: one person proposes, another approves, and an active one is retired.
 const addAuto:Act={id:"aadd",label:w("Propose new"),icon:<Plus aria-hidden="true"/>,disabled:!flow.can("m19:config")?w("Your job does not change billing setup."):closed("finance_manager_may_propose_price")?w("The hospital has switched off Propose new for the finance manager"):undefined,
  form:proposeForm("service-tariffs",lang,w,opt,done,w("Propose:")+" "+w("Services charged automatically").toLowerCase())};
 /** The own proposal: whether this hospital lets the same person approve it (the service says so per list), or another person must. */
 const alone=(r:R)=>r.proposedByMe===true&&r.ownDecisionAllowed===true,barred=(r:R)=>r.proposedByMe===true&&!alone(r);
 const step=async(r:R,op:"approve"|"retire",of:string=kind)=>{const x=await call("POST",pathOf(of)+"/"+encodeURIComponent(keyOf(of,r))+"/"+op);if(!x.ok){toast.fail(refusal(w,x.code));return;}done(w("Saved"));};
 // The papers of a new hospital: one press proposes the standard wording of every paper that has none, one press of a second person puts them in use.
 const templates=listOf(tpl.data);const waiting=papersToApprove(templates);const missing=papersWithoutTemplate(templates);
 const [papers,setPapers]=useState(false);
 const allPapers=async(op:"prepare"|"approve")=>{setPapers(true);const x=await call("POST","print/templates/"+op,{body:op==="approve"?{templateIds:waiting}:{}});setPapers(false);if(!x.ok){toast.fail(refusal(w,x.code));return;}done(w("Saved"));};
 const cols:Col<R>[]=[{t:w("Code"),f:r=><code>{keyOf(kind,r)}</code>,sort:long?undefined:r=>keyOf(kind,r)},{t:w("Name or value"),f:r=><b>{valueOf(kind,r,opt)}</b>},{t:w("State"),f:r=><Badge s={stateOf(r)}/>}];
 return <Page>
  <Head icon={<Settings aria-hidden="true"/>} title={w("Billing setup")} sub={w("Set once by the hospital. One person proposes, another approves.")}><Actions items={[add]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Tabs label={w("Billing setup")} items={SETUP_TABS.map(([k,l])=>({key:k,label:w(l)}))} value={kind} onChange={k=>{setKind(k);setOpen(null);setSel(null);}}/>
  {failure&&<Note tone="urg">{w(readFailed(failure))}</Note>}
  {/* A role without an account stops a step elsewhere (a supplier bill could not be approved): say it here, before it does. */}
  {kind==="system-accounts"&&own&&short.data!==undefined&&rolesLeft.length>0&&<Note tone="warn">{w("No account chosen yet, so the steps that need it are refused:")} {rolesLeft.map(opt).join(", ")}</Note>}
  <List key={kind} printId={kind==="charge-codes"?"billing-charge-codes":kind==="tender-types"?"billing-ways-to-pay":undefined} loading={!long&&!own} startChip={kind===asked?"Proposed":undefined} label={label} rows={rows} server={long?{q:paged.typed,onQ:paged.setTyped,chip,onChip:setChip,counts:{All:inAll,Active:states.ACTIVE??0,Proposed:states.DRAFT??0,Retired:states.RETIRED??0},sort:0,onSort:()=>undefined,page:paged.page,onPage:paged.onPage,total:paged.total,all:inAll,hasNext:paged.hasNext,busy:paged.busy}:undefined} cols={cols} rowKey={r=>keyOf(kind,r)} search={r=>keyOf(kind,r)+" "+valueOf(kind,r,opt)} chips={["Active","Proposed","Retired"].map(k=>({key:k,label:w(k)}))} chipOf={r=>[stateOf(r)]}
   sel={sel} onSel={setSel} empty={w("Nothing to show.")}
   panel={r=><><h2>{valueOf(kind,r,opt)}</h2><KV rows={[[w("Code"),keyOf(kind,r)],[w("State"),<Badge key="s" s={stateOf(r)}/>]]}/>
    {stateOf(r)==="Proposed"&&alone(r)&&flow.can("m19:config_approve")&&<Note>{w("You decide your own request: this hospital allows one person")}</Note>}
    {stateOf(r)==="Proposed"&&<Row><Btn kind="p" label={w(alone(r)?"Approve":"Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} onClick={()=>void step(r,"approve")}
      disabled={barred(r)||!flow.can("m19:config_approve")} reason={barred(r)?w("You proposed it: another person must approve"):w("Your job does not approve billing setup.")}/>
     {/* A proposed paper wording cannot be taken back: the service keeps it, and another proposal replaces it. */}
     {kind!=="print-templates"&&<Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve billing setup.")} onClick={()=>void step(r,"retire")}/>}</Row>}
    {stateOf(r)==="Active"&&<RetireAsk closed={flow.can("m19:config_approve")?undefined:w("Your job does not approve billing setup.")} run={()=>step(r,"retire")}/>}</>}/>
  <ConsultationFeeCard tick={tick} changed={done} fail={toast.fail}/>
  <Card title={w("Services charged automatically")}>
   <Actions items={[addAuto]} open={open} setOpen={setOpen} onDone={done}/>
   {overlappingServices(auto.rows).map(([a,b])=><Note key={a} tone="warn">{w("Both of these are priced, so a patient may pay twice for the same thing:")} {opt(a)} · {opt(b)}</Note>)}
   {auto.failure?<Note tone="urg">{w(readFailed(auto.failure))}</Note>
   :autoRows.length?<table className="list-rows cx-tb"><caption className="sr">{w("Services charged automatically")}</caption><thead><tr><th scope="col">{w("When")}</th><th scope="col">{w("Tariff item")}</th><th scope="col">{w("State")}</th><th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
    <tbody>{autoRows.map(r=><tr key={str(r.mapping_id)}><td data-l={w("When")}>{opt(str(r.source_kind))}{/* A medicine is linked by a long reference: the price item beside it names it. */ str(r.source_code)&&!/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(str(r.source_code))?" · "+str(r.source_code):""}</td><td data-l={w("Tariff item")}><code>{str(r.charge_code??"—")}</code> {str(r.charge_description)}</td><td data-l={w("State")}><Badge s={stateOf(r)}/></td>
     <td>{stateOf(r)==="Proposed"&&<Row><Btn label={w(alone(r)?"Approve":"Second person: approve")} icon={<CheckCheck aria-hidden="true"/>} onClick={()=>void step(r,"approve","service-tariffs")}
       disabled={barred(r)||!flow.can("m19:config_approve")} reason={barred(r)?w("You proposed it: another person must approve"):w("Your job does not approve billing setup.")}/>
      <Btn label={w("Refuse")} icon={<X aria-hidden="true"/>} disabled={!flow.can("m19:config_approve")} reason={w("Your job does not approve billing setup.")} onClick={()=>void step(r,"retire","service-tariffs")}/></Row>}
      {stateOf(r)==="Active"&&<RetireAsk closed={flow.can("m19:config_approve")?undefined:w("Your job does not approve billing setup.")} run={()=>step(r,"retire","service-tariffs")}/>}</td></tr>)}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{auto.busy?w("Searching…"):w("Nothing to show.")}</p>}
   {(auto.hasNext||auto.page>0)&&<Pager page={auto.page} pages={Math.ceil(auto.total/12)} hasNext={auto.hasNext} busy={auto.busy} onPage={auto.onPage}/>}
  </Card>
  <WithoutPrice tick={tick}/>
  <Card title={w("Receipt and invoice templates")}>
   {!tpl.failure&&tpl.data!=null&&(missing>0||waiting.length>0)&&<Row>
    {missing>0&&<Btn label={w("Prepare the missing papers")+" ("+missing+")"} icon={<Plus aria-hidden="true"/>} disabled={papers||!flow.can("m19:config")} reason={papers?undefined:w("Your job does not change billing setup.")} onClick={()=>void allPapers("prepare")}/>}
    {waiting.length>0&&<Btn kind="p" label={w("Second person: approve all")+" ("+waiting.length+")"} icon={<CheckCheck aria-hidden="true"/>} disabled={papers||!flow.can("m19:config_approve")} reason={papers?undefined:w("Your job does not approve billing setup.")} onClick={()=>void allPapers("approve")}/>}
   </Row>}
   {tpl.failure?<Note tone="urg">{w(readFailed(tpl.failure))}</Note>
   :listOf(tpl.data).length?<table className="list-rows cx-tb"><caption className="sr">{w("Receipt and invoice templates")}</caption><thead><tr><th scope="col">{w("Document")}</th><th scope="col">{w("Language")}</th><th scope="col">{w("Issuer")}</th><th scope="col">{w("Tax ID, address, legal notice")}</th><th scope="col">{w("State")}</th></tr></thead>
    <tbody>{listOf(tpl.data).map(r=><tr key={str(r.templateId)}><td data-l={w("Document")}>{opt(str(r.docCode))}</td><td data-l={w("Language")}>{opt(str(r.locale))}</td><td data-l={w("Issuer")}>{str(r.issuerName??"—")}</td>
     <td data-l={w("Tax ID, address, legal notice")}>{r.issuerTaxId||r.issuerAddress||r.legalNoticeText?w("Set by hospital"):"—"}</td><td data-l={w("State")}><Badge s={stateOf(r)}/></td></tr>)}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}
  </Card>
  <Card title={w("Module settings")}><Actions items={[mod]} open={open} setOpen={setOpen} onDone={done}/><ModuleSettingsPanel base="/api/billing-and-cashier/proxy/settings" lang={lang}/></Card>
  {toast.node}
 </Page>;
}
