/**
 * What the services that own the settings tell of their own changes, for the change history (drawing 23): setting, value before, value after, person and
 * reason. Each service is one source beside the activity log. A source is read page by page, newest first; joined() puts them in one line of time and
 * covered() leaves out the log line of a change that the service already tells. Pure: no reads.
 */
import {optionWord,type Setting} from "./facility-settings.ts";
import {nameAndWords,numberControl,ownField,sizeWords,unitFor} from "./setting-view.ts";
import {SAME_MS,codeOf,type Step} from "./settings-history.ts";
import {settingCode} from "../audit/activity-words.ts";
import type {ActivityRow} from "../audit/activity";
type Lang="en"|"fr";
/** log: the "source|ACTION" lines of the activity log that this service stands behind. noReason: the service keeps no reason. */
export type Service={id:string;url:string;module:string|null;en:string;fr:string;log:RegExp;noReason?:boolean};
export const SERVICES:Service[]=[
 {id:"operations",url:"/api/operations/proxy/facility-settings/history",module:null,en:"Stores, billing and support services",fr:"Magasins, facturation et services de soutien",log:/^ops[.]facility-settings[|]/},
 {id:"hr",url:"/api/hr/proxy/facility-settings/history",module:"M24",en:"Human resources",fr:"Ressources humaines",log:/^m24[.]hr[|]/},
 {id:"nutrition",url:"/api/nutrition/proxy/facility-settings/history",module:"M26",en:"Meals and diets",fr:"Repas et régimes",log:/^m26[.]nutrition[|]/},
 {id:"analytics",url:"/api/analytics/proxy/facility-settings/history",module:"M28",en:"Reports and figures",fr:"Rapports et chiffres",log:/^m28[.]analytics[|]/},
 {id:"content",url:"/api/content/proxy/governance/settings/history",module:"M30",en:"Clinical review",fr:"Validation clinique",log:/^m30[.]content[|]/,noReason:true},
 {id:"integration",url:"/api/integrations/proxy/facility-settings/history",module:"M35",en:"Links with other systems",fr:"Liens avec d’autres systèmes",log:/^m35[.]integration[|]/},
 {id:"offline",url:"/api/offline/proxy/facility-settings/history",module:"M38",en:"Offline work",fr:"Travail hors ligne",log:/^m38[.]offline[|]/},
 {id:"fleet",url:"/api/fleet/proxy/facility-settings/history",module:"M39",en:"Installations",fr:"Installations",log:/^m39[.]fleet[|]/},
 {id:"reliability",url:"/api/reliability/proxy/facility-settings/history",module:"M40",en:"Server and backups",fr:"Serveur et sauvegardes",log:/^m40[.]reliability[|]/},
 {id:"programmes",url:"/api/programmes/proxy/facility-settings/history",module:"PROGRAMMES",en:"Health programmes",fr:"Programmes de santé",log:/^programmes[.]exchange[|]/},
 {id:"portal",url:"/api/patient-portal/proxy/admin/settings/history",module:"M18",en:"Patient portal",fr:"Portail patient",log:/^m18[.]portal[|]/}
];

export type Entry={id:string;module:string|null;key:string;step:Step;before:unknown;after:unknown;why:string;by:string;at:string};
const STEP:Record<string,Step>={CHANGED:"changed",PROPOSED:"asked",APPROVED:"approved",REJECTED:"declined"};
const text=(v:unknown)=>typeof v==="string"?v:"";
/** One page of a service, or null when the answer is not what the contract says: it then counts as not read, and is never shown in part. */
export function parseEntries(answer:unknown,service:Service):{items:Entry[];next:number|null;modules:string[]|null}|null{
 const a=answer as {items?:unknown;nextOffset?:unknown;modules?:unknown}|null;
 if(!a||!Array.isArray(a.items)||!(a.nextOffset===null||Number.isInteger(a.nextOffset)))return null;
 const items:Entry[]=[];
 for(const x of a.items as Record<string,unknown>[]){
  const step=STEP[text(x?.step)],module=service.module??text(x?.module);
  if(!step||!module||!text(x.id)||!text(x.key)||!text(x.actorId)||Number.isNaN(Date.parse(text(x.occurredAt)))||!("value" in x))return null;
  items.push({id:text(x.id),module,key:text(x.key),step,before:x.previousValue??null,after:x.value,why:text(x.reason),by:text(x.actorId),at:text(x.occurredAt)});
 }
 return {items,next:a.nextOffset as number|null,modules:Array.isArray(a.modules)?a.modules.map(String):null};
}

/** The registered setting behind the key a service uses: the key itself, or the one its read path names. */
export function settingsByKey(register:readonly Setting[]):Map<string,Setting>{
 const out=new Map<string,Setting>();
 for(const s of register){
  const named=/(?:^|[.])(?:settings|s)?[.]?key=((?:\\.|[^.\\])+)[.]value$/.exec(s.web.valuePath??"")?.[1]?.replace(/\\/g,"");
  for(const k of [s.key,named])if(k&&!out.has(s.module+"|"+k))out.set(s.module+"|"+k,s);
 }
 return out;
}
/** The setting a log line names, from the module and key in its code; undefined when the line names none or a code that was cut short. */
export function settingOfLine(row:Pick<ActivityRow,"action"|"source">,byKey:ReadonlyMap<string,Setting>):Setting|undefined{
 const code=settingCode(row.action),module=code?.module??SERVICES.find(s=>s.module&&s.log.test(row.source.toLowerCase()+"|"))?.module;
 return code&&module?byKey.get(module+"|"+code.key.toLowerCase()):undefined;
}
const readable=(code:string)=>/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(code)&&/[A-Z]/.test(code)?code.toLowerCase().replaceAll("_"," "):code;
type Coded={code?:unknown;en?:unknown;fr?:unknown};
/** One entry of a list: its name in this language, or its parts. */
function item(v:unknown,s:Setting|undefined,lang:Lang):string{
 if(v&&typeof v==="object"&&!Array.isArray(v)){
  const c=v as Coded,own=text(lang==="fr"?c.fr:c.en);
  return own||Object.values(v).map(x=>item(x,s,lang)).filter(Boolean).join(" · ");
 }
 return Array.isArray(v)?v.map(x=>item(x,s,lang)).join(" · "):oneValue(v,s,lang);
}
function oneValue(v:unknown,s:Setting|undefined,lang:Lang):string{
 const fr=lang==="fr",on=(x:boolean)=>x?fr?"Activé":"On":fr?"Désactivé":"Off";
 if(typeof v==="boolean")return on(v);
 if(typeof v==="number"){
  if(!s||typeof v!=="number"||s.type==="AMOUNTS")return String(v);
  const label=fr?s.labelFr:s.labelEn,{words}=nameAndWords(label),c=numberControl(s.min,s.max,words);
  if(c.kind==="switch")return on(v===1);
  const named=c.options.find(o=>o.value===String(v))?.label??(words[String(v)]&&words[String(v)].charAt(0).toUpperCase()+words[String(v)].slice(1));
  return named||sizeWords(label,String(v),lang)||[String(v),unitFor(s,label,lang)].filter(Boolean).join(" ");
 }
 if(typeof v!=="string")return "";
 if(v==="")return fr?"Vide":"Empty";
 const field=(s&&ownField(s))??(s as Parameters<typeof optionWord>[0]|undefined)??{},word=optionWord(field,v,lang);
 return word===v?readable(v):word;
}
/** The change in words. A list says what was added and taken away, because the whole list would hide it. */
export function changeWords(e:Pick<Entry,"before"|"after">,s:Setting|undefined,lang:Lang):string[]{
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en,none=e.before===null||e.before===undefined;
 const show=(v:unknown)=>Array.isArray(v)?v.map(x=>item(x,s,lang)).join(", ")||tr("Empty list","Liste vide"):v&&typeof v==="object"?item(v,s,lang):oneValue(v,s,lang);
 if(Array.isArray(e.before)&&Array.isArray(e.after)&&e.before.length+e.after.length>6){
  const old=e.before.map(x=>item(x,s,lang)),now=e.after.map(x=>item(x,s,lang)),added=now.filter(x=>!old.includes(x)),gone=old.filter(x=>!now.includes(x));
  return added.length+gone.length?[...(added.length?[tr("Added: ","Ajouté : ")+added.join(", ")]:[]),...(gone.length?[tr("Taken away: ","Enlevé : ")+gone.join(", ")]:[])]:[tr("Same entries, in another order or with other details","Mêmes éléments, dans un autre ordre ou avec d’autres détails")];
 }
 return [(none?tr("Value set at installation","Valeur fixée à l’installation"):show(e.before))+" → "+show(e.after)];
}

/** One source as far as it was read. next: undefined before the first page, null after the last. */
export type Track={id:string;last:number|null;next:string|null|undefined;stopped:boolean};
const open=(t:Track)=>!t.stopped&&t.next!==null;
/** Nothing at or before this moment may be shown yet: an unfinished source could still hold a newer line. A source that stopped does not hide the others. */
export const horizon=(tracks:readonly Track[]):number=>Math.max(-Infinity,...tracks.filter(open).map(t=>t.last===null?Infinity:t.last+SAME_MS));
/** The sources to read next: every one not yet begun, else the one that holds the horizon. */
export function toRead(tracks:readonly Track[]):string[]{
 const fresh=tracks.filter(t=>open(t)&&t.next===undefined);
 if(fresh.length)return fresh.map(t=>t.id);
 const left=tracks.filter(open),top=horizon(left);
 return left.filter(t=>t.last===null||t.last+SAME_MS===top).slice(0,1).map(t=>t.id);
}
/** Does a service already tell the change of this log line? The same person at the same moment, in the lines this service stands behind. */
export function covered(row:Pick<ActivityRow,"action"|"source"|"outcome"|"occurredAt"|"actorRef">,told:readonly {service:Service;entry:Pick<Entry,"by"|"at">}[]):boolean{
 if(row.outcome!=="SUCCESS")return false;
 const key=row.source.toLowerCase()+"|"+codeOf(row.action),at=Date.parse(row.occurredAt),who=row.actorRef.toLowerCase();
 return told.some(({service,entry})=>entry.by.toLowerCase()===who&&Math.abs(Date.parse(entry.at)-at)<=SAME_MS&&service.log.test(key));
}
/** The question for a service: these days, this person, from this line on. */
export function serviceUrl(service:Service,staff:string,instants:{from:string|null;to:string|null},offset:number):string{
 const q=new URLSearchParams({...(instants.from?{from:instants.from}:{}),...(instants.to?{to:instants.to}:{}),...(staff?{staff}:{}),...(offset?{offset:String(offset)}:{}),limit:"50"});
 return service.url+"?"+q;
}
