"use client";
import {BookOpen,FileSpreadsheet,ListTree} from "lucide-react";
import {useMemo,useState} from "react";
import {call} from "../../lib/m19/client";
import {formatMinor} from "../../lib/m19/format";
import {decimalsFor} from "../../lib/m19/amount";
import {Badge,Empty,FailureView,Field,Loading,Money,styles,useBilling,useLoad,useOptionLabel,When} from "./ui";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type View = "trial" | "journals" | "chart";
const KINDS = ["CHARGE_POST","CHARGE_REVERSAL","PAYMENT","REFUND","PAYER_ALLOCATION","PAYER_SETTLEMENT","PAYER_ALLOCATION_RELEASE"] as const;

/**
 * Read-only view of the billing ledger as the service keeps it: the trial balance per ledger account, the balanced journals written by charges,
 * payments, refunds and payer allocations, and the hospital's approved chart of accounts (Setup). No account number, bank or statement layout is
 * assumed here, and no journal is typed by hand: every entry comes from a recorded billing step.
 */
export function LedgerScreen(){
 const {t,lang,digits,currencyName}=useBilling();const opt=useOptionLabel();
 const [view,setView]=useState<View>("trial");
 const [kind,setKind]=useState("");const [account,setAccount]=useState("");
 const trial=useLoad<Row[]>(s=>call("GET","ledger/trial-balance",{signal:s}),[]);
 const chart=useLoad<Row[]>(s=>call("GET","config/ledger-accounts",{signal:s}),[]);
 const currencies=useLoad<Row[]>(s=>call("GET","config/currencies",{signal:s}),[]);
 const journals=useLoad<Row[]>(s=>view==="journals"?call("GET","ledger/journals",{signal:s,query:{kind:kind||undefined,accountCode:account||undefined}}):Promise.resolve({ok:true as const,status:200,data:[]}),[view,kind,account]);
 // The trial balance adds every journal line of an account. With one approved currency that is its currency; with several the figures
 // are shown as plain numbers and the journals give each entry's own currency.
 const active=(currencies.data??[]).filter(c=>c.status==="ACTIVE");
 const single=active.length===1?String(active[0].code):"";
 const plain=(minor:unknown)=>single?<Money minor={Number(minor??0)} currency={single}/>:<>{formatMinor(Number(minor??0),0,"",lang)}</>;
 const totals=useMemo(()=>(trial.data??[]).reduce((a,r)=>({d:a.d+Number(r.debitMinor??0),c:a.c+Number(r.creditMinor??0)}),{d:0,c:0}),[trial.data]);
 const parseLines=(raw:unknown):Row[]=>{if(Array.isArray(raw))return raw as Row[];if(typeof raw==="string"){try{const v=JSON.parse(raw);return Array.isArray(v)?v:[];}catch{return [];}}return [];};
 const kindLabel=(k:string)=>(KINDS as readonly string[]).includes(k)?t("ledger.kind."+k):k;
 const tabs:[View,string,typeof BookOpen][]=[["trial",t("ledger.trial"),FileSpreadsheet],["journals",t("ledger.journals"),BookOpen],["chart",t("ledger.chart"),ListTree]];
 return <div className={styles.stack}>
  <div className={styles.queueTabs} role="group" aria-label={t("tab.ledger")}>
   {tabs.map(([v,label,Icon])=><button key={v} type="button" className={styles.queueTab} aria-pressed={view===v} onClick={()=>setView(v)}><Icon aria-hidden="true"/>{label}</button>)}
  </div>
  {view==="trial"&&<section className={styles.panel} aria-labelledby="led-tb"><h2 id="led-tb">{t("ledger.trial")}</h2>
   {!single&&active.length>1&&<p className={styles.hint}>{t("ledger.mixedCurrency")}</p>}
   {trial.loading&&!trial.data?<Loading/>:trial.failure?<FailureView failure={trial.failure} onRetry={trial.reload}/>:(trial.data??[]).length===0?<Empty/>:
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("ledger.trial")}</caption>
     <thead><tr><th scope="col">{t("ledger.code")}</th><th scope="col">{t("ledger.name")}</th><th scope="col">{t("ledger.type")}</th><th scope="col" className={styles.num}>{t("ledger.debit")}</th><th scope="col" className={styles.num}>{t("ledger.credit")}</th></tr></thead>
     <tbody>{(trial.data??[]).map(r=><tr key={r.accountCode}><td>{r.accountCode}</td><td>{r.name}</td><td>{opt(String(r.accountType??""))}</td><td className={styles.num}>{plain(r.debitMinor)}</td><td className={styles.num}>{plain(r.creditMinor)}</td></tr>)}
      <tr><th scope="row" colSpan={3}>{t("ledger.totals")} · <Badge status={totals.d===totals.c?"SETTLED":"FAILED"}/> {totals.d===totals.c?t("ledger.balanced"):t("ledger.unbalanced")}</th><th className={styles.num}>{plain(totals.d)}</th><th className={styles.num}>{plain(totals.c)}</th></tr>
     </tbody></table></div>}
  </section>}
  {view==="journals"&&<section className={styles.panel} aria-labelledby="led-j"><h2 id="led-j">{t("ledger.journals")}</h2>
   <div className={styles.toolbar}>
    <Field id="led-k" label={t("ledger.kind")}><select id="led-k" className={styles.input} value={kind} onChange={e=>setKind(e.target.value)}><option value="">{t("ledger.allKinds")}</option>{KINDS.map(k=><option key={k} value={k}>{kindLabel(k)}</option>)}</select></Field>
    <Field id="led-a" label={t("ledger.accountFilter")}><select id="led-a" className={styles.input} value={account} onChange={e=>setAccount(e.target.value)}><option value="">{t("ledger.anyAccount")}</option>{(chart.data??[]).map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></Field>
   </div>
   {journals.loading&&!journals.data?<Loading/>:journals.failure?<FailureView failure={journals.failure} onRetry={journals.reload}/>:(journals.data??[]).length===0?<Empty/>:
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("ledger.journals")}</caption>
     <thead><tr><th scope="col">{t("ledger.posted")}</th><th scope="col">{t("ledger.kind")}</th><th scope="col">{t("ledger.lines")}</th></tr></thead>
     <tbody>{(journals.data??[]).map(j=>{const dec=decimalsFor(digits,j.currency);return <tr key={j.journalId}><td><When value={j.postedAt}/></td><td>{kindLabel(String(j.kind))}{j.reversesJournalId?<span className={styles.refSub}>{t("ledger.reversal")}</span>:null}</td>
      <td><ul>{parseLines(j.lines).map((l,i)=><li key={i}>{l.account}: {Number(l.debitMinor)>0?`${t("ledger.debit")} ${dec===null?"—":formatMinor(Number(l.debitMinor),dec,currencyName(j.currency),lang)}`:`${t("ledger.credit")} ${dec===null?"—":formatMinor(Number(l.creditMinor),dec,currencyName(j.currency),lang)}`}</li>)}</ul></td></tr>;})}</tbody></table></div>}
  </section>}
  {view==="chart"&&<section className={styles.panel} aria-labelledby="led-c"><h2 id="led-c">{t("ledger.chart")}</h2><p className={styles.hint}>{t("ledger.chartNote")}</p>
   {chart.loading&&!chart.data?<Loading/>:chart.failure?<FailureView failure={chart.failure} onRetry={chart.reload}/>:(chart.data??[]).length===0?<Empty/>:
    <div className={styles.tableWrap}><table className={styles.table}><caption className={styles.hint}>{t("ledger.chart")}</caption>
     <thead><tr><th scope="col">{t("ledger.code")}</th><th scope="col">{t("ledger.name")}</th><th scope="col">{t("ledger.type")}</th><th scope="col">{t("common.status")}</th></tr></thead>
     <tbody>{(chart.data??[]).map(a=><tr key={a.code}><td>{a.code}</td><td>{a.name}</td><td>{opt(String(a.account_type??a.accountType??""))}</td><td><Badge status={a.status}/></td></tr>)}</tbody></table></div>}
  </section>}
 </div>;
}
