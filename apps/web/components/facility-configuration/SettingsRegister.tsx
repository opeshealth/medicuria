"use client";
/** Shows and changes registered hospital settings from their description in facility-settings.json: where each is read, written and approved. Each
 * value stays in the service that owns it, which checks the right and the version. */
import {uuidV4} from "../../lib/uuid";
import {ArrowRight,ChevronDown,Eye,Lock,Pencil,RefreshCw,Send,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import type {FormEvent} from "react";
import {screens,screenPath,screenLabel,moduleLabel,permissionLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {programmePageReference,programmeDisplayText} from "../../lib/programmes/pages";
import {settingRight,whoChanges} from "../../lib/facility-configuration/setting-rights.mjs";
import {useMayChange,ViewerAccess} from "../../lib/app-shell/viewer-access";
import {TEXT,changedAt,changedBy,describe,limits,presentInput,proposal,reviewState,rowsOf,switchedOff,stopsWith,unanswered,valueAt} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import type {Setting as ModuleSetting} from "../../lib/settings/client";
import {SettingRow,choicesOf,shown} from "../settings/ModuleSettingsPanel";
import {showTime} from "../../lib/facility-profile";
import {Badge,CheckField,ConfirmDialog,Field,FormActions,FormError,FormSection,InFrontDialog,RequiredNote,StateMessage,useInFrontConfirm} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {AREA,fill,isId,person,type Locale} from "./text";
import {post} from "./send";
import {SettingControl,formInline,moduleInline} from "./SettingControl";
import {PLACES,differs,nameAndWords,placeOf,sizeWords,switchHelp,unitOf} from "../../lib/facility-configuration/setting-view";
export {post};
import styles from "./facility-configuration.module.css";
import {optionWord} from "../../lib/facility-configuration/facility-settings";

export type Read={state:"loading"|"ready"|"denied"|"failed";data?:unknown;/** X-Referral-Scope of the answer: a referral setting is changed for the scope it was read in. */scope?:string};
export type Reads=Record<string,Read>;
/** Reads each address once for the settings on screen. A failed read is reported as failed, never as an empty value. */
export function useReads(urls:string[]){
 const key=[...new Set(urls)].sort().join("\n");
 const [reads,setReads]=useState<Reads>({});
 const load=useCallback(async(url:string)=>{
  setReads(old=>({...old,[url]:{state:"loading"}}));
  let next:Read;
  try{
   const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
   next=res.ok?{state:"ready",data:await res.json(),scope:res.headers.get("X-Referral-Scope")??undefined}:{state:res.status===401||res.status===403?"denied":"failed"};
  }catch{next={state:"failed"};}
  setReads(old=>({...old,[url]:next}));
 },[]);
 const reload=useCallback(()=>{if(key)key.split("\n").forEach(url=>void load(url));},[key,load]);
 useEffect(()=>{reload();},[reload]);
 return {reads,load,reload};
}
export const when=(v:string)=>!v?"":/^\d{4}-\d{2}-\d{2}T/.test(v)&&!Number.isNaN(Date.parse(v))?showTime(v):v;
/** One line for a stored entry, without identifiers, review state, author or dates (those have their own columns). */
export function plain(row:Record<string,unknown>,locale:Locale):string{
 const words=TEXT[locale];
 const kept=Object.fromEntries(Object.entries(row).filter(([k,v])=>!isId(v)&&!/(^id$|Id$|_id$|status$|state$|version$|(by|at)$)/i.test(k)&&v!==null&&v!==""));
 return describe(Object.keys(kept).length?kept:row,words)||words.notSet;
}
export const settingName=(s:Setting,locale:Locale)=>programmeDisplayText(locale==="fr"?s.labelFr:s.labelEn,locale);
export const areaName=(module:string,locale:Locale)=>module==="PROGRAMMES"?(locale==="fr"?"Programmes de santé":"Health programmes"):moduleLabel(module,locale);
function ownerOf(s:Setting,locale:Locale):{href:string;label:string}|null{
 return screens.some(screen=>screen.id===s.screenId)?{href:screenPath(s.screenId),label:screenLabel(s.screenId,locale)}:programmePageReference(s.screenId,locale);
}

/** The answer of a module's settings list for this setting. */
const moduleView=(s:Setting,read?:Read)=>s.web.module&&read?.state==="ready"?read.data as {settings?:ModuleSetting[];canEdit?:boolean}|undefined:undefined;
/** May this reader change the setting on this page? `holds`: the sign-in is not known to lack the right behind it. */
function changeable(s:Setting,read:Read|undefined,holds:boolean):boolean{
 const view=moduleView(s,read);
 if(s.web.module)return view?.canEdit===true&&!!view.settings?.some(x=>x.key===s.web.module!.key);
 // The form opens on the values in force, so it waits for them: a blank form would send every untouched yes/no as "no".
 return !!s.web.write&&holds&&(!s.web.read||read?.state==="ready")&&(!s.web.write.mayPath||(read?.state==="ready"&&valueAt(read.data,s.web.write.mayPath)===true));
}
/** The single value in force, or undefined when it is not read or the setting is a list of entries. */
const valueNow=(s:Setting,read?:Read)=>read?.state!=="ready"?undefined:s.web.module?moduleView(s,read)?.settings?.find(x=>x.key===s.web.module!.key)?.value:s.web.valuePath?valueAt(read.data,s.web.valuePath):undefined;

type Filter="all"|"mine"|"different";
/** The settings of one work area as rows, with a choice of which to show. A search gives several areas, each under its name. */
export function SettingGroups({settings,locale,byArea=false}:{settings:Setting[];locale:Locale;byArea?:boolean}){
 const t=AREA[locale];
 const [filter,setFilter]=useState<Filter>("all");
 const {reads,load}=useReads(settings.map(s=>s.web.read).filter(Boolean));
 const statuses=useContext(ViewerAccess);
 const groups=useMemo(()=>{
  const by=new Map<string,Setting[]>();
  for(const s of settings)by.set(s.module,[...(by.get(s.module)??[]),s]);
  return [...by.entries()];
 },[settings]);
 if(settings.length===0)return <StateMessage kind="empty" message={t.noSettings}/>;
 const readOf=(s:Setting)=>s.web.read?reads[s.web.read]:undefined;
 const mine=(s:Setting)=>changeable(s,readOf(s),statuses?.["set."+settingRight(s.permission)]!=="role");
 const keeps:Record<Filter,(s:Setting)=>boolean>={all:()=>true,mine,different:s=>differs(s,valueNow(s,readOf(s)))===true};
 const count=(f:Filter)=>settings.filter(keeps[f]).length,left=settings.filter(keeps[filter]);
 const loading=settings.some(s=>s.web.read&&(!readOf(s)||readOf(s)!.state==="loading"));
 return <>
  <div className={styles.filters} role="group" aria-label={t.show}>{(["all","mine","different"] as const).map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{t[f]} <small>{f!=="all"&&loading?"…":count(f)}</small></button>)}</div>
  {left.length===0&&<StateMessage kind={loading?"loading":"empty"} message={loading?t.valueLoading:t.noneInFilter} action={loading?undefined:<button type="button" className="button-secondary" onClick={()=>setFilter("all")}><Eye aria-hidden="true"/>{t.showAll}</button>}/>}
  {groups.map(([module,all])=>{
   const list=all.filter(keeps[filter]);
   if(!list.length)return null;
   const pages=[...new Map(all.map(s=>ownerOf(s,locale)).filter((p):p is {href:string;label:string}=>p!==null).map(p=>[p.href,p] as const)).values()];
   return <section key={module} className={styles.group} aria-label={areaName(module,locale)}>
    {byArea&&<h3>{areaName(module,locale)}</h3>}
    {PLACES.map(place=>{
     const here=list.filter(s=>placeOf(s)===place);
     return here.length>0&&<section key={place} className={styles.place} aria-label={t[place]}>
      {!byArea&&<h3>{t[place]} <small>{here.length}</small></h3>}
      <ul className={styles.settings}>{here.map(s=><li key={s.key}><SettingCard s={s} locale={locale} read={readOf(s)} reload={()=>{if(s.web.read)void load(s.web.read);}}/></li>)}</ul></section>;
    })}
    {!byArea&&pages.length>0&&<div className={styles.pages}>{pages.slice(0,3).map(p=><Link key={p.href} href={p.href}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:p.label})}</Link>)}</div>}
   </section>;
  })}</>;
}

/** One setting: its name and what it does, and beside it the control that changes it. The standard value, who may change it and why the rule exists are one press away. */
export function SettingCard({s,locale,read,reload}:{s:Setting;locale:Locale;read?:Read;reload:()=>void}){
 const t=AREA[locale],words=TEXT[locale];
 const [editing,setEditing]=useState(false);
 const [done,setDone]=useState("");
 const [notice,setNotice]=useState("");
 const full=settingName(s,locale),{name,words:meaning}=nameAndWords(full),gap=locale==="fr"?s.gapFr:s.gapEn,told=locale==="fr"?s.helpFr:s.helpEn;
 const yesNo=placeOf(s)==="switches",help=told&&yesNo?switchHelp(told,t.on,t.off):told;
 const owner=ownerOf(s,locale);
 const data=read?.data;
 const rows=read?.state!=="ready"?[]:s.web.valuePath?[{value:valueAt(data,s.web.valuePath)}]:rowsOf(data);
 const meta=(row:Record<string,unknown>)=>s.web.valuePath&&data&&typeof data==="object"?data as Record<string,unknown>:row;
 const show=(row:Record<string,unknown>)=>s.type==="secret"?(row.value===null||row.value===undefined||row.value===""?words.notSet:t.secret):s.web.valuePath?describe(row.value,words):plain(row,locale);
 // Where the service says whether the reader may change the value, a reader who may not sees who can, and no form that would end in a refusal.
 // Elsewhere the right named in the register is compared with the rights of this sign-in (module-status.mjs, "set.").
 const holdsRight=useMayChange(settingRight(s.permission));
 const mayChange=changeable(s,read,holdsRight),mayWrite=mayChange&&!!s.web.write,mayEdit=mayChange&&!!s.web.module;
 const view=moduleView(s,read),own=view?.settings?.find(x=>x.key===s.web.module!.key);
 const installed=s.state==="installation";
 // A clinical value waits for a second person unless its form says how it is saved: a workflow rule, for one, applies at once, and the page must not say it was only sent.
 const how=s.web.write,stated=how?.secondPerson!==undefined||!!how?.secondPersonFrom;
 const secondPerson=!!s.web.decision||(stated?how?.secondPerson===true||(!!how?.secondPersonFrom&&valueAt(data,how.secondPersonFrom)===true):!!s.clinical);
 // A module setting under the two-person rule carries its open proposal, or null.
 const governed=!!own&&"proposal" in own,waiting=governed&&!!(own as {proposal?:unknown}).proposal,waits=own?governed:secondPerson;
 const inline=mayEdit&&own?moduleInline(s,own,locale):mayWrite?formInline(s,data,read?.scope,secondPerson,locale):null;
 const single=rows.length===1&&(s.web.valuePath||rows[0]===data);
 const word=(v:string)=>{
  if(yesNo&&(v==="1"||v===words.yes))return t.on;
  if(yesNo&&(v==="0"||v===words.no))return t.off;
  const said=meaning[v];return said?said.charAt(0).toUpperCase()+said.slice(1):sizeWords(full,v,locale)||v;};
 const current=own?shown(own.value,locale,choicesOf(own).length>0):!s.web.read?installed?t.installationValue:t.valueElsewhere:!read||read.state==="loading"?t.valueLoading:read.state==="denied"?t.valueDenied:read.state==="failed"?null:
  rows.length===0?t.noEntries:single?show(rows[0]):rows.length===1?t.entry1:fill(t.entries,{n:rows.length});
 // What stands beside the name when there is no control: a short value; a long one is read under "About this setting".
 const brief=!s.web.read||read?.state==="denied"?"":current===null?"":current.length>60?current.slice(0,57)+"…":word(current);
 const unit=/^\d+$/.test(brief)?unitOf(full,locale):"";
 const who=single?person(changedBy(meta(rows[0])),t):"",at=single?when(changedAt(meta(rows[0]))):"";
 const lock=!s.web.write&&!s.web.module?null:!mayChange&&read?.state==="ready"?(s.web.write?.mayPath?(locale==="fr"?s.web.write.whoFr:s.web.write.whoEn):whoChanges(s.permission,locale)??t.noRight)??t.noRight:null;
 // This page itself is not offered as "the page where it is changed".
 const elsewhere=owner&&!installed&&s.screenId!=="M29-S01"?owner:null;
 return <article className={styles.setting} aria-label={name} data-setting-key={s.key}>
  <div className={styles.what}><h4>{name}</h4>
   {(s.clinical&&secondPerson||governed||waiting||s.state==="gap"||installed)&&<div className={styles.badges}>
    {s.clinical&&secondPerson&&<Badge tone="info">{t.secondPerson}</Badge>}{governed&&!(s.clinical&&secondPerson)&&<Badge tone="info">{t.secondPerson}</Badge>}{waiting&&<Badge tone="warning">{t.awaitingSecond}</Badge>}
    {s.state==="gap"&&<Badge tone="warning">{t.notReady}</Badge>}{installed&&<Badge tone="info">{t.installation}</Badge>}</div>}
   {help&&<p className={styles.note}>{help}</p>}
   {gap&&<p className={styles.note}>{programmeDisplayText(gap,locale)}</p>}
  </div>
  {inline?<SettingControl key={(own?.version??"")+"|"+inline.value} s={s} name={name} inline={inline} waits={waits} locale={locale} reload={reload} onSaved={sent=>{setDone(sent?t.sent:t.savedChange);reload();}}/>:
   <div className={styles.control}>
    {current===null?<><span className={styles.refused} role="alert">{t.failedShort}</span><button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{t.retry}</button></>:
     <span className={styles.value}>{lock&&<Lock aria-hidden="true"/>}{brief?<b>{brief}{unit?" "+unit:""}</b>:!installed&&(s.web.read||!elsewhere)&&<span className={styles.note}>{read?.state==="denied"?t.hiddenShort:current}</span>}</span>}
    {mayChange?<button type="button" className="button-secondary" aria-haspopup="dialog" aria-expanded={editing} aria-label={t.change+": "+name} onClick={()=>{setDone("");setNotice("");setEditing(true);}}><Pencil aria-hidden="true"/>{t.change}</button>
     :elsewhere&&!s.web.write&&!s.web.module&&<Link className="button-secondary" data-screen-id={s.screenId} href={elsewhere.href} title={elsewhere.label}><ArrowRight aria-hidden="true"/>{t.openShort}<span className="visually-hidden">: {elsewhere.label}</span></Link>}
   </div>}
  <details className={styles.more}><summary><ChevronDown aria-hidden="true"/>{t.about}<span className="visually-hidden">: {name}</span></summary>
   {lock&&<p className={styles.note} role="note" data-setting-who>{lock}</p>}
   {s.clinical&&secondPerson&&<p className={styles.note}>{t.clinicalValueNote}</p>}
   {view&&!own&&<p className={styles.note} role="note">{t.notOffered}</p>}
   {installed&&<p className={styles.note} data-setting-installation>{t.installationWhere}: {locale==="fr"?s.changedFr:s.changedEn}</p>}
   <dl className={styles.values}>
    <div><dt>{t.current}</dt><dd>{current===null?t.valueFailed:word(current)}{(who||at)&&<span className={styles.note}> · {[who,at].filter(Boolean).join(" · ")}</span>}</dd></div>
    <div><dt>{t.standard}</dt><dd>{s.type==="secret"?t.secret:word(own&&own.default!==null?shown(own.default,locale,choicesOf(own).length>0):describe(s.default,{...words,notSet:words.none}))}</dd></div>
    {limits(s)&&!Object.keys(meaning).length&&<div><dt>{t.allowed}</dt><dd>{limits(s)}</dd></div>}
    <div><dt>{t.permission}</dt><dd>{permissionLabel(s.permission,s.module,locale)}</dd></div>
    {elsewhere&&<div><dt>{t.whereChanged}</dt><dd><Link data-screen-id={s.screenId} href={elsewhere.href}>{elsewhere.label}</Link></dd></div>}
    <div><dt>{t.basis}</dt><dd lang="en">{programmeDisplayText(s.basis,"en")}</dd></div>
   </dl>
   {read?.state==="ready"&&rows.length>0&&!single&&<div className={styles.tableWrap} role="region" aria-label={name} tabIndex={0}><table className={styles.table}>
    <thead><tr><th scope="col">{t.colValue}</th><th scope="col">{t.colState}</th><th scope="col">{t.colWho}</th><th scope="col">{t.colWhen}</th></tr></thead>
    <tbody>{rows.slice(0,50).map((row,i)=><tr key={i}><td data-label={t.colValue}>{show(row)}</td>
     <td data-label={t.colState}>{reviewState(row)?stateWord(locale,reviewState(row)):t.notSaid}</td>
     <td data-label={t.colWho}>{person(changedBy(row),t)||t.notSaid}</td><td data-label={t.colWhen}>{when(changedAt(row))||t.notSaid}</td></tr>)}</tbody>
   </table></div>}
  </details>
  {own&&mayEdit&&!inline&&<InFrontDialog open={editing} onClose={()=>setEditing(false)} title={t.change} description={name} icon={Pencil} lang={locale}>
   <SettingRow key={own.key+"@"+own.version} base={s.web.module!.base} lang={locale} setting={own} canEdit safety={s.safety} onView={()=>reload()} reload={async()=>reload()} notice={notice} setNotice={setNotice}/>
  </InFrontDialog>}
  {mayWrite&&!inline&&<InFrontDialog open={editing} onClose={()=>setEditing(false)} title={secondPerson?t.propose:t.change} description={name} icon={Pencil} lang={locale}>
   <ProposalForm s={s} locale={locale} secondPerson={secondPerson} read={read?.data} scope={read?.scope} onClose={()=>setEditing(false)} onSent={waitsNow=>{setEditing(false);setDone(waitsNow?t.sent:t.savedChange);reload();}}/>
  </InFrontDialog>}
  <p className={styles.done} role="status" aria-live="polite">{done}</p>
 </article>;
}

/** The change form of one setting. Switching off a safety check is named in the confirmation, and whether a second person approves is said before
 * sending. */
function ProposalForm({s,locale,read,scope,secondPerson,onSent,onClose}:{s:Setting;locale:Locale;read?:unknown;scope?:string;secondPerson:boolean;onSent:(waits:boolean)=>void;onClose:()=>void}){
 const t=AREA[locale],words=TEXT[locale],write=s.web.write!;
 const [before]=useState(()=>presentInput(s.web,read));
 const [input,setInput]=useState<Record<string,string|boolean>>(before);
 const [error,setError]=useState("");
 const [bad,setBad]=useState("");
 const [busy,setBusy]=useState(false);
 const [body,setBody]=useState<Record<string,unknown>|null>(null);
 const command=useRef({content:"",id:""});
 const label=(field:string)=>{const f=write.fields.find(x=>x.name===field)!;return locale==="fr"?f.labelFr:f.labelEn;};
 const name=settingName(s,locale);
 const inFrontConfirm=useInFrontConfirm();
 const asks={title:secondPerson?t.confirmSend:t.confirmNow,send:secondPerson?t.send:t.saveNow,
  body:()=>{const off=switchedOff(write,before,input),stops=stopsWith(write,before,input,locale);return (stops?stops+" ":"")+(off.length?fill(t.safetyOff,{names:off.map(f=>label(f.name)).join(", ")})+" ":"")+fill(secondPerson?t.confirmSendBody:t.confirmNowBody,{name});}};
 const submit=(e:FormEvent)=>{
  e.preventDefault();
  const content=JSON.stringify(input);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  const open=unanswered(write,input);
  if(open){setBad(open);setError(fill(t.badField,{name:label(open)}));return;}
  const made=proposal(write,input,command.current.id,read);
  if("bad" in made){setBad(made.bad);setError(fill(t.badField,{name:label(made.bad)}));return;}
  setBad("");setError("");
  // Inside the in-front proposal dialog the question is its own bar, so no second modal stacks on the form.
  if(inFrontConfirm)void inFrontConfirm({title:asks.title,message:asks.body(),confirmLabel:asks.send,cancelLabel:t.cancel}).then(async ok=>{
   // A change that stops work at once is asked twice: one press must not do it.
   const stops=ok?stopsWith(write,before,input,locale):"";
   if(stops)ok=await inFrontConfirm({title:t.sureTitle,message:stops,confirmLabel:asks.send,cancelLabel:t.cancel,tone:"danger"});
   if(ok)void send(made.body);});
  else setBody(made.body);
 };
 const send=async(body:Record<string,unknown>|null)=>{
  if(!body)return;
  setBusy(true);
  const status=await post(write.path,body,command.current.id,write.method,write.scopeHeader&&scope?{[write.scopeHeader]:scope}:{}).catch(()=>0);
  setBusy(false);setBody(null);
  if(status>=200&&status<300){command.current={content:"",id:""};onSent(secondPerson||status===202);return;}
  setError(status===401||status===403?t.cannotSave:t.notSaved);
 };
 const change=(field:string,value:string|boolean)=>setInput(old=>({...old,[field]:value}));
 return <>
  <form className="form-stack" noValidate onSubmit={submit}>
   {write.fields.some(f=>f.required)&&<RequiredNote lang={locale}/>}
   <FormSection legend={fill(secondPerson?t.proposeFor:t.changeFor,{name})} columns={2}>
    {write.fields.map(f=>(f.type==="boolean"||f.type==="flag")&&before[f.name]===undefined?
     <Field key={f.name} lang={locale} label={label(f.name)} required error={bad===f.name?fill(t.badField,{name:label(f.name)}):null}>
      <select value={input[f.name]===undefined?"":input[f.name]?"yes":"no"} onChange={e=>setInput(old=>{const next={...old};if(e.target.value)next[f.name]=e.target.value==="yes";else delete next[f.name];return next;})}><option value="">{t.choose}</option><option value="yes">{t.yes}</option><option value="no">{t.no}</option></select>
     </Field>:
     f.type==="boolean"||f.type==="flag"?<CheckField key={f.name} lang={locale} label={label(f.name)} checked={input[f.name]===true} onChange={checked=>change(f.name,checked)}/>:
     <Field key={f.name} lang={locale} label={label(f.name)} required={f.required} wide={f.type==="json"||f.type==="codes"||f.type==="lines"} error={bad===f.name?fill(t.badField,{name:label(f.name)}):null}
      hint={f.type==="integer"||f.type==="number"?(limits(f)?t.allowed+": "+limits(f):undefined):f.type==="list"?t.listHint:f.type==="lines"?t.linesHint:f.type==="codes"?(locale==="fr"?"Un par ligne : code|anglais|français":"One per line: code|English|French"):undefined}>
      {f.type==="select"?<select value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}><option value="">{words.choose}</option>{f.options!.map(o=><option key={o} value={o}>{optionWord(f,o,locale)}</option>)}</select>:
       f.type==="json"||f.type==="codes"||f.type==="lines"?<textarea rows={5} value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}/>:
       <input type="text" inputMode={f.type==="integer"||f.type==="number"?"numeric":undefined} maxLength={f.type==="text"?f.max:undefined} value={String(input[f.name]??"")} autoComplete="off" onChange={e=>change(f.name,e.target.value)}/>}
     </Field>)}
   </FormSection>
   <FormError message={error||null}/>
   <FormActions primary={asks.send} icon={<Send aria-hidden="true"/>} busy={busy}
    secondary={<button type="button" className="button-secondary" disabled={busy} onClick={onClose}><X aria-hidden="true"/>{t.cancel}</button>}/>
  </form>
  <ConfirmDialog open={body!==null} lang={locale} tone="primary" busy={busy} title={asks.title} confirmLabel={asks.send} cancelLabel={t.cancel}
   message={body===null?"":asks.body()} onConfirm={()=>void send(body)} onCancel={()=>setBody(null)}/>
 </>;
}
