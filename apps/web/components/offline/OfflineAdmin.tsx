"use client";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {useState} from "react";
import {Check,Clock,Eraser,FilePlus,LogOut,Replace,Upload,X} from "lucide-react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,fmtTime,styles,toneFor,useOf,useLoad,humanize} from "./ui";
import {call,newKey,UUID_RE} from "../../lib/offline/client";
import type {Failure} from "../../lib/offline/client";
import {enumLabel} from "../../lib/offline/i18n";

type Contract={id:string;operationType:string;recordType:string;ownerDomain:string;status:string;version:number};
type Device={id:string;label:string;status:string;version:number;eraseRequestedAt?:string|null};
const KEY=/^[a-z][a-z0-9_.-]{1,63}$/;
const OP=/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*$/;
const DEVICE_KEY=/^[A-Za-z0-9][A-Za-z0-9_.-]{5,63}$/;
const num=(v:string,min:number,max:number)=>/^[0-9]{1,5}$/.test(v)&&Number(v)>=min&&Number(v)<=max;

/** Offline contracts, authoritative heads and device lifecycle. The service enforces every permission, independence rule and device binding. */
export default function OfflineAdmin(){
 const {t,lang}=useOf();
 const contracts=useLoad<Contract[]>(s=>call("GET","contracts",{signal:s}),[]);
 const devices=useLoad<Device[]>(s=>call("GET","devices",{signal:s}),[]);
 const erasures=useLoad<Device[]>(s=>call("GET","devices/pending-erasures",{signal:s}),[]);
 const [op,setOp]=useState("");const [rec,setRec]=useState("");const [domain,setDomain]=useState("");const [allowed,setAllowed]=useState(false);const [gate,setGate]=useState(false);const [merge,setMerge]=useState(false);const [age,setAge]=useState("");
 const [hRec,setHRec]=useState("");const [hKey,setHKey]=useState("");const [hOwner,setHOwner]=useState("");const [hHash,setHHash]=useState("");
 const [pick,setPick]=useState("");const [minutes,setMinutes]=useState("");
 const [replacementKey,setReplacementKey]=useState("");const [newUser,setNewUser]=useState("");const [label,setLabel]=useState("");const [queue,setQueue]=useState("");const [reason,setReason]=useState("");
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const device=devices.data?.find(d=>d.id===pick);
 const reload=()=>{contracts.reload();devices.reload();erasures.reload();};
 const act=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);
  if(r.ok){setMsg(done);reload();}else setFail(r);
 };
 const contractWhy=!OP.test(op)||!KEY.test(rec)||!domain.trim()?t("disabled.input"):!num(age,1,43200)?t("ad.ageBounds"):null;
 const create=()=>act(call("POST","contracts",{body:{operationType:op,recordType:rec,ownerDomain:domain.trim(),offlineAllowed:allowed,requiresSafetyGate:gate,mergeable:merge,maxQueueAgeMinutes:Number(age)},key:newKey()}),t("ad.contractDrafted"));
 const decide=(c:Contract,approve:boolean)=>act(call("POST",`contracts/${c.id}/decision`,{body:{expectedVersion:c.version,approve},key:newKey()}),approve?t("ad.contractApproved"):t("ad.contractRejected"));
 const headWhy=!KEY.test(hRec)||!hKey.trim()||!UUID_RE.test(hOwner)||hHash.trim().length<8?t("disabled.input"):null;
 const head=()=>act(call("POST","heads",{body:{recordType:hRec,recordKey:hKey.trim(),ownerRef:hOwner,headHash:hHash.trim()},key:newKey()}),t("ad.headPublished"));
 const needDevice=!device?t("disabled.select"):null;
 const renewWhy=needDevice??(!num(minutes,5,1440)?t("ad.minutesBounds"):null);
 const renew=()=>device&&act(call("POST",`devices/${device.id}/session-renewal`,{body:{expectedVersion:device.version,sessionMinutes:Number(minutes)},key:newKey()}),t("ad.renewed"));
 const logout=()=>device&&act(call("POST",`devices/${device.id}/logout`,{body:{},key:newKey()}),t("ad.loggedOut"));
 const erase=()=>device&&act(call("POST",`devices/${device.id}/erase-confirmation`,{body:{},key:newKey()}),t("ad.eraseConfirmed"));
 const replaceWhy=needDevice??(!DEVICE_KEY.test(replacementKey)||!UUID_RE.test(newUser)||!label.trim()?t("disabled.input"):!num(minutes,5,1440)||!num(queue,1,5000)?t("ad.minutesBounds"):reason.trim().length<5?t("ad.reasonNeeded"):null);
 const replace=()=>device&&act(call("POST",`devices/${device.id}/replacement`,{body:{expectedVersion:device.version,newDeviceKey:replacementKey,newUser,label:label.trim(),sessionMinutes:Number(minutes),queueLimit:Number(queue),reason:reason.trim()},key:newKey()}),t("ad.replaced"));
 return <section className={styles.panel} aria-labelledby="ad-h">
  <h2 id="ad-h">{t("ad.title")}</h2>
  <p className={styles.hint}>{t("ad.intro")}</p>
  <ActionError failure={fail} onReload={reload}/>
  {msg&&<Notice>{msg}</Notice>}
  <h3>{t("ad.contracts")}</h3>
  {contracts.phase==="loading"&&!contracts.data?<Loading/>:contracts.phase==="failed"||!contracts.data?<FailureView failure={contracts.failure!} onRetry={contracts.reload}/>:
   contracts.data.length===0?<Empty message="ad.noContracts" hint={false}/>:
   <div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
    <thead><tr><th>{t("ad.operation")}</th><th>{t("ad.recordType")}</th><th>{t("ad.domain")}</th><th>{t("common.status")}</th><th>{t("common.actions")}</th></tr></thead>
    <tbody>{contracts.data.map(c=><tr key={c.id}><td>{humanize(c.operationType)}</td><td>{humanize(c.recordType)}</td><td>{humanize(c.ownerDomain)}</td>
     <td><Badge tone={toneFor(c.status)}>{enumLabel(lang,"contract",c.status)}</Badge></td>
     <td>{c.status==="DRAFT"&&<span className={styles.actions}><ActionButton label={t("ad.approve")} icon={Check} busy={busy} onClick={()=>decide(c,true)}/><ActionButton label={t("ad.reject")} icon={X} tone="danger" busy={busy} onClick={()=>decide(c,false)}/></span>}</td></tr>)}</tbody>
   </table></div>}
  <div className={styles.formGrid}>
   <Field id="ad-op" label={t("ad.operation")} hint={t("ad.operationHint")}><input id="ad-op" className={styles.input} maxLength={80} value={op} onChange={e=>setOp(e.target.value)}/></Field>
   <Field id="ad-rt" label={t("ad.recordType")}><input id="ad-rt" className={styles.input} maxLength={64} value={rec} onChange={e=>setRec(e.target.value)}/></Field>
   <Field id="ad-dm" label={t("ad.domain")}><input id="ad-dm" className={styles.input} maxLength={64} value={domain} onChange={e=>setDomain(e.target.value)}/></Field>
   <Field id="ad-ag" label={t("ad.maxAge")} hint={t("ad.ageBounds")}><input id="ad-ag" inputMode="numeric" className={styles.input} value={age} onChange={e=>setAge(e.target.value)}/></Field>
   <label className={styles.check} htmlFor="ad-al"><input id="ad-al" type="checkbox" checked={allowed} onChange={e=>setAllowed(e.target.checked)}/>{t("ad.offlineAllowed")}</label>
   <label className={styles.check} htmlFor="ad-gt"><input id="ad-gt" type="checkbox" checked={gate} onChange={e=>setGate(e.target.checked)}/>{t("ad.safetyGate")}</label>
   <label className={styles.check} htmlFor="ad-mg"><input id="ad-mg" type="checkbox" checked={merge} onChange={e=>setMerge(e.target.checked)}/>{t("ad.mergeable")}</label>
  </div>
  <div className={styles.actions}><ActionButton label={t("ad.createContract")} icon={FilePlus} busy={busy} reason={contractWhy} onClick={create}/></div>
  <h3>{t("ad.heads")}</h3>
  <p className={styles.hint}>{t("ad.headsHint")}</p>
  <div className={styles.formGrid}>
   <Field id="ad-hr" label={t("ad.recordType")}><input id="ad-hr" className={styles.input} maxLength={64} value={hRec} onChange={e=>setHRec(e.target.value)}/></Field>
   <Field id="ad-hk" label={t("ad.recordKey")}><input id="ad-hk" className={styles.input} maxLength={120} value={hKey} onChange={e=>setHKey(e.target.value)}/></Field>
   <Field id="ad-ho" label={t("ad.owner")}><input id="ad-ho" className={styles.input} value={hOwner} onChange={e=>setHOwner(e.target.value)}/></Field>
   <Field id="ad-hh" label={t("ad.hash")}><input id="ad-hh" className={styles.input} maxLength={128} value={hHash} onChange={e=>setHHash(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton label={t("ad.publishHead")} icon={Upload} busy={busy} reason={headWhy} onClick={head}/></div>
  <h3>{t("ad.deviceLifecycle")}</h3>
  {devices.phase==="failed"?<FailureView failure={devices.failure!} onRetry={devices.reload}/>:
  <div className={styles.formGrid}>
   <Field id="ad-dv" label={t("ad.device")} wide><select id="ad-dv" className={styles.input} value={pick} onChange={e=>setPick(e.target.value)}><option value="">{t("common.none")}</option>
    {(devices.data??[]).map(d=><option key={d.id} value={d.id}>{d.label} · {enumLabel(lang,"device",d.status)}</option>)}</select></Field>
   <Field id="ad-mn" label={t("ad.sessionMinutes")} hint={t("ad.minutesBounds")}><input id="ad-mn" inputMode="numeric" className={styles.input} value={minutes} onChange={e=>setMinutes(e.target.value)}/></Field>
  </div>}
  <div className={styles.actions}>
   <ActionButton label={t("ad.renew")} icon={Clock} busy={busy} reason={renewWhy} onClick={renew}/>
   <ActionButton label={t("ad.logout")} icon={LogOut} tone="secondary" busy={busy} reason={needDevice} onClick={logout}/>
   <ActionButton label={t("ad.erase")} icon={Eraser} tone="secondary" busy={busy} reason={needDevice} onClick={erase}/>
  </div>
  <div className={styles.formGrid}>
   <Field id="ad-nk" label={t("ad.newDeviceKey")}><input id="ad-nk" className={styles.input} maxLength={64} value={replacementKey} onChange={e=>setReplacementKey(e.target.value)}/></Field>
   <Field id="ad-nu" label={t("ad.newUser")}><input id="ad-nu" className={styles.input} value={newUser} onChange={e=>setNewUser(e.target.value)}/></Field>
   <Field id="ad-lb" label={t("ad.label")}><input id="ad-lb" className={styles.input} maxLength={120} value={label} onChange={e=>setLabel(e.target.value)}/></Field>
   <Field id="ad-qu" label={t("ad.queueLimit")}><input id="ad-qu" inputMode="numeric" className={styles.input} value={queue} onChange={e=>setQueue(e.target.value)}/></Field>
   <Field id="ad-rs" label={t("ad.reason")} wide><input id="ad-rs" className={styles.input} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton label={t("ad.replace")} icon={Replace} tone="danger" busy={busy} reason={replaceWhy} onClick={replace}/></div>
  <h3>{t("ad.pendingErasures")}</h3>
  {erasures.phase==="loading"&&!erasures.data?<Loading/>:erasures.phase==="failed"||!erasures.data?<FailureView failure={erasures.failure!} onRetry={erasures.reload}/>:
   erasures.data.length===0?<Empty message="ad.noErasures" hint={false}/>:
   <ul>{erasures.data.map(d=><li key={d.id}>{d.label} · {fmtTime(lang,d.eraseRequestedAt)}</li>)}</ul>}
  <ModuleSettingsPanel base="/api/offline/proxy/facility-settings" lang={lang}/>
 </section>;
}
