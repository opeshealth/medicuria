"use client";
/**
 * Reports, Settings and Help of drawings 16 and 17, in the drawings' markup. Reports read each register through its connector (a register that is
 * not connected says so; it is never shown as zero). Settings shows the drawn sections with their controls disabled and says why: the values are
 * the hospital's own and are read and changed on the existing settings screens, so nothing here is a sample value.
 */
import Link from "next/link";
import {useState} from "react";
import {Bell,CheckCheck,CircleCheck,Lock,Printer,Settings,TriangleAlert} from "lucide-react";
import {Dw16} from "../../drawn/Dw16";
import {Dw17} from "../../drawn/Dw17";
import {shellClass} from "../../drawn-work/DrawnWork";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {usePreview} from "../DualPreview";
import css from "../support.module.css";
import {CONNECTORS} from "./connectors";
import {iconOf} from "./icons";
import {SPECS,useLang,useRegisterRows} from "./RegisterApp";
import {AREA_DW,REPORT_SCOPE,screenHref,type Area} from "./routes";
import {R} from "./text";
import {m37When,useM37Inbox} from "../../../lib/m37-client";
import type {RegScreen,RegSpec} from "./types";
import type {Lang} from "../support-text";

const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const Wrap=({dw,children}:{dw:16|17;children:React.ReactNode})=>dw===16?<Dw16 className={shellClass}>{children}</Dw16>:<Dw17>{children}</Dw17>;
// The drawings set page headings at weight 700; the app's base h1 uses the lighter title weight.
const H1={fontWeight:700} as const;
const Head=({icon,title,sub}:{icon:string;title:string;sub:string})=>{const I=iconOf(icon);return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1 style={H1}>{title}</h1><p>{sub}</p></div></div></div>;};
const screensOf=(spec:RegSpec,area:Area)=>REPORT_SCOPE[area].map(id=>spec.screens.find(s=>s.id===id)).filter((s):s is RegScreen=>!!s);

function ReportCard({spec,screen,lang}:{spec:RegSpec;screen:RegScreen;lang:Lang}){
 const r=R[lang],conn=CONNECTORS[screen.id],{state}=useRegisterRows(conn);
 const preview=usePreview(lang);
 const counts=Object.keys(spec.states).map(k=>[spec.states[k].l[lang],state.rows.filter(x=>x.st===k).length] as [string,number]).filter(x=>x[1]);
 const max=Math.max(1,...counts.map(x=>x[1]));
 const cols=screen.f.slice(0,3);
 const open=()=>preview.open({title:(lang==="fr"?"REGISTRE · ":"REGISTER · ")+screen.n[lang].toUpperCase(),table:{columns:[r.docNumber,...cols.map(f=>f.l[lang]),r.state],rows:state.rows.map(x=>[x.id,...cols.map(f=>x.v[f.k]??""),spec.states[x.st]?.l[lang]??x.st])}});
 return <div className="cx-card"><div className="ch"><h2>{screen.n[lang]}</h2>
  <button type="button" className="button-secondary b" disabled={state.phase!=="ready"} onClick={open}><Printer aria-hidden="true"/><span>{r.register}</span></button></div>
  {state.phase==="loading"?<p className={css.state} role="status">{r.loading}</p>
   :state.phase==="ready"?(counts.length?<div className="bars">{counts.map(([k,v])=><div key={k}><span>{k}</span><i><em style={{width:100*v/max+"%"}}/></i><b>{v}</b></div>)}</div>:<div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{r.noneYet}</b></div>)
   :<p className={cx(css.state,css.bad)} role="status"><TriangleAlert aria-hidden="true" size={14}/> {state.phase==="unconnected"?<><b>{r.notConnected}.</b> {conn?.reasonRead?conn.reasonRead[lang]:r.noList}</>:state.phase==="login"?r.login:state.phase==="denied"?r.denied:state.phase==="off"?r.off:r.unreadable}</p>}
  {preview.node}</div>;
}

export function RegisterReports({area}:{area:Area}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode());
 return <Wrap dw={dw}><div data-register-page="reports">
  <Head icon="chart-bar" title={r.reports} sub={r.reportsSub}/>
  <div className="grid3">{screensOf(spec,area).map(s=><ReportCard key={s.id} spec={spec} screen={s} lang={lang}/>)}</div>
 </div></Wrap>;
}

export function RegisterHelp({area}:{area:Area}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode());
 return <Wrap dw={dw}><div data-register-page="help">
  <Head icon="help-circle" title={r.help} sub={r.helpSub}/>
  <div className="cx-card"><div className="ch"><h2>{r.commonTasks}</h2></div>
   <dl className="cx-kv">{screensOf(spec,area).map(s=><div key={s.id} style={{display:"contents"}}><dt><Link href={screenHref(s.id)} className={css.lnk}>{s.n[lang]}</Link></dt><dd>{s.sub[lang]}</dd></div>)}</dl></div>
 </div></Wrap>;
}

export function RegisterSettings({area,workingSettings}:{area:Area;workingSettings?:string}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode());
 const [sec,setSec]=useState(spec.settings[0]?.id??"");
 const current=spec.settings.find(s=>s.id===sec)??spec.settings[0];
 if(!current)return null;
 return <Wrap dw={dw}><div data-register-page="settings">
  <Head icon="settings" title={r.settings} sub={r.settingsSub}/>
  <p className={cx("note",css.notConnected)} role="status"><TriangleAlert aria-hidden="true" size={14}/> <b>{r.notConnected}.</b> {r.settingsOff} {workingSettings&&<Link className={css.lnk} href={workingSettings}><u>{r.settingsOpen}</u></Link>}</p>
  <div className="su">
   <nav className="su-nav" aria-label={r.sections}>{spec.settings.map(s=>{const I=iconOf(s.icon);return <button key={s.id} type="button" aria-current={s.id===current.id} onClick={()=>setSec(s.id)}><I aria-hidden="true"/><span>{s.name[lang]}</span></button>;})}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{current.name[lang]}</h2>{current.desc&&<p>{current.desc[lang]}</p>}</header>
    {current.rows.map(row=><div key={row.k} className={cx("su-row",row.type==="chips"&&"wide_")}><div><b>{row.label[lang]}</b></div>
     {row.type==="lock"?<span className="su-lock"><Lock aria-hidden="true" size={14}/>{r.alwaysOn}</span>
      :row.type==="toggle"?<label className="su-sw"><input type="checkbox" disabled aria-label={row.label[lang]}/><span/><em>{r.valueUnread}</em></label>
      :row.type==="chips"?<div className="su-chips"><em>{r.valueUnread}</em></div>
      :<div className="su-in"><input disabled aria-label={row.label[lang]} placeholder={r.valueUnread} type={row.type==="number"?"number":"text"}/>{row.unit&&<b>{row.unit[lang]}</b>}</div>}</div>)}
   </section>
   <div className="su-bar"><span>{lang==="fr"?"Aucun changement":"No unsaved change"}</span>
    <input disabled placeholder={r.reasonChange} aria-label={r.reasonChange}/>
    <button type="button" className="button-secondary b" disabled>{r.discard}</button>
    <button type="button" className="button-primary b" disabled>{r.sendApproval}</button></div></div>
  </div>
 </div></Wrap>;
}

/** Notifications of drawing 17: the drawn table (When · Message · Priority) with Settings and Mark all read, read from the person's own M37 inbox. */
export function RegisterNotifications({area,workingSettings}:{area:Area;workingSettings?:string}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area];
 const inbox=useM37Inbox();
 const fr=lang==="fr";
 const [problem,setProblem]=useState("");
 const unread=inbox.items.some(x=>!x.read);
 const off=inbox.phase==="denied"?r.denied:r.unreadable;
 return <Wrap dw={dw}><div data-register-page="notifications">
  <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Bell aria-hidden="true"/></span><div><h1 style={H1}>{r.notifications}</h1><p>{r.notificationsSub}</p></div></div>
   <div className="cx-acts">{workingSettings?<Link className="button-secondary b" href={workingSettings}><Settings aria-hidden="true"/><span>{r.settings}</span></Link>:<button type="button" className="button-secondary b" disabled><Settings aria-hidden="true"/><span>{r.settings}</span></button>}
    <button type="button" className="button-secondary b" disabled={inbox.phase!=="ready"||!unread} onClick={()=>{setProblem("");void inbox.markAll().then(bad=>{if(bad)setProblem(fr?"Certaines notifications n’ont pas pu être marquées comme lues.":"Some notifications could not be marked read.");});}}><CheckCheck aria-hidden="true"/><span>{r.markAllRead}</span></button></div></div>
  {(inbox.phase==="failed"||inbox.phase==="denied")&&<p className={cx("note",css.notConnected)} role="alert"><TriangleAlert aria-hidden="true" size={14}/> {off}</p>}
  {problem&&<p className={cx("note",css.notConnected)} role="alert"><TriangleAlert aria-hidden="true" size={14}/> {problem}</p>}
  <div className="cx-card"><table className="list-rows"><thead><tr><th scope="col">{r.notifWhen}</th><th scope="col">{r.notifMessage}</th><th scope="col">{r.notifPriority}</th></tr></thead>
   <tbody>{inbox.phase==="ready"&&inbox.items.length?inbox.items.map(n=><tr key={n.id}>
    <td data-l={r.notifWhen}>{m37When(n.at)}</td>
    <td data-l={r.notifMessage}>{n.read?n.title:<b>{n.title}</b>}{!n.read&&<> <button type="button" className="button-secondary b" onClick={()=>void inbox.ack(n.id).then(()=>inbox.reload())}>{fr?"Marquer lu":"Mark read"}</button></>}</td>
    <td data-l={r.notifPriority}><span className={cx("pill",n.urgent?"urg":n.read?"rou":"warn")}>{n.urgent?"Urgent":n.read?(fr?"Lu":"Read"):(fr?"Nouveau":"New")}</span></td></tr>)
    :<tr><td colSpan={3}><div className="cx-empty" role="status"><CircleCheck aria-hidden="true"/><b>{inbox.phase==="loading"?r.loading:inbox.phase==="ready"?r.nothing:off}</b></div></td></tr>}</tbody></table></div>
 </div></Wrap>;
}
