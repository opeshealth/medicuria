"use client";
/** The control of one setting in its row: a switch, a list, a number or a line of text. Touching it opens a strip under the row with the change, its
 * effect, the reason and the buttons, so a value is never saved by a slip of the hand. Lists and longer forms keep their own dialog. */
import {answerLostText} from "../../lib/clinical/server-message";
import {Check,Pencil,RotateCcw,Send,TriangleAlert,X} from "lucide-react";
import {useContext,useEffect,useId,useRef,useState} from "react";
import {uuidV4} from "../../lib/uuid";
import {describe,limits,optionWord,presentInput,proposal,stopsWith,checkTakenAway,switchedOff,TEXT,unanswered,valueAt,type Setting} from "../../lib/facility-configuration/facility-settings";
import {bytesOf,differs,fieldControl,inBytes,listControl,megabytes,nameAndWords,numberControl,offMeans,onOff,ownField,sizeWords,unitFor,whyField,type Control} from "../../lib/facility-configuration/setting-view";
import {listWords,type Look} from "../../lib/facility-configuration/setting-rows";
import {checkedValue,codeRule,parseAmounts,parseCodes,parseWholeNumbers,saveSetting,showWholeNumbers,type Code,type Setting as ModuleSetting,type Value} from "../../lib/settings/client";
import {choicesOf,refusedWords,shown} from "../settings/ModuleSettingsPanel";
import {ConfirmDialog} from "../dashboards/kit";
import {ChoicesNote,type Choices} from "./row-choices";
import {post} from "./send";
import {EDITOR,ListEditor,listProblem,type RowRules} from "./SettingEditors";
import {AREA,fill,type Locale} from "./text";
import {Unsaved} from "./under-settings";
import styles from "./facility-configuration.module.css";

/** Everything a row needs to draw and save one value, or null when the setting has to open its own form. */
export type Inline={control:Control;value:string;known:boolean;send:(typed:string,reason:string,command:string)=>Promise<"saved"|"sent"|{refused:string;reread?:boolean}>;
 /** The value is one the service would take. */ok:(typed:string)=>boolean;limits:string;why:{min:number;max:number;options:{value:string;label:string}[]}|null;safetyOff:(typed:string)=>string;
 /** What the service asks of the rows of a list: the entries that stay, and the longest code. */rows?:RowRules;/** A line of text typed in capitals. */upper?:boolean;/** The rule of the value in words, said when it is refused. */need?:string;/** The service keeps bytes; the value here is in megabytes. */mb?:boolean};

const yes=(v:unknown)=>v===true||v===1||v==="true"||v==="1";
/** The control of a value a module keeps as a list; null when the register and the service say nothing that makes it one. */
function moduleList(s:Setting&Look,own:ModuleSetting,locale:Locale):Control|null{
 const how=own.type==="CODES"?"codes":own.type==="TEXT"?"text":null,numbers=own.type==="WHOLE_NUMBERS"||own.type==="AMOUNTS";
 const said=how?listControl(s,how,v=>s.optionLabels?.[v]?.[locale==="fr"?1:0]??v):null;
 return said??(how==="codes"||numbers?{kind:"rows",options:[],rows:{shape:numbers?"numbers":"codes",join:", ",columns:[s.columnsEn,s.columnsFr],from:s.columnsFrom}}:null);
}
/** The value of a module setting as the page holds it, and back as its service takes it (null: the service would refuse it). */
const heldValue=(own:ModuleSetting)=>own.type==="CODES"?((own.value??[]) as Code[]).map(x=>[x.code,x.en,x.fr].join("|")).join("\n"):own.type==="WHOLE_NUMBERS"||own.type==="AMOUNTS"?showWholeNumbers(own.value as number[]|null):String(own.value??"");
function sentValue(own:ModuleSetting,typed:string):Value{
 if(own.type==="WHOLE_NUMBERS")return parseWholeNumbers(own,typed);
 if(own.type==="AMOUNTS")return parseAmounts(own,typed);
 if(own.type!=="CODES")return checkedValue(own,typed);
 const list=parseCodes(typed,codeRule(own),(own.minEntries??1)===0);
 return list&&list.length<=40&&list.every(x=>x.code.length>=own.min&&x.code.length<=own.max&&x.en.length<=80&&x.fr.length<=80)&&own.locked.every(c=>list.some(x=>x.code===c))?list:null;
}
/** A size in bytes, shown and typed in megabytes. Only the control changes: the service receives whole bytes as before. */
const inMegabytes=(i:Inline,own:ModuleSetting,locale:Locale):Inline=>({...i,mb:true,value:megabytes(i.value,locale),limits:megabytes(String(own.min),locale)+" – "+megabytes(String(own.max),locale)+(locale==="fr"?" Mo":" MB"),
 ok:typed=>i.ok(bytesOf(typed)),safetyOff:typed=>i.safetyOff(bytesOf(typed)),send:(typed,reason,command)=>i.send(bytesOf(typed),reason,command)});
/** A setting of a module's own settings list (it is saved alone, with its version). */
export function moduleInline(s:Setting,own:ModuleSetting,locale:Locale):Inline|null{
 const t=AREA[locale],{words}=nameAndWords(locale==="fr"?s.labelFr:s.labelEn),choices=choicesOf(own);
 const control:Control=moduleList(s,own,locale)??(choices.length?{kind:"select",options:choices.map(o=>({value:o,label:(s as Setting&Look).optionLabels?.[o]?.[locale==="fr"?1:0]??shown(o,locale,true)}))}:own.type==="INTEGER"?numberControl(own.min,own.max,words):{kind:own.type==="TEXT"?"text":"form",options:[]});
 if(control.kind==="form")return null;
 // The usual rule of a code lets the page make one from the English name; another rule means that the code itself says something (an account, a currency).
 const usual=!own.pattern||own.pattern.replace(/^\^|\$$/g,"")==="[A-Z][A-Z0-9_]+";
 const inline:Inline={control,value:heldValue(own),known:true,limits:own.type==="INTEGER"?own.min+" – "+own.max:"",why:{min:5,max:300,options:[]},
  rows:own.type==="CODES"?{locked:own.locked,max:own.max,suggest:usual&&own.max>=16,least:own.minEntries??1}:undefined,
  ok:typed=>sentValue(own,typed)!==null,
  // Off, or fewer people than now (two who look at a meal, then one): both take a protection away.
  safetyOff:typed=>s.safety&&typed!==""&&Number(typed)<Number(own.value)?t.safetyNow:s.safetyWhenOn&&Number(typed)>Number(own.value)?t.withoutCheck:"",
  send:async(typed,reason,command)=>{
   const r=await saveSetting(s.web.module!.base,own.key,sentValue(own,typed),own.version,reason,command);
   return r.ok?"proposal" in own?"sent":"saved":{refused:refusedWords(r,locale),reread:r.code==="stale_version"};
  }};
 return control.kind==="number"&&inBytes(s.labelEn)?inMegabytes(inline,own,locale):inline;
}
/** A setting saved through a form of its own service. The other values of that form are sent back as they are; when one of them is not known, the whole form is shown instead. */
export function formInline(s:Setting,read:unknown,scope:string|undefined,waits:boolean,locale:Locale):Inline|null{
 const write=s.web.write,own=ownField(s);
 if(!write||!own)return null;
 const t=AREA[locale],{words}=nameAndWords(locale==="fr"?s.labelFr:s.labelEn),before=presentInput(s.web,read),why=whyField(s);
 const control=fieldControl(own,words,(f,o)=>optionWord(f,o,locale));
 const word=onOff(own),yesNo=own.type==="boolean"||own.type==="flag";
 if(control.kind==="form"||unanswered(write,{...before,[own.name]:before[own.name]??false}))return null;
 const input=(typed:string,reason:string)=>({...before,[own.name]:yesNo?yes(typed):word?yes(typed)?"ON":"OFF":typed,...(why?{[why.name]:reason}:{})});
 // Tried with a reason that fits: what is still refused then is another field, which only the full form can show.
 const sample=why?.type==="select"?why.options?.[0]??"":"x".repeat(Math.max(why?.min??1,5));
 const tried=proposal(write,input(yesNo||word?"1":String(before[own.name]??""),sample),"",read);
 if("bad" in tried&&tried.bad!==own.name)return null;
 return {control,value:word&&before[own.name]!==undefined?before[own.name]==="ON"?"1":"0":yesNo?before[own.name]===undefined?"":before[own.name]?"1":"0":String(before[own.name]??""),known:before[own.name]!==undefined,limits:own.type==="integer"||own.type==="number"?limits(own,locale):"",
  why:why?{min:why.min??3,max:why.max??300,options:why.type==="select"?(why.options??[]).map(o=>({value:o,label:optionWord(why,o,locale)})):[]}:null,
  upper:own.upper,need:locale==="fr"?own.shapeFr:own.shapeEn,
  ok:typed=>{const r=proposal(write,input(typed,sample),"",read);return !("bad" in r&&r.bad===own.name);},
  safetyOff:typed=>{const next=input(typed,sample),stops=stopsWith(write,before,next,locale);return [stops,switchedOff(write,before,next).length?t.safetyNow:"",checkTakenAway(write,before,next).length?t.withoutCheck:""].filter(Boolean).join(" ");},
  send:async(typed,reason,command)=>{
   const made=proposal(write,input(typed,reason),command,read);
   if("bad" in made)return {refused:made.bad===why?.name?fill(t.whyNeed,{n:why.min??3}):t.valueNeed};
   const status=await post(write.path,made.body,command,write.method,write.scopeHeader&&scope?{[write.scopeHeader]:scope}:{}).catch(()=>0);
   return status>=200&&status<300?waits||status===202?"sent":"saved":{refused:status===401||status===403?t.cannotSave:status===0||status>=500?answerLostText(locale):t.notSaved,reread:status===409};
  }};
}

/** A list in one line; a long one is cut, its whole is in the editor. */
const brief=(v:string)=>v.length>120?v.slice(0,117)+"…":v;
export function Switch({on,label,locale,disabled,onChange}:{on:boolean;label:string;locale:Locale;disabled?:boolean;onChange:(on:boolean)=>void}){
 const t=AREA[locale];
 return <label className={styles.switch}><span aria-hidden="true">{on?t.on:t.off}</span><input type="checkbox" role="switch" aria-label={label} checked={on} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><i aria-hidden="true"/></label>;
}

/** Small letters become capitals where they were typed; the cursor stays where it was. */
function capitals(field:HTMLInputElement):string{
 const text=field.value.toUpperCase(),at=field.selectionStart;
 if(text!==field.value){field.value=text;field.setSelectionRange(at,at);}
 return text;
}
/** The control and, once touched, its strip. `waits`: a second person approves the change. `choices`: the list another service keeps for this value. */
export function SettingControl({s,name,inline,choices,waits,locale,onSaved,reload}:{s:Setting;name:string;inline:Inline;choices?:Choices|null;waits:boolean;locale:Locale;onSaved:(sent:boolean)=>void;reload:()=>void}){
 const t=AREA[locale],id=useId(),label=locale==="fr"?s.labelFr:s.labelEn,{words}=nameAndWords(label);
 const [typed,setTyped]=useState<string|null>(null);
 const [reason,setReason]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [asking,setAsking]=useState(false);
 const [open,setOpen]=useState(false);
 const command=useRef({content:"",id:""});
 const {control}=inline,value=typed??inline.value,changed=typed!==null&&typed!==inline.value,list=control.kind==="rows"||control.kind==="checks",editor=EDITOR[locale];
 // The page asks before it moves away from a row that is being changed.
 const unsaved=useContext(Unsaved);
 useEffect(()=>{
  const waiting=unsaved?.current;
  if(!waiting||!changed)return;
  waiting.add(s.key);
  return ()=>{waiting.delete(s.key);};
 },[unsaved,changed,s.key]);
 const say=(v:string)=>choices?choices.say(v):v===""?control.kind==="switch"?t.unread:TEXT[locale].notSet:list?brief(listWords(v,locale,control.rows?.shape,control.ticks)):control.kind==="switch"?v==="1"?t.on:t.off:control.options.find(o=>o.value===v)?.label??v;
 const danger=changed?inline.safetyOff(value):"",off=control.kind==="switch"&&value==="0"?offMeans(words):"",size=control.kind==="number"&&!inline.mb?sizeWords(label,value,locale):"",unit=inline.mb?locale==="fr"?"Mo":"MB":control.kind==="number"?size?"= "+size:unitFor(s,label,locale):"";
 const base=s.default===undefined||s.default===null?null:typeof s.default==="boolean"?s.default?"1":"0":typeof s.default==="object"?null:control.kind==="switch"&&(s.default==="ON"||s.default==="OFF")?s.default==="ON"?"1":"0":inline.mb?megabytes(String(s.default),locale):String(s.default);
 const set=(v:string)=>{setError("");setTyped(v===inline.value?null:v);};
 const stop=()=>{setTyped(null);setReason("");setError("");setOpen(false);};
 const check=()=>{
  if(!changed){setError(editor.nothing);return;}
  const wrong=list?listProblem(control,value,locale,inline.rows):"";
  if(wrong){setError(wrong);return;}
  if(!inline.ok(value)){setError(inline.need??t.valueNeed+(inline.limits?" "+t.allowedShort+": "+inline.limits+".":""));return;}
  if(inline.why&&(inline.why.options.length?!reason:reason.trim().length<inline.why.min)){setError(fill(inline.why.options.length?t.whyPick:t.whyNeed,{n:inline.why.min}));return;}
  setError("");
  // Switching off something that protects patients, or that stops work, is asked a second time.
  if(danger)setAsking(true);else void save();
 };
 const save=async()=>{
  setAsking(false);setBusy(true);
  // The same change sent again after a lost answer carries the same command, so it is never made twice.
  const content=JSON.stringify([value,reason.trim()]);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  const r=await inline.send(value.trim(),reason.trim(),command.current.id);
  setBusy(false);
  if(typeof r==="string"){command.current={content:"",id:""};stop();onSaved(r==="sent");return;}
  setError(r.refused);
  if(r.reread)reload();
 };
 return <>
  <div className={styles.control}>
   {list?<><span className={styles.value}><b>{say(inline.value)}</b></span>
     <button type="button" className="button-secondary" aria-expanded={open||changed} aria-label={t.change+": "+name} disabled={busy} onClick={()=>{if(!changed){setError("");setOpen(!open);}}}><Pencil aria-hidden="true"/>{t.change}</button></>
    :control.kind==="switch"?inline.known||typed!==null?<Switch on={value==="1"} label={name} locale={locale} disabled={busy} onChange={on=>set(on?"1":"0")}/>
     // A yes/no without a value from the hospital is said in words, never drawn as off or as an empty choice. "Change" gives the switch, on the standard.
     :<><span className={styles.note} data-unread>{base===null?t.unread:fill(t.standardUnread,{v:say(base)})}</span>
      <button type="button" className="button-secondary" aria-label={t.change+": "+name} disabled={busy} onClick={()=>setTyped(base??"0")}><Pencil aria-hidden="true"/>{t.change}</button></>
    :choices?<><select aria-label={name} value={value} disabled={busy||choices.state==="loading"} onChange={e=>set(e.target.value)}><option value="">{inline.known?say(""):t.choose}</option>{value!==""&&!choices.options.some(o=>o.value===value)&&<option value={value}>{say(value)}</option>}{choices.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select><ChoicesNote choices={choices} locale={locale}/></>
    :control.kind==="select"?<select aria-label={name} value={value} disabled={busy} onChange={e=>set(e.target.value)}>{!control.options.some(o=>o.value===value)&&<option value={value}>{value||t.choose}</option>}{control.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
    :<span className={styles.typed} data-kind={control.kind}><input type="text" inputMode={inline.mb?"decimal":control.kind==="number"?"numeric":undefined} aria-label={name+(unit&&!size?" ("+unit+")":"")} autoComplete="off" autoCapitalize={inline.upper?"characters":undefined} spellCheck={false} value={value} disabled={busy}
      onChange={e=>set(inline.upper?capitals(e.target):e.target.value)} onKeyDown={e=>{if(e.key==="Escape"&&changed){e.preventDefault();stop();}}}/>{unit&&<b aria-hidden="true">{unit}</b>}</span>}
   {!changed&&base!==null&&(inline.mb?inline.value!==""&&inline.value!==base:differs(s,inline.value===""?null:inline.value)===true)&&<small className={styles.standard}>{t.standardShort}: {inline.mb?base+" "+unit:list||choices||control.kind==="switch"||control.options.length?say(base):describe(s.default,TEXT[locale])}</small>}
  </div>
  {(changed||open)&&<form className={styles.strip} data-danger={danger?true:undefined} noValidate aria-label={t.change+": "+name} onSubmit={e=>{e.preventDefault();check();}}>
   {list&&<ListEditor control={control} rules={inline.rows} name={name} value={value} locale={locale} disabled={busy} onChange={set}/>}
   {changed&&<p className={styles.move}><span>{t.was}: <b>{say(inline.value)}</b></span><span>{t.willBe}: <b>{say(value)}{unit&&value?" "+unit:""}</b></span>
    {base!==null&&value!==base&&inline.value!==base&&<button type="button" className={styles.link} onClick={()=>set(base)}><RotateCcw aria-hidden="true"/>{t.restore} ({say(base)})</button>}</p>}
   {danger&&<p className={styles.warn} role="alert"><TriangleAlert aria-hidden="true"/>{danger}</p>}
   {off&&<p className={styles.note}>{t.whenOff}: {off}</p>}
   <div className={styles.stripRow}>
    {inline.why&&<label className={styles.why} htmlFor={id}>{t.whyShort}
     {inline.why.options.length?<select id={id} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setError("");}}><option value="">{t.choose}</option>{inline.why.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
      :<input id={id} value={reason} maxLength={inline.why.max} disabled={busy} autoComplete="off" aria-describedby={id+"h"} aria-invalid={!!error||undefined} onChange={e=>{setReason(e.target.value);setError("");}}/>}</label>}
    <div className={styles.stripButtons}>
     <button type="submit" className="button-primary" disabled={busy}>{waits?<Send aria-hidden="true"/>:<Check aria-hidden="true"/>}{busy?t.saving:waits?t.send:t.save}</button>
     <button type="button" className="button-secondary" disabled={busy} onClick={stop}><X aria-hidden="true"/>{t.cancel}</button>
    </div>
   </div>
   <p className={styles.note} id={id+"h"}>{inline.why&&!inline.why.options.length?fill(t.whyHint,{n:inline.why.min})+" ":""}{waits?t.waitsNow:t.atOnce}</p>
   {error&&<p className={styles.refused} role="alert">{error}</p>}
  </form>}
  <ConfirmDialog open={asking} lang={locale} tone="danger" busy={busy} title={t.sureTitle} confirmLabel={waits?t.send:t.saveNow} cancelLabel={t.cancel}
   message={name+": "+say(inline.value)+" → "+say(value)+". "+danger} onConfirm={()=>void save()} onCancel={()=>setAsking(false)}/>
 </>;
}
