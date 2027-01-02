"use client";
/** The drawn pages of drawing 15 that are not one register: My work (home), Reports, Settings, Notifications and Help. */
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useContext,useEffect,useMemo,useState,type CSSProperties} from "react";
import {Dw15} from "../../drawn/Dw15";
import {printRegister} from "../../print/print-register";
import {showDate,useFacilityProfile,showTime} from "../../../lib/facility-profile";
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {emptyWords} from "../../../lib/app-shell/empty-chart.mjs";
import {bi,fieldLabel,notYoursList,roleWords,type LogLine,type RoleKey} from "../../../lib/identity-and-access/admin-it/model";
import {Bars,Btn,Card,Empty,Head,Ico,Kv,Pill,Timeline,cx,stateText} from "./ui";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {pageHref,pharmacyHref} from "./nav";
import {registersOf,rolesOf} from "./my-work";
import {PHARMACY,useMyWork,useRegisters} from "./use-my-work";
import {useSharedSettings} from "./shared-settings";
import {settingLabel,settingRefusal,settingSections,settingValue,sharedRow,unitWord,type SettingUnit} from "./settings-words";
import {useAdminData} from "./useAdminData";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {m37When,useM37Inbox} from "../../../lib/m37-client";
import {notificationHref} from "../../../lib/notification-links";
import {M37PrefToggles} from "../../notifications/M37PrefToggles";
import {HomeUrgentAlerts,own} from "../../notifications/HomeUrgentAlerts";
import {decideSettings,proposeSettings,readModuleRows,readSettings,saveModuleRow,type ModuleRow,type SettingsChange,type SettingsRead} from "../../../lib/identity-and-access/admin-it/settings";
import {Unsaved} from "../../facility-configuration/under-settings";
import {MODULE_ROWS} from "../../../lib/identity-and-access/admin-it/module-rows.mjs";
import {FieldHelp} from "../../facility-configuration/Explain";
import {RegisterReport,rowInPeriod,useOfficePeriod} from "../../office-reports/OfficeReports";
import {OW} from "../../office-reports/words";
import css from "./admin-it.module.css";
import {DateInput} from "../../ui/DateInput";

/** My work: only what this person can really do, for every part of the job (`profile`), and the way to each record. `job` is the job's own title; without it the drawing's words stand. */
export function HomePage({role,user,profile,job}:{role:RoleKey;user?:string|null;profile?:string|null;job?:readonly [string,string]|null}){
 const roles=rolesOf(role,profile);
 const data=useMyWork(roles),{regs,work,accounts,pharmacy}=data;
 const router=useRouter();
 const statuses=useContext(ViewerAccess);
 const {lang}=data,t=TEXT[lang],fr=lang==="fr";
 const fp=useFacilityProfile() as {timeZone?:string|null;values?:{sealBase64?:string|null;sealMediaType?:string|null}};
 const seal=fp?.values?.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 const read=regs.filter(p=>p!=="onboarding"),readable=read.filter(p=>data.reads[p]?.phase==="ready");
 // A list the service refuses to this job is not a failed read: it is named with who holds it. Every other failure stays "could not be read".
 const refused=regs.filter(p=>data.reads[p]?.phase==="forbidden");
 const failed=(phase?:string)=>!!phase&&!["ready","loading","none","forbidden","off"].includes(phase);
 const unread=read.filter(p=>failed(data.reads[p]?.phase)||(p==="accounts"&&failed(accounts.phase))).length+(pharmacy.shown&&failed(pharmacy.phase)?1:0);
 // A part that is switched off or not installed is no failed read either: it is not available here.
 const unconnected=read.filter(p=>["none","off"].includes(data.reads[p]?.phase??""));
 const first=work.find(x=>x.urgent)??work[0];
 const mine=regs.slice(0,2);
 const go=(p:string)=>router.push(pageHref(p));
 const pharmacyName=fr?"Demandes de la pharmacie":"Requests from the pharmacy";
 const nameOf=(p:string)=>p===PHARMACY?pharmacyName:bi(SPEC.screens[p].n,lang);
 const latest=readable.flatMap(p=>(data.rows[p]??[]).flatMap(r=>r.log.map(l=>({...l,note:r.title||undefined}) as LogLine))).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,6);
 const bars=[PHARMACY,...read].map(p=>[nameOf(p),work.filter(x=>x.page===p).length] as [string,number]).filter(x=>x[1]);
 const loading=read.some(p=>!data.reads[p]||data.reads[p].phase==="loading")||(regs.includes("accounts")&&accounts.phase==="loading")||(pharmacy.shown&&pharmacy.phase==="loading");
 // The lists are read with a cap (50 or 100 rows, bindings.ts). A list that came back exactly at a cap may hold more, so its count is shown
 // as "100+" rather than a number that stops at the cap; the waiting count gets the same "+" when any list it counts may be cut.
 const READ_CAPS=[50,100];
 const full=(p:string)=>READ_CAPS.includes(data.reads[p]?.raws.length??0);
 const atLeast=(n:number,cut:boolean)=>cut&&n>0?n+"+":String(n); // "0+" said nothing: none of the entries read waits
 const waitingCut=readable.some(p=>p!=="accounts"&&full(p));
 // Onboarding holds the same people as Accounts, so the third figure is the next register instead of the same number twice.
 const figures=read.slice(0,pharmacy.shown?2:3);
 const title=job?job[fr?1:0]:roleWords(role,lang);
 return <Dw15 className={css.root}>
  <div className={css.seal} style={seal?({"--hospital-seal":seal} as CSSProperties):undefined}>
   <h1 className="visually-hidden">{fr?"Mon travail":"My work"}</h1>
   <HomeUrgentAlerts lang={lang} href={pageHref("notices")}/>
   <div className="hero"><div className="greet"><span>{t.welcome}</span><b>{user||title}</b><span>{title} · {showDate(new Date().toISOString(),lang,fp?.timeZone??null)}</span></div>
    {first?<Btn primary label={t.nextItem} icon="player-play" onClick={()=>router.push(first.href)}/>:mine[0]&&<Btn primary label={bi(SPEC.screens[mine[0]].n,lang)} icon="player-play" onClick={()=>go(mine[0])}/>}
    {/* Without a next item the first area is the main button already: the two beside it are the next two, never the same one twice. */}
    {(first?mine:regs.slice(1,3)).map(p=><Btn key={p} label={bi(SPEC.screens[p].n,lang)} icon={SPEC.screens[p].icon} onClick={()=>go(p)}/>)}
   </div>
   {refused.length>0&&<p className="note" role="status" data-not-yours="">{t.notYoursLine(notYoursList(refused,lang))}</p>}
   {(unread>0||unconnected.length>0)&&<p className="note" role="status">
    {unread>0&&t.someNotRead(unread)}{unread>0&&unconnected.length>0&&" "}
    {unconnected.length>0&&(fr?unconnected.length+" liste(s) ne sont pas encore disponibles et ne sont pas comptées.":unconnected.length+" list(s) are not available yet and are not counted.")}</p>}
   <div className="cx-kpis">
    <button type="button" className="cx-kpi warn" onClick={()=>first?router.push(first.href):regs[0]&&go(regs[0])}><span><Ico name="clock"/></span><div><small>{t.waitingForMe}</small><b>{loading?"…":atLeast(work.length,waitingCut)}</b></div></button>
    {pharmacy.shown&&<button type="button" className="cx-kpi" onClick={()=>router.push(pharmacyHref())}><span><Ico name="pill"/></span><div><small>{pharmacyName}</small><b>{pharmacy.phase==="ready"?work.filter(x=>x.page===PHARMACY).length:pharmacy.phase==="loading"?"…":t.notRead}</b></div></button>}
    {figures.map(p=>{const ph=data.reads[p]?.phase;return <button key={p} type="button" className="cx-kpi" onClick={()=>go(p)}><span><Ico name={SPEC.screens[p].icon}/></span><div><small>{bi(SPEC.screens[p].n,lang)}</small><b>{ph==="ready"?atLeast((data.rows[p]??[]).length,full(p)):ph==="loading"||!ph?"…":ph==="forbidden"?t.notYours:ph==="off"?(fr?"Pas activé":"Not switched on"):t.notRead}</b></div></button>;})}
   </div>
   <div className="stack">
    <Card title={t.workWaiting}>
     {work.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{t.workWaiting}</caption>
      <thead><tr><th scope="col">{t.what}</th><th scope="col">{t.where}</th><th scope="col">{t.state}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
      <tbody>{[...work].sort((a,b)=>Number(b.urgent)-Number(a.urgent)).slice(0,8).map(x=><tr key={x.page+x.key} className={x.urgent?css.urgRow:undefined}>
       <td data-l={t.what}><div><b>{x.title}</b></div></td>
       <td data-l={t.where}><div>{nameOf(x.page)}</div></td>
       <td data-l={t.state}><div>{"code" in x.state?<Pill code={x.state.code} lang={lang}/>:<span className="pill warn">{bi(x.state.words,lang)}</span>}</div></td>
       <td><div><Btn label={t.open} icon="eye" onClick={()=>router.push(x.href)}/></div></td></tr>)}</tbody></table></div>
      :<Empty text={emptyWords({loading,unread},t,t.nothingWaiting)} icon={loading||unread?"alert-circle":undefined}/>}
    </Card>
    <div className="grid2">
     <Card title={t.byArea}><Bars items={bars} empty={emptyWords({loading,unread},t,t.nothingWaiting)}/></Card>
     {/* These lines come from the lists above; the activity log holds everything, for the jobs that may read it. */}
     <Card title={t.latest} extra={statuses?.["M34.activity"]==="available"&&<Btn label={fr?"Journal d’activité":"Activity log"} icon="history" onClick={()=>router.push("/workforce/activity-log")}/>}><Timeline lines={latest} empty={emptyWords({loading,unread},t,t.nothingRecorded)}/></Card>
    </div>
   </div>
  </div>
 </Dw15>;
}

export function ReportsPage({role,profile}:{role:RoleKey;profile?:string|null}){
 const roles=rolesOf(role,profile),regs=registersOf(roles);
 const data=useRegisters(roles);
 const {lang}=data,t=TEXT[lang],period=useOfficePeriod("all");
 return <Dw15 className={css.root}>
  <Head icon="chart-bar" title={t.reports} sub={t.reportsSub}/>
  <RegisterReport period={period} lang={lang} sources={regs.map(p=>({id:p,name:bi(SPEC.screens[p].n,lang),phase:data.reads[p]?.phase,rows:(data.rows[p]??[]).map(r=>({state:stateText(r.st,lang),at:r.at})),cut:data.reads[p]?.cut}))}>
  <div className="grid3">{regs.map(p=>{
   const s=SPEC.screens[p],ph=data.reads[p]?.phase,rows=data.rows[p]??[],inside=rows.filter(r=>rowInPeriod(r.at,period.range));
   const states=[...new Set(inside.map(r=>r.st))];
   const name=bi(s.n,lang);
   const cols=s.f.slice(0,3);
   return <Card key={p} title={name} extra={<Btn label={t.register} icon="printer" haspopup disabled={ph!=="ready"||!rows.length}
     onClick={()=>printRegister({title:t.registerPaper+" · "+name.toUpperCase(),table:{columns:[...cols.map(c=>fieldLabel(c,lang)),t.state],rows:rows.map(r=>[...cols.map(c=>r.v[c.k]||""),stateText(r.st,lang)])}},lang)}/>}>
    {ph==="ready"?<Bars items={states.map(k=>[stateText(k,lang),inside.filter(r=>r.st===k).length] as [string,number])} empty={period.range?OW[lang].nothing:t.nothingRecorded}/>
     :<Empty text={ph==="loading"||!ph?t.loading:ph==="none"?t.notConnected:ph==="forbidden"?t.notYoursLine(notYoursList([p],lang)):ph==="off"?(lang==="fr"?"Pas activé pour cet hôpital.":"Not switched on for this hospital."):t.notRead} icon="alert-circle"/>}
   </Card>;})}</div>
  </RegisterReport>
 </Dw15>;
}

/** Notifications: the signed-in person's own M37 inbox (When · Message · Priority), with Mark all read and one Mark read per row. */
export function NoticesPage(){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 const inbox=useM37Inbox();
 const router=useRouter();
 const [problem,setProblem]=useState("");
 const fr=lang==="fr";
 const unread=inbox.items.some(x=>!x.read);
 /* Notification settings as drawn: ordinary messages are the person's own M37 delivery choices (saved at once); urgent ones are locked on.
    The same toggles the shared drawn inbox (dashboards/dw/dw-inbox.tsx) uses, so nothing new is built. */
 const [prefs,setPrefs]=useState(false);
 const openNoticeSettings=()=>setPrefs(true);
 if(prefs)return <Dw15 className={css.root}>
  <p className="crumb"><button type="button" className="lnk" onClick={()=>setPrefs(false)}>{t.notices}</button> / {fr?"Réglages":"Settings"}</p>
  <Head icon="settings" title={fr?"Réglages des notifications":"Notification settings"} sub={fr?"Choisissez ce que vous recevez. Effet immédiat.":"Choose what you receive. Changes apply at once."}/>
  <div className="su"><div className="su-body"><section className="cx-card su-panel"><header><h2>{fr?"Messages désactivables":"Messages you can turn off"}</h2></header>
   <M37PrefToggles lang={lang}/></section>
   <section className="cx-card su-panel"><header><h2>{fr?"Messages urgents":"Urgent messages"}</h2></header>
    <div className="su-row"><div><b>{fr?"Messages urgents":"Urgent messages"}</b><small>{fr?"Urgent : toujours actif.":"Urgent: cannot be turned off."}</small></div>
     <span className="su-lock"><Ico name="lock"/>{t.alwaysOn}</span></div></section></div></div>
 </Dw15>;
 return <Dw15 className={css.root}>
  <Head icon="bell" title={t.notices} sub={t.noticesSub} acts={<>
   <Btn label={t.noticeSettings} icon="settings" haspopup onClick={openNoticeSettings}/><Btn label={t.markAllRead} icon="checks" disabled={inbox.phase!=="ready"||!unread}
    onClick={()=>{setProblem("");void inbox.markAll().then(bad=>{if(bad)setProblem(fr?"Certaines notifications n’ont pas pu être marquées comme lues.":"Some notifications could not be marked read.");});}}/></>}/>
  {problem&&<p className="note" role="alert">{problem}</p>}
  <div className="cx-card">{inbox.phase==="ready"&&inbox.items.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{t.notices}</caption>
   <thead><tr><th scope="col">{fr?"Quand":"When"}</th><th scope="col">{fr?"Message":"Message"}</th><th scope="col">{fr?"Priorité":"Priority"}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
   <tbody>{inbox.items.map(n=><tr key={n.id} className={n.urgent?css.urgRow:undefined}>
    <td data-l={fr?"Quand":"When"}><div>{m37When(n.at)}</div></td>
    <td data-l="Message"><div>{n.read?own(n.title,fr,n.ref):<b>{own(n.title,fr,n.ref)}</b>}</div></td>
    <td data-l={fr?"Priorité":"Priority"}><div><span className={cx("pill",n.urgent?"urg":n.read?"rou":"warn")}>{n.urgent?(fr?"Urgent":"Urgent"):n.read?(fr?"Lu":"Read"):(fr?"Nouveau":"New")}</span></div></td>
    <td><div><Btn label={t.open} icon="eye" onClick={()=>router.push(notificationHref(n.id))}/>{!n.read&&<Btn label={fr?"Marquer lu":"Mark read"} icon="checks" onClick={()=>{setProblem("");void inbox.markRead([n.id]).then(bad=>{if(bad)setProblem(fr?"Cette notification n’a pas pu être marquée comme lue.":"This notification could not be marked read.");});}}/>}</div></td></tr>)}</tbody></table></div>
   :<Empty text={inbox.phase==="loading"?t.loading:inbox.phase==="ready"?t.noNotice:inbox.phase==="denied"?(fr?"Vous n’avez pas accès à vos notifications.":"You do not have access to your notifications."):(fr?"Vos notifications n’ont pas pu être lues. Rien n’a été modifié.":"Your notifications could not be read. Nothing was changed.")} icon={inbox.phase==="ready"||inbox.phase==="loading"?"circle-check":"alert-circle"}/>}</div>
 </Dw15>;
}

export function HelpPage({role,profile}:{role:RoleKey;profile?:string|null}){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 return <Dw15 className={css.root}>
  <Head icon="help-circle" title={t.help} sub={t.helpSub}/>
  <Card title={t.commonTasks}><Kv missing="—" rows={registersOf(rolesOf(role,profile)).map(p=>[bi(SPEC.screens[p].n,lang),bi(SPEC.screens[p].sub,lang)] as [string,string])}/></Card>
 </Dw15>;
}

/**
 * The drawing's settings page: section menu, one row per setting, the change waiting for a second person, the reason bar and the history.
 * Values are read from and changed in the identity deployable (staff-signin V434, lib/identity-and-access/admin-it/settings.ts): a setter
 * changes values, gives a reason and sends the change for approval; another setter approves or refuses it. The service checks the person's
 * authority and refuses an approval by the proposer. The backup and offline rows are read from and changed in the services they rule
 * (readModuleRows): they apply at once, with the same reason. A row the store does not keep (the second sign-in step) stays read-only with "—".
 */
/* `only`: one section inside the hospital's settings page, which has the heading and the menu of categories. */
export function SettingsPage({role,only,keyOf={}}:{role:RoleKey;only?:string;/** The registered setting of each row, by drawing key. */keyOf?:Record<string,string>}){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 const fr=lang==="fr";
 const [at,setAt]=useState(only??SPEC.settings[0].id);
 const can=SPEC.setters.includes(role);
 const unit=(u:SettingUnit)=>unitWord(u,lang);
 const store=useSettingsStore();
 const shared=useSharedSettings();
 const me=useCurrentStaff();
 // Unsaved changes by drawing key, the reason typed in the bar, and the last refusal or problem in words.
 const [draft,setDraft]=useState<Record<string,string>>({});
 const [why,setWhy]=useState("");
 const [err,setErr]=useState("");
 const [busy,setBusy]=useState(false);
 /* A save takes some seconds on a slow server: the bar says that it runs, then that it is done, so nobody leaves the page or presses again. */
 const [done,setDone]=useState("");
 const stored=store.phase==="ready"?store.data:null;
 const sections=useMemo(()=>settingSections(stored?.values),[stored?.values]);
 const sec=sections.find(x=>x.id===at)??sections[0];
 const pending=stored?.pending??null;
 const readOnly=!can||!stored||!!pending||busy;
 const n=Object.keys(draft).length;
 // The page around asks before it moves away from changes that are not saved.
 const unsaved=useContext(Unsaved);
 useEffect(()=>{const open=unsaved?.current;if(!open||!n)return;open.add("sign-in");return ()=>{open.delete("sign-in");};},[unsaved,n]);
 const allRows=sections.flatMap(x=>x.rows);
 const label=(k:string)=>settingLabel(k,lang),shown=(k:string,v:string|undefined)=>settingValue(k,v,lang);
 const inForce=(k:string)=>k in MODULE_ROWS?store.rows[k]?.value:stored?.values[k];
 const valueOf=(k:string)=>k in draft?draft[k]:inForce(k);
 // Only values that need the second person make the button say so.
 const asks=n===0||Object.keys(draft).some(k=>!(k in MODULE_ROWS));
 const set=(k:string,v:string)=>{setErr("");setDone("");setDraft(d=>{const x={...d};if(v===(inForce(k)??""))delete x[k];else x[k]=v;return x;});};
 const words=(code:string)=>settingRefusal(code,lang);
 const save=async()=>{
  const bad=Object.entries(draft).find(([k,v])=>{const r=allRows.find(x=>x.k===k);return !String(v).trim()||(r?.type==="number"&&!(Number(v)>=0));});
  if(bad){setErr((fr?"Vérifiez : ":"Check this value: ")+label(bad[0]));return;}
  if(why.trim().length<5){setErr(words("reason_required"));return;}
  setBusy(true);setDone("");
  const wait=stored?.secondPersonRequired===true&&asks;
  // First the values other services keep: what was saved leaves the draft, so a second try sends only the rest.
  const left={...draft};
  let failed="";
  for(const k of Object.keys(draft).filter(x=>x in MODULE_ROWS)){
   const row=store.rows[k];
   const r=row?await saveModuleRow(k,row,draft[k],why.trim()):{ok:false as const,code:"unavailable"};
   if(r.ok||r.code==="stale_version")delete left[k];
   if(!r.ok){failed=label(k)+": "+words(r.code);break;}
  }
  if(!failed&&Object.keys(left).length){
   const r=await proposeSettings(left,why.trim());
   if(r.ok)for(const k of Object.keys(left))delete left[k];else failed=words(r.code);
  }
  setBusy(false);
  setDraft(left);setErr(failed);
  if(!failed){setWhy("");setDone(wait?(fr?"Envoyé pour approbation.":"Sent for approval."):(fr?"Enregistré.":"Saved."));}
  store.reload();
 };
 const decide=async(approve:boolean)=>{
  if(!pending)return;
  setBusy(true);
  const r=await decideSettings(pending.proposalId,approve);
  setBusy(false);
  if(!r.ok){setErr(words(r.code));return;}
  setErr("");store.reload();
 };
 const lines=(c:SettingsChange)=>Object.entries(c.changes).map(([k,x])=>[label(k),shown(k,x.from),shown(k,x.to)] as const);
 const when=(iso?:string)=>iso?showDate(iso,lang)+" "+showTime(iso,{part:"time"}):"";
 const head=only?null:<Head icon="settings" title={t.settings} sub={t.settingsSub}/>;
 // Refused: no row could show a value, so none is drawn. The hospital's other settings are below on the same page.
 if(store.phase==="error"&&(store.code==="forbidden"||store.code==="authority_denied"))return <Dw15 className={css.root}>{head}
  <p className="note" role="note">{fr?"Les réglages de connexion et d’accès sont lus et modifiés par l’administrateur informatique.":"The sign-in and access settings are read and changed by the IT administrator."}</p></Dw15>;
 // With a second person required, the one who proposed the change waits for somebody else.
 const mine=!!pending&&stored?.secondPersonRequired===true&&pending.proposedBy===me;
 return <Dw15 className={css.root}>
  {head}
  {store.phase==="loading"&&<p className="note" role="status">{t.loading}</p>}
  {store.phase==="error"&&<div className="cx-row"><p className="note" role="alert">{fr?"Les paramètres de connexion n’ont pas pu être lus. Rien n’a été modifié. Ils sont relus automatiquement.":"The sign-in settings could not be read. Nothing was changed. They are read again by themselves."}</p><Btn label={t.retry} icon="refresh" onClick={store.reload}/></div>}
  {pending&&<div className="tbb su-wait" role="status"><Ico name="clock"/><div><b>{fr?"Changement en attente d’une seconde personne":"Change waiting for a second person"}</b>
   <span>{data.ctx.who(pending.proposedBy)}{pending.reason?" · "+pending.reason:""}</span>
   <ul>{lines(pending).map(l=><li key={l[0]}>{l[0]}: <s>{l[1]}</s> → <b>{l[2]}</b></li>)}</ul></div>
   {can&&mine&&<span>{words("maker_checker_required")}</span>}
   {can&&!mine&&<><Btn primary label={fr?"Approuver":"Approve"} icon="check" disabled={busy} onClick={()=>void decide(true)}/><Btn label={fr?"Refuser":"Refuse"} icon="x" disabled={busy} onClick={()=>void decide(false)}/></>}</div>}
  <div className={only?css.oneSection+" su":"su"}>{!only&&<nav className="su-nav" aria-label={t.sectionsLabel}>
   {sections.map(x=><button key={x.id} type="button" aria-current={x.id===sec.id} onClick={()=>setAt(x.id)}><Ico name={x.icon}/><span>{bi(x.name,lang)}</span></button>)}
  </nav>}
  <div className="su-body"><section className="cx-card su-panel" aria-label={bi(sec.name,lang)}>{!only&&<header><h2>{bi(sec.name,lang)}</h2></header>}
   {!can&&<p className="su-note"><Ico name="eye"/>{fr?"Lecture seule : votre poste ne permet pas de les modifier.":"You can read these settings. Your job cannot change them."}</p>}
   {sec.rows.map(r=>{
    const name=bi(r.label,lang),other=sharedRow(r.k);
    if(other){
     const at=shared[r.k];
     return <div key={r.k} data-setting-key={keyOf[r.k]} className="su-row"><div><div className={css.nameLine}><b>{name}</b><FieldHelp id={r.k} name={name} locale={lang}/></div><small>{bi(other.note,lang)}</small></div>
      <div className={css.sharedValue}><b>{at.refused?(fr?"Votre poste ne permet pas de le lire.":"Your job cannot read it."):settingValue(r.k,at.value,lang)}</b><Link href={at.href}>{bi(other.link,lang)}</Link></div></div>;
    }
    // A key the store keeps is editable by a setter; the second sign-in step is not kept yet, so it shows "—" and stays off.
    const own=r.k in MODULE_ROWS,kept=own?!!store.rows[r.k]:SETTING_KEYS.includes(r.k);
    const v=kept?valueOf(r.k):undefined;
    const dis=readOnly||!kept||(own&&!store.rows[r.k]?.canEdit);
    return <div key={r.k} data-setting-key={keyOf[r.k]} className={cx("su-row",r.type==="chips"&&"wide_",r.k in draft&&"ch_")}><div><div className={css.nameLine}><b>{name}</b><FieldHelp id={r.k} name={name} locale={lang}/></div><small>{r.help?bi(r.help,lang):own&&!dis?(fr?"S’applique aussitôt enregistré.":"Applies as soon as it is saved."):""}</small></div>
     {r.type==="lock"?<span className="su-lock"><Ico name="lock"/>{t.alwaysOn}</span>
      :r.type==="toggle"?<span className={cx("pill",css.off)}>{fr?"Pas encore disponible":"Not available yet"}</span>
      :r.type==="select"?<select disabled={dis} aria-label={name} value={v??""} onChange={e=>set(r.k,e.target.value)}>{v==null&&<option value="">—</option>}{(r.opts??[]).map(o=><option key={o[0]} value={o[0]}>{fr&&o[2]?o[2]:o[1]}</option>)}</select>
      :<div className="su-in"><DateInput type={r.type==="number"?"number":r.type==="time"?"time":"text"} step={r.k==="off"?"any":undefined} disabled={dis} aria-label={name} value={v??""} onChange={e=>set(r.k,e.target.value)}/>{unit(r.unit)&&<b>{unit(r.unit)}</b>}</div>}
    </div>;})}
  </section>
  {stored&&(stored.log.length>0)&&<section className="cx-card su-log"><h2>{fr?"Historique des changements":"Changes to these settings"}</h2>
   <ul className="tl">{stored.log.map(c=><li key={c.proposalId}><b>{c.approved?(fr?"Approuvé : ":"Approved: "):(fr?"Changement refusé : ":"Refused: ")}{lines(c).map(l=>l[0]+": "+l[2]).join(" · ")} ({c.reason})</b>
    <small>{data.ctx.who(c.proposedBy)} → {data.ctx.who(c.decidedBy)} · {when(c.decidedAt)}</small></li>)}</ul>
   {/* The service sends the 50 most recent; the total says when there are more, so the list is never cut silently. */}
   {stored.logTotal>stored.log.length&&<p className="su-note">{fr?`${stored.log.length} changements les plus récents sur ${stored.logTotal}.`:`The ${stored.log.length} most recent of ${stored.logTotal} changes.`}</p>}
  </section>}
  {can&&stored&&!pending&&<div className={cx("su-bar",n>0&&"on")}><span role="status">{busy?(fr?"Enregistrement…":"Saving…"):n?`${n} ${fr?"changement(s) non enregistré(s)":"unsaved change(s)"}`:done||(fr?"Aucun changement":"No unsaved change")}</span>
   <input value={why} onChange={e=>{setWhy(e.target.value);setErr("");}} maxLength={300} placeholder={fr?"Motif du changement":"Reason for the change"} aria-label={fr?"Motif":"Reason"}/>
   <button type="button" className="button-secondary b" disabled={!n||busy} title={n?undefined:(fr?"Rien à annuler.":"Nothing to discard.")} onClick={()=>{setDraft({});setErr("");}}><Ico name="arrow-back-up"/><span>{t.discard}</span></button>
   <button type="button" className="button-primary b" disabled={!n||busy} title={n?undefined:(fr?"Modifiez d’abord.":"Change something first.")} onClick={()=>void save()}><Ico name="check"/><span>{stored.secondPersonRequired&&asks?t.sendForApproval:(fr?"Enregistrer":"Save changes")}</span></button>
   <p role="alert">{err}</p></div>}
  {can&&pending&&err&&<p role="alert" className="su-note">{err}</p>}
  </div></div>
 </Dw15>;
}
/** The drawing-15 settings store, read once on open and again after each change. */
function useSettingsStore(){
 const [state,setState]=useState<{phase:"loading"}|{phase:"ready";data:SettingsRead}|{phase:"error";code:string}>({phase:"loading"});
 const [rows,setRows]=useState<Record<string,ModuleRow>>({});
 const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;void readModuleRows().then(r=>{if(live)setRows(r);});return ()=>{live=false;};},[tick]);
 useEffect(()=>{let live=true;void readSettings().then(r=>{if(live)setState(r.ok?{phase:"ready",data:r.data}:{phase:"error",code:r.status===403?"forbidden":r.code});});return ()=>{live=false;};},[tick]);
 // A failed read is asked again by itself; settings that were read stay as they are while somebody changes them.
 useAutoRefresh(()=>setTick(x=>x+1),state.phase==="error"&&state.code!=="forbidden"&&state.code!=="authority_denied");
 return {...state,rows,reload:()=>setTick(x=>x+1)} as ({phase:"loading"}|{phase:"ready";data:SettingsRead}|{phase:"error";code:string})&{rows:Record<string,ModuleRow>;reload:()=>void;data?:SettingsRead;code?:string};
}
/** The keys the store keeps (AdminSettingsStore.KEYS in staff-signin). */
const SETTING_KEYS=["lock","try","len","ema","rev","lang","tz","otp","pfx","appr","hrs","unl","rcm","rcs","rci","epr","sp","drv","tpm","ejobs","erh","wit","erjobs"];
