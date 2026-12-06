"use client";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";
import Link from "next/link";
import {Download,Link2,Lock,LockOpen,MonitorSmartphone,RefreshCw,RotateCcw,ShieldCheck,Trash2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import QueueVisibility from "./QueueVisibility";
import ConnectionIndicator from "./ConnectionIndicator";
import {ActionButton,Badge,Empty,Field,Notice,fmtTime,styles,toneFor,useOf} from "./ui";
import {call,newKey} from "../../lib/offline/client";
import {bindDevice,forgetBinding,openDevice,readSession,savedBinding} from "../../lib/offline/device";
import type {Device} from "../../lib/offline/device";
import {errorKey,enumLabel} from "../../lib/offline/i18n";
import type {Key} from "../../lib/offline/i18n";
import type {DeviceBinding,QueueEntry,Session,SyncReport} from "../../../../packages/offline-device-sdk/src/index.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Operational view of THIS device's offline queue, mounted on the existing synchronization-status screen (no new route). */
export default function DevicePanel(){
 const {t,lang,online}=useOf();
 const [session,setSession]=useState<Session|null>(null);
 const [blocked,setBlocked]=useState(false);
 const [binding,setBinding]=useState<DeviceBinding|null>(null);
 const [deviceId,setDeviceId]=useState("");
 const [device,setDevice]=useState<Device|null>(null);
 const [entries,setEntries]=useState<QueueEntry[]>([]);
 const [unlocked,setUnlocked]=useState(false);
 const [report,setReport]=useState<SyncReport|null>(null);
 const [suspended,setSuspended]=useState<string|null>(null);
 const [msg,setMsg]=useState<string|null>(null);
 const [err,setErr]=useState<string|null>(null);
 const [confirmWipe,setConfirmWipe]=useState(false);
 const [busy,setBusy]=useState(false);
 const sessionRef=useRef<Session|null>(null);
 const msgFor=(code:string)=>{const k=errorKey(code);return k==="err.generic"?t("err.generic",{code}):t(k);};

 const refresh=useCallback(async(d:Device|null)=>{
  if(!d)return;
  setSuspended(await d.engine.suspendedReason());
  try{setEntries(await d.queue.list());setUnlocked(d.km.unlocked);}catch{setEntries([]);setUnlocked(false);}
 },[]);
 useEffect(()=>{
  let live=true;
  (async()=>{
   const st=await readSession();if(!live)return;
   const s=st.session;setSession(s);setBlocked(st.blocked);sessionRef.current=s;
   const b=savedBinding();setBinding(b);
   if(b){const d=await openDevice(b,()=>sessionRef.current);if(!live)return;setDevice(d);await refresh(d);}
  })();
  return()=>{live=false;};
 },[refresh]);

 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setErr(null);setMsg(null);try{await fn();}catch(e){setErr((e as Error).message);}finally{setBusy(false);}};
 const bind=()=>run(async()=>{
  if(!session)throw new Error("no_session");
  const r=await bindDevice(deviceId.trim(),session);
  if(!r.ok)throw new Error(r.code);
  setBinding(r.binding);const d=await openDevice(r.binding,()=>sessionRef.current);setDevice(d);await refresh(d);setMsg(t("dv.bound"));
 });
 const unlock=()=>run(async()=>{if(!device)return;await device.engine.resume();await device.engine.refreshReference();device.scheduler.start();await refresh(device);});    // automatic sync starts only after a verified unlock
 const refreshRef=()=>run(async()=>{if(!device)return;const ok=await device.engine.refreshReference();if(!ok)throw new Error("fleet_unavailable");setMsg(t("dv.refreshed"));});
 const sync=()=>run(async()=>{if(!device)return;const r=await device.engine.drain();setReport(r);if(r.status==="SUSPENDED"&&r.reason)setErr(r.reason);await refresh(device);});
 const lock=()=>run(async()=>{if(!device)return;device.scheduler.stop();await device.lock();await refresh(device);setMsg(t("dv.locknote"));});
 const wipe=()=>run(async()=>{if(!device)return;device.scheduler.stop();await device.wipe();forgetBinding();setBinding(null);setDevice(null);setEntries([]);setConfirmWipe(false);setMsg(t("dv.wiped"));});
 const exportMeta=()=>run(async()=>{
  if(!device)return;
  const blob=new Blob([JSON.stringify(await device.exportMetadata(),null,1)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="queue-metadata.json";document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);setMsg(t("dv.exported"));
 });
 useEffect(()=>{
  if(!device)return;
  const onOnline=()=>device.scheduler.nudge();
  window.addEventListener("online",onOnline);
  return()=>{window.removeEventListener("online",onOnline);device.scheduler.stop();};
 },[device]);
 const [enroll,setEnroll]=useState({key:"",label:"",user:"",minutes:null as string|null,limit:"200",confirm:false});
 const lease=useFacilityNumber("/api/offline/proxy/facility-settings","device_session_minutes");
 const enrollMinutes=enroll.minutes??(lease===null?"":String(lease));
 const [enrolled,setEnrolled]=useState<{id:string;code:string;expires:string|null;version:number}|null>(null);
 const [vf,setVf]=useState({id:"",code:""});
 const vfWhy=!UUID.test(vf.id)||vf.code.replace(/[-\s]/g,"").length!==10?t("disabled.input"):null;
 const doVerify=()=>run(async()=>{
  const r=await call("POST",`devices/${vf.id}/enrollment-verification`,{body:{verificationCode:vf.code},key:newKey()});
  if(!r.ok)throw new Error(r.code);
  setVf({id:"",code:""});setMsg(t("dv.verified"));
 });
 const doReissue=()=>run(async()=>{
  if(!enrolled)return;
  const r=await call<{enrollment:{verificationCode:string;expiresAt:string|null};version:number}>("POST",`devices/${enrolled.id}/enrollment-reissue`,{body:{expectedVersion:enrolled.version},key:newKey()});
  if(!r.ok)throw new Error(r.code);
  setEnrolled({...enrolled,code:r.data.enrollment.verificationCode,expires:r.data.enrollment.expiresAt,version:r.data.version});setMsg(t("dv.reissued"));
 });
 const setE=(k:keyof typeof enroll)=>(e:{target:{value:string}})=>setEnroll(v=>({...v,[k]:e.target.value}));
 const enrollUser=enroll.user||session?.userId||"";
 const enrollWhy=!session?t("dv.noSession"):!/^[A-Za-z0-9][A-Za-z0-9_.-]{5,63}$/.test(enroll.key)||!enroll.label.trim()||!UUID.test(enrollUser)||!(Number(enrollMinutes)>=5&&Number(enrollMinutes)<=1440)||!(Number(enroll.limit)>=1&&Number(enroll.limit)<=5000)||!enroll.confirm?t("disabled.input"):null;
 const doEnroll=()=>run(async()=>{
  const r=await call<{id:string;version:number;enrollment:{verificationCode:string;expiresAt:string|null}}>("POST","devices",{body:{deviceKey:enroll.key,label:enroll.label.trim(),boundUser:enrollUser,sessionMinutes:Number(enrollMinutes),queueLimit:Number(enroll.limit)},key:newKey()});
  if(!r.ok)throw new Error(r.code);
  setEnrolled({id:r.data.id,code:r.data.enrollment.verificationCode,expires:r.data.enrollment.expiresAt,version:r.data.version});setEnroll(v=>({...v,key:"",label:"",confirm:false}));setMsg(t("dv.enrolled"));
 });
 const noDevice=!device?t("dv.noDevice"):null;

 return <section className={styles.panel} aria-labelledby="dv-h">
  <h2 id="dv-h">{t("dv.title")}</h2>
  <p className={styles.hint}>{t("dv.intro")}</p>
  {!online&&<Notice>{t("dv.offline")}</Notice>}
  <ConnectionIndicator/>
  <h3>{t("dv.session")}</h3>
  {blocked&&<p className={`${styles.banner} ${styles.bannerWarn}`} role="alert">{t("dv.identityBlocked")}</p>}
  {session?<dl className={styles.kv}><dt>{t("dv.user")}</dt><dd className={styles.mono}>{session.userId.slice(0,8)}</dd><dt>{t("dv.scope")}</dt><dd className={styles.mono}>{session.scope.split("/").map(x=>x.slice(0,8)).join(" / ")}</dd>
   <dt>{t("dv.expires")}</dt><dd>{fmtTime(lang,new Date(session.expiresAt).toISOString())}</dd></dl>:<p className={styles.hint}>{t("dv.noSession")}</p>}
  <h3>{t("dv.binding")}</h3>
  {binding?<p><Badge tone="ok">{t("dv.bound")}</Badge> <span className={styles.mono}>{binding.deviceId.slice(0,8)}</span></p>:<p className={styles.hint}>{t("dv.notBound")}</p>}
  {!binding&&<><Field id="dv-id" label={t("dv.deviceId")}><input id="dv-id" className={`${styles.input} ${styles.mono}`} value={deviceId} onChange={e=>setDeviceId(e.target.value.trim())}/></Field>
   <div className={styles.actions}><ActionButton label={t("dv.verify")} icon={Link2} busy={busy} reason={!session?t("dv.noSession"):!UUID.test(deviceId)?t("disabled.input"):null} onClick={bind}/></div></>}
  {suspended&&<p className={`${styles.banner} ${styles.bannerWarn}`} role="status">{t("dv.suspended",{reason:suspended})}</p>}
  {device&&<p role="status">{unlocked?t("dv.unlocked"):t("dv.locked")}</p>}
  <div className={styles.actions}>
   <ActionButton label={t("dv.unlock")} icon={LockOpen} tone="secondary" busy={busy} reason={noDevice??(unlocked?t("dv.unlocked"):!session?t("dv.noSession"):null)} onClick={unlock}/>
   <ActionButton label={t("dv.refresh")} icon={RefreshCw} tone="secondary" busy={busy} reason={noDevice??(unlocked?null:t("dv.locked"))} onClick={refreshRef}/>
   <ActionButton label={t("dv.syncNow")} icon={RefreshCw} busy={busy} reason={noDevice??(unlocked?null:t("dv.locked"))} onClick={sync}/>
   <ActionButton label={t("dv.lock")} icon={Lock} tone="secondary" busy={busy} reason={noDevice??(unlocked?null:t("dv.locked"))} onClick={lock}/>
   <ActionButton label={t("dv.export")} icon={Download} tone="secondary" busy={busy} reason={noDevice??(unlocked?null:t("dv.locked"))} onClick={exportMeta}/>
  </div>
  {report&&<p role="status">{t("dv.report",{sent:report.sent,pendingDomain:report.pendingDomain,applied:report.applied,duplicate:report.duplicate,conflicted:report.conflicted,denied:report.denied,expired:report.expired,requeued:report.requeued})}{report.delayMs?` ${t("dv.retry",{s:Math.ceil(report.delayMs/1000)})}`:""}</p>}
  <h3>{t("dv.enroll")}</h3>
  <p className={styles.hint}>{t("dv.enrollNote")}</p>
  <div className={styles.formGrid}>
   <Field id="en-key" label={t("dv.enrollKey")}><input id="en-key" className={styles.input} value={enroll.key} onChange={setE("key")}/></Field>
   <Field id="en-label" label={t("dv.enrollLabel")}><input id="en-label" className={styles.input} maxLength={120} value={enroll.label} onChange={setE("label")}/></Field>
   <Field id="en-user" label={t("dv.enrollUser")}><input id="en-user" className={`${styles.input} ${styles.mono}`} placeholder={session?.userId??""} value={enroll.user} onChange={e=>setEnroll(v=>({...v,user:e.target.value.trim()}))}/></Field>
   <Field id="en-min" label={t("dv.enrollMinutes")}><input id="en-min" inputMode="numeric" className={styles.input} value={enrollMinutes} onChange={setE("minutes")}/></Field>
   <Field id="en-lim" label={t("dv.enrollLimit")}><input id="en-lim" inputMode="numeric" className={styles.input} value={enroll.limit} onChange={setE("limit")}/></Field>
   <label className={styles.checkRow}><input type="checkbox" checked={enroll.confirm} onChange={e=>setEnroll(v=>({...v,confirm:e.target.checked}))}/> {t("dv.enrollConfirm")}</label>
  </div>
  <div className={styles.actions}><ActionButton label={t("dv.enrollAction")} icon={MonitorSmartphone} busy={busy} reason={enrollWhy} onClick={doEnroll}/></div>
  {enrolled&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">
   <p>{t("dv.enrolledId")}: <span className={styles.mono}>{enrolled.id}</span></p>
   <p><strong>{t("dv.codeTitle")}</strong>: <span className={styles.mono}>{enrolled.code}</span></p>
   <p className={styles.hint}>{t("dv.codeNote")}{enrolled.expires?` ${t("dv.codeExpires")} ${fmtTime(lang,enrolled.expires)}.`:""}</p>
   <div className={styles.actions}><ActionButton label={t("dv.reissue")} icon={RotateCcw} tone="secondary" busy={busy} reason={null} onClick={doReissue}/></div>
  </div>}
  <h3>{t("dv.verifyTitle")}</h3>
  <p className={styles.hint}>{t("dv.verifyNote")}</p>
  <div className={styles.formGrid}>
   <Field id="vf-id" label={t("dv.verifyDeviceId")}><input id="vf-id" className={`${styles.input} ${styles.mono}`} value={vf.id} onChange={e=>setVf(v=>({...v,id:e.target.value.trim()}))}/></Field>
   <Field id="vf-code" label={t("dv.verifyCode")}><input id="vf-code" autoComplete="off" className={`${styles.input} ${styles.mono}`} maxLength={12} value={vf.code} onChange={e=>setVf(v=>({...v,code:e.target.value}))}/></Field>
  </div>
  <div className={styles.actions}><ActionButton label={t("dv.verifyAction")} icon={ShieldCheck} busy={busy} reason={vfWhy} onClick={doVerify}/></div>
  <h3>{t("dv.queue")}</h3>
  <QueueVisibility device={device} entries={entries} onChanged={()=>refresh(device)}/>
  <h3>{t("dv.wipe")}</h3>
  <p className={styles.hint}>{t("dv.wipeWarn")}</p>
  <label className={styles.checkRow}><input type="checkbox" checked={confirmWipe} onChange={e=>setConfirmWipe(e.target.checked)}/> {t("dv.wipeWarn")}</label>
  <div className={styles.actions}><ActionButton label={t("dv.wipe")} icon={Trash2} tone="danger" busy={busy} reason={noDevice??(confirmWipe?null:t("disabled.input"))} onClick={wipe}/></div>
  {err&&<p className={`${styles.banner} ${styles.bannerDanger}`} role="alert">{msgFor(err)}</p>}
  {msg&&<Notice>{msg}</Notice>}
 </section>;
}
