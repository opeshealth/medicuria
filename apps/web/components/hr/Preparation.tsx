"use client";
import {FormSection,RequiredNote} from "../dashboards/kit/Form";
import {Calculator,CalendarPlus,Check,FileText,Save,Send,SlidersHorizontal,X} from "lucide-react";
import {useRef,useState} from "react";
import {StaffPicker} from "./StaffPicker";
import {TabList,TabPanel} from "../dashboards/kit";
import {call,newKey,parseJsonObject,showMoney,UUID_RE,validMoney} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel,safetyLabel} from "../../lib/hr/i18n";
import {DetailPanel} from "../ui/DetailPanel";
import {ActionButton,M24,ActionError,Badge,Empty,FailureView,Field,fmtDay,HrFrame,Loading,Notice,Pager,styles,toneFor,useHr,useLoad} from "./ui";

/** A starting point for a new rule set, in the currency entered on the form (no currency is assumed). */
export const exampleRules=(currency:string)=>JSON.stringify({schemaVersion:1,currency,rounding:{mode:"HALF_UP",scale:0},monthlyHours:"173.33",components:[
 {code:"HOUSING",kind:"EARNING",type:"FIXED",amount:"0"},{code:"OT",kind:"EARNING",type:"OVERTIME",multiplier:"1.5"}]},null,1);

function Inner(){
 const {t,lang}=useHr();
 const [rf,setRf]=useState({country:"",employer:"",currency:"",from:new Date().toISOString().slice(0,10),source:"",json:""});
 const [pf,setPf]=useState({employer:"",country:"",currency:"",start:"",end:""});
 const [af,setAf]=useState({corrects:"",period:"",staff:"",kind:"ARREARS",amount:"",reason:""});
 const [sel,setSel]=useState<string|null>(null);const [page,setPage]=useState(0);
 const [rej,setRej]=useState<{kind:"rules"|"adj";id:string;version:number}|null>(null);const [rejNote,setRejNote]=useState("");
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const [view,setView]=useState<"prep"|"rules">("prep");
 const k1=useRef(newKey());const k2=useRef(newKey());const k3=useRef(newKey());
 const rules=useLoad<any[]>(s=>call("GET","rule-sets",{signal:s}),[done]);
 const periods=useLoad<{items:any[]}>(s=>call("GET","periods",{signal:s}),[done]);
 const finals=useLoad<Page<any>>(s=>call("GET","runs",{signal:s,query:{page:0,size:100}}),[done]);
 const posted=useLoad<{items:any[]}>(s=>UUID_RE.test(af.period)?call("GET",`periods/${af.period}/adjustments`,{signal:s}):Promise.resolve({ok:true,status:200,data:{items:[]}}),[af.period,done]);
 const runs=useLoad<Page<any>>(s=>call("GET","runs",{signal:s,query:{page,size:25}}),[page,done],true);
 const detail=useLoad<any>(s=>sel?call("GET",`runs/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel,done]);
 const run0=sel?detail.data:undefined;
 const parsed=parseJsonObject(rf.json);

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);if(r.code==="stale_version")detail.reload();return;}
  ok?.(r.data);
 }
 const ruleReason=!/^[A-Z]{2}$/.test(rf.country)||!/^[A-Z0-9_-]{1,32}$/.test(rf.employer)||!/^[A-Z]{3}$/.test(rf.currency)||!rf.from||!rf.source.trim()?t("disabled.input"):!parsed.value?t("pp.badJson"):null;
 const periodReason=!/^[A-Z0-9_-]{1,32}$/.test(pf.employer)||!/^[A-Z]{2}$/.test(pf.country)||!/^[A-Z]{3}$/.test(pf.currency)||!pf.start||!pf.end||pf.end<pf.start?t("disabled.input"):null;
 const adjReason=!UUID_RE.test(af.period)||!UUID_RE.test(af.staff)||!validMoney(af.amount)||!af.reason.trim()?t("disabled.input"):null;
 const why=(allowed:string[]):string|null=>!run0?t("disabled.select"):allowed.includes(run0.status)?null:t("disabled.status",{status:enumLabel(lang,"run",run0.status)});
 const problems=failure?.code==="invalid_rule_set"?failure.details:[];
 const runName=(id:string)=>{const r=(finals.data?.items??[]).find((x:any)=>x.id===id);return r?`${fmtDay(r.periodStart)} → ${fmtDay(r.periodEnd)} · ${t("pp.runNo",{n:r.runNo})}`:"—";};
 const target=(periods.data?.items??[]).find((p:any)=>p.id===af.period);
 const correctable=target?(finals.data?.items??[]).filter((r:any)=>["APPROVED","RECONCILED"].includes(r.status)&&r.periodEnd<target.periodStart&&r.employerCode===target.employerCode&&r.countryCode===target.countryCode):[];
 const adjustments=(list:any[])=>list.length===0?<p>{t("common.none")}</p>:<ul className={styles.list}>{list.map((a:any)=><li key={a.id} className={styles.card}>
      <Badge tone={toneFor(a.status)}>{enumLabel(lang,"adjst",a.status)}</Badge> {enumLabel(lang,"adj",a.kind)} · {showMoney(a.amount,lang)}{a.currency?` ${String(a.currency).trim()}`:""} <span className={styles.hint}>{a.staffNumber?`${a.familyName} ${a.staffNumber} · `:""}{a.reason}{a.correctsRunId?` · ${t("pp.correctsLinked")} ${runName(a.correctsRunId)}`:""}</span>
      <div className={styles.actions}>
       <ActionButton need={M24.payrollApprove} icon={Check} label={t("common.approve")} confirmFor={`${a.familyName?a.familyName+" · ":""}${enumLabel(lang,"adj",a.kind)} · ${showMoney(a.amount,lang)}`} busy={busy} reason={a.status==="REQUESTED"?null:t("disabled.status",{status:enumLabel(lang,"adjst",a.status)})} onClick={()=>void run(()=>call("POST",`adjustments/${a.id}/decision`,{body:{expectedVersion:a.version??1,approve:true}}),()=>setDone(t("common.approve")))}/>
       <ActionButton need={M24.payrollApprove} icon={X} label={t("common.reject")} reason={a.status==="REQUESTED"?null:t("disabled.status",{status:enumLabel(lang,"adjst",a.status)})} onClick={()=>{setRej({kind:"adj",id:a.id,version:a.version??1});setRejNote("");}}/>
      </div></li>)}</ul>;

 const draftRules=(rules.data??[]).filter((x:any)=>x.status==="DRAFT").length;
 return <>
  {/* Labour (pay) rules are their own section: they are approved by a second person and change rarely, apart from period and run work. */}
  <TabList idPrefix="pp-view" label={t("pp.views")} active={view} onChange={x=>{if(!busy)setView(x as "prep"|"rules");}}
   tabs={[{key:"prep",label:t("pp.runs")},{key:"rules",label:t("pp.rules"),count:rules.data?draftRules:undefined,urgent:draftRules>0}]}/>
  {!sel&&<ActionError failure={failure?.code==="invalid_rule_set"?null:failure} onReload={()=>{detail.reload();setFailure(null);}}/>}
  {problems.length>0&&<div className={`${styles.banner} ${styles.bannerDanger}`} role="alert"><strong>{t("err.invalid_rule_set")}</strong><p>{t("pp.problemsNote")}</p><ul lang="en">{problems.slice(0,30).map((p,i)=><li key={i} className={styles.mono}>{p}</li>)}</ul></div>}
  {!sel&&done&&<Notice>{done}</Notice>}
  <TabPanel idPrefix="pp-view" tabKey="rules" active={view==="rules"}>
   <section className={styles.panel} aria-label={t("pp.rules")}>
    <h2>{t("pp.rules")}</h2><p className={styles.hint}>{t("pp.ruleNote")}</p>
    {rules.phase==="loading"&&!rules.data&&<Loading/>}
    {rules.phase==="failed"&&rules.failure&&<FailureView failure={rules.failure} onRetry={rules.reload}/>}
    {rules.data&&rules.data.length===0&&<Empty/>}
    {rules.data&&rules.data.length>0&&<ul className={styles.list}>{rules.data.map((x:any)=><li key={x.id} className={styles.card}>
     <Badge tone={toneFor(x.status)}>{enumLabel(lang,"rules",x.status)}</Badge> <strong>{x.countryCode} · {x.employerCode}</strong> {t("emp.contractVersion",{v:x.ruleVersion})} · {String(x.currency).trim()} · {fmtDay(x.effectiveFrom)}
     <div className={styles.hint}>{x.sourceReference}</div>
     <div className={styles.actions}>
      <ActionButton need={M24.rulesApprove} icon={Check} label={t("common.approve")} confirmFor={`${t("pp.rules")} · ${x.countryCode} · ${x.employerCode} · ${fmtDay(x.effectiveFrom)}`} busy={busy} reason={x.status==="DRAFT"?null:t("disabled.status",{status:enumLabel(lang,"rules",x.status)})} onClick={()=>void run(()=>call("POST",`rule-sets/${x.id}/decision`,{body:{expectedVersion:x.version,approve:true}}),()=>setDone(t("common.approve")))}/>
      <ActionButton need={M24.rulesApprove} icon={X} label={t("common.reject")} reason={x.status==="DRAFT"?null:t("disabled.status",{status:enumLabel(lang,"rules",x.status)})} onClick={()=>{setRej({kind:"rules",id:x.id,version:x.version});setRejNote("");}}/>
     </div></li>)}</ul>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("pp.ruleNew")} columns={2}>
     <Field id="rs-c" required label={t("pp.country")} hint={t("pp.codeHint")}><input id="rs-c" maxLength={2} value={rf.country} onChange={e=>{setRf({...rf,country:e.target.value.trim().toUpperCase()});k1.current=newKey();}}/></Field>
     <Field id="rs-e" required label={t("pp.employer")}><input id="rs-e" maxLength={32} value={rf.employer} onChange={e=>{setRf({...rf,employer:e.target.value.trim().toUpperCase()});k1.current=newKey();}}/></Field>
     <Field id="rs-u" required label={t("pp.currency")} hint={t("pp.codeHint")}><input id="rs-u" maxLength={3} value={rf.currency} onChange={e=>{setRf({...rf,currency:e.target.value.trim().toUpperCase()});k1.current=newKey();}}/></Field>
     <Field id="rs-f" required label={t("pp.effective")}><input id="rs-f" type="date" value={rf.from} onChange={e=>{setRf({...rf,from:e.target.value});k1.current=newKey();}}/></Field>
     <Field id="rs-s" required label={t("pp.source")} wide><input id="rs-s" maxLength={300} value={rf.source} onChange={e=>{setRf({...rf,source:e.target.value});k1.current=newKey();}}/></Field>
     <Field id="rs-j" required label={t("pp.json")} wide><textarea id="rs-j" className={styles.mono} rows={10} value={rf.json} onChange={e=>{setRf({...rf,json:e.target.value});k1.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}>
     <button type="button" className="button-secondary" onClick={()=>setRf({...rf,json:exampleRules(rf.currency)})}><FileText aria-hidden="true" className="icon-md"/>{t("pp.template")}</button>
     <ActionButton need={M24.rulesManage} icon={Save} label={t("pp.ruleCreate")} reason={ruleReason} busy={busy} onClick={()=>void run(()=>call("POST","rule-sets",{key:k1.current,body:{countryCode:rf.country,employerCode:rf.employer,currency:rf.currency,effectiveFrom:rf.from,rules:parsed.value,sourceReference:rf.source.trim()}}),()=>{k1.current=newKey();setDone(t("pp.ruleCreate"));})}/>
    </div></form>
    {rej&&<div className={styles.formGrid}>
     <Field id="pr-n" required label={t("common.reason")} wide><input id="pr-n" autoFocus maxLength={300} value={rejNote} onChange={e=>setRejNote(e.target.value)}/></Field>
     <div className={styles.actions}><ActionButton need={rej.kind==="rules"?M24.rulesApprove:M24.payrollApprove} icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={rejNote.trim()?null:t("err.reason_required")}
      onClick={()=>void run(()=>call("POST",rej.kind==="rules"?`rule-sets/${rej.id}/decision`:`adjustments/${rej.id}/decision`,{body:{expectedVersion:rej.version,approve:false,note:rejNote.trim()}}),()=>{setRej(null);setDone(t("common.reject"));})}/>
      <button type="button" className="button-secondary" onClick={()=>setRej(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
   </section>
  </TabPanel>
  <TabPanel idPrefix="pp-view" tabKey="prep" active={view==="prep"}><div className={styles.cols}>
  <div>
   <section className={styles.panel} aria-label={t("pp.periods")}>
    <h2>{t("pp.periods")}</h2>
    {periods.phase==="loading"&&!periods.data&&<Loading/>}
    {periods.phase==="failed"&&periods.failure&&<FailureView failure={periods.failure} onRetry={periods.reload}/>}
    {periods.phase==="ready"&&periods.data?.items.length===0&&<Empty message="common.noneYet"/>}
    {finals.phase==="failed"&&finals.failure&&<FailureView failure={finals.failure} onRetry={finals.reload}/>}
    {periods.data&&periods.data.items.length>0&&<ul className={styles.list}>{periods.data.items.map((p:any)=><li key={p.id} className={styles.card}>
     <Badge tone={toneFor(p.status)}>{enumLabel(lang,"period",p.status)}</Badge> <strong>{p.employerCode} · {p.countryCode}</strong> {fmtDay(p.periodStart)} → {fmtDay(p.periodEnd)}
     <div className={styles.actions}><ActionButton need={M24.payrollPrepare} icon={Calculator} label={t("pp.calculate")} confirmFor={`${p.employerCode} · ${fmtDay(p.periodStart)} → ${fmtDay(p.periodEnd)}`} busy={busy} reason={p.status==="OPEN"?null:t("disabled.status",{status:enumLabel(lang,"period",p.status)})}
      onClick={()=>void run<any>(()=>call("POST",`periods/${p.id}/runs`,{body:{}}),d=>{setSel(d.id);setDone(t("pp.calculate"));})}/>
      <button type="button" className="button-secondary" onClick={()=>setAf({...af,period:p.id,corrects:""})}><SlidersHorizontal aria-hidden="true" className="icon-md"/>{t("pp.adjust")}</button></div></li>)}</ul>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("pp.periodNew")} columns={2}>
     <Field id="pd-e" required label={t("pp.employer")}><input id="pd-e" maxLength={32} value={pf.employer} onChange={e=>{setPf({...pf,employer:e.target.value.trim().toUpperCase()});k2.current=newKey();}}/></Field>
     <Field id="pd-c" required label={t("pp.country")} hint={t("pp.codeHint")}><input id="pd-c" maxLength={2} value={pf.country} onChange={e=>{setPf({...pf,country:e.target.value.trim().toUpperCase()});k2.current=newKey();}}/></Field>
     <Field id="pd-u" required label={t("pp.currency")} hint={t("pp.codeHint")}><input id="pd-u" maxLength={3} value={pf.currency} onChange={e=>{setPf({...pf,currency:e.target.value.trim().toUpperCase()});k2.current=newKey();}}/></Field>
     <Field id="pd-s" required label={t("pp.periodStart")}><input id="pd-s" type="date" value={pf.start} onChange={e=>{setPf({...pf,start:e.target.value});k2.current=newKey();}}/></Field>
     <Field id="pd-n" required label={t("pp.periodEnd")}><input id="pd-n" type="date" value={pf.end} onChange={e=>{setPf({...pf,end:e.target.value});k2.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.payrollPrepare} icon={CalendarPlus} label={t("pp.periodCreate")} reason={periodReason} busy={busy} onClick={()=>void run(()=>call("POST","periods",{key:k2.current,body:{employerCode:pf.employer,countryCode:pf.country,currency:pf.currency,periodStart:pf.start,periodEnd:pf.end}}),()=>{k2.current=newKey();setDone(t("pp.periodCreate"));})}/></div></form>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("pp.adjustNew")} columns={2}>
     <StaffPicker id="aj-q" label={t("common.staff")} required value={af.staff} onQuery={()=>setAf(x=>({...x,staff:""}))} onPick={x=>{setAf(v=>({...v,staff:x.id}));k3.current=newKey();}}/>
     <Field id="aj-p" required label={t("pp.periods")}><select id="aj-p" value={af.period} onChange={e=>setAf({...af,period:e.target.value,corrects:""})}><option value="">—</option>{(periods.data?.items??[]).map((p:any)=><option key={p.id} value={p.id}>{fmtDay(p.periodStart)} → {fmtDay(p.periodEnd)}</option>)}</select></Field>
     <Field id="aj-c" label={t("pp.corrects")} hint={t("pp.correctsHelp")} wide><select id="aj-c" value={af.corrects} onChange={e=>{setAf({...af,corrects:e.target.value});k3.current=newKey();}}><option value="">{t("pp.correctsNone")}</option>{correctable.map((r:any)=><option key={r.id} value={r.id}>{runName(r.id)}</option>)}</select></Field>
     <Field id="aj-k" required label={t("pp.adjustKind")}><select id="aj-k" value={af.kind} onChange={e=>setAf({...af,kind:e.target.value})}>{["ARREARS","BONUS","CORRECTION","ALLOWANCE","BENEFIT","DEDUCTION"].map(x=><option key={x} value={x}>{enumLabel(lang,"adj",x)}</option>)}</select></Field>
     <Field id="aj-a" required label={target?.currency?t("pp.amountIn",{currency:String(target.currency).trim()}):t("pp.amount")} hint={t("pp.amountHint")}><input id="aj-a" inputMode="decimal" aria-describedby="aj-a-hint" className={styles.mono} value={af.amount} onChange={e=>{setAf({...af,amount:e.target.value.trim()});k3.current=newKey();}}/></Field>
     <Field id="aj-r" required label={t("common.reason")}><input id="aj-r" maxLength={300} value={af.reason} onChange={e=>{setAf({...af,reason:e.target.value});k3.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.payrollPrepare} icon={Send} label={t("pp.adjustRequest")} reason={adjReason} busy={busy} onClick={()=>void run(()=>call("POST","adjustments",{key:k3.current,body:{periodId:af.period,staffId:af.staff,kind:af.kind,amount:af.amount,reason:af.reason.trim(),...(af.corrects?{correctsRunId:af.corrects}:{})}}),()=>{k3.current=newKey();setAf({...af,amount:"",reason:""});setDone(t("pp.adjustRequest"));})}/></div></form>
    {af.period&&posted.phase==="failed"&&posted.failure&&<FailureView failure={posted.failure} onRetry={posted.reload}/>}
    {af.period&&posted.data&&posted.phase!=="failed"&&<><h3>{t("pp.adjustPosted")}</h3>{adjustments(posted.data.items)}</>}
   </section>
  </div>

  <div>
   <section className={styles.panel} aria-label={t("pp.runs")}>
    <h2>{t("pp.runs")}</h2>
    {runs.phase==="loading"&&!runs.data&&<Loading/>}
    {runs.phase==="failed"&&runs.failure&&<FailureView failure={runs.failure} onRetry={runs.reload}/>}
    {runs.data&&runs.data.items.length===0&&runs.phase!=="failed"&&<Empty/>}
    {runs.data&&runs.data.items.length>0&&runs.phase!=="failed"&&<>
     <ul className={styles.list}>{runs.data.items.map((x:any)=><li key={x.id}>
      <button type="button" className={styles.row} aria-haspopup="dialog" onClick={()=>{setSel(x.id);setFailure(null);}}>
       <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"run",x.status)}</Badge> <strong>{x.employerCode} · {x.countryCode}</strong> {fmtDay(x.periodStart)} → {fmtDay(x.periodEnd)} · {t("pp.runNo",{n:x.runNo})}</span>
       <span className={styles.hint}>{t("pp.staffCount",{n:x.staffCount})} · {t("pp.totalNet")} {showMoney(x.totalNet,lang)} {String(x.currency).trim()}</span></button></li>)}</ul>
     <Pager page={runs.data.page} size={runs.data.size} total={runs.data.total} onPage={setPage}/></>}
   </section>
  </div>
 </div></TabPanel>
  {/* The chosen run opens in front of the lists, not below them. */}
  <DetailPanel open={!!sel} onClose={()=>setSel(null)} title={run0?t("pp.runNo",{n:run0.runNo}):t("pp.runs")} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
   <div className={styles.cols}><div>
   <ActionError failure={failure?.code==="invalid_rule_set"?null:failure} onReload={()=>{detail.reload();setFailure(null);}}/>
   {done&&<Notice>{done}</Notice>}
   <section className={styles.panel} aria-label={t("pp.lines")} aria-live="polite">
    {sel&&detail.phase==="loading"&&!run0&&<Loading/>}
    {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {run0&&<>
     <h2><Badge tone={toneFor(run0.status)}>{enumLabel(lang,"run",run0.status)}</Badge> {t("pp.runNo",{n:run0.runNo})}</h2>
     <dl className={styles.kv}><dt>{t("pp.totalNet")}</dt><dd><strong>{showMoney(run0.totalNet,lang)} {String(run0.currency).trim()}</strong></dd><dt>{t("pp.hash")}</dt><dd className={styles.mono}>{String(run0.batchHash).trim()}</dd></dl>
     <div className={styles.actions}><ActionButton need={M24.payrollPrepare} icon={Send} tone="primary" label={t("pp.submit")} confirmFor={`${t("pp.runNo",{n:run0.runNo})} · ${showMoney(run0.totalNet,lang)} ${String(run0.currency).trim()}`} busy={busy} reason={why(["CALCULATED"])} onClick={()=>void run(()=>call("POST",`runs/${run0.id}/submit`,{body:{expectedVersion:run0.version}}),()=>setDone(t("pp.submit")))}/></div>
     <h3>{t("pp.adjust")}</h3>
     {adjustments(run0.adjustments??[])}
     <h3>{t("pp.lines")}</h3>
     <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t("common.staff")}</th><th scope="col">{t("pp.gross")}</th><th scope="col">{t("pp.deductions")}</th><th scope="col">{t("pp.net")}</th></tr></thead>
      <tbody>{run0.lines.map((l:any)=><tr key={l.id}><th scope="row">{l.familyName} <span className={styles.mono}>{l.staffNumber}</span></th><td className={styles.mono}>{showMoney(l.gross,lang)}</td><td className={styles.mono}>{showMoney(l.totalDeductions,lang)}</td><td className={styles.mono}><strong>{showMoney(l.net,lang)}</strong></td></tr>)}</tbody></table></div>
     <ul className={styles.cards}>{run0.lines.map((l:any)=><li key={l.id} className={styles.card}><strong>{l.familyName}</strong> <span className={styles.mono}>{l.staffNumber}</span>
      <dl><dt>{t("pp.gross")}</dt><dd className={styles.mono}>{showMoney(l.gross,lang)}</dd><dt>{t("pp.deductions")}</dt><dd className={styles.mono}>{showMoney(l.totalDeductions,lang)}</dd><dt>{t("pp.net")}</dt><dd className={styles.mono}><strong>{showMoney(l.net,lang)}</strong></dd></dl></li>)}</ul>
     <details><summary>{t("pp.breakdown")}</summary><p className={styles.hint}>{t("pp.componentNote")}</p>{run0.lines.map((l:any)=><div key={l.id} className={styles.card}><strong>{l.staffNumber}</strong><ul>{(l.breakdown as any[]).map((b,i)=><li key={i} className={styles.mono}>{b.kind==="EARNING"?"+":"−"} {b.code}: {showMoney(b.amount,lang)}</li>)}</ul></div>)}</details>
    </>}
   </section>
   </div></div>
  </DetailPanel>
 </>;
}
export function Preparation(){return <HrFrame screen="M24-S05" intro="pp.intro"><Inner/></HrFrame>;}
