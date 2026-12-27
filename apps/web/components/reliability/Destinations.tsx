"use client";
import {Copy,FolderSync,HardDrive,Network,Power,PowerOff,Server,Globe} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {useState} from "react";
import {ActionButton,ActionError,Badge,FailureView,Loading,Notice,fmtTime,styles,toneFor,useLoad,useRl} from "./ui";
import {call} from "../../lib/reliability/client";
import type {Failure} from "../../lib/reliability/client";
import {errorKey} from "../../lib/reliability/i18n";
import type {Key} from "../../lib/reliability/i18n";
import {WhyDialog} from "../facility-configuration/control-panel/parts";
import {bytes} from "./ServerPanel";

type LastCopy={outcome:string;detail:string|null;copiedAt:string}|null;
type Dest={key:string;kind:"LOCAL_DISK"|"NETWORK_SHARE"|"OFFSITE";label:string;path:string;connected:boolean;enabled:boolean;version:number;sameDiskAsArchive:boolean;backupsHeld:number;lastCopy:LastCopy;freeBytes:number|null;totalBytes:number|null};
type Archive={path:string|null;connected:boolean;freeBytes:number|null;totalBytes:number|null;lastBackupAt:string|null;backupsHeld:number};
type View={archive:Archive;destinations:Dest[]};
const ICON:Record<Dest["kind"],LucideIcon>={LOCAL_DISK:HardDrive,NETWORK_SHARE:Network,OFFSITE:Globe};

/** M40-S03: where backups are stored, how much room is left, when each place last received a copy; turn a place on or off (off with a reason, kept in the audit record) and copy now. The server checks the IT permission and refuses a place that is not connected. */
export function Destinations({refreshKey}:{refreshKey:number}){
 const {t,lang}=useRl();
 const v=useLoad<View>(s=>call<View>("GET","backup-destinations",{signal:s}),[refreshKey]);
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const [off,setOff]=useState<Dest|null>(null);
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const run=async(path:string,body:unknown,ok:(d:Record<string,unknown>)=>string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await call<Record<string,unknown>>("POST",path,{body});
  setBusy(false);
  if(r.ok){setMsg(ok(r.data));v.reload();}else setFail(r);
 };
 /** Turns a place off with its reason. What the server refuses is said in the window, which stays open. */
 const turnOff=async(d:Dest,why:string):Promise<string|void>=>{
  setFail(null);setMsg(null);
  const r=await call("POST",`backup-destinations/${d.key}/choice`,{body:{enabled:false,reason:why}});
  v.reload();
  if(r.ok){setMsg(t("bd.off"));return;}
  const key=errorKey(r.code);
  return key==="err.generic"?t("err.generic",{code:r.code.replace(/[_.\-]+/g," ")}):t(key);
 };
 if(v.phase==="loading"&&!v.data)return <Loading/>;
 if(v.phase==="failed"||!v.data)return <FailureView failure={v.failure!} onRetry={v.reload}/>;
 const a=v.data.archive;
 return <section className={styles.panel} aria-labelledby="bd-h" aria-live="polite">
  <h2 id="bd-h"><FolderSync aria-hidden="true" size={20}/> {t("bd.title")}</h2>
  <p className={styles.hint}>{t("bd.intro")}</p>
  <ul className={styles.hub}>
   <li className={styles.card}>
    <h3><Server aria-hidden="true" size={18}/> {t("bd.archive")}</h3>
    <Badge tone={toneFor(a.connected?"HEALTHY":"DOWN")}>{t(a.connected?"bd.connected":"bd.notConnected")}</Badge>
    <dl>
     <dt>{t("bd.path")}</dt><dd className={styles.mono}>{a.path??"—"}</dd>
     <dt>{t("bd.free")}</dt><dd>{bytes(a.freeBytes)} / {bytes(a.totalBytes)}</dd>
     <dt>{t("bd.held")}</dt><dd>{a.backupsHeld}</dd>
     <dt>{t("bd.last")}</dt><dd>{a.lastBackupAt?fmtTime(lang,a.lastBackupAt):t("bd.never")}</dd>
    </dl>
   </li>
   {v.data.destinations.map(d=>{const Icon=ICON[d.kind];return <li key={d.key} className={styles.card}>
    <h3><Icon aria-hidden="true" size={18}/> {d.label}</h3>
    <p className={styles.hint}>{t(`bd.kind.${d.kind}` as Key)}</p>
    <Badge tone={toneFor(d.connected?"HEALTHY":"DOWN")}>{t(d.connected?"bd.connected":"bd.notConnected")}</Badge>{" "}
    <Badge tone={d.enabled?"ok":"neutral"}>{t(d.enabled?"bd.on":"bd.off")}</Badge>
    {!d.connected&&<p className={styles.hint}>{t("bd.notConnectedHint")}</p>}
    {d.connected&&d.sameDiskAsArchive&&<p className={styles.hint}>{t("bd.sameDisk")}</p>}
    <dl>
     <dt>{t("bd.path")}</dt><dd className={styles.mono}>{d.path}</dd>
     <dt>{t("bd.free")}</dt><dd>{bytes(d.freeBytes)} / {bytes(d.totalBytes)}</dd>
     <dt>{t("bd.held")}</dt><dd>{d.backupsHeld}</dd>
     <dt>{t("bd.lastCopy")}</dt><dd>{d.lastCopy?<><Badge tone={toneFor(d.lastCopy.outcome==="FAILED"?"FAILED":"OK")}>{d.lastCopy.outcome}</Badge> {fmtTime(lang,d.lastCopy.copiedAt)}</>:t("bd.never")}</dd>
    </dl>
    <div className={styles.actions}>
     {d.enabled
      ?<ActionButton label={t("bd.turnOff")} icon={PowerOff} tone="secondary" busy={busy} onClick={()=>setOff(d)}/>
      :<ActionButton label={t("bd.turnOn")} icon={Power} tone="secondary" busy={busy} reason={d.connected?null:t("bd.notConnected")} onClick={()=>void run(`backup-destinations/${d.key}/choice`,{enabled:true},()=>t("bd.on"))}/>}
     <ActionButton label={t("bd.copyNow")} icon={Copy} busy={busy} reason={d.connected?null:t("bd.notConnected")} onClick={()=>void run("backup-copies",{destination:d.key},r=>t("bd.copied",{n:Number(r.copied??0),p:Number(r.alreadyThere??0),f:Number(r.failed??0)}))}/>
    </div>
   </li>;})}
  </ul>
  <p className={styles.hint}>{t("bd.auto")}</p>
  <ActionError failure={fail} onReload={v.reload}/>
  {msg&&<Notice>{msg}</Notice>}
  <WhyDialog open={off!==null} title={tr("Stop the copies to this place?","Arrêter les copies vers cet emplacement ?")} locale={lang} icon={FolderSync} danger confirm={t("bd.turnOff")} onClose={()=>setOff(null)} send={async why=>off?turnOff(off,why):undefined}>
   <p>{off?.label}. {tr("New backups will no longer be copied there. The copies already there stay.","Les nouvelles sauvegardes n’y seront plus copiées. Les copies déjà présentes restent.")}</p>
  </WhyDialog>
 </section>;
}
