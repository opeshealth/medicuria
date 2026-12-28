"use client";
/** Whether backups and restore exercises meet the hospital's objectives. */
import {Archive,Check,Gauge,Plus,X} from "lucide-react";
import {useState} from "react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,Pager,RlFrame,fmtTime,styles,toneFor,useLoad,useRl} from "./ui";
import {InFrontDialog} from "../dashboards/kit";
import {call} from "../../lib/reliability/client";
import type {Failure,Page} from "../../lib/reliability/client";
import {enumLabel} from "../../lib/reliability/i18n";

type Pol={id:string;basisRef:string;rpoObjectiveSeconds:number;rtoObjectiveSeconds:number;maxVerifiedBackupAgeSeconds:number;drillIntervalSeconds:number;status:string;createdBy:string;version:number};
type Posture={overall:string;reason?:string;backup?:{state:string;lastVerifiedFullAt:string|null};restoreDrill?:{state:string;lastReopenedExerciseAt:string|null};latestMeasurement?:{present:boolean;rtoBreached:boolean;rpoBreached:boolean|null}};
type Alarm={id:string;condition:string;windowKey:string;outcome:string;incidentId:string;evaluatedAt:string};
type Pending={kind:"approve"|"retire"|"evaluate";policy?:Pol}|null;
const posInt=(v:string)=>/^[0-9]{1,12}$/.test(v)&&Number(v)>0;

/** The hospital's backup goals (how much data and how much time may be lost), their approval, and the alarms when they are not met. */
function Body(){
 const {t,lang}=useRl();
 const [page,setPage]=useState(0);const [apage,setApage]=useState(0);
 const [basis,setBasis]=useState("");const [rpo,setRpo]=useState("");const [rto,setRto]=useState("");const [maxAge,setMaxAge]=useState("");const [drill,setDrill]=useState("");
 const [sev,setSev]=useState("SEV3");const [win,setWin]=useState("3600");
 const [pending,setPending]=useState<Pending>(null);
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const post=useLoad<Posture>(s=>call<Posture>("GET","backup-posture",{signal:s}),[]);
 const pols=useLoad<Page<Pol>>(s=>call("GET","backup-policies",{query:{page,size:10},signal:s}),[page]);
 const alarms=useLoad<Page<Alarm>>(s=>call("GET","posture-alarms",{query:{page:apage,size:10},signal:s}),[apage]);
 const reloadAll=()=>{post.reload();pols.reload();alarms.reload();};
 /** The form of a new backup policy: open in front of the list, from the button in the head of the list. */
 const [making,setMaking]=useState(false);
 const run=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);setPending(null);
  if(r.ok){setMsg(done);setMaking(false);reloadAll();}else setFail(r);
 };
 const createWhy=basis.trim().length<3?t("disabled.input"):![rpo,rto,maxAge,drill].every(posInt)?t("disabled.input"):null;
 const create=()=>run(call("POST","backup-policies",{body:{basisRef:basis.trim(),rpoObjectiveSeconds:Number(rpo),rtoObjectiveSeconds:Number(rto),maxVerifiedBackupAgeSeconds:Number(maxAge),drillIntervalSeconds:Number(drill)}}),t("po.created"));
 const evalWhy=!/^[0-9]{2,9}$/.test(win)||Number(win)<60?t("disabled.input"):null;
 const confirm=()=>{
  if(!pending)return;
  if(pending.kind==="evaluate")return run(call("POST","posture-evaluations",{body:{severity:sev,windowSeconds:Number(win)}}),t("po.evaluated"));
  const p=pending.policy!;
  if(pending.kind==="approve")return run(call("POST",`backup-policies/${p.id}/approval`,{body:{expectedVersion:p.version}}),t("po.approved"));
  return run(call("POST",`backup-policies/${p.id}/retirement`,{body:{expectedVersion:p.version}}),t("po.retired"));
 };
 const P=post.data;
 return <>
  <section className={styles.panel} aria-labelledby="po-h" aria-live="polite">
   <h2 id="po-h">{t("po.posture")}</h2>
   {post.phase==="loading"&&!P?<Loading/>:post.phase==="failed"||!P?<FailureView failure={post.failure!} onRetry={post.reload}/>:<>
    <dl className={styles.kv}>
     <dt>{t("po.overall")}</dt><dd><Badge tone={toneFor(P.overall)}>{enumLabel(lang,"posture",P.overall)}</Badge></dd>
     {P.overall==="UNKNOWN"?<><dt>{t("common.details")}</dt><dd>{t("po.noPolicyReason")}</dd></>:<>
      <dt>{t("po.backup")}</dt><dd><Badge tone={toneFor(P.backup?.state==="FRESH"?"OK":"STALE")}>{enumLabel(lang,"pstate",P.backup?.state)}</Badge> {P.backup?.lastVerifiedFullAt?fmtTime(lang,P.backup.lastVerifiedFullAt):t("po.noEvidence")}</dd>
      <dt>{t("po.drill")}</dt><dd><Badge tone={toneFor(P.restoreDrill?.state==="FRESH"?"OK":"STALE")}>{enumLabel(lang,"pstate",P.restoreDrill?.state)}</Badge> {P.restoreDrill?.lastReopenedExerciseAt?fmtTime(lang,P.restoreDrill.lastReopenedExerciseAt):t("po.noEvidence")}</dd>
      <dt>{t("po.rto")}</dt><dd>{P.latestMeasurement?.present?(P.latestMeasurement.rtoBreached?t("po.yes"):t("po.no")):t("po.noEvidence")}</dd>
      <dt>{t("po.rpo")}</dt><dd>{P.latestMeasurement?.present?(P.latestMeasurement.rpoBreached===null?t("va.unknown"):P.latestMeasurement.rpoBreached?t("po.yes"):t("po.no")):t("po.noEvidence")}</dd></>}
    </dl>
    <div className={styles.formGrid}>
     <Field id="po-sev" label={t("po.severity")}><select id="po-sev" className={styles.input} value={sev} onChange={e=>setSev(e.target.value)}>{["SEV1","SEV2","SEV3","SEV4"].map(x=><option key={x} value={x}>{enumLabel(lang,"sev",x)}</option>)}</select></Field>
     <Field id="po-win" label={t("po.window")} hint={t("po.evalHelp")}><input id="po-win" inputMode="numeric" className={styles.input} value={win} onChange={e=>setWin(e.target.value)}/></Field>
    </div>
    <div className={styles.actions}><ActionButton label={t("po.evaluate")} icon={Gauge} busy={busy} reason={evalWhy} onClick={()=>setPending({kind:"evaluate"})}/></div>
   </>}
  </section>
  {pending&&<section className={`${styles.banner} ${styles.bannerWarn}`} role="alertdialog" aria-labelledby="po-cf">
   <strong id="po-cf">{pending.kind==="evaluate"?t("po.confirmEval"):pending.kind==="approve"?t("po.confirmApprove"):t("po.confirmRetire")}</strong>
   <div className={styles.actions}>
    <ActionButton label={t("po.confirmYes")} icon={Check} tone={pending.kind==="retire"?"danger":"primary"} busy={busy} onClick={confirm}/>
    <ActionButton label={t("common.cancel")} icon={X} tone="secondary" onClick={()=>setPending(null)}/>
   </div>
  </section>}
  {!making&&<ActionError failure={fail} onReload={reloadAll}/>}
  {msg&&<Notice>{msg}</Notice>}
  <section className={styles.panel} aria-labelledby="pl-h">
   {/* The create action of this list: in its head, above the rows; the form opens in front and closes once saved. */}
   <div className="button-row" style={{justifyContent:"space-between"}} data-head-actions=""><h2 id="pl-h">{t("po.policies")}</h2>
    <button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFail(null);setMaking(true);}}><Plus aria-hidden="true"/>{t("po.create")}</button></div>
   {pols.phase==="loading"&&!pols.data?<Loading/>:pols.phase==="failed"||!pols.data?<FailureView failure={pols.failure!} onRetry={pols.reload}/>:
    pols.data.items.length===0?<Empty message="po.noPolicies" hint={false}/>:<>
    <div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
     <thead><tr><th>{t("po.basis")}</th><th>{t("po.rpoSec")}</th><th>{t("po.rtoSec")}</th><th>{t("po.maxAge")}</th><th>{t("po.drillInt")}</th><th>{t("common.status")}</th><th>{t("common.actions")}</th></tr></thead>
     <tbody>{pols.data.items.map(x=><tr key={x.id}>
      <td className={styles.mono}>{x.basisRef}</td><td>{x.rpoObjectiveSeconds}</td><td>{x.rtoObjectiveSeconds}</td><td>{x.maxVerifiedBackupAgeSeconds}</td><td>{x.drillIntervalSeconds}</td>
      <td><Badge tone={toneFor(x.status==="ACTIVE"?"OK":x.status)}>{enumLabel(lang,"policy",x.status)}</Badge></td>
      <td>{x.status==="DRAFT"&&<ActionButton label={t("po.approve")} icon={Check} busy={busy} onClick={()=>setPending({kind:"approve",policy:x})}/>}
       {x.status==="ACTIVE"&&<ActionButton label={t("po.retire")} icon={Archive} tone="danger" busy={busy} onClick={()=>setPending({kind:"retire",policy:x})}/>}</td>
     </tr>)}</tbody>
    </table></div>
    <p className={styles.hint}>{t("po.needSecond")}</p>
    <Pager page={page} size={10} total={pols.data.total} onPage={setPage}/>
   </>}
  </section>
  <InFrontDialog open={making} onClose={()=>setMaking(false)} title={t("po.create")} description={t("po.createHint")} icon={Plus} lang={lang} busy={busy}>
   {making&&<ActionError failure={fail} onReload={reloadAll}/>}
   <div className={styles.formGrid}>
    <Field id="po-b" label={t("po.basis")} wide><input id="po-b" className={styles.input} maxLength={160} value={basis} onChange={e=>setBasis(e.target.value)}/></Field>
    <Field id="po-rpo" label={t("po.rpoSec")}><input id="po-rpo" inputMode="numeric" className={styles.input} value={rpo} onChange={e=>setRpo(e.target.value)}/></Field>
    <Field id="po-rto" label={t("po.rtoSec")}><input id="po-rto" inputMode="numeric" className={styles.input} value={rto} onChange={e=>setRto(e.target.value)}/></Field>
    <Field id="po-age" label={t("po.maxAge")}><input id="po-age" inputMode="numeric" className={styles.input} value={maxAge} onChange={e=>setMaxAge(e.target.value)}/></Field>
    <Field id="po-dr" label={t("po.drillInt")}><input id="po-dr" inputMode="numeric" className={styles.input} value={drill} onChange={e=>setDrill(e.target.value)}/></Field>
   </div>
   <div className={styles.actions}><ActionButton label={t("po.create")} icon={Plus} busy={busy} reason={createWhy} onClick={create}/></div>
  </InFrontDialog>
  <section className={styles.panel} aria-labelledby="pa-h">
   <h2 id="pa-h">{t("po.alarms")}</h2>
   {alarms.phase==="loading"&&!alarms.data?<Loading/>:alarms.phase==="failed"||!alarms.data?<FailureView failure={alarms.failure!} onRetry={alarms.reload}/>:
    alarms.data.items.length===0?<Empty message="po.noAlarms" hint={false}/>:<>
    <ul className={styles.list}>{alarms.data.items.map(a=><li key={a.id}><Badge tone={a.outcome==="RAISED"?"danger":"warn"}>{enumLabel(lang,"outcome",a.outcome)}</Badge> {enumLabel(lang,"cond",a.condition)} <span className={styles.hint}>{fmtTime(lang,a.evaluatedAt)} · {t("po.incident")} <span className={styles.mono}>{a.incidentId}</span></span></li>)}</ul>
    <Pager page={apage} size={10} total={alarms.data.total} onPage={setApage}/>
   </>}
  </section>
 </>;
}
export default function Posture(){return <RlFrame active="posture" intro="po.intro"><Body/></RlFrame>;}
