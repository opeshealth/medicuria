"use client";
/** The drawn pages of drawing 15 that are not one register: My work (home), Reports, Settings, Notifications and Help. */
import {useRouter} from "next/navigation";
import {useMemo,useState,type CSSProperties} from "react";
import {Dw15} from "../../drawn/Dw15";
import {usePreview} from "../../drawn-support/DualPreview";
import {showDate,useFacilityProfile} from "../../../lib/facility-profile";
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {actsFor,bi,fieldLabel,isDone,registersFor,roleWords,type LogLine,type RoleKey,type Row} from "../../../lib/identity-and-access/admin-it/model";
import {Bars,Btn,Card,Empty,Head,Ico,Kv,NotConnected,Pill,Timeline,cx,stateText} from "./ui";
import {pageHref} from "./nav";
import {useAdminData} from "./useAdminData";
import {m37When,useM37Inbox} from "../../../lib/m37-client";
import {M37PrefToggles} from "../../notifications/M37PrefToggles";
import css from "./admin-it.module.css";

export function HomePage({role,user}:{role:RoleKey;user?:string|null}){
 const regs=registersFor(role);
 const data=useAdminData(regs);
 const router=useRouter();
 const {lang}=data,t=TEXT[lang];
 const fp=useFacilityProfile() as {values?:{sealBase64?:string|null;sealMediaType?:string|null}};
 const seal=fp?.values?.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 const readable=regs.filter(p=>data.reads[p]?.phase==="ready");
 const unread=regs.filter(p=>{const ph=data.reads[p]?.phase;return ph&&ph!=="ready"&&ph!=="loading"&&ph!=="none";});
 const unconnected=regs.filter(p=>data.reads[p]?.phase==="none");
 const todo=readable.flatMap(p=>(data.rows[p]??[]).filter(r=>actsFor(SPEC.screens[p],r,role).length&&!isDone(r.st)).map(r=>[p,r] as [string,Row]));
 const first=todo.find(([,r])=>r.urgent)??todo[0];
 const mine=regs.slice(0,2);
 const go=(p:string,r?:Row)=>router.push(pageHref(p,r?.key));
 const latest=readable.flatMap(p=>(data.rows[p]??[]).flatMap(r=>r.log.map(l=>({...l,note:r.title||undefined}) as LogLine))).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,6);
 const bars=readable.map(p=>[bi(SPEC.screens[p].n,lang),todo.filter(x=>x[0]===p).length] as [string,number]).filter(x=>x[1]);
 const loading=regs.some(p=>!data.reads[p]||data.reads[p].phase==="loading");
 return <Dw15 className={css.root}>
  <div className={css.seal} style={seal?({"--hospital-seal":seal} as CSSProperties):undefined}>
   <h1 className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
   <div className="hero"><div className="greet"><span>{t.welcome}</span><b>{user||roleWords(role,lang)}</b><span>{roleWords(role,lang)} · {showDate(new Date().toISOString(),lang)}</span></div>
    {first?<Btn primary label={t.nextItem} icon="player-play" onClick={()=>go(first[0],first[1])}/>:mine[0]&&<Btn primary label={bi(SPEC.screens[mine[0]].n,lang)} icon="player-play" onClick={()=>go(mine[0])}/>}
    {mine.map(p=><Btn key={p} label={bi(SPEC.screens[p].n,lang)} icon={SPEC.screens[p].icon} onClick={()=>go(p)}/>)}
   </div>
   {(unread.length>0||unconnected.length>0)&&<p className="note" role="status">
    {unread.length>0&&t.someNotRead(unread.length)}{unread.length>0&&unconnected.length>0&&" "}
    {unconnected.length>0&&(lang==="fr"?unconnected.length+" liste(s) ne sont pas encore connectées et ne sont pas comptées.":unconnected.length+" list(s) are not connected yet and are not counted.")}</p>}
   <div className="cx-kpis">
    <button type="button" className="cx-kpi warn" onClick={()=>first?go(first[0],first[1]):regs[0]&&go(regs[0])}><span><Ico name="clock"/></span><div><small>{t.waitingForMe}</small><b>{loading?"…":todo.length}</b></div></button>
    {regs.slice(0,3).map(p=>{const ph=data.reads[p]?.phase;return <button key={p} type="button" className="cx-kpi" onClick={()=>go(p)}><span><Ico name={SPEC.screens[p].icon}/></span><div><small>{bi(SPEC.screens[p].n,lang)}</small><b>{ph==="ready"?(data.rows[p]??[]).length:ph==="loading"||!ph?"…":t.notRead}</b></div></button>;})}
   </div>
   <div className="stack">
    <Card title={t.workWaiting}>
     {todo.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{t.workWaiting}</caption>
      <thead><tr><th scope="col">{t.what}</th><th scope="col">{t.where}</th><th scope="col">{t.state}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
      <tbody>{todo.slice(0,8).map(([p,r])=><tr key={p+r.key} className={r.urgent?css.urgRow:undefined}>
       <td data-l={t.what}><div><b>{r.title||r.v[SPEC.screens[p].f[0].k]||"—"}</b></div></td>
       <td data-l={t.where}><div>{bi(SPEC.screens[p].n,lang)}</div></td>
       <td data-l={t.state}><div><Pill code={r.st} lang={lang}/></div></td>
       <td><div><Btn label={t.open} icon="eye" onClick={()=>go(p,r)}/></div></td></tr>)}</tbody></table></div>
      :<Empty text={loading?t.loading:t.nothingWaiting}/>}
    </Card>
    <div className="grid2">
     <Card title={t.byArea}><Bars items={bars} empty={t.nothingYet}/></Card>
     <Card title={t.latest}><Timeline lines={latest} empty={t.nothingYet}/></Card>
    </div>
   </div>
  </div>
 </Dw15>;
}

export function ReportsPage({role}:{role:RoleKey}){
 const regs=registersFor(role);
 const data=useAdminData(regs);
 const preview=usePreview(data.lang);
 const {lang}=data,t=TEXT[lang];
 return <Dw15 className={css.root}>
  <Head icon="chart-bar" title={t.reports} sub={t.reportsSub}/>
  <div className="grid3">{regs.map(p=>{
   const s=SPEC.screens[p],ph=data.reads[p]?.phase,rows=data.rows[p]??[];
   const states=[...new Set(rows.map(r=>r.st))];
   const name=bi(s.n,lang);
   const cols=s.f.slice(0,3);
   return <Card key={p} title={name} extra={undefined}>
    {ph==="ready"?<Bars items={states.map(k=>[stateText(k,lang),rows.filter(r=>r.st===k).length] as [string,number])} empty={t.nothingYet}/>
     :<Empty text={ph==="loading"||!ph?t.loading:ph==="none"?t.notConnected:t.notRead} icon="alert-circle"/>}
    <div className="cx-row"><Btn label={t.register} icon="printer" haspopup disabled={ph!=="ready"||!rows.length}
     onClick={()=>preview.open({title:t.registerPaper+" · "+name.toUpperCase(),table:{columns:[...cols.map(c=>fieldLabel(c,lang)),t.state],rows:rows.map(r=>[...cols.map(c=>r.v[c.k]||""),stateText(r.st,lang)])}})}/></div>
   </Card>;})}</div>
  {preview.node}
 </Dw15>;
}

/** Notifications: the signed-in person's own M37 inbox (When · Message · Priority), with Mark all read and one Mark read per row. */
export function NoticesPage(){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 const inbox=useM37Inbox();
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
    <td data-l="Message"><div>{n.read?n.title:<b>{n.title}</b>}</div></td>
    <td data-l={fr?"Priorité":"Priority"}><div><span className={cx("pill",n.urgent?"urg":n.read?"rou":"warn")}>{n.urgent?(fr?"Urgent":"Urgent"):n.read?(fr?"Lu":"Read"):(fr?"Nouveau":"New")}</span></div></td>
    <td><div>{!n.read&&<Btn label={fr?"Marquer lu":"Mark read"} icon="eye" onClick={()=>void inbox.ack(n.id).then(()=>inbox.reload())}/>}</div></td></tr>)}</tbody></table></div>
   :<Empty text={inbox.phase==="loading"?t.loading:inbox.phase==="ready"?t.noNotice:inbox.phase==="denied"?(fr?"Vous n’avez pas accès à vos notifications.":"You do not have access to your notifications."):(fr?"Vos notifications n’ont pas pu être lues. Rien n’a été modifié.":"Your notifications could not be read. Nothing was changed.")} icon={inbox.phase==="ready"||inbox.phase==="loading"?"circle-check":"alert-circle"}/>}</div>
 </Dw15>;
}

export function HelpPage({role}:{role:RoleKey}){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 return <Dw15 className={css.root}>
  <Head icon="help-circle" title={t.help} sub={t.helpSub}/>
  <Card title={t.commonTasks}><Kv missing="—" rows={registersFor(role).map(p=>[bi(SPEC.screens[p].n,lang),bi(SPEC.screens[p].sub,lang)] as [string,string])}/></Card>
 </Dw15>;
}

/** The drawing's settings page: section menu, one row per setting. No setting store sits behind it yet, so no value is shown and nothing is saved. */
export function SettingsPage({role}:{role:RoleKey}){
 const data=useAdminData([]);
 const {lang}=data,t=TEXT[lang];
 const [at,setAt]=useState(SPEC.settings[0].id);
 const sec=SPEC.settings.find(x=>x.id===at)??SPEC.settings[0];
 const can=SPEC.setters.includes(role);
 const why=t.settingsNote;
 const unit=(u:SettingUnit)=>u?(typeof u==="string"?u:bi(u,lang)):"";
 const sections=useMemo(()=>SPEC.settings,[]);
 // No setting store sits behind this page yet (see settingsNote), so nothing is edited here and there is never an unsaved change.
 const n=0;
 return <Dw15 className={css.root}>
  <Head icon="settings" title={t.settings} sub={t.settingsSub}/>
  <NotConnected lang={lang} text={t.notConnectedStep} why={why}/>
  <div className="su"><nav className="su-nav" aria-label={t.sectionsLabel}>
   {sections.map(x=><button key={x.id} type="button" aria-current={x.id===sec.id} onClick={()=>setAt(x.id)}><Ico name={x.icon}/><span>{bi(x.name,lang)}</span></button>)}
  </nav>
  <div className="su-body"><section className="cx-card su-panel"><header><h2>{bi(sec.name,lang)}</h2></header>
   {!can&&<p className="su-note"><Ico name="eye"/>{lang==="fr"?"Lecture seule : votre poste ne permet pas de les modifier.":"You can read these settings. Your job cannot change them."}</p>}
   {sec.rows.map(r=>{
    const label=bi(r.label,lang);
    // The stored value of this setting. None is read yet, so an on/off setting shows "—" rather than claiming Off.
    const value=undefined as boolean|undefined;
    return <div key={r.k} className={cx("su-row",r.type==="chips"&&"wide_")}><div><b>{label}</b><small>{r.help?bi(r.help,lang):""}</small></div>
     {r.type==="lock"?<span className="su-lock"><Ico name="lock"/>{t.alwaysOn}</span>
      :r.type==="toggle"?<label className="su-sw"><input type="checkbox" disabled checked={value===true} aria-label={label}/><span/><em>{value===true?t.on:value===false?t.off:"—"}</em></label>
      :r.type==="select"?<select disabled aria-label={label}><option value="">—</option>{(r.opts??[]).map(o=><option key={o[0]} value={o[0]}>{o[1]}</option>)}</select>
      :<div className="su-in"><input type={r.type==="number"?"number":r.type==="time"?"time":"text"} disabled aria-label={label}/>{unit(r.unit)&&<b>{unit(r.unit)}</b>}</div>}
    </div>;})}
  </section>
  {can&&<div className="su-bar"><span>{n?`${n} ${lang==="fr"?"changement(s) non enregistré(s)":"unsaved change(s)"}`:(lang==="fr"?"Aucun changement":"No unsaved change")}</span>
   <button type="button" className="button-secondary b" disabled><Ico name="arrow-back-up"/><span>{t.discard}</span></button>
   <button type="button" className="button-primary b" disabled title={why}><Ico name="check"/><span>{t.sendForApproval}</span></button></div>}
  </div></div>
 </Dw15>;
}
type SettingUnit=string|readonly [string,string]|undefined;
