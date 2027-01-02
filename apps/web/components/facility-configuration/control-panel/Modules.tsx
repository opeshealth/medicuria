"use client";
/** Modules (drawing 23): every part of the platform, whether it runs, and the switch that turns it on or off. Staff sign-in keeps the switches and
 * decides who may turn them; whether a service answers comes from the server watch. The two are read apart, so one can fail without the other. */
import {CircleCheck,CircleHelp,CircleMinus,CircleX,Hourglass,LogIn,Power,Printer,SlidersHorizontal} from "lucide-react";
import {useCallback,useContext,useRef,useState} from "react";
import type {ReactNode} from "react";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import catalog from "../../../lib/app-shell/catalog.json";
import {moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import register from "../../../lib/facility-configuration/settings-index.json";
import {NEEDS,dependents,moduleState,outcome,readSwitches,refusal,safetyWarning,stops,takesEffect} from "../../../lib/facility-configuration/module-facts";
import type {ModuleState,ModuleSwitch,Probe} from "../../../lib/facility-configuration/module-facts";
import {csrf} from "../../../lib/facility-configuration/api";
import {call,classify} from "../../../lib/reliability/client";
import type {Failure,Result} from "../../../lib/reliability/client";
import {uuidV4} from "../../../lib/uuid";
import {Button,StateMessage} from "../../dashboards/kit";
import {printRegister} from "../../print/print-register";
import {useLoad} from "../../reliability/ui";
import {SECTION_OF} from "../text";
import type {Locale} from "../text";
import {Chips,Head,Pill,Switch,WhyDialog,styles,words} from "./parts";
import type {Icon,PanelProps,Tone} from "./parts";
import {Explain,Facts} from "../Explain";
import own from "./Modules.module.css";

type Known={id:string;group:string;service:string};
const ADDRESS="/api/identity-and-access/modules";
/** The health programmes are no module of the catalogue; they stand with the clinical ones. */
const GROUPS=catalog.groups.map(({id,en,fr})=>({id,en,fr}));
const MODULES:Known[]=catalog.groups.flatMap(g=>[...g.modules.map(m=>({id:m.id,group:g.id,service:m.service})),...(g.id==="clinical"?[{id:"PROGRAMMES",group:g.id,service:"programmes"}]:[])]);
const ORDER=MODULES.map(m=>m.id);
/** Modules behind the hospital release gate (lib/issue71-module-gate.mjs): the server opens them only with the hospital's release reference. */
const GATED=new Set(catalog.groups.flatMap(g=>g.modules).filter(m=>m.gated).map(m=>m.id));
/**
 * Switched on by the hospital and still closed by the release gate. The shell already knows it: it marks a module "off" when the hospital switched it
 * off or when the gate is closed (module-status.mjs), so a gated module whose switch is on and whose status is "off" is waiting for the release
 * reference. Its service may well answer, but every page of it is refused (503 module_not_authorized): it must not be called running. Read only:
 * nothing here sets a reference or opens a gate.
 */
export const gateClosed=(id:string,on:boolean,statuses:Record<string,string|undefined>|null|undefined):boolean=>on&&GATED.has(id)&&statuses?.[id]==="off";
const GATE={en:"Waiting for the hospital’s release reference",fr:"En attente de la référence de mise en service de l’hôpital"};
/** Settings of each module, counted as the settings page lists them. */
const COUNT:Record<string,number>={};
for(const s of register as {key:string;module:string}[])
 if(!s.key.startsWith("m29.facilityProfile.")&&s.key!=="m33.adminSettings.timeZone"&&s.key!=="m33.adminSettings.defaultLanguage")COUNT[s.module]=(COUNT[s.module]??0)+1;
const nameOf=(id:string,l:Locale)=>id==="PROGRAMMES"?(l==="fr"?"Programmes de santé":"Health programmes"):moduleLabel(id,l);
const offline=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
const failure=(status:number,code:string):Failure=>({ok:false,kind:code==="offline"?"offline":classify(status),status,code,details:[]});
const codeOf=(json:unknown)=>typeof (json as {error?:unknown}|null)?.error==="string"?(json as {error:string}).error:"";

/** The switches of the hospital, as the service says them. */
async function readModules(signal:AbortSignal):Promise<Result<ModuleSwitch[]>>{
 if(offline())return failure(0,"offline");
 try{
  const res=await fetch(ADDRESS,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal});
  const json:unknown=await res.json().catch(()=>null);
  if(!res.ok)return failure(res.status,codeOf(json));
  const data=readSwitches(json);
  return data?{ok:true,status:res.status,data}:failure(503,"invalid_response");
 }catch{return failure(0,"unavailable");}
}
/** Which services answer. A failed read is an answer of its own: an old "running" must not stay on the screen. */
type Health={probes:Probe[]|null;refused:boolean};
async function readHealth(signal:AbortSignal):Promise<Result<Health>>{
 const r=await call<{services?:Probe[]}>("GET","server-health",{signal});
 return {ok:true,status:200,data:{probes:r.ok&&Array.isArray(r.data?.services)?r.data.services:null,refused:!r.ok&&r.kind==="forbidden"}};
}
/** Sends one switch. An answer that cannot be read counts as lost, because the switch may have been made. */
async function sendSwitch(id:string,body:{on:boolean;version:number;reason:string;commandId:string}):Promise<{status:number;code:string}>{
 if(offline())return {status:0,code:"offline"};
 try{
  const res=await fetch(ADDRESS+"/"+id+"/switch",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify(body)});
  const json=await res.json().catch(()=>null) as {on?:unknown}|null;
  return res.ok&&json?.on!==body.on?{status:0,code:"lost"}:{status:res.ok?200:res.status,code:codeOf(json)};
 }catch{return {status:0,code:"lost"};}
}

const STATE:Record<ModuleState,{tone:Tone;icon:Icon;en:string;fr:string}>={
 off:{tone:"off",icon:CircleMinus,en:"Switched off",fr:"Désactivé"},running:{tone:"ok",icon:CircleCheck,en:"Running",fr:"En marche"},
 down:{tone:"bad",icon:CircleX,en:"Not answering",fr:"Ne répond pas"},unknown:{tone:"warn",icon:CircleHelp,en:"Not known",fr:"Non connu"}};
type Filter="all"|"on"|"off"|"bad";

export function Modules({locale,go}:PanelProps){
 const tr=words(locale),list=useLoad(readModules,[]),health=useLoad(readHealth,[]),access=useContext(ViewerAccess);
 const [filter,setFilter]=useState<Filter>("all");
 // The module as it was when the question opened: a list read again meanwhile must not change what is being sent.
 const [asked,setAsked]=useState<ModuleSwitch|null>(null);
 const [notice,setNotice]=useState<{tone:"ok"|"warn";text:string}|null>(null);
 // One command for each wish until a definite answer; the reason is left out, so correcting a word after a lost answer is still the same command.
 const commands=useRef(new Map<string,string>());
 const unanswered=useRef(false);
 const reload=list.reload;
 // Closed after a lost answer: the list says whether the switch was made.
 const close=useCallback(()=>{setAsked(null);if(unanswered.current){unanswered.current=false;reload();}},[reload]);

 const data=list.data;
 const byId=new Map(data?.map(m=>[m.id,m]));
 const send=async(reason:string):Promise<string|void>=>{
  if(!asked)return;
  const {id,version}=asked,on=!asked.on,missing=on?(NEEDS[id]??[]).filter(n=>byId.get(n)?.on===false):[];
  if(missing.length)return tr("Switch these on first: ","Activez d’abord : ")+missing.map(n=>nameOf(n,locale)).join(", ")+".";
  const wish=id+":"+on+":"+version,commandId=commands.current.get(wish)??uuidV4();
  commands.current.set(wish,commandId);
  const {status,code}=await sendSwitch(id,{on,version,reason,commandId}),end=outcome(status,code);
  // Signed out: the command is kept too, the person may come back to it.
  if(end!=="again"&&status!==401)commands.current.delete(wish);
  if(end==="again"&&code!=="offline")unanswered.current=true;
  if(end==="again"||end==="refused")return refusal(status,code,locale);
  unanswered.current=false;
  setNotice(end==="look"?{tone:"warn",text:refusal(status,code,locale)}
   :{tone:"ok",text:nameOf(id,locale)+(on?tr(" is switched on. "," : activé. "):tr(" is switched off. "," : désactivé. "))+takesEffect(locale)});
  reload();
 };

 const head=(act?:ReactNode)=><Head about="modules" locale={locale} title={tr("Modules","Modules")} note={tr("Every part of the platform: whether it runs, and the switch that turns it on or off.","Chaque partie de la plateforme : son état et l’interrupteur qui l’active ou la désactive.")}>{act}</Head>;
 const news=<div aria-live="polite">{notice&&<News tone={notice.tone} text={notice.text}/>}</div>;
 if(!data)return <>{head()}{news}{list.phase==="failed"&&list.failure?<ListFailure failure={list.failure} locale={locale} onRetry={reload}/>:<StateMessage kind="loading" lang={locale} message={tr("Reading the modules…","Lecture des modules…")}/>}</>;

 const probes=health.data?.probes??null,healthRead=health.data!==undefined;
 // A module the service does not name has no switch that could be shown truthfully; it is said under the list.
 const rows=MODULES.flatMap(m=>{const s=byId.get(m.id);return s?[{...m,...s,state:moduleState(s.on,m.service,probes)}]:[];});
 const absent=ORDER.filter(id=>!byId.has(id));
 const fits:Record<Filter,(r:(typeof rows)[number])=>boolean>={all:()=>true,on:r=>r.on,off:r=>!r.on,bad:r=>r.state==="down"};
 const count=(f:Filter)=>rows.filter(fits[f]).length,shown=rows.filter(fits[filter]);
 const unwatched=rows.some(r=>r.state==="unknown");
 /** The modules as they are filtered, in the order and with the words of the page. */
 const print=()=>printRegister({title:tr("Modules","Modules"),filters:filter==="all"?[]:[filter==="on"?tr("Switched on","Activés"):filter==="off"?tr("Switched off","Désactivés"):tr("With a problem","Avec un problème")],
  table:{columns:[tr("Module","Module"),tr("Group","Groupe"),tr("Switch","Interrupteur"),tr("State","État"),tr("Needs","Dépend de")],rows:GROUPS.flatMap(g=>shown.filter(r=>r.group===g.id).map(r=>[nameOf(r.id,locale),locale==="fr"?g.fr:g.en,
   r.alwaysOn?tr("Always on","Toujours actif"):r.on?tr("On","Activé"):tr("Off","Désactivé"),gateClosed(r.id,r.on,access)?GATE[locale==="fr"?"fr":"en"]:STATE[r.state][locale==="fr"?"fr":"en"],(NEEDS[r.id]??[]).map(x=>nameOf(x,locale)).join(", ")]))}},locale);
 return <>{head(<button type="button" className="button-secondary" aria-haspopup="dialog" disabled={!shown.length||(!healthRead&&!health.failure)} onClick={print}><Printer aria-hidden="true"/>{tr("Print list","Imprimer la liste")}</button>)}{news}
  <Chips<Filter> label={tr("Show","Afficher")} value={filter} onChange={setFilter} choices={[{id:"all",name:tr("All","Tous"),count:count("all")},{id:"on",name:tr("Switched on","Activés"),count:count("on")},
   {id:"off",name:tr("Switched off","Désactivés"),count:count("off")},{id:"bad",name:tr("With a problem","Avec un problème"),count:probes?count("bad"):undefined}]}/>
  {healthRead&&!probes&&<StateMessage kind={health.data?.refused?"denied":"unavailable"} lang={locale} onRetry={health.data?.refused?undefined:health.reload}
   message={health.data?.refused?tr("Your job may not see whether the services answer. The switches below are right.","Votre poste ne permet pas de voir si les services répondent. Les interrupteurs ci-dessous sont exacts.")
    :tr("Whether the services answer could not be read, so problems are not shown. The switches below are right.","L’état des services n’a pas pu être lu : les problèmes ne sont pas affichés. Les interrupteurs ci-dessous sont exacts.")}/>}
  {probes&&unwatched&&<p className={styles.n}>{tr("Not known: the server watch does not report the service of this module.","Non connu : la surveillance du serveur ne suit pas le service de ce module.")}</p>}
  {!shown.length&&(filter!=="bad"||probes)&&<StateMessage kind="empty" lang={locale} message={filter==="off"?tr("No module is switched off.","Aucun module n’est désactivé."):filter==="bad"?tr("No module has a known problem.","Aucun module n’a de problème connu."):tr("No module to show.","Aucun module à afficher.")}/>}
  {GROUPS.map(g=>{const inside=shown.filter(r=>r.group===g.id);return inside.length>0&&<section key={g.id} aria-label={locale==="fr"?g.fr:g.en}>
   <h3 className={styles.gh}>{locale==="fr"?g.fr:g.en} <small>{inside.length}</small></h3>
   <ul className={styles.rows}>{inside.map(r=>{
    const name=nameOf(r.id,locale),needs=NEEDS[r.id]??[],n=COUNT[r.id]??0,s=STATE[r.state],waiting=r.state==="unknown"&&!healthRead,gated=gateClosed(r.id,r.on,access);
    const settings=n+" "+tr(n>1?"settings":"setting",n>1?"paramètres":"paramètre");
    return <li key={r.id} className={styles.row+" "+styles.mod}>
     <div className={styles.what}><div className={styles.headline}><h4>{name}</h4><Explain name={name} lead={r.alwaysOn?tr("The platform cannot work without this module, so it has no switch.","La plateforme ne peut pas fonctionner sans ce module : il n’a pas d’interrupteur."):tr("The hospital uses it for: ","L’hôpital l’utilise pour : ")+lowerFirst(stops(r.id,locale)??name)} locale={locale}>
      {!r.alwaysOn&&<Facts rows={[[tr("When on","Si activé"),tr("It stands in the menus of the jobs that hold its rights.","Il figure dans les menus des postes autorisés.")],
       [tr("When off","Si désactivé"),tr("Its pages leave every menu and its work is refused. Nothing is deleted.","Ses pages quittent tous les menus et son travail est refusé. Rien n’est supprimé.")],
       [tr("Needs","Dépend de"),needs.map(x=>nameOf(x,locale)).join(", ")],[tr("Needed by","Nécessaire à"),dependents(r.id,ORDER).map(x=>nameOf(x,locale)).join(", ")],
       [tr("When it is felt","Quand cela se voit"),takesEffect(locale)],[tr("What to mind","À savoir avant de modifier"),safetyWarning(r.id,locale)??""],
       [tr("Second person","Seconde personne"),tr("No second person: a reason is asked, and the change stays in the history with your name.","Pas de seconde personne : un motif est demandé et la modification reste dans l’historique avec votre nom.")]]}/>}</Explain></div><p>{r.alwaysOn?tr("The platform needs it: it cannot be switched off.","Indispensable à la plateforme : ne peut pas être désactivé.")
      :needs.length?tr("Needs: ","Dépend de : ")+needs.map(x=>nameOf(x,locale)).join(", "):tr("Works on its own.","Fonctionne seul.")}</p>
      {gated&&<p data-release-gate={r.id}>{tr("Switched on here, but its pages stay closed on this server until the hospital’s release reference is recorded in the server’s settings. The switch on this page cannot open it.","Activé ici, mais ses pages restent fermées sur ce serveur tant que la référence de mise en service de l’hôpital n’est pas enregistrée dans les réglages du serveur. L’interrupteur de cette page ne peut pas l’ouvrir.")}</p>}</div>
     <div className={styles.st}>{gated?<Pill tone="warn" icon={Hourglass}>{GATE[locale==="fr"?"fr":"en"]}</Pill>:<Pill tone={waiting?"off":s.tone} icon={s.icon}>{waiting?tr("Reading…","Lecture…"):locale==="fr"?s.fr:s.en}</Pill>}</div>
     <div>{n>0&&<button type="button" className={"button-secondary "+own.settings} aria-label={settings+", "+name} onClick={()=>go(SECTION_OF[r.id]??"support",r.id)}><SlidersHorizontal aria-hidden="true"/>{settings}</button>}</div>
     <Switch name={name} on={r.on} locale={locale} locked={r.alwaysOn?tr("Always on","Toujours actif"):undefined} onChange={()=>{setNotice(null);setAsked({id:r.id,on:r.on,alwaysOn:r.alwaysOn,version:r.version});}}/>
    </li>;})}</ul></section>;})}
  {absent.length>0&&<p className={styles.n}>{tr("The server says nothing about: ","Le serveur ne dit rien de : ")}{absent.map(id=>nameOf(id,locale)).join(", ")}.</p>}
  {asked&&<Question asked={asked} on={id=>byId.get(id)?.on===true} off={id=>byId.get(id)?.on===false} locale={locale} onClose={close} send={send}/>}
 </>;
}

/** The result of the last switch, in words over the list; it stays until the next one. */
function News({tone,text}:{tone:"ok"|"warn";text:string}){
 const I=tone==="ok"?CircleCheck:CircleMinus;
 return <p className={styles.offnote}><I aria-hidden="true" className={styles[tone==="ok"?"tg":"tw"]}/><span>{text}</span></p>;
}
/** A sentence that goes on after a colon. */
const lowerFirst=(v:string)=>v.charAt(0).toLowerCase()+v.slice(1);
/** What the switch does to the hospital, before the reason is asked. */
function Question({asked,on,off,locale,onClose,send}:{asked:ModuleSwitch;on:(id:string)=>boolean;off:(id:string)=>boolean;locale:Locale;onClose:()=>void;send:(reason:string)=>Promise<string|void>}){
 const tr=words(locale),{id}=asked,stopping=asked.on,names=(ids:string[])=>ids.map(x=>nameOf(x,locale)).join(", ");
 const warning=safetyWarning(id,locale),what=stops(id,locale),lose=dependents(id,ORDER).filter(on),missing=(NEEDS[id]??[]).filter(off);
 return <WhyDialog open title={(stopping?tr("Switch off: ","Désactiver : "):tr("Switch on: ","Activer : "))+nameOf(id,locale)} locale={locale} icon={Power} danger={stopping} confirm={stopping?tr("Switch off","Désactiver"):tr("Switch on","Activer")} onClose={onClose} send={send}>
  <ul className={styles.pts}>{stopping?<>
   {warning&&<li className={own.warning}><b>{warning}</b></li>}
   {what&&<li>{tr("What stops: ","Ce qui s’arrête : ")}{what}</li>}
   <li>{tr("Its pages leave every menu and its work is refused, on computers and phones.","Ses pages quittent tous les menus et son travail est refusé, sur ordinateur et téléphone.")}</li>
   {lose.length>0&&<li className={own.warning}>{tr("These modules need it and lose that part: ","Ces modules en dépendent et perdent cette partie : ")}<b>{names(lose)}</b></li>}
   <li>{tr("Nothing is deleted. Records and settings come back when it is switched on.","Rien n’est supprimé. Les données et paramètres reviennent à la réactivation.")}</li>
  </>:<>
   <li>{tr("It returns to the menus of the jobs that hold its rights.","Il revient dans les menus des postes autorisés.")}</li>
   {missing.length>0&&<li className={own.warning}>{tr("Switch these on first: ","Activez d’abord : ")}<b>{names(missing)}</b></li>}
  </>}<li>{takesEffect(locale)}</li></ul>
 </WhyDialog>;
}
/** Why there is no list: signed out, not allowed, offline and no answer are different messages. */
function ListFailure({failure:f,locale,onRetry}:{failure:Failure;locale:Locale;onRetry:()=>void}){
 const tr=words(locale);
 if(f.kind==="unauthorized")return <StateMessage kind="login" lang={locale} message={tr("Your session has ended. Sign in again to see the modules.","Votre session est terminée. Reconnectez-vous pour voir les modules.")}
  action={<Button href="/login?workspace=operations" icon={LogIn}>{tr("Sign in","Se connecter")}</Button>}/>;
 if(f.kind==="forbidden")return <StateMessage kind="denied" lang={locale} message={tr("Your job may not see or switch the modules.","Votre poste ne permet pas de voir ni de commander les modules.")}/>;
 if(f.kind==="offline")return <StateMessage kind="unavailable" lang={locale} onRetry={onRetry} message={tr("You are offline. The modules cannot be read now.","Vous êtes hors connexion. Les modules ne peuvent pas être lus.")}/>;
 if(f.code.endsWith("not_configured"))return <StateMessage kind="unavailable" lang={locale} message={tr("Switching modules is not set up on this server.","La commande des modules n’est pas installée sur ce serveur.")}/>;
 return <StateMessage kind="error" lang={locale} onRetry={onRetry} message={tr("The modules could not be read. Nothing is known about their state.","Les modules n’ont pas pu être lus. Leur état n’est pas connu.")}/>;
}
