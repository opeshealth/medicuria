"use client";
/** Data sources of the statistics service, shown inside the Reports page: a source is registered by one person and verified by another. Calls the
 * analytics service through lib/analytics/client. The credential of a source never reaches the browser. */
import {Check,Pause,PenLine,Plus,Save,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useEffect,useState} from "react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,styles,toneFor,useAn,useLoad} from "./ui";
import {call} from "../../lib/analytics/client";
import type {Failure} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";
import {InFrontDialog} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";

type Source={id:string;sourceKey:string;name:string;domain:string;ownerRef:string;contractVersion:number;requiredFields:string[];maxLatenessMinutes:number;maxStalenessMinutes:number;
 status:"PENDING"|"VERIFIED"|"SUSPENDED";version:number;watermark?:string|null;credentialExpiresAt?:string|null};
type Settings={runIntervalSeconds:number;overlapMinutes:number;batchSize:number;maxPages:number;version:number};
type Kind="approve"|"reject"|"suspend"|"resubmit";
const DOMAINS=["OPERATIONS","CLINICAL","FINANCIAL"];
const KEY=/^[a-z][a-z0-9_.-]{1,47}$/;
const FIELD=/^[a-z][a-z0-9_]{0,39}$/;
const intIn=(v:string,min:number,max:number)=>/^[0-9]{1,5}$/.test(v)&&Number(v)>=min&&Number(v)<=max;
const EMPTY={sourceKey:"",name:"",domain:"",ownerRef:"",contractVersion:"1",requiredFields:"event_type",maxLatenessMinutes:"",maxStalenessMinutes:""};

/** Maker-checker registration of the feeds that supply M28, and the worker settings of the facility. M28 issues the identifier and the credential; the credential never reaches a browser. */
export default function FeedSources(){
 useFacilityProfile();
 const {t,lang}=useAn();
 const [f,setF]=useState(EMPTY);
 const [pending,setPending]=useState<{kind:Kind;source:Source}|null>(null);const [note,setNote]=useState("");
 /** The empty form of a new source, open in front of the list from the button in the head. */
 const [registering,setRegistering]=useState(false);
 const [set,setSet]=useState<Record<"runIntervalSeconds"|"overlapMinutes"|"batchSize"|"maxPages",string>|null>(null);
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const list=useLoad<Source[]>(s=>call("GET","sources",{signal:s}),[]);
 const settings=useLoad<Settings>(s=>call("GET","feed-settings",{signal:s}),[],false);
 const saved=settings.data;
 useEffect(()=>{if(saved)setSet({runIntervalSeconds:String(saved.runIntervalSeconds),overlapMinutes:String(saved.overlapMinutes),batchSize:String(saved.batchSize),maxPages:String(saved.maxPages)});},[saved]);
 const act=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);
  if(r.ok){setPending(null);setRegistering(false);setNote("");setF(EMPTY);setMsg(done);list.reload();settings.reload();}else setFail(r);
 };
 const fields=f.requiredFields.split(",").map(x=>x.trim()).filter(Boolean);
 const why=!KEY.test(f.sourceKey)||!f.name.trim()||!f.domain||!f.ownerRef.trim()||fields.length<1||fields.length>40||fields.some(x=>!FIELD.test(x))?t("disabled.input"):
  !intIn(f.contractVersion,1,99999)||!intIn(f.maxLatenessMinutes,1,43200)||!intIn(f.maxStalenessMinutes,1,43200)?t("fs.bounds"):null;
 const contract=()=>({sourceKey:f.sourceKey,name:f.name.trim(),domain:f.domain,ownerRef:f.ownerRef.trim(),contractVersion:Number(f.contractVersion),requiredFields:fields,
  maxLatenessMinutes:Number(f.maxLatenessMinutes),maxStalenessMinutes:Number(f.maxStalenessMinutes)});
 const correcting=pending?.kind==="resubmit";
 const open=(kind:Kind,source:Source)=>{
  setPending({kind,source});setRegistering(false);setNote("");setFail(null);setMsg(null);
  setF(kind!=="resubmit"?EMPTY:{sourceKey:source.sourceKey,name:source.name,domain:source.domain,ownerRef:source.ownerRef,contractVersion:String(source.contractVersion),
   requiredFields:source.requiredFields.join(", "),maxLatenessMinutes:String(source.maxLatenessMinutes),maxStalenessMinutes:String(source.maxStalenessMinutes)});
 };
 /** Sends the confirmed step for one source: send again after a correction, suspend, approve or refuse. The version read goes with it, so a source
  * changed meanwhile is refused. */
 const confirm=()=>{
  if(!pending)return;
  const {kind,source:s}=pending,at={expectedVersion:s.version},text=note.trim()||undefined;
  if(kind==="resubmit")return act(call("POST",`sources/${s.id}/resubmission`,{body:{...at,note:text,source:contract()}}),t("fs.resubmitted"));
  if(kind==="suspend")return act(call("POST",`sources/${s.id}/suspension`,{body:{...at,approve:false,note:text}}),t("fs.suspended"));
  return act(call("POST",`sources/${s.id}/verification`,{body:{...at,approve:kind==="approve",note:text}}),t(kind==="approve"?"fs.approved":"fs.rejected"));
 };
 const confirmWhy=pending&&pending.kind!=="approve"&&note.trim().length<3?t("disabled.input"):correcting?why:null;
 const setWhy=!set||!intIn(set.runIntervalSeconds,10,3600)||!intIn(set.overlapMinutes,1,1440)||!intIn(set.batchSize,1,500)||!intIn(set.maxPages,1,1000)?t("fs.settingBounds"):null;
 /** Saves how often and how much the import worker reads. The version read is sent: a change by somebody else is refused, not overwritten. */
 const saveSettings=()=>set&&saved&&act(call("POST","feed-settings",{body:{expectedVersion:saved.version,runIntervalSeconds:Number(set.runIntervalSeconds),overlapMinutes:Number(set.overlapMinutes),
  batchSize:Number(set.batchSize),maxPages:Number(set.maxPages)}}),t("fs.settingsSaved"));
 const when=(v?:string|null)=>v?showTime(v):t("common.none");
 const statusText={PENDING:t("fs.pending"),VERIFIED:t("fs.verified"),SUSPENDED:t("fs.paused")};
 const input=(id:keyof typeof EMPTY,label:string,max:number,locked=false)=><Field id={`fs-${id}`} label={label}>
  <input id={`fs-${id}`} className={styles.input} maxLength={max} readOnly={locked} value={f[id]} onChange={e=>setF({...f,[id]:e.target.value})}/></Field>;
 const tune=(id:"runIntervalSeconds"|"overlapMinutes"|"batchSize"|"maxPages",label:string)=><Field id={`fs-${id}`} label={label}>
  <input id={`fs-${id}`} inputMode="numeric" className={styles.input} value={set?.[id]??""} onChange={e=>set&&setSet({...set,[id]:e.target.value})}/></Field>;
 const inFront=registering||correcting;
 const closeForm=()=>{setRegistering(false);setPending(null);setNote("");setF(EMPTY);setFail(null);};
 // The question of a step: on the page for approve, refuse and suspend; inside the open form for a correction, whose contract stands under it.
 const banner=pending&&<div className={`${styles.banner} ${styles.bannerWarn}`} role={correcting?"group":"alertdialog"} aria-labelledby="fs-cf" data-confirm-step={pending.kind}>
   <strong id="fs-cf">{t(`fs.confirm.${pending.kind}`)}</strong><p>{pending.source.sourceKey} · {pending.source.name}</p>
   {pending.kind!=="approve"&&<Field id="fs-note" label={t("fs.reason")}><input id="fs-note" className={styles.input} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></Field>}
   {correcting&&<p className={styles.hint}>{t("fs.correctBelow")}</p>}
   {!correcting&&<div className={styles.actions}>
    <ActionButton icon={Check} label={t("fs.confirmYes")} tone={pending.kind==="approve"?"primary":"danger"} busy={busy} reason={confirmWhy} onClick={confirm}/>
    <ActionButton icon={X} label={t("common.cancel")} tone="secondary" onClick={()=>{setPending(null);setF(EMPTY);}}/>
   </div>}
  </div>;
 return <section className={styles.panel} aria-labelledby="fs-h">
  <PanelHead actions={<HeadAction primary label={t("fs.registerHead")} icon={Plus} hook="register-source" disabled={busy} onClick={()=>{setPending(null);setNote("");setF(EMPTY);setFail(null);setMsg(null);setRegistering(true);}}/>}>
   <h2 id="fs-h">{t("fs.title")}</h2>
   <p className={styles.hint}>{t("fs.intro")}</p>
  </PanelHead>
  {!correcting&&banner}
  {!inFront&&<ActionError failure={fail} onReload={()=>{list.reload();settings.reload();}}/>}
  {msg&&<Notice>{msg}</Notice>}
  {list.phase==="loading"&&!list.data?<Loading/>:list.phase==="failed"||!list.data?<FailureView failure={list.failure!} onRetry={list.reload}/>:
   list.data.length===0?<Empty message="fs.none" hint={false}/>:
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t("fs.key")}</th><th>{t("fs.name")}</th><th>{t("fs.identifier")}</th><th>{t("sp.domain")}</th><th>{t("common.status")}</th><th>{t("fs.latest")}</th><th>{t("fs.access")}</th><th>{t("common.actions")}</th></tr></thead>
    <tbody>{list.data.map(x=><tr key={x.id}>
     <td className={styles.mono}>{x.sourceKey} v{x.contractVersion}</td><td>{x.name}</td><td className={styles.mono}>{x.id}</td><td>{enumLabel(lang,"domain",x.domain)}</td>
     <td><Badge tone={toneFor(x.status)}>{statusText[x.status]}</Badge></td><td>{when(x.watermark)}</td><td>{x.credentialExpiresAt?when(x.credentialExpiresAt):t("fs.noAccess")}</td>
     <td><span className={styles.actions}>
      {x.status==="PENDING"&&<><ActionButton icon={Check} label={t("fs.approve")} busy={busy} onClick={()=>open("approve",x)}/><ActionButton icon={X} label={t("fs.reject")} tone="danger" busy={busy} onClick={()=>open("reject",x)}/></>}
      {x.status==="VERIFIED"&&<ActionButton icon={Pause} label={t("fs.suspend")} tone="danger" busy={busy} onClick={()=>open("suspend",x)}/>}
      {x.status==="SUSPENDED"&&<ActionButton icon={PenLine} label={t("fs.correctRow")} tone="secondary" busy={busy} onClick={()=>open("resubmit",x)}/>}</span></td>
    </tr>)}</tbody>
   </table></div>}
  <InFrontDialog open={inFront} onClose={closeForm} title={correcting&&pending?t("fs.correct")+": "+pending.source.sourceKey:t("fs.registerHead")} icon={correcting?PenLine:Plus} size="wide" lang={lang} busy={busy}>
  {correcting&&banner}
  <ActionError failure={fail} onReload={()=>{closeForm();list.reload();settings.reload();}}/>
  <div className={styles.formGrid}>
   {input("sourceKey",t("fs.key"),48,correcting)}{input("name",t("fs.name"),160)}
   <Field id="fs-domain" label={t("sp.domain")}><select id="fs-domain" className={styles.input} disabled={correcting} value={f.domain} onChange={e=>setF({...f,domain:e.target.value})}>
    <option value="">{t("common.none")}</option>{DOMAINS.map(d=><option key={d} value={d}>{enumLabel(lang,"domain",d)}</option>)}</select></Field>
   {input("ownerRef",t("fs.owner"),120)}{input("contractVersion",t("fs.contract"),5)}{input("requiredFields",t("fs.fields"),400)}
   {input("maxLatenessMinutes",t("fs.lateness"),5)}{input("maxStalenessMinutes",t("fs.staleness"),5)}
  </div>
  <div className={styles.actions}>{correcting
   ?<><ActionButton icon={Check} label={t("fs.resubmit")} busy={busy} reason={confirmWhy} onClick={confirm}/><ActionButton icon={X} label={t("common.cancel")} tone="secondary" onClick={closeForm}/></>
   :<ActionButton icon={Plus} label={t("fs.register")} busy={busy} reason={why} onClick={()=>act(call("POST","sources",{body:contract()}),t("fs.registered"))}/>}</div>
  </InFrontDialog>
  <h3>{t("fs.settings")}</h3>
  <p className={styles.hint}>{t("fs.settingBounds")}</p>
  {settings.phase==="failed"?<FailureView failure={settings.failure!} onRetry={settings.reload}/>:<>
   <div className={styles.formGrid}>{tune("runIntervalSeconds",t("fs.interval"))}{tune("overlapMinutes",t("fs.overlap"))}{tune("batchSize",t("fs.batch"))}{tune("maxPages",t("fs.pages"))}</div>
   <div className={styles.actions}><ActionButton icon={Save} label={t("fs.saveSettings")} busy={busy} reason={setWhy} onClick={saveSettings}/></div></>}
 </section>;
}
