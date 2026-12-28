"use client";
/** Shows and changes registered hospital settings from their description in facility-settings.json: where each is read, written and approved. Each
 * value stays in the service that owns it, which checks the right and the version. */
import {answerLostText} from "../../lib/clinical/server-message";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {uuidV4} from "../../lib/uuid";
import {ArrowRight,Eye,Lock,Pencil,Plus,RefreshCw,Send,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import type {FormEvent} from "react";
import {screens,screenPath,screenLabel,moduleLabel,permissionLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {programmePageReference,programmeDisplayText} from "../../lib/programmes/pages";
import {FORM_KEYS} from "../../lib/facility-configuration/setting-forms";
import {proposeRight,settingRight,whoChanges} from "../../lib/facility-configuration/setting-rights.mjs";
import {useMayChange,ViewerAccess} from "../../lib/app-shell/viewer-access";
import {TEXT,changedAt,changedBy,describe,limits,presentInput,proposal,reviewState,rowsOf,checkTakenAway,switchedOff,stopsWith,unanswered,valueAt} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import type {Setting as ModuleSetting} from "../../lib/settings/client";
import {SettingRow,choicesOf,shown} from "../settings/ModuleSettingsPanel";
import {showTime} from "../../lib/facility-profile";
import {Badge,CheckField,ConfirmDialog,Field,FormActions,FormError,FormSection,InFrontDialog,RequiredNote,StateMessage,useInFrontConfirm} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {AREA,fill,isId,person,type Locale} from "./text";
import {post} from "./send";
import {SETTING_FORMS} from "./control-panel/forms";
import {useSteps} from "./control-panel/forms/use-steps";
import {SettingControl,formInline,moduleInline} from "./SettingControl";
import {useChoices} from "./row-choices";
import {FieldList,fieldList,listProblem} from "./SettingEditors";
import {pageOfEffect,sinceWhen} from "../../lib/facility-configuration/setting-effect";
import {PLACES,differs,nameAndWords,ownField,placeOf,sizeWords,switchHelp,unitFor} from "../../lib/facility-configuration/setting-view";
export {post};
import {firstSentence,plainBasis,riskOf,rowLine,told as split} from "../../lib/facility-configuration/setting-help";
import {Explain,Facts} from "./Explain";
import styles from "./facility-configuration.module.css";
import {optionWord} from "../../lib/facility-configuration/facility-settings";

export type Read={state:"loading"|"ready"|"denied"|"failed";/** Failed because this part is not installed on this server: asking again gives the same answer. */off?:boolean;data?:unknown;/** X-Referral-Scope of the answer: a referral setting is changed for the scope it was read in. */scope?:string};
export type Reads=Record<string,Read>;
/** The reads under way, by address: two lists that need the same address at the same time share one request. Nothing is kept after the answer. */
const underWay=new Map<string,Promise<Read>>();
/** What a service or its web door answers when a part is not installed here (the same codes as control-panel/Links.tsx). */
const NOT_SET_UP=/_not_configured$|^module_not_authorized$|^cell_not_integrated$/;
const refusal=async(res:Response)=>{const said=await res.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;return String(said?.code??said?.error??"");};
async function readOnce(url:string):Promise<Read>{
 try{
  const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
  if(!res.ok)return res.status===401||res.status===403?{state:"denied"}:res.status===503&&NOT_SET_UP.test(await refusal(res))?{state:"failed",off:true}:{state:"failed"};
  return {state:"ready",data:await res.json(),scope:res.headers.get("X-Referral-Scope")??undefined};
 }catch{return {state:"failed"};}
}
/** Reads an address. `again`: after a save or a refresh the answer under way may be older than the change, so the service is asked anew. */
function readShared(url:string,again:boolean):Promise<Read>{
 const same=again?undefined:underWay.get(url);
 if(same)return same;
 const mine=readOnce(url);
 underWay.set(url,mine);
 void mine.then(()=>{if(underWay.get(url)===mine)underWay.delete(url);});
 return mine;
}
/** Reads each address once for the settings on screen; an address that joins later is read alone. A failed read is reported as failed, never as an empty value. */
export function useReads(urls:string[]){
 const key=[...new Set(urls)].sort().join("\n");
 const [reads,setReads]=useState<Reads>({});
 const asked=useRef(new Map<string,number>());
 const load=useCallback(async(url:string,again=true,quiet=false)=>{
  const turn=(asked.current.get(url)??0)+1;
  asked.current.set(url,turn);
  // What was read stays while it is read again: a change started on another setting of the same address is not lost.
  setReads(old=>quiet||old[url]?.state==="ready"?old:{...old,[url]:{state:"loading"}});
  const next=await readShared(url,again);
  // An older answer that comes late does not replace a newer one.
  if(asked.current.get(url)===turn)setReads(old=>({...old,[url]:next}));
 },[]);
 const reload=useCallback(()=>{if(key)key.split("\n").forEach(url=>void load(url));},[key,load]);
 useEffect(()=>{if(key)key.split("\n").forEach(url=>{if(!asked.current.has(url))void load(url,false);});},[key,load]);
 // An address that did not answer is asked again by itself, so that one slow first answer does not stay on the screen as an error.
 const lost=Object.keys(reads).filter(url=>reads[url].state==="failed"&&!reads[url].off&&key.split("\n").includes(url));
 useAutoRefresh(()=>Promise.all(lost.map(url=>load(url,true,true))),lost.length>0);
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
const isScreen=(id:string)=>screens.some(screen=>screen.id===id);
function ownerOf(s:Pick<Setting,"screenId">,locale:Locale):{href:string;label:string}|null{
 return isScreen(s.screenId)?{href:screenPath(s.screenId),label:screenLabel(s.screenId,locale)}:programmePageReference(s.screenId,locale);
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
/** So many rows are drawn at a time: a phone does not draw a hundred controls at once. */
const ROWS=40;
/** The settings of one work area as rows, with a choice of which to show. A search gives several areas, each under its name. */
export function SettingGroups({settings,locale,byArea=false}:{settings:Setting[];locale:Locale;byArea?:boolean}){
 const t=AREA[locale];
 const [filter,setFilter]=useState<Filter>("all");
 const [most,setMost]=useState(ROWS);
 const choose=(f:Filter)=>{setFilter(f);setMost(ROWS);};
 const {reads,load}=useReads(settings.map(s=>s.web.read).filter(Boolean));
 const statuses=useContext(ViewerAccess);
 const groups=useMemo(()=>{
  const by=new Map<string,Setting[]>();
  for(const s of settings)by.set(s.module,[...(by.get(s.module)??[]),s]);
  return [...by.entries()];
 },[settings]);
 if(settings.length===0)return <StateMessage kind="empty" message={t.noSettings}/>;
 const readOf=(s:Setting)=>s.web.read?reads[s.web.read]:undefined;
 // What has its own dialog is changed here too; who only approves it does not change it.
 const holds=(right:string|null)=>statuses?.["set."+right]!=="role";
 const mine=(s:Setting)=>changeable(s,readOf(s),holds(settingRight(s.permission)))||(FORM_KEYS.has(s.key)&&readOf(s)?.state!=="denied"&&holds(proposeRight(s.permission)));
 const keeps:Record<Filter,(s:Setting)=>boolean>={all:()=>true,mine,different:s=>differs(s,valueNow(s,readOf(s)))===true};
 const count=(f:Filter)=>settings.filter(keeps[f]).length,left=settings.filter(keeps[filter]);
 const loading=settings.some(s=>s.web.read&&(!readOf(s)||readOf(s)!.state==="loading"));
 // What the reader can change stands first in its group, what is hidden from the job last. The order is settled once, when every value was read.
 // A later read, such as "Try again" on one row, does not send the others back.
 const [settled,setSettled]=useState(false);
 useEffect(()=>{if(!loading)setSettled(true);},[loading]);
 const rank=(s:Setting)=>!settled||mine(s)?0:readOf(s)?.state==="denied"?2:1;
 const inOrder=(list:Setting[])=>[...list].sort((a,b)=>rank(a)-rank(b)||PLACES.indexOf(placeOf(a))-PLACES.indexOf(placeOf(b)));
 /** The headed parts of one module: its own topics where the register names several, otherwise by the kind of control. */
 const partsOf=(all:Setting[],list:Setting[]):{id:string;name:string;list:Setting[]}[]=>{
  const topics=new Map<number,string>();
  for(const s of all)topics.set(s.topic?.[2]??99,s.topic?s.topic[locale==="fr"?1:0]:t.otherTopic);
  const parts=!byArea&&topics.size>1?[...topics].sort((a,b)=>a[0]-b[0]).map(([at,name])=>({id:"topic-"+at,name,list:list.filter(s=>(s.topic?.[2]??99)===at)})):
   PLACES.map(place=>({id:place as string,name:t[place],list:list.filter(s=>placeOf(s)===place)}));
  return parts.map(p=>({...p,list:inOrder(p.list)})).filter(p=>p.list.length>0);
 };
 // The page search cuts its own results.
 let room=byArea?Infinity:most;
 return <>
  <div className={styles.filters} role="group" aria-label={t.show}>{(["all","mine","different"] as const).map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>choose(f)}><span className={styles.long}>{t[f]}</span><span className={styles.short}>{f==="all"?t.all:f==="mine"?t.mineShort:t.differentShort}</span> <small>{f!=="all"&&loading?"…":count(f)}</small></button>)}</div>
  {left.length===0&&<StateMessage kind={loading?"loading":"empty"} message={loading?t.valueLoading:t.noneInFilter} action={loading?undefined:<button type="button" className="button-secondary" onClick={()=>choose("all")}><Eye aria-hidden="true"/>{t.showAll}</button>}/>}
  {groups.map(([module,all])=>{
   const list=all.filter(keeps[filter]);
   if(!list.length)return null;
   const pages=[...new Map(all.map(s=>ownerOf(s,locale)).filter((p):p is {href:string;label:string}=>p!==null).map(p=>[p.href,p] as const)).values()];
   return <section key={module} className={styles.group} aria-label={areaName(module,locale)}>
    {byArea&&<h3>{areaName(module,locale)}</h3>}
    {partsOf(all,list).map(part=>{
     const here=part.list.slice(0,Math.max(0,room));
     room-=here.length;
     return here.length>0&&<section key={part.id} className={styles.place} aria-label={part.name}>
      {!byArea&&<h3>{part.name} <small>{part.list.length}</small></h3>}
      <ul className={styles.settings}>{here.map(s=><li key={s.key}><SettingCard s={s} locale={locale} read={readOf(s)} reload={()=>{if(s.web.read)void load(s.web.read);}}/></li>)}</ul></section>;
    })}
    {!byArea&&pages.length>0&&<div className={styles.pages}>{pages.slice(0,3).map(p=><Link key={p.href} href={p.href}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:p.label})}</Link>)}</div>}
   </section>;
  })}
  {!byArea&&left.length>most&&<button type="button" className="button-secondary" onClick={()=>setMost(n=>n+ROWS)}><Plus aria-hidden="true"/>{fill(t.moreRows,{n:Math.min(ROWS,left.length-most)})}</button>}</>;
}

/** One setting: its name, one line, and beside it the control that changes it. The "?" after the name explains the rest: both states, the standard value, where and
 * since when it counts, what to mind, who changes and who approves it, and the last change. */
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
 // A value that no service uses yet is shown, never changed: a change would look as if it had an effect.
 const unused=/\(not in use yet\)/i.test(s.labelEn);
 const mayChange=!unused&&changeable(s,read,holdsRight),mayWrite=mayChange&&!!s.web.write,mayEdit=mayChange&&!!s.web.module;
 const view=moduleView(s,read),own=view?.settings?.find(x=>x.key===s.web.module!.key);
 const installed=s.state==="installation";
 // A clinical value waits for a second person unless its form says how it is saved: a workflow rule, for one, applies at once, and the page must not say it was only sent.
 const how=s.web.write,stated=how?.secondPerson!==undefined||!!how?.secondPersonFrom;
 const secondPerson=!!s.web.decision||(stated?how?.secondPerson===true||(!!how?.secondPersonFrom&&valueAt(data,how.secondPersonFrom)===true):!!s.clinical);
 // A module setting under the two-person rule carries its open proposal, or null.
 const governed=!!own&&"proposal" in own,waiting=governed&&!!(own as {proposal?:unknown}).proposal,waits=own?governed:secondPerson;
 // A list or a longer form (prices, shifts, templates) is changed in its own dialog, from here.
 const {proposes,decides}=useSteps(s),ListForm=holdsRight||decides?SETTING_FORMS[s.key]:undefined;
 // Who only approves opens the same dialog, under a word that says so.
 const looks=!!ListForm&&!mayChange&&decides&&!proposes,press=looks?t.lookApprove:t.change;
 const inline=mayEdit&&own?moduleInline(s,own,locale):mayWrite?formInline(s,data,read?.scope,secondPerson,locale):null;
 // The names of a value chosen from another service's list; also for a reader who may not change it.
 const choices=useChoices(read?.state==="ready"?ownField(s)?.choicesFrom:undefined,locale);
 const single=rows.length===1&&(s.web.valuePath||rows[0]===data);
 const word=(v:string)=>{
  if(choices)return choices.say(v===words.notSet||v===words.none?"":v);
  if(yesNo&&(v==="1"||v===words.yes))return t.on;
  if(yesNo&&(v==="0"||v===words.no))return t.off;
  const said=meaning[v];return said?said.charAt(0).toUpperCase()+said.slice(1):sizeWords(full,v,locale)||v;};
 const current=own?shown(own.value,locale,choicesOf(own).length>0):!s.web.read?installed?t.installationValue:t.valueElsewhere:!read||read.state==="loading"?t.valueLoading:read.state==="denied"?t.valueDenied:read.off?t.notSetUp:read.state==="failed"?null:
  rows.length===0?t.noEntries:single?show(rows[0]):rows.length===1?t.entry1:fill(t.entries,{n:rows.length});
 // The standard value in words; a service that does not know the setting yet (an update under way) is never shown as an empty choice.
 const standard=s.type==="secret"?t.secret:word(own&&own.default!==null?shown(own.default,locale,choicesOf(own).length>0):describe(s.default,{...words,notSet:words.none}));
 const inForce=valueNow(s,read),unread=read?.state==="ready"&&!inline&&!ListForm&&(!!view&&!own||yesNo&&!!s.web.valuePath&&(inForce===undefined||inForce===null));
 // What stands beside the name when there is no control: a short value; a long one is read behind the "?".
 const brief=!s.web.read||read?.state==="denied"||read?.off||unread?"":current===null?"":current.length>60?current.slice(0,57)+"…":word(current);
 const unit=/^\d+$/.test(brief)?unitFor(s,full,locale):"";
 const who=single?person(changedBy(meta(rows[0])),t):"",at=single?when(changedAt(meta(rows[0]))):"";
 const lock=unused||!s.web.write&&!s.web.module?null:!mayChange&&read?.state==="ready"?(s.web.write?.mayPath?(locale==="fr"?s.web.write.whoFr:s.web.write.whoEn):whoChanges(s.permission,locale)??t.noRight)??t.noRight:null;
 // This page itself is not offered as "the page where it is changed".
 const elsewhere=owner&&!installed&&!unused&&s.screenId!=="M29-S01"?owner:null;
 const seen=pageOfEffect(s,isScreen),seenOn=seen?ownerOf({screenId:seen},locale):null,since=sinceWhen(s.effect,locale);
 const parts=split(help??""),on=inForce===true||inForce===1||inForce==="1"||inForce==="ON"?true:inForce===false||inForce===0||inForce==="0"||inForce==="OFF"?false:null;
 // Whether another person approves is said only where it is known.
 const second=installed?null:s.web.module&&!own?t.secondUnread:!s.web.write&&!s.web.module&&!secondPerson?t.secondThere:waits?t.secondYes:t.secondNo;
 const list=read?.state==="ready"&&rows.length>0&&!single;
 return <article className={styles.setting} aria-label={name} data-setting-key={s.key}>
  <div className={styles.what}><div className={styles.name}><h4>{name}</h4>
    <Explain name={name} lead={parts.what||firstSentence((on===false?parts.off:parts.on)||name)} locale={locale}>
     <Facts rows={[[t.whenOn,parts.on],[t.whenOff,parts.off],
      [t.current,<span key="now">{unread?t.unread:current===null?t.valueFailed:word(current)}{unit?" "+unit:""}{(who||at)&&<> · {[who,at].filter(Boolean).join(" · ")}</>}</span>],
      [t.standard,standard+(unitFor(s,full,locale)&&/^\d+$/.test(standard)?" "+unitFor(s,full,locale):"")],
      [t.allowed,Object.keys(meaning).length||yesNo?"":limits(s,locale,v=>own?shown(v,locale,true):optionWord(ownField(s)??{},v,locale))],
      [t.worksIn,<span key="where" data-setting-effect>{seenOn?<>{areaName(s.module,locale)} · <Link href={seenOn.href}>{seenOn.label}</Link></>:s.module==="M29"?t.wholeHospital:areaName(s.module,locale)}{since&&" · "+t.counts+" "+since}</span>],
      [t.risk,riskOf(s,locale)],[t.secondAsk,second],
      [t.permission,<span key="who">{lock?<span data-setting-who>{lock} </span>:null}{permissionLabel(s.permission,s.module,locale)}</span>],
      [t.installationWhere,installed?<span key="there" data-setting-installation>{locale==="fr"?s.changedFr:s.changedEn}</span>:""],
      [t.whereChanged,elsewhere?<Link key="page" data-screen-id={s.screenId} href={elsewhere.href}>{elsewhere.label}</Link>:""],
      [t.notReady,gap?programmeDisplayText(gap,locale):""],[t.notKnownYet,view&&!own?t.notOffered:""]]}/>
     {list&&<details><summary>{t.entriesHere} ({rows.length})</summary><ul>{rows.slice(0,50).map((row,i)=><li key={i}>{show(row)} · {[reviewState(row)?stateWord(locale,reviewState(row)):"",person(changedBy(row),t),when(changedAt(row))].filter(Boolean).join(" · ")||t.notSaid}</li>)}</ul></details>}
     <details><summary>{t.basis}</summary><p lang="en">{programmeDisplayText(plainBasis(s.basis),"en")}</p></details>
    </Explain></div>
   {(s.clinical&&secondPerson||governed||waiting||s.state==="gap"||installed)&&<div className={styles.badges}>
    {s.clinical&&secondPerson&&<Badge tone="info">{t.secondPerson}</Badge>}{governed&&!(s.clinical&&secondPerson)&&<Badge tone="info">{t.secondPerson}</Badge>}{waiting&&<Badge tone="warning">{t.awaitingSecond}</Badge>}
    {s.state==="gap"&&<Badge tone="warning">{t.notReady}</Badge>}{installed&&<Badge tone="info">{t.installation}</Badge>}</div>}
   {help&&<p className={styles.note}>{rowLine(help,on)}</p>}
  </div>
  {inline?<SettingControl key={(own?.version??"")+"|"+inline.value} s={s} name={name} inline={inline} choices={choices} waits={waits} locale={locale} reload={reload} onSaved={sent=>{setDone(sent?t.sent:t.savedChange);reload();}}/>:
   <div className={styles.control}>
    {current===null?<><span className={styles.refused} role="alert">{t.failedShort}</span><button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{t.retry}</button></>:
     unread?<span className={styles.value} data-unread><span className={styles.note}>{fill(t.standardUnread,{v:standard})}</span></span>:<span className={styles.value}>{lock&&<Lock aria-hidden="true"/>}{brief?<b>{brief}{unit?" "+unit:""}</b>:!installed&&(s.web.read||!elsewhere)&&<span className={styles.note}>{read?.state==="denied"?t.hiddenShort:current}</span>}</span>}
    {mayChange||ListForm?<button type="button" className="button-secondary" aria-haspopup="dialog" aria-expanded={editing} aria-label={press+": "+name} onClick={()=>{setDone("");setNotice("");setEditing(true);}}>{looks?<Eye aria-hidden="true"/>:<Pencil aria-hidden="true"/>}{press}</button>
     :elsewhere&&!s.web.write&&!s.web.module&&<Link className="button-secondary" data-screen-id={s.screenId} href={elsewhere.href} title={elsewhere.label}><ArrowRight aria-hidden="true"/>{t.openShort}<span className="visually-hidden">: {elsewhere.label}</span></Link>}
   </div>}
  {ListForm&&!inline&&<InFrontDialog open={editing} onClose={()=>{setEditing(false);reload();}} title={name} icon={looks?Eye:Pencil} lang={locale}><ListForm s={s} locale={locale} onSaved={reload}/></InFrontDialog>}
  {own&&mayEdit&&!inline&&!ListForm&&<InFrontDialog open={editing} onClose={()=>setEditing(false)} title={t.change} description={name} icon={Pencil} lang={locale}>
   <SettingRow key={own.key+"@"+own.version} base={s.web.module!.base} lang={locale} setting={own} canEdit safety={s.safety} safetyWhenOn={s.safetyWhenOn} onView={()=>reload()} reload={async()=>reload()} notice={notice} setNotice={setNotice}/>
  </InFrontDialog>}
  {mayWrite&&!inline&&!ListForm&&<InFrontDialog open={editing} onClose={()=>setEditing(false)} title={secondPerson?t.propose:t.change} description={name} icon={Pencil} lang={locale}>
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
  body:()=>{const off=switchedOff(write,before,input),alone=checkTakenAway(write,before,input),stops=stopsWith(write,before,input,locale);return (stops?stops+" ":"")+(off.length?fill(t.safetyOff,{names:off.map(f=>label(f.name)).join(", ")})+" ":"")+(alone.length?fill(t.withoutCheckNames,{names:alone.map(f=>label(f.name)).join(", ")})+" ":"")+fill(secondPerson?t.confirmSendBody:t.confirmNowBody,{name});}};
 const submit=(e:FormEvent)=>{
  e.preventDefault();
  const content=JSON.stringify(input);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  const open=unanswered(write,input);
  if(open){setBad(open);setError(fill(t.badField,{name:label(open)}));return;}
  // A list with a half filled or repeated row is not sent.
  for(const f of write.fields){const list=fieldList(f,locale),why=list&&listProblem(list,String(input[f.name]??""),locale);if(why){setBad(f.name);setError(label(f.name)+": "+why);return;}}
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
  setError(status===401||status===403?t.cannotSave:status===0||status>=500?answerLostText(locale):t.notSaved);
 };
 const change=(field:string,value:string|boolean)=>setInput(old=>({...old,[field]:value}));
 return <>
  <form className="form-stack" noValidate onSubmit={submit}>
   {write.fields.some(f=>f.required)&&<RequiredNote lang={locale}/>}
   <FormSection legend={fill(secondPerson?t.proposeFor:t.changeFor,{name})} columns={2}>
    {write.fields.map(f=>{const list=fieldList(f,locale);return list?
     <FieldList key={f.name} control={list} label={label(f.name)} error={bad===f.name?fill(t.badField,{name:label(f.name)}):null} value={String(input[f.name]??"")} locale={locale} disabled={busy} onChange={v=>change(f.name,v)}/>:
     (f.type==="boolean"||f.type==="flag")&&before[f.name]===undefined?
     <Field key={f.name} lang={locale} label={label(f.name)} required error={bad===f.name?fill(t.badField,{name:label(f.name)}):null}>
      <select value={input[f.name]===undefined?"":input[f.name]?"yes":"no"} onChange={e=>setInput(old=>{const next={...old};if(e.target.value)next[f.name]=e.target.value==="yes";else delete next[f.name];return next;})}><option value="">{t.choose}</option><option value="yes">{t.yes}</option><option value="no">{t.no}</option></select>
     </Field>:
     f.type==="boolean"||f.type==="flag"?<CheckField key={f.name} lang={locale} label={label(f.name)} checked={input[f.name]===true} onChange={checked=>change(f.name,checked)}/>:
     <Field key={f.name} lang={locale} label={label(f.name)} required={f.required} wide={f.type==="json"||f.type==="codes"||f.type==="lines"} error={bad===f.name?fill(t.badField,{name:label(f.name)}):null}
      hint={f.type==="integer"||f.type==="number"?(limits(f,locale)?t.allowed+": "+limits(f,locale):undefined):f.type==="list"?t.listHint:f.type==="lines"?t.linesHint:f.type==="codes"?(locale==="fr"?"Un par ligne : code|anglais|français":"One per line: code|English|French"):undefined}>
      {f.type==="select"?<select value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}><option value="">{words.choose}</option>{f.options!.map(o=><option key={o} value={o}>{optionWord(f,o,locale)}</option>)}</select>:
       f.type==="json"||f.type==="codes"||f.type==="lines"?<textarea rows={5} value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}/>:
       <input type="text" inputMode={f.type==="integer"||f.type==="number"?"numeric":undefined} maxLength={f.type==="text"?f.max:undefined} value={String(input[f.name]??"")} autoComplete="off" onChange={e=>change(f.name,e.target.value)}/>}
     </Field>;})}
   </FormSection>
   <FormError message={error||null}/>
   <FormActions primary={asks.send} icon={<Send aria-hidden="true"/>} busy={busy}
    secondary={<button type="button" className="button-secondary" disabled={busy} onClick={onClose}><X aria-hidden="true"/>{t.cancel}</button>}/>
  </form>
  <ConfirmDialog open={body!==null} lang={locale} tone="primary" busy={busy} title={asks.title} confirmLabel={asks.send} cancelLabel={t.cancel}
   message={body===null?"":asks.body()} onConfirm={()=>void send(body)} onCancel={()=>setBody(null)}/>
 </>;
}
