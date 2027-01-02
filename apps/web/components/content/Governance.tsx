"use client";
/** Reviews of the gated modules and the reviewers' competencies, shown inside the content approvals page. Calls the content service through
 * lib/content/client. A record here never switches a module on. */
import {Gavel,Save,Send,ShieldX,UserCheck} from "lucide-react";
import {moduleLabel,specificationLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useEffect,useRef,useState} from "react";
import {call} from "../../lib/content/client";
import type {Failure,Page,Result} from "../../lib/content/client";
import {enumLabel} from "../../lib/content/i18n";
import {ActionButton,ActionError,Badge,Empty,FailureView,Field,fmtTime,StaffName,Loading,Notice,Pager,styles,useContent,useLoad} from "./ui";

/** M30-S04: reviews of the gated modules. No field starts as an approval: the reviewer chooses the decision and writes the reasons. */
type Standing={moduleId:string;workflow:string|null;submissionId:string|null;versionLabel:string|null;review:string;conditions:string[];expiresAt:string|null};
type Decision={id:string;decision:string;reviewerId:string;qualification:string;registrationRef:string;competencyVerifiedBy:string;conditions:string|null;rationale:string;evidenceRefs:string[];decidedAt:string;expiresAt:string|null;revokedAt:string|null};
type Submission={id:string;moduleId:string;workflow:string;versionLabel:string;materialDigest:string;changeSummary:string;riskAssessmentRef:string;evidenceRefs:string[];authorId:string;decisions:Decision[];standing:Standing};
type Competency={id:string;reviewerId:string;moduleId:string;qualification:string;registrationRef:string;verifiedBy:string;validUntil:string;revokedAt:string|null};
const MODULES=["M07","M08","M09","M10","M11","M12","M13","M14","M15","M17","M18","M19","M20","M36"];
const lines=(v:string)=>v.split("\n").map(x=>x.trim()).filter(Boolean);
const NEW_SUB={moduleId:"",workflow:"",versionLabel:"",materialDigest:"",changeSummary:"",riskAssessmentRef:"",evidence:""};
const NEW_DEC={choice:"",conditions:"",rationale:"",evidence:"",days:""};
const NEW_COMP={reviewerId:"",moduleId:"",qualification:"",registrationRef:"",evidenceRef:"",days:""};
type Limits={competencyMaxDays:number;approvalMaxDays:number;rulePackageApproval?:"THREE_JOBS"|"MEDICAL_DIRECTORS";/** Who decides, and whether this person may. */governanceDecider?:string;mayDecide?:boolean;/** The other steps this person may take; absent from an earlier service, which refuses for itself. */maySubmit?:boolean;mayConfirmCompetency?:boolean;mayRevokeCompetency?:boolean;mayRevokeDecision?:boolean;mayChangeSettings?:boolean;revision:number};
/** Longest validity periods of this facility, within the ceilings of the server. */
function ReviewPeriods({limits,busy,run}:{limits:Limits;busy:boolean;run:(path:string,body:Record<string,unknown>,after:()=>void)=>Promise<void>}){
 const {t}=useContent(),[a,setA]=useState(String(limits.approvalMaxDays)),[c,setC]=useState(String(limits.competencyMaxDays)),[who,setWho]=useState(limits.rulePackageApproval);
 const ok=/^[0-9]+$/.test(a)&&+a>=1&&+a<=366&&/^[0-9]+$/.test(c)&&+c>=1&&+c<=1096;
 return <><h3>{t("gv.periods")}</h3><div className={styles.formGrid}>
  <Field id="gp-a" label={t("gv.maxApproval")}><input id="gp-a" className={styles.input} maxLength={3} value={a} onChange={e=>setA(e.target.value)}/></Field>
  <Field id="gp-c" label={t("gv.maxCompetency")}><input id="gp-c" className={styles.input} maxLength={4} value={c} onChange={e=>setC(e.target.value)}/></Field>
  {who&&<Field id="gp-r" label={t("gv.rulePackage")} wide><select id="gp-r" className={styles.input} value={who} onChange={e=>setWho(e.target.value as Limits["rulePackageApproval"])}>
   <option value="THREE_JOBS">{t("gv.rulePackage.THREE_JOBS")}</option><option value="MEDICAL_DIRECTORS">{t("gv.rulePackage.MEDICAL_DIRECTORS")}</option></select></Field>}</div>
  <div className={styles.actions}><ActionButton icon={Save} label={t("gv.savePeriods")} busy={busy} reason={ok?null:t("disabled.input")} onClick={()=>void run("governance/settings",{competencyMaxDays:+c,approvalMaxDays:+a,expectedRevision:limits.revision,...(who?{rulePackageApproval:who}:{})},()=>{})}/></div></>;
}
export function GovernancePanel(){
 const {t,lang}=useContent();
 const [sel,setSel]=useState<string|null>(null),[page,setPage]=useState(0);
 const [sub,setSub]=useState(NEW_SUB),[dec,setDec]=useState(NEW_DEC),[comp,setComp]=useState(NEW_COMP),[why,setWhy]=useState("");
 const [failure,setFailure]=useState<Failure|null>(null),[done,setDone]=useState(false),[busy,setBusy]=useState(false);
 const list=useLoad<{items:Standing[]}>(s=>call("GET","governance/modules",{signal:s}),[]);
 const periods=useLoad<Limits>(s=>call("GET","governance/settings",{signal:s}),[]);
 const people=useLoad<Page<Competency>>(s=>call("GET","governance/competencies",{signal:s,query:{page,size:25}}),[page]);
 const detail=useLoad<Submission>(s=>sel?call("GET",`governance/submissions/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel]);
 const d=sel?detail.data:undefined;
 async function run(path:string,body:Record<string,unknown>,after:()=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(false);
  const r:Result<unknown>=await call("POST",path,{body});setBusy(false);
  if(!r.ok){setFailure(r);return;}
  after();setWhy("");setDone(true);list.reload();detail.reload();people.reload();periods.reload();
 }
 /* "Add a competency" on the administrator's list opens this page at its form, which is there once the rights were read. */
 const compForm=useRef<HTMLDivElement>(null),limitsRead=!!periods.data,peopleRead=!!people.data;
 useEffect(()=>{if(!limitsRead||!peopleRead||window.location.hash!=="#competency-form")return;
  compForm.current?.scrollIntoView({block:"center"});compForm.current?.querySelector<HTMLElement>("select,input")?.focus({preventScroll:true});},[limitsRead,peopleRead]);
 const may=(step:"maySubmit"|"mayConfirmCompetency"|"mayRevokeCompetency"|"mayRevokeDecision"|"mayChangeSettings")=>periods.data?.[step]!==false;
 const input=(v:boolean)=>v?null:t("disabled.input");
 const subReady=!!sub.moduleId&&!!sub.workflow.trim()&&!!sub.versionLabel.trim()&&/^[0-9a-f]{64}$/.test(sub.materialDigest.trim())&&!!sub.changeSummary.trim()&&!!sub.riskAssessmentRef.trim()&&lines(sub.evidence).length>0;
 const days=Number(dec.days),decReady=!!dec.choice&&!!dec.rationale.trim()&&lines(dec.evidence).length>0&&(dec.choice==="R"||(Number.isInteger(days)&&days>=1&&days<=(periods.data?.approvalMaxDays??366)));
 const cdays=Number(comp.days),compReady=!!comp.reviewerId.trim()&&!!comp.moduleId&&!!comp.qualification.trim()&&!!comp.registrationRef.trim()&&!!comp.evidenceRef.trim()&&Number.isInteger(cdays)&&cdays>=1&&cdays<=(periods.data?.competencyMaxDays??1096);
 const moduleSelect=(id:string,v:string,set:(x:string)=>void)=><Field id={id} label={t("gv.module")}><select id={id} className={styles.input} value={v} onChange={e=>set(e.target.value)}><option value=""></option>{MODULES.map(m=><option key={m} value={m}>{moduleLabel(m,lang)}</option>)}</select></Field>;
 const line=(id:string,label:string,v:string,set:(x:string)=>void,max:number)=><Field id={id} label={label}><input id={id} className={styles.input} maxLength={max} value={v} onChange={e=>set(e.target.value)}/></Field>;
 const area=(id:string,label:string,v:string,set:(x:string)=>void,max:number)=><Field id={id} label={label} wide><textarea id={id} className={styles.input} rows={3} maxLength={max} value={v} onChange={e=>set(e.target.value)}/></Field>;
 return <section className={styles.panel} aria-label={t("gv.title")}>
  <h2>{t("gv.title")}</h2><p className={styles.hint}>{t("gv.note")}</p>
  <ActionError failure={failure} onReload={()=>{list.reload();detail.reload();setFailure(null);}}/>
  {done&&<Notice>{t("gv.done")}</Notice>}
  {list.phase==="loading"&&!list.data&&<Loading/>}
  {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
  {list.data&&list.phase!=="failed"&&<ul className={styles.list}>{list.data.items.map(x=><li key={x.moduleId+(x.workflow??"")}>
   {/* A part nobody has submitted has nothing to open: it is a line of the list, never a button that is switched off. */}
   {(()=>{const words=<><span><Badge tone={x.review==="CURRENT"?"ok":"danger"}>{enumLabel(lang,"review",x.review)}</Badge> <strong>{moduleLabel(x.moduleId,lang)}</strong> {specificationLabel(x.workflow??"",lang)} {x.versionLabel}</span>
    {x.expiresAt&&<span className={styles.hint}>{t("ap.expires")} {fmtTime(lang,x.expiresAt)}</span>}</>;
    return x.submissionId?<button type="button" className={styles.row} aria-pressed={sel===x.submissionId} onClick={()=>{setSel(x.submissionId);setDec(NEW_DEC);setDone(false);}}>{words}</button>:<div>{words}</div>;})()}
   {x.conditions.map(c=><p key={c}>{c}</p>)}</li>)}</ul>}
  {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
  {d&&<div className={styles.card}><h3>{moduleLabel(d.moduleId,lang)} {specificationLabel(d.workflow??"",lang)} {d.versionLabel}</h3>
   <p>{d.changeSummary}</p><p>{t("gv.risk")}: {d.riskAssessmentRef}</p><p className={styles.mono}>{d.materialDigest}</p><p className={styles.hint}>{t("gv.author")}: <span><StaffName id={d.authorId}/></span></p>
   <ul>{d.evidenceRefs.map(e=><li key={e}>{e}</li>)}</ul>
   <h4>{t("gv.decisions")}</h4>{d.decisions.length===0?<p>{t("common.none")}</p>:<ul className={styles.list}>{d.decisions.map(x=><li key={x.id} className={styles.card}>
    <Badge tone={!x.revokedAt&&x.decision==="APPROVE"?"ok":"danger"}>{x.revokedAt?t("ap.revoked"):x.decision==="APPROVE"?t("ap.approve"):t("ap.reject")}</Badge> {x.qualification} · {x.registrationRef}
    <div>{x.rationale}</div>{x.conditions&&<div>{t("gv.conditions")}: {x.conditions}</div>}<div>{x.evidenceRefs.join(" · ")}</div>
    <div className={styles.hint}><span><StaffName id={x.reviewerId}/></span> · {t("gv.verifiedBy")} <span><StaffName id={x.competencyVerifiedBy}/></span> · {fmtTime(lang,x.decidedAt)}{x.expiresAt&&<> · {t("ap.expires")} {fmtTime(lang,x.expiresAt)}</>}</div>
    {!x.revokedAt&&may("mayRevokeDecision")&&<div className={styles.actions}><ActionButton icon={ShieldX} label={t("gv.revokeDecision")} tone="danger" busy={busy} reason={why.trim()?null:t("err.reason_required")} onClick={()=>void run(`governance/decisions/${x.id}/revoke`,{reason:why.trim()},()=>{})}/></div>}</li>)}</ul>}
   <h4>{t("gv.decide")}</h4>
   {periods.data?.mayDecide===false?<p>{t("gv.waits")} <strong>{t(`gv.decider.${periods.data.governanceDecider??"MEDICAL_DIRECTOR"}` as Parameters<typeof t>[0])}</strong></p>:<>
   <div className={styles.formGrid}>
    <Field id="gd-c" label={t("ap.decision")}><select id="gd-c" className={styles.input} value={dec.choice} onChange={e=>setDec({...dec,choice:e.target.value})}><option value="">{t("gv.choose")}</option><option value="A">{t("ap.approve")}</option><option value="R">{t("ap.reject")}</option></select></Field>
    {dec.choice==="A"&&line("gd-d",t("gv.days"),dec.days,v=>setDec({...dec,days:v}),3)}
    {dec.choice==="A"&&area("gd-o",t("gv.conditions"),dec.conditions,v=>setDec({...dec,conditions:v}),2000)}
    {area("gd-r",t("gv.rationale"),dec.rationale,v=>setDec({...dec,rationale:v}),2000)}{area("gd-e",t("gv.evidence"),dec.evidence,v=>setDec({...dec,evidence:v}),6000)}</div>
   <div className={styles.actions}><ActionButton icon={Gavel} label={t("gv.decide")} tone={dec.choice==="R"?"danger":"primary"} busy={busy} reason={input(decReady)}
    onClick={()=>void run(`governance/submissions/${d.id}/decision`,{materialDigest:d.materialDigest,approve:dec.choice==="A",conditions:dec.choice==="A"&&dec.conditions.trim()?dec.conditions.trim():null,rationale:dec.rationale.trim(),evidenceRefs:lines(dec.evidence),validForDays:dec.choice==="A"?days:0},()=>setDec(NEW_DEC))}/></div></>}</div>}
  {may("maySubmit")&&<><h3>{t("gv.submitNew")}</h3>
  <div className={styles.formGrid}>{moduleSelect("gs-m",sub.moduleId,v=>setSub({...sub,moduleId:v}))}{line("gs-w",t("gv.workflow"),sub.workflow,v=>setSub({...sub,workflow:v}),80)}{line("gs-v",t("gv.versionLabel"),sub.versionLabel,v=>setSub({...sub,versionLabel:v}),80)}
   {line("gs-h",t("gv.digest"),sub.materialDigest,v=>setSub({...sub,materialDigest:v}),64)}{line("gs-k",t("gv.risk"),sub.riskAssessmentRef,v=>setSub({...sub,riskAssessmentRef:v}),300)}
   {area("gs-c",t("gv.change"),sub.changeSummary,v=>setSub({...sub,changeSummary:v}),2000)}{area("gs-e",t("gv.evidence"),sub.evidence,v=>setSub({...sub,evidence:v}),6000)}</div>
  <div className={styles.actions}><ActionButton icon={Send} label={t("gv.submitNew")} busy={busy} reason={input(subReady)} onClick={()=>void run("governance/submissions",{moduleId:sub.moduleId,workflow:sub.workflow.trim(),versionLabel:sub.versionLabel.trim(),materialDigest:sub.materialDigest.trim(),
   changeSummary:sub.changeSummary.trim(),riskAssessmentRef:sub.riskAssessmentRef.trim(),evidenceRefs:lines(sub.evidence)},()=>setSub(NEW_SUB))}/></div></>}
  <h3>{t("gv.competencies")}</h3>
  {people.phase==="failed"&&people.failure&&<FailureView failure={people.failure} onRetry={people.reload}/>}
  {people.data&&people.data.items.length===0&&<Empty hint={false}/>}
  {(may("mayRevokeCompetency")||may("mayRevokeDecision"))&&line("gr-w",t("ap.revokeReason"),why,setWhy,500)}
  {people.data&&people.data.items.length>0&&<><ul className={styles.list}>{people.data.items.map(c=><li key={c.id} className={styles.card}><strong>{moduleLabel(c.moduleId,lang)}</strong> {c.qualification} · {c.registrationRef} {c.revokedAt&&<Badge tone="danger">{t("ap.revoked")}</Badge>}
   <div className={styles.hint}><span><StaffName id={c.reviewerId}/></span> · {t("gv.verifiedBy")} <span><StaffName id={c.verifiedBy}/></span> · {t("ap.expires")} {fmtTime(lang,c.validUntil)}</div>
   {!c.revokedAt&&may("mayRevokeCompetency")&&<div className={styles.actions}><ActionButton icon={ShieldX} label={t("gv.revokeCompetency")} tone="danger" busy={busy} reason={why.trim()?null:t("err.reason_required")} onClick={()=>void run(`governance/competencies/${c.id}/revoke`,{reason:why.trim()},()=>{})}/></div>}</li>)}</ul>
   <Pager page={people.data.page} size={people.data.size} total={people.data.total} onPage={setPage}/></>}
  {may("mayConfirmCompetency")&&<><div id="competency-form" ref={compForm} className={styles.formGrid}>{moduleSelect("gc-m",comp.moduleId,v=>setComp({...comp,moduleId:v}))}{line("gc-r",t("gv.reviewer"),comp.reviewerId,v=>setComp({...comp,reviewerId:v}),36)}{line("gc-q",t("gv.qualification"),comp.qualification,v=>setComp({...comp,qualification:v}),200)}
   {line("gc-g",t("gv.registration"),comp.registrationRef,v=>setComp({...comp,registrationRef:v}),120)}{line("gc-e",t("gv.compEvidence"),comp.evidenceRef,v=>setComp({...comp,evidenceRef:v}),300)}{line("gc-d",t("gv.compDays"),comp.days,v=>setComp({...comp,days:v}),4)}</div>
  <div className={styles.actions}><ActionButton icon={UserCheck} label={t("gv.confirm")} busy={busy} reason={input(compReady)} onClick={()=>void run("governance/competencies",{reviewerId:comp.reviewerId.trim().toLowerCase(),moduleId:comp.moduleId,qualification:comp.qualification.trim(),
   registrationRef:comp.registrationRef.trim(),evidenceRef:comp.evidenceRef.trim(),validForDays:cdays},()=>setComp(NEW_COMP))}/></div></>}
  {periods.data&&may("mayChangeSettings")&&<ReviewPeriods key={periods.data.revision} limits={periods.data} busy={busy} run={run}/>}
 </section>;
}
