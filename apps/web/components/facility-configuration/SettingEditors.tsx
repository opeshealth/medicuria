"use client";
/** The editors of a list setting: known answers to tick, or rows to add, change, remove and put in order. They hand back the same text a form sent before
 * (lib/facility-configuration/setting-rows.ts), so nothing changes for the service that keeps the value. */
import {ArrowDown,ArrowUp,Plus,Trash2} from "lucide-react";
import {useId,useRef,useState} from "react";
import type {KeyboardEvent} from "react";
import {optionWord,type Field} from "../../lib/facility-configuration/facility-settings";
import {cellsOf,codeFrom,emptyRow,readRows,readTicks,rowProblem,tick,writeRows,type Cell,type Choice,type Ticks} from "../../lib/facility-configuration/setting-rows";
import {fieldControl,type Control} from "../../lib/facility-configuration/setting-view";
import {DiagnosisBox,PickBox} from "./CodePicks";
import {ChoicesNote,useChoices} from "./row-choices";
import styles from "./setting-editors.module.css";
import {DateInput} from "../ui/DateInput";
type Locale="en"|"fr";
/** What a service asks of the codes of a list: which must stay, the longest one, how few entries, and whether a code may be made from the name. */
export type RowRules={locked:string[];max:number;least:number;suggest:boolean};
export const EDITOR={
 en:{add:"Add a row",remove:"Remove",up:"Move up",down:"Move down",row:"Row",none:"No entry yet.",choose:"Choose",other:"Another one",addOther:"Add",stays:"This entry must stay.",nothing:"Nothing was changed.",
  empty:"Row {n}: fill in every box.",number:"Row {n}: enter a number.",twice:"Row {n}: this entry is already in the list.",code:"Row {n}: the code is too long or uses a sign that is not allowed.",least:"Keep at least {n} in the list.",locked:"These entries must stay: {names}."},
 fr:{add:"Ajouter une ligne",remove:"Retirer",up:"Monter",down:"Descendre",row:"Ligne",none:"Aucune entrée pour l’instant.",choose:"Choisir",other:"Une autre",addOther:"Ajouter",stays:"Cette entrée doit rester.",nothing:"Rien n’a été modifié.",
  empty:"Ligne {n} : remplissez toutes les cases.",number:"Ligne {n} : saisissez un nombre.",twice:"Ligne {n} : cette entrée est déjà dans la liste.",code:"Ligne {n} : le code est trop long ou contient un signe non autorisé.",least:"Gardez au moins {n} dans la liste.",locked:"Ces entrées doivent rester : {names}."}
} as const;

/** Why a list cannot be saved, in words that name the row, or an empty text. */
export function listProblem(control:Control,value:string,locale:Locale,rules?:RowRules):string{
 const t=EDITOR[locale],shape=control.rows?.shape,codes=shape==="codes"||control.ticks?.how==="codes",rows=readRows(shape??"codes",shape||codes?value:"");
 if(!rows)return "";
 const bad=shape?rowProblem(shape,rows,locale):null;
 if(bad)return t[bad.why].replace("{n}",String(bad.row+1));
 if(!codes||!rules)return "";
 const gone=rules.locked.filter(c=>!rows.some(r=>r[0]===c)),long=rows.findIndex(r=>r[0].length>rules.max);
 return gone.length?t.locked.replace("{names}",gone.join(", ")):rows.length<rules.least?t.least.replace("{n}",String(rules.least)):long>=0?t.code.replace("{n}",String(long+1)):"";
}

type Props={control:Control;name:string;value:string;locale:Locale;disabled?:boolean;rules?:RowRules;onChange:(value:string)=>void};
export function ListEditor(p:Props){return p.control.kind==="checks"?<Ticked {...p}/>:<Rows {...p}/>;}

/** One tick per known answer; an answer in force that the list does not know stays visible and ticked. */
function Ticked({control,name,value,locale,disabled,onChange}:Props){
 const t=EDITOR[locale],id=useId(),ticks=control.ticks as Ticks,on=readTicks(ticks,value);
 const [other,setOther]=useState("");
 const extra=on.filter(v=>!ticks.options.some(o=>o.value===v)).map(v=>({value:v,label:v}));
 const add=()=>{const v=other.replace(/[,\n]/g," ").trim();if(v&&!on.includes(v))onChange(tick(ticks,value,v,true));setOther("");};
 // Enter in this box adds the answer; it does not save the setting.
 const key=(e:KeyboardEvent)=>{if(e.key==="Enter"){e.preventDefault();add();}};
 return <fieldset className={styles.editor} disabled={disabled}><legend className="visually-hidden">{name}</legend>
  <Boxes options={[...ticks.options,...extra]} on={on} onTick={(v,yes)=>onChange(tick(ticks,value,v,yes))}/>
  {ticks.open&&<div className={styles.other}><label htmlFor={id}>{t.other}</label><input id={id} value={other} maxLength={40} autoComplete="off" onChange={e=>setOther(e.target.value)} onKeyDown={key}/>
   <button type="button" className="button-secondary" disabled={!other.trim()} onClick={add}><Plus aria-hidden="true"/>{t.addOther}</button></div>}
 </fieldset>;
}
function Boxes({options,on,onTick}:{options:Choice[];on:string[];onTick:(value:string,on:boolean)=>void}){
 return <div className={styles.boxes}>{options.map(o=><label key={o.value}><input type="checkbox" checked={on.includes(o.value)} onChange={e=>onTick(o.value,e.target.checked)}/><span>{o.label}</span></label>)}</div>;
}

function Rows({control,name,value,locale,disabled,rules,onChange}:Props){
 const t=EDITOR[locale],{shape,join,columns,from}=control.rows!,cells=cellsOf(shape,locale,columns?.[locale==="fr"?1:0]);
 // No row takes codes from more than three lists.
 const lists=[useChoices(from?.[0]??undefined,locale),useChoices(from?.[1]??undefined,locale),useChoices(from?.[2]??undefined,locale)];
 const start=(v:string)=>(readRows(shape,v)??[]).map((r,id)=>({id,cells:r,kept:true}));
 const [rows,setRows]=useState(()=>start(value));
 const [seen,setSeen]=useState(value);
 const next=useRef(1000);
 // The value was put back from outside (the standard value): the rows follow it.
 if(value!==seen){setSeen(value);setRows(start(value));}
 if(readRows(shape,value)===null)return <label className={styles.raw}>{name}<textarea rows={6} value={value} disabled={disabled} onChange={e=>{setSeen(e.target.value);onChange(e.target.value);}}/></label>;
 const give=(list:typeof rows)=>{const text=writeRows(shape,list.map(r=>r.cells),join);setRows(list);setSeen(text);onChange(text);};
 const coded=shape==="codes"||shape==="questions";
 const put=(at:number,i:number,v:string)=>give(rows.map((r,n)=>{
  if(n!==at)return r;
  const was=r.cells,now=was.map((c,k)=>k===i?v:c);
  // A new entry gets its code from the English name until somebody writes another one. A code in use is never changed: records keep it.
  if(coded&&i===1&&!r.kept&&!lists[0]&&(rules?.suggest??true)&&(!was[0]||was[0]===codeFrom(was[1],rules?.max)))now[0]=codeFrom(v,rules?.max);
  // A code picked from the hospital's list brings its two names.
  const named=coded&&i===0&&!r.kept?lists[0]?.names(v):null;
  if(named){now[1]=named[0];now[2]=named[1];}
  // Another answer to watch: what was ticked for the one before does not fit it.
  if(shape==="rules"&&i===0){now[1]="";now[2]="";}
  return {...r,cells:now};
 }));
 const move=(at:number,by:number)=>{const list=[...rows],[r]=list.splice(at,1);list.splice(at+by,0,r);give(list);};
 const titled=(r:string[],n:number)=>(coded?r[locale==="fr"?2:1]||r[0]:r[0])||t.row+" "+(n+1);
 return <fieldset className={styles.editor} disabled={disabled}><legend className="visually-hidden">{name}</legend>
  {rows.length===0?<p className={styles.none}>{t.none}</p>:<ol className={styles.rows}>{rows.map((r,n)=>{
   const stays=shape==="codes"&&!!rules?.locked.includes(r.cells[0])&&r.kept,title=titled(r.cells,n);
   return <li key={r.id} aria-label={t.row+" "+(n+1)}>
    <div className={styles.cells}>{cells.map((c,i)=>(!c.when||c.when(r.cells))&&<Box key={i} cell={c} row={r.cells} value={r.cells[i]??""} list={lists[i]?.options} locale={locale} fixed={coded&&i===0&&r.kept} max={coded?i===0?rules?.max:80:undefined} onChange={v=>put(n,i,v)}/>)}</div>
    <div className={styles.tools}>
     <button type="button" aria-label={t.up+": "+title} title={t.up} disabled={n===0} onClick={()=>move(n,-1)}><ArrowUp aria-hidden="true"/></button>
     <button type="button" aria-label={t.down+": "+title} title={t.down} disabled={n===rows.length-1} onClick={()=>move(n,1)}><ArrowDown aria-hidden="true"/></button>
     <button type="button" aria-label={t.remove+": "+title} title={stays?t.stays:t.remove} disabled={stays} onClick={()=>give(rows.filter(x=>x!==r))}><Trash2 aria-hidden="true"/></button>
    </div></li>;})}</ol>}
  {lists.map((l,i)=>l&&<ChoicesNote key={i} choices={l} locale={locale}/>)}
  <button type="button" className={"button-secondary "+styles.add} onClick={()=>setRows([...rows,{id:next.current++,cells:emptyRow(shape),kept:false}])}><Plus aria-hidden="true"/>{t.add}</button>
 </fieldset>;
}
/** One box of a row. */
function Box({cell,row,value,list,locale,fixed,max,onChange}:{cell:Cell;row:string[];value:string;/** The hospital's own list behind this box. */list?:Choice[];locale:Locale;fixed:boolean;max?:number;onChange:(v:string)=>void}){
 const t=EDITOR[locale],id=useId(),options=cell.options?.(row)??[];
 if(cell.kind==="checks"){
  const on=value.split(",").filter(Boolean);
  return <div className={styles.cell} data-wide role="group" aria-labelledby={id}><span id={id}>{cell.label}</span>
   <Boxes options={[...options,...on.filter(v=>!options.some(o=>o.value===v)).map(v=>({value:v,label:v}))]} on={on} onTick={(v,yes)=>onChange((yes?[...on,v]:on.filter(x=>x!==v)).join(","))}/></div>;
 }
 if(cell.search==="diagnosis")return <DiagnosisBox label={cell.label} value={value} locale={locale} onChange={onChange}/>;
 // An empty or unreadable list leaves the plain box, so the setting can still be changed.
 if(list?.length)return <PickBox label={cell.label} value={value} options={list} locale={locale} fixed={fixed} bars={cell.bars} max={max} onChange={onChange}/>;
 return <label className={styles.cell} data-wide={cell.width==="wide"||undefined}><span>{cell.label}</span>
  {cell.kind==="select"?<select value={value} onChange={e=>onChange(e.target.value)}><option value="">{t.choose}</option>{value&&!options.some(o=>o.value===value)&&<option value={value}>{value}</option>}{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
   :<DateInput type={cell.kind==="time"?"time":"text"} inputMode={cell.kind==="number"?"decimal":undefined} value={value} maxLength={cell.kind==="time"?undefined:max} readOnly={fixed} autoComplete="off" spellCheck={cell.width==="wide"}
     onChange={e=>onChange(cell.bars?e.target.value.replace(cell.bars,""):e.target.value)}/>}</label>;
}

/** The control of one field of a longer form when it is a list, or null: the form then draws its usual box. */
export function fieldList(f:Field,locale:Locale):Control|null{
 const c=fieldControl(f,{},(x,o)=>optionWord(x,o,locale));
 return c.kind==="rows"||c.kind==="checks"?c:null;
}
/** A list inside a longer form, with its name above it. */
export function FieldList({control,label,error,value,locale,disabled,onChange}:{control:Control;label:string;error?:string|null;value:string;locale:Locale;disabled?:boolean;onChange:(value:string)=>void}){
 return <div className={styles.field}><b aria-hidden="true">{label}</b><ListEditor control={control} name={label} value={value} locale={locale} disabled={disabled} onChange={onChange}/>{error&&<p className={styles.error} role="alert">{error}</p>}</div>;
}
