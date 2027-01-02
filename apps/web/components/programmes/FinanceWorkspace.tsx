"use client";
import {ArrowRight,FilePlus2,RefreshCw,Save,Send} from "lucide-react";
import {useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {FIN_PAGES,type FinSlug} from "../../lib/programmes/pages";
import {ageLabels} from "../../lib/billing-and-cashier/hospital-choices";
import {remittanceRows,wholeAmount} from "../../lib/programmes/whole-amount";
import {AmountText,Decide,Loaded,Pick,Table,Text,lines,useCommand,useData,type Ctx,type Paged,type Row} from "./ExchangeWorkspace";
import {CodeLists,OwnerReadings,OwnerScreens,Unavailable} from "./CareWorkspace";
import {ExpenditureFeeds,IndicatorsPanel} from "./IndicatorsPanel";
import {Frame} from "./SurveillanceWorkspace";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {currencyDigits} from "../../lib/currency-words";

/**
 * Hospital finance pages (FIN-F-P01 to P13). Charges, invoices, payments, refunds and cash sessions stay in M19 and claims in M20: those pages open the
 * owner screen. Only remittance matching, cost centres and the health-accounts crosswalk are kept here, each decided by a second person.
 */
const CLAIM_SENT="claims.claim.submitted.v1",CLAIM_DECIDED="claims.claim.adjudicated.v1";
function Exceptions({c}:{c:Ctx}){
 const rem=useData<{differences:number}>("fin/remittances?status=DIFFERENCE");
 return <section className={styles.panel}><Loaded c={c} r={rem.r} reload={rem.reload}>{d=><p>{c.w("differences")}: <strong>{d.differences}</strong> · <a className={styles.link} href="/workforce/programmes/health-financing/remittance"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Rapprochement des règlements":"Remittance reconciliation"}</a></p>}</Loaded>
  <p className={styles.hint}>{c.lang==="fr"?"Les soldes et les recettes se lisent dans la facturation et les analyses ; rien n'est copié ici.":"Balances and revenue are read in billing and analytics; nothing is copied here."}</p></section>;
}
function ClaimMessages({c}:{c:Ctx}){
 const {r,reload}=useData<Paged>("outbox?dataset="+CLAIM_SENT+"&page=0&size=50");
 return <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["createdAt","Created","Créé"],["sourceRecordRef","Claim","Demande"],["aggregateVersion","Revision","Révision"],["operation","Operation","Opération"],["state","State","État"],["lastCode","Last answer","Dernière réponse"]]}/>}</Loaded>
  <p><a className={styles.link} href="/workforce/programmes/exchange/outbox"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Messages sortants":"Outgoing messages"}</a></p></section>;
}
function ClaimDecisions({c}:{c:Ctx}){
 const {r,reload}=useData<Paged>("inbox?page=0&size=100&dataset="+CLAIM_DECIDED);
 return <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["receivedAt","Received","Reçu"],["eventId","Message","Message"],["sourceVersion","Version","Version"],["state","State","État"],["ownerRecordRef","Insurance record","Enregistrement d’assurance"]]}/>}</Loaded>
  <p><a className={styles.link} href="/workforce/programmes/exchange/inbox"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Messages reçus":"Received messages"}</a></p></section>;
}

// ---- FIN-F-P09
function Remittance({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[];differences:number}>("fin/remittances");
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 const parsed=remittanceRows(lines(f.lines??""),c.lang);
 return <>
  <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><><p>{c.w("differences")}: <strong>{d.differences}</strong></p>
   {d.items.map(x=><div key={String(x.id)} className={styles.panel}><h3>{String(x.payerRef)} · {String(x.remittanceRef)} · {String(x.valueDate)} · {String(x.totalMinor)} {String(x.currency)}</h3>
    <Table c={c} rows={(x.lines as Row[])??[]} cols={[["lineNo","Line","Ligne"],["claimRef","Claim","Demande"],["claimedMinor","Claimed","Réclamé"],["paidMinor","Paid","Payé"],["status","Status","Statut"],["resolution","Settlement","Règlement"],["ownerRecordRef","Record","Enregistrement"]]}
     action={l=><LineAction c={c} l={l} after={reload}/>}/></div>)}</>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   <Text id="r-payer" label={c.w("payer")} value={f.payer??""} set={v=>setF({...f,payer:v})}/>
   <Text id="r-ref" label={c.w("remittanceRef")} value={f.ref??""} set={v=>setF({...f,ref:v})}/>
   <Text id="r-date" label={c.w("valueDate")} value={f.date??""} set={v=>setF({...f,date:v})} type="date"/>
   <Text id="r-cur" label={c.w("currency")} value={f.cur??""} set={v=>setF({...f,cur:v})}/>
   <Text id="r-lines" label={c.w("remLines")} value={f.lines??""} set={v=>setF({...f,lines:v})} area hint={parsed.problem??undefined} wrong={!!parsed.problem}/>
   <Text id="r-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!!parsed.problem}
    onClick={()=>void cmd.run("fin/remittances",{payerRef:f.payer,remittanceRef:f.ref,valueDate:f.date,currency:f.cur,lines:parsed.rows,reason:f.reason})}><Save aria-hidden="true"/>{c.w("record")}</button></div>{cmd.view}</section></>;
}
function LineAction({c,l,after}:{c:Ctx;l:Row;after:()=>void}){
 const [res,setRes]=useState("DENIAL_APPEAL"),[ref,setRef]=useState("");const path="fin/remittance-lines/"+String(l.id);
 if(l.status==="DIFFERENCE")return <div><Pick id={"lr-"+String(l.id)} label={c.w("resolutionKind")} value={res} set={setRes} options={["DENIAL_APPEAL","PARTIAL_ACCEPTED","PAYER_ERROR","POSTED"]}/>
  <Text id={"lo-"+String(l.id)} label={c.w("ownerRecord")} value={ref} set={setRef}/>
  <Decide c={c} path={path+"/proposal"} version={l.version} after={after} buttons={[{label:c.w("propose"),body:{resolution:res,ownerRecordRef:ref}}]}/></div>;
 if(l.status==="PROPOSED")return <Decide c={c} path={path+"/decision"} version={l.version} after={after} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("returnIt"),body:{approve:false},danger:true}]}/>;
 return null;
}

// ---- FIN-F-P11
function CostCentres({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[]}>("fin/cost-centres");
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <>
  <div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.lang==="fr"?"Aucune base de répartition n'est livrée. Chaque instantané nomme la sienne et son approbation financière.":"No allocation basis is shipped. Each snapshot names its own and its finance approval."}</div>
  <section className={styles.panel}><h2>{c.w("costCentres")}</h2><Loaded c={c} r={r} reload={reload}>{d=>d.items.length?<>{d.items.map(x=><div key={String(x.id)} className={styles.panel}>
   <h3>{String(x.code)} · {c.lang==="fr"?String(x.labelFr):String(x.labelEn)}</h3>
   <Table c={c} rows={(x.snapshots as Row[])??[]} cols={[["periodStart","From","Du"],["periodEnd","To","Au"],["revision","Revision","Révision"],["directMinor","Direct","Direct"],["allocatedMinor","Allocated","Réparti"],["currency","Currency","Devise"],["allocationBasis","Basis","Base"],["financeApprovalRef","Approval","Approbation"],["status","Status","Statut"]]}
    action={s=>s.status==="DRAFT"?<Decide c={c} path={`fin/cost-snapshots/${s.id}/decision`} version={s.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/>
   <Snapshot c={c} centre={String(x.id)} after={reload}/></div>)}</>:<StateMessage kind="empty" message={c.w("empty")}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   <Text id="cc-code" label={c.w("code")} value={f.code??""} set={v=>setF({...f,code:v})}/>
   <Text id="cc-en" label={c.w("labelEn")} value={f.en??""} set={v=>setF({...f,en:v})}/>
   <Text id="cc-fr" label={c.w("labelFr")} value={f.fr??""} set={v=>setF({...f,fr:v})}/>
   <Text id="cc-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("fin/cost-centres",{code:f.code,labelEn:f.en,labelFr:f.fr,reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</section></>;
}
/** Drafts the costs of a cost centre for a period, with their sources. */
function Snapshot({c,centre,after}:{c:Ctx;centre:string;after:()=>void}){
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,after);
 const field=(k:string,label:string,type="text")=><Text key={k} id={"sn-"+k+centre} label={c.w(label)} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={type} area={k==="sources"||k==="reason"}/>;
 const amount=(k:"direct"|"allocated")=><AmountText key={k} id={"sn-"+k+centre} label={c.w(k)} value={f[k]??""} set={v=>setF({...f,[k]:v})}/>;
 // Both amounts are needed: an empty box used to be sent as 0.
 const direct=wholeAmount(f.direct),allocated=wholeAmount(f.allocated);
 return <InFrontDisclosure label={c.w("newDraft")} icon={FilePlus2} title={c.w("newDraft")} lang={c.lang} busy={cmd.busy} saved={cmd.ok}><div className={styles.formGrid}>
  {field("start","periodStart","date")}{field("end","periodEnd","date")}{field("cur","currency")}{amount("direct")}{amount("allocated")}
  {field("basis","basis")}{field("approval","financeApproval")}{field("sources","sources")}{field("reason","reason")}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!direct.ok||!allocated.ok} onClick={()=>direct.ok&&allocated.ok&&void cmd.run("fin/cost-snapshots",{costCentreId:centre,periodStart:f.start,periodEnd:f.end,currency:f.cur,
   directMinor:direct.minor,allocatedMinor:allocated.minor,allocationBasis:f.basis,financeApprovalRef:f.approval,sourceRefs:lines(f.sources??""),reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</InFrontDisclosure>;
}


// ---- FIN-F-P08: payer ageing read live from M19
function Receivables({c}:{c:Ctx}){
 const {r,reload}=useData<{state:string;bandDays:number;ageLimits?:number[];agesFrom?:string;owners:Row[];payers:Row[]}>("fin/receivables");
 return <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=>{
  const money=(p:Row,v:unknown)=>v===null||v===undefined||v===""?"—":formatMinor(String(v),currencyDigits(String(p.currency??"").trim()),"",c.lang);
  const band=(p:Row,i:number)=>money(p,((p.bands as Row[])??[])[i]?.amountMinor);const n=d.bandDays;
  // The ages of debts set in billing, shared by every page; an earlier service answers three bands of the same length.
  const limits=d.ageLimits?.length?d.ageLimits:[n,2*n,3*n];const en=ageLabels(limits,false),fr=ageLabels(limits,true);
  return <><OwnerReadings c={c} owners={d.owners}/><p>{d.agesFrom==="PROGRAMMES"?(c.lang==="fr"?"Tranches d’ancienneté, réglées dans les programmes de santé":"Ages of debts, set in health programmes"):(c.lang==="fr"?"Tranches d’ancienneté, réglées dans la facturation":"Ages of debts, set in billing")}: <strong>{(c.lang==="fr"?fr:en).join(" · ")}</strong></p>
   {d.state!=="READ"?<div className={`${styles.banner} ${styles.bannerDanger}`} role="alert" data-fail-closed="true">{c.w("ageingDown")}</div>
   :<Table c={c} rows={d.payers.map(p=>({...p,openMinor:money(p,p.openMinor),overdueMinor:money(p,p.overdueMinor),...Object.fromEntries(en.map((_,i)=>["b"+i,band(p,i)]))}))} cols={[["payerRef","Payer","Payeur"],["currency","Currency","Devise"],
     ...en.map((l,i):[string,string,string]=>["b"+i,l,fr[i]]),
     ["openMinor","Open","Ouvert"],["overdueMinor",`Over ${n} days`,`Plus de ${n} jours`],["oldestIssued","Oldest issue date","Plus ancienne émission"],["claimRefsMissing","Shares without claim","Parts sans demande"]]}/>}
   <p className={styles.hint}>{c.lang==="fr"?"Les soldes se corrigent uniquement dans la facturation et l’assurance.":"Balances are corrected only in billing and insurance."}</p>
   <p><button type="button" className="button-primary" onClick={reload}><RefreshCw aria-hidden="true"/>{c.lang==="fr"?"Relire":"Read again"}</button></p></>;}}</Loaded></section>;
}

/** The kinds of report a month is closed with: the code the service keeps, and the word a person writes, in English and French. */
const REPORT_KINDS:readonly (readonly [string,string,string])[]=[["COST_SNAPSHOT","costs","coûts"],["REMITTANCE","payment","versement"],["DOCUMENT","document","document"]];

// ---- FIN-F-P12: monthly close, two people, locked once closed
function Closes({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[]}>("fin/closes");
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 const reports=lines(f.reports??"").map(l=>{const [kind,...rest]=l.split("|").map(x=>x.trim());return [REPORT_KINDS.find(k=>k.slice(1).includes(kind.toLowerCase()))?.[0]??kind,...rest].join("|");});
 const shownRefs=(v:unknown)=>(Array.isArray(v)?v:[v]).map(x=>{const [kind,...rest]=String(x??"").split("|"),k=REPORT_KINDS.find(y=>y[0]===kind);return [k?k[c.lang==="fr"?2:1]:kind,...rest].join(" · ");});
 return <>
  <section className={styles.panel}><h2>{c.w("closes")}</h2><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items.map(x=>x.reportRefs?{...x,reportRefs:shownRefs(x.reportRefs)}:x)} cols={[["periodMonth","Month","Mois"],["status","Status","Statut"],["reportRefs","Included reports","Rapports inclus"],
   ["proposedBy","Proposed by","Proposé par"],["closedBy","Decided by","Décidé par"],["decidedAt","Decided","Décidé"]]}
   action={x=>x.status==="PROPOSED"?<Decide c={c} path={`fin/closes/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("closeIt"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("propose2")}</h2><div className={styles.formGrid}>
   <Text id="fc-month" label={c.w("periodMonth")} value={f.month??""} set={v=>setF({...f,month:v})} type="date"/>
   <Text id="fc-reports" label={c.w("reports")} value={f.reports??""} set={v=>setF({...f,reports:v})} area/>
   <Text id="fc-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!f.month||!reports.length}
    onClick={()=>void cmd.run("fin/closes",{periodMonth:f.month,reports,reason:f.reason})}><Send aria-hidden="true"/>{c.w("propose2")}</button></div>{cmd.view}</section></>;
}

/** The health financing pages. Billing and insurance keep their own screens; these pages link to them. */
const BODY:Record<FinSlug,(p:{c:Ctx})=>ReactNode>={
 dashboard:({c})=><><OwnerScreens c={c} ids={["M28-S03","M19-S01","M20-S05"]}/><Exceptions c={c}/></>,
 "charge-capture":({c})=><OwnerScreens c={c} ids={["M19-S02"]}/>,
 "cost-estimate":({c})=><><OwnerScreens c={c} ids={["M19-S03","M20-S01"]}/><p className={styles.hint}><a className={styles.link} href="/workforce/programmes/universal-health-coverage/subsidy"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Demandes de subvention":"Subsidy requests"}</a></p></>,
 invoice:({c})=><OwnerScreens c={c} ids={["M19-S03"]}/>,
 cashier:({c})=><><OwnerScreens c={c} ids={["M19-S04","M19-S05"]}/><Unavailable c={c} en="Live mobile money and real payment exchange stay off until their owner authorises them." fr="L'argent mobile réel et l'échange de paiements réels restent désactivés jusqu'à l'autorisation de leur responsable."/></>,
 claims:({c})=><><OwnerScreens c={c} ids={["M20-S04"]}/><ClaimMessages c={c}/></>,
 "claim-detail":({c})=><><OwnerScreens c={c} ids={["M20-S05","M20-S06"]}/><ClaimDecisions c={c}/></>,
 receivables:({c})=><><OwnerScreens c={c} ids={["M19-S01"]}/><Receivables c={c}/></>,
 remittance:({c})=><><OwnerScreens c={c} ids={["M20-S06","M19-S04"]}/><Remittance c={c}/></>,
 refunds:({c})=><><OwnerScreens c={c} ids={["M19-S06"]}/><p className={styles.hint}><a className={styles.link} href="/workforce/programmes/universal-health-coverage/consumption"><ArrowRight size={20} aria-hidden="true"/>{c.lang==="fr"?"Consommation de la couverture":"Coverage consumption"}</a></p></>,
 "cost-centres":CostCentres,
 "cash-close":({c})=><><OwnerScreens c={c} ids={["M19-S07"]}/><Closes c={c}/></>,
 report:({c})=><><CodeLists c={c} programme="FIN" purpose="SHA_CROSSWALK" pairs/><ExpenditureFeeds c={c}/><IndicatorsPanel c={c} page="FIN-F-P13"/></>
};
export function FinanceWorkspace({slug}:{slug:FinSlug}){
 return <Frame pages={FIN_PAGES} base="/workforce/programmes/health-financing/" slug={slug} nav="finNav" Body={BODY[slug]}/>;
}
