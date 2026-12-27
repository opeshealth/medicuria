"use client";
/** The shared pages of 19-health-programmes besides the registers: My work, Reports, Notifications, Help and Settings. */
import Link from "next/link";
import {useMemo,useState} from "react";
import {CheckCheck,Eye,Play,Printer,Settings as SettingsIcon,Clock} from "lucide-react";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {SPEC as DRAWN_SPEC} from "../../../lib/programmes/drawn/spec.generated.ts";
import {connectorOf,stateLabel,type Item} from "../../../lib/programmes/drawn/connectors.ts";
import {dayText,pick,showValue,stepsFor,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {canSetUp,hrefOf,menuOf,roleLabel,type RoleId} from "../../../lib/programmes/drawn/routes.ts";
import {W} from "../../../lib/programmes/drawn/words";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showDate,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {m37When,useM37Inbox} from "../../../lib/m37-client";
import {usePreview} from "../../drawn-support/DualPreview";
import {iconOf} from "./icons";
import {Bars,Card,Empty,Head,Kv,NotConnected,Pill,Timeline,cx} from "./parts";
import {Frame} from "./Frame";
import {registerDoc} from "./docs";
import {NotAllowed} from "./Register";
import {FollowUpRefused,MissedVisits} from "../LongFollowUp";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {useMultiRead} from "./useRead";
import {caseChoices,caseWords,isCaseField} from "../../../lib/programmes/drawn/cases.ts";
import {isPatientField} from "../../../lib/programmes/drawn/hospital-orders.ts";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {sortUnread} from "../../../lib/programmes/drawn/rights.ts";
import {NEXT,pressHref} from "../../drawn-support/one-press";
import {RegisterReport,rowInPeriod,useOfficePeriod} from "../../office-reports/OfficeReports";
import {OW} from "../../office-reports/words";
import css from "./drawn.module.css";
import {emptyWords} from "../../../lib/app-shell/empty-chart.mjs";

const useSpec=()=>localiseDeep(DRAWN_SPEC,useCurrencyCode());
const useLang=():Lang=>{const [l]=useShellLanguage();return l==="fr"?"fr":"en";};
type Todo={id:string;item:Item};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function HomePage({role,known,user}:{role:RoleId;known:boolean;user?:string|null}){
 const lang=useLang(),w=W[lang],zone=useFacilityProfile().timeZone??null;
 const SPEC=useSpec(),mayFollowUp=useMayRead("programmeFollowUp");
 const mine=menuOf(role),wired=mine.filter(id=>connectorOf(id));
 const {all,reload}=useMultiRead(wired);
 const done=SPEC.done;
 const todo:Todo[]=useMemo(()=>wired.flatMap(id=>(all[id]?.phase==="ready"?all[id].items:[]).filter(r=>!done.includes(r.st)&&(known?stepsFor(SPEC.screens[id],r.st,role):SPEC.screens[id].acts.filter(a=>a.from.includes(r.st))).length>0).map(item=>({id,item}))),[all,wired,done,known,role]);
 // A list the job has no right to, or that the hospital has not switched on, is said once in plain words; only a real failure is a warning.
 const {denied,off,failed:unread}=sortUnread(wired,id=>all[id]?.phase);
 const loading=wired.some(id=>!all[id]||all[id].phase==="loading");
 const first=todo.find(x=>x.item.st==="ALERT"||x.item.st==="HELD")??todo[0];
 // The buttons lead to pages this person can open; the drawn order is kept.
 const usable=mine.filter(id=>!denied.includes(id)&&!off.includes(id)),start=usable[0]??mine[0];
 // With nothing waiting the large button already opens the first list: that list is not offered a second time beside it.
 const quick=(usable.length?usable:mine).filter(id=>first||id!==start).slice(0,2);
 const countOf=(id:string)=>{const r=all[id];return !connectorOf(id)?w.notConnected:!r||r.phase==="loading"?"…":r.phase==="ready"?String(r.total??r.items.length):r.phase==="denied"?w.notGiven:w.notRead;};
 const bars:[string,number][]=mine.map(id=>[pick(SPEC.screens[id].n,lang),todo.filter(x=>x.id===id).length] as [string,number]).filter(x=>x[1]);
 const latest=wired.flatMap(id=>(all[id]?.phase==="ready"?all[id].items:[]).filter(r=>r.at).map(item=>({id,item}))).sort((a,b)=>String(b.item.at).localeCompare(String(a.item.at))).slice(0,6);
 const label=(id:string)=>pick(SPEC.screens[id].n,lang);
 // A patient and a case are shown by the name of the person, as on their own page; the line itself keeps only a reference.
 const cases=useMemo(()=>caseChoices(["mcase","notify"].map(from=>({from,items:all[from]?.phase==="ready"?all[from].items:[]}))),[all]);
 const shownPatients=[...todo.slice(0,8),...latest].flatMap(({id,item})=>{const f=SPEC.screens[id].f[0];return isPatientField(f)?[item.v.f0]:isCaseField(f)?[item.patientRef??"",...cases.filter(c=>c.id===item.v.f0||c.value===item.v.f0).map(c=>c.patient)]:[];}).filter(x=>UUID.test(x??""));
 const people=usePatientIdentities(shownPatients),named=(p:string)=>UUID.test(p)?patientLabel(people[p],lang):"";
 const title=(id:string,r:Item)=>{const f=SPEC.screens[id].f[0];
  return isPatientField(f)&&UUID.test(r.v.f0??"")?named(r.v.f0):(isCaseField(f)&&(caseWords(cases,r.v.f0,named,dayText)||named(r.patientRef??"")))||showValue(f,r.v.f0,lang,w);};
 return <Frame area="home">
  {/* The drawing has no visible page title: the one h1 names the page "My work", as on the other drawn homes. */}
  <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
  <div className="hero">
   <div className="greet"><span>{w.welcome}</span><b>{user||roleLabel(role,lang)}</b><span>{roleLabel(role,lang)} · {showDate(new Date(),lang,zone)}</span></div>
   <Link className="button-primary b" href={first?pressHref(hrefOf(first.id,first.item.id),null,NEXT):hrefOf(start)}><Play aria-hidden="true"/><span>{first?w.next:label(start)}</span></Link>
   {quick.map(id=>{const I=iconOf(SPEC.screens[id].icon);return <Link key={id} className="button-secondary b" href={hrefOf(id)}><I aria-hidden="true"/><span>{label(id)}</span></Link>;})}
  </div>
  {unread.map(id=><p key={id} className={css.bad} role="status">{label(id)}: {w.unread} <button type="button" className="button-secondary b" onClick={reload}><span>{w.retry}</span></button></p>)}
  {denied.length>0&&<p className={css.busy} role="status">{w.notYours}{denied.map(label).join(", ")}</p>}
  {off.length>0&&<p className={css.busy} role="status">{w.notOn}{off.map(label).join(", ")}</p>}
  <div className="cx-kpis">
   <Link href={first?pressHref(hrefOf(first.id,first.item.id),null,NEXT):hrefOf(start)} className="cx-kpi warn"><span><Clock aria-hidden="true"/></span><div><small>{w.waiting}</small><b>{loading?"…":unread.length?w.notRead:todo.length}</b></div></Link>
   {mine.slice(0,3).map(id=>{const I=iconOf(SPEC.screens[id].icon);return <Link key={id} href={hrefOf(id)} className="cx-kpi"><span><I aria-hidden="true"/></span><div><small>{label(id)}</small><b>{countOf(id)}</b></div></Link>;})}
  </div>
  <div className="stack">
   <Card title={w.work}>{todo.length
    ?<div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{w.what}</th><th scope="col">{w.where}</th><th scope="col">{w.state}</th><th scope="col"><span className={css.sr}>{w.open}</span></th></tr></thead>
     <tbody>{todo.slice(0,8).map(({id,item})=><tr key={id+item.id} className={item.st==="ALERT"||item.st==="HELD"?css.rurg:undefined}>
      <td data-l={w.what}><div><b>{title(id,item)}</b>{item.ref&&<small>{item.ref}</small>}</div></td><td data-l={w.where}><div>{label(id)}</div></td>
      <td data-l={w.state}><div><Pill st={item.st} lang={lang}/></div></td>
      <td data-l={w.open}><div><Link className="button-secondary b" href={pressHref(hrefOf(id,item.id),null,NEXT)}><Eye aria-hidden="true"/><span>{w.open}</span></Link></div></td></tr>)}</tbody></table></div>
    :loading?<p className={css.busy} role="status">{w.loading}</p>:unread.length?null:<Empty text={w.nothingWaiting}/>}</Card>
   {mayFollowUp?<MissedVisits lang={lang}/>:known&&role==="clinician"&&<FollowUpRefused lang={lang}/>}
   {mine.length>wired.length&&<NotConnected lang={lang} why={lang==="en"?"Some of your pages have no service yet, so nothing from them is counted here.":"Certaines de vos pages n'ont pas encore de service ; rien n'en est compté ici."}/>}
   <div className="grid2">
    <Card title={w.byArea}><Bars rows={bars} empty={emptyWords({loading,unread:unread.length},w,w.nothingWaiting)}/></Card>
    <Card title={w.latest}><Timeline empty={emptyWords({loading,unread:unread.length},w,w.noneRecorded)} items={latest.map(({id,item})=>({what:title(id,item)+" · "+stateLabel(item.st,lang).text,at:showTime(String(item.at))+" · "+label(id)}))}/></Card>
   </div>
  </div>
 </Frame>;
}

export function ReportsPage({role}:{role:RoleId}){
 const lang=useLang(),w=W[lang];
 const SPEC=useSpec();
 const mine=menuOf(role),wired=mine.filter(id=>connectorOf(id));
 const {all}=useMultiRead(wired);
 const preview=usePreview(lang),period=useOfficePeriod("all");
 return <Frame area="reports">
  <Head icon="chart-bar" title={w.reports} sub={w.reportsSub}/>
  <RegisterReport period={period} lang={lang} sources={mine.map(id=>{const r=all[id];return {id,name:pick(SPEC.screens[id].n,lang),phase:connectorOf(id)?r?.phase:"none",
   rows:(r?.items??[]).map(x=>({state:stateLabel(x.st,lang).text,at:x.at?String(x.at):null})),cut:!!r?.more||(r?.total??0)>(r?.items.length??0)};})}>
  <div className="grid3">{mine.map(id=>{
   const s=SPEC.screens[id],r=all[id],rows:[string,number][]=[];
   if(r?.phase==="ready"){const m=new Map<string,number>();r.items.filter(x=>rowInPeriod(x.at?String(x.at):null,period.range)).forEach(x=>m.set(x.st,(m.get(x.st)??0)+1));m.forEach((n,k)=>rows.push([stateLabel(k,lang).text,n]));}
   const ok=r?.phase==="ready";
   return <Card key={id} title={pick(s.n,lang)} extra={<button type="button" className="button-secondary b" disabled={!ok||!r.items.length} onClick={()=>r&&preview.open(registerDoc(s,r.items,lang))}><Printer aria-hidden="true"/><span>{w.register}</span></button>}>
    {!connectorOf(id)?<NotConnected lang={lang} why={lang==="en"?"No service gives this register yet.":"Aucun service ne donne encore ce registre."}/>:!r||r.phase==="loading"?<p className={css.busy} role="status">{w.loading}</p>:ok?<Bars rows={rows} empty={period.range?OW[lang].nothing:w.noneRecorded}/>:r.phase==="denied"||r.phase==="off"?<p className={css.busy} role="status">{r.phase==="denied"?w.denied:w.off}</p>:<p className={css.bad} role="status">{w.unread}</p>}</Card>;})}</div>
  </RegisterReport>
  {preview.node}
 </Frame>;
}

/** Notifications: the signed-in person's own M37 inbox in the drawn table, with Mark all read and one Mark read per row. */
export function NoticesPage(){
 const lang=useLang(),w=W[lang];
 const inbox=useM37Inbox();
 const fr=lang!=="en";
 const [problem,setProblem]=useState("");
 const unread=inbox.items.some(x=>!x.read);
 const off=inbox.phase==="denied"?(fr?"Vous n’avez pas accès à vos notifications.":"You do not have access to your notifications."):(fr?"Vos notifications n’ont pas pu être lues. Rien n’a été modifié.":"Your notifications could not be read. Nothing was changed.");
 return <Frame area="notices">
  <Head icon="bell" title={w.notifications} sub={w.notificationsSub}>
   <Link className="button-secondary b" href={hrefOf("notices")+"?view=settings"}><SettingsIcon aria-hidden="true"/><span>{w.settings}</span></Link>
   <button type="button" className="button-secondary b" disabled={inbox.phase!=="ready"||!unread} onClick={()=>{setProblem("");void inbox.markAll().then(bad=>{if(bad)setProblem(fr?"Certaines notifications n’ont pas pu être marquées comme lues.":"Some notifications could not be marked read.");});}}><CheckCheck aria-hidden="true"/><span>{w.markAll}</span></button>
  </Head>
  {problem&&<p className="note" role="alert">{problem}</p>}
  <div className="cx-card"><div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{w.when}</th><th scope="col">{w.message}</th><th scope="col">{w.priority}</th><th scope="col"><span className="visually-hidden">{fr?"Action":"Action"}</span></th></tr></thead>
   <tbody>{inbox.phase==="ready"?inbox.items.map(n=><tr key={n.id}>
    <td data-l={w.when}>{m37When(n.at)}</td>
    <td data-l={w.message}>{n.read?n.title:<b>{n.title}</b>}</td>
    <td data-l={w.priority}><span className={cx("pill",n.urgent?"urg":n.read?"rou":"warn")}>{n.urgent?"Urgent":n.read?(fr?"Lu":"Read"):(fr?"Nouveau":"New")}</span></td>
    <td>{n.link?<Link className="button-secondary b" href={n.link} onClick={()=>void inbox.markRead([n.id])}><Eye aria-hidden="true"/><span>{fr?"Ouvrir":"Open"}</span></Link>
     :!n.read&&<button type="button" className="button-secondary b" onClick={()=>{setProblem("");void inbox.markRead([n.id]).then(bad=>{if(bad)setProblem(fr?"Cette notification n’a pas pu être marquée comme lue.":"This notification could not be marked read.");});}}><Eye aria-hidden="true"/><span>{fr?"Marquer lu":"Mark read"}</span></button>}</td></tr>):null}</tbody></table></div>
   {inbox.phase==="ready"?(!inbox.items.length&&<Empty text={fr?"Aucune notification.":"No notification."}/>)
    :inbox.phase==="loading"?<Empty text={fr?"Chargement…":"Loading…"}/>:<p className="note" role="alert">{off}</p>}</div>
 </Frame>;
}

export function HelpPage({role}:{role:RoleId}){
 const lang=useLang(),w=W[lang];
 const SPEC=useSpec();
 return <Frame area="help"><Head icon="help-circle" title={w.help} sub={w.helpSub}/>
  <Card title={w.common}><Kv rows={Object.keys(SPEC.screens).map(id=>[pick(SPEC.screens[id].n,lang),pick(SPEC.screens[id].sub,lang)] as [string,string])}/></Card></Frame>;
}

/** The drawn settings page: sections and rows with their words. The values live in the facility settings registry, so they are not shown here. */
export function SettingsPage({role,known,sectionId}:{role:RoleId;known:boolean;sectionId?:string}){
 const lang=useLang(),w=W[lang];
 const SPEC=useSpec();
 const can=canSetUp(role);
 const l2=(v:string)=>v.includes("|")?v.split("|")[lang==="en"?0:1]:v;
 const sec=SPEC.settings.find(x=>x.id===sectionId)??SPEC.settings[0];
 if(known&&!can)return <Frame area="settings"><NotAllowed lang={lang}/></Frame>;
 return <Frame area="settings">
  <Head icon="settings" title={lang==="en"?"Settings":"Paramètres"} sub={w.settingsSub}/>
  <NotConnected lang={lang} why={w.settingsOff}/>
  <div className={css.settingsGrid}>
   <nav className={css.secNav} aria-label={w.settings}>{SPEC.settings.map(s=>{const I=iconOf(s.icon);return <Link key={s.id} className="button-secondary b" href={hrefOf("settings")+(s.id===SPEC.settings[0].id?"":"?section="+s.id)} aria-current={s.id===sec.id?"true":undefined}><I aria-hidden="true"/><span>{l2(s.name)}</span></Link>;})}</nav>
   <section className="cx-card"><div className="ch"><h2>{l2(sec.name)}</h2></div>{sec.desc&&<p className="fnote">{l2(sec.desc)}</p>}
    {!can&&<p className="fnote">{w.settingsRead}</p>}
    {sec.rows.map(r=><div key={r.k} className={css.settingsRow}><div><b>{l2(r.label)}</b></div><span className={css.settingsVal}>{/* A safety rule the drawing marks as a lock is never a setting: it always reads Always on. */}{r.type==="lock"?(lang==="en"?"Always on":"Toujours actif"):/* Nothing is read here: the values are changed in the hospital settings (the line above says so). */w.notConnected}</span></div>)}</section>
  </div>
 </Frame>;
}

