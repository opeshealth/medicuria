"use client";
/**
 * One drawn list (2-doctor.html <DOCX> lists() on a profile table): "Search this list", "Showing a–b of n", pages of eight, sortable column
 * heads with their icons (<ICO> FIELD), an item icon in the first cell (<ICO> ITEM), and a row that opens its Details panel. The global
 * `list-rows` class sits next to the drawn `.tb` (AGENTS 6). A read that did not answer shows its state, never an empty list.
 */
import {useId,useMemo,useState,type ReactNode} from "react";
import {Atom,Brain,Building2,Calendar,Candy,CircleAlert,CircleDashed,ClipboardList,Clock,Droplet,FileText,Flame,FlaskConical,HeartPulse,History,
 MessageSquare,Phone,Pill,Route,Scale,Stethoscope,TestTube,Thermometer,TriangleAlert,User,Waves,Bug,Wind,Receipt,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import r from "./record.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {fill,type Words} from "./words";
import type {Phase} from "./use-record";

const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
/** <ICO> ITEM: tests, studies and medicines. */
const ITEM:[RegExp,LucideIcon][]=[[/full blood|blood count|fbc|numération/i,Droplet],[/malaria|paludisme/i,Bug],[/reactive|crp/i,Flame],[/urea|electrolyte|potassium|sodium|urée/i,Atom],[/glucose|glycémie/i,Candy],
 [/urinalysis|urine/i,TestTube],[/troponin|ecg/i,HeartPulse],[/chest|thorax/i,Wind],[/ultrasound|échographie/i,Waves],[/\bct\b|head|scan|scanner/i,Brain],[/artemether|amoxicillin|ceftriaxone|paracetamol|ibuprofen|aspirin/i,Pill]];
/** <ICO> FIELD: column heads and first cells. */
const FIELD:[RegExp,LucideIcon][]=[[/patient|surname|names/i,User],[/diagnos|assessment|conclusion|problem/i,ClipboardList],[/history|antécédent/i,History],[/examination|finding|examen clinique/i,Stethoscope],
 [/plan|advice|conduite/i,Route],[/reason|complaint|question|comment|message|note|motif/i,MessageSquare],[/date|day|time|due|since|when|month|heure|jour/i,Clock],[/temp/i,Thermometer],
 [/pressure|pulse|rate|spo|vital|reading|tension|pouls/i,HeartPulse],[/weight|height|poids/i,Scale],[/medicine|dose|frequency|how often|route|médicament|posologie/i,Pill],
 [/test|request|result|analyte|unit|range|examen|résultat/i,FlaskConical],[/priority|urgen|severity|acuity|priorit/i,CircleAlert],[/state|status|where it is|état|statut/i,CircleDashed],
 [/to$|sent to|from|service|ward|clinician|with|soignant/i,Building2],[/allerg|substance|reaction/i,TriangleAlert],[/days|duration|jours/i,Calendar],[/phone/i,Phone],
 [/document|type|visit|venue|item|rubrique|author|auteur|doctor|médecin/i,FileText],[/amount|montant|charged/i,Receipt]];
export const itemIcon=(t:string):LucideIcon|null=>ITEM.find(x=>x[0].test(t))?.[1]??FIELD.find(x=>x[0].test(t))?.[1]??null;
const fieldIcon=(t:string):LucideIcon|null=>FIELD.find(x=>x[0].test(t))?.[1]??null;

export type Col={label:string;action?:boolean};
export type Row={key:string;cells:ReactNode[];text:string[];firstIcon?:LucideIcon|null};
const PER=8;

/** The state of a read in words, as a status line (never an empty list). */
export function ReadState({phase,t}:{phase:Phase;t:Words}){
 if(phase==="ok")return null;
 return <p className={r.empty} role={phase==="loading"?"status":"alert"}>{phase==="loading"?t.loading:phase==="denied"?t.denied:t.failed}</p>;
}

export function RecordList({cols,rows,t,phase="ok",empty,why}:{cols:Col[];rows:Row[];t:Words;phase?:Phase;empty?:string;
 /** A list with no read behind it: the drawn empty table with this reason for screen readers. */why?:string}){
 const [q,setQ]=useState(""),[sort,setSort]=useState<{c:number;d:1|-1}|null>(null),[pg,setPg]=useState(1),[open,setOpen]=useState<Row|null>(null);
 const id=useId();
 const shown=useMemo(()=>{
  let l=rows.filter(x=>!q.trim()||x.text.join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  if(sort)l=[...l].sort((a,b)=>(a.text[sort.c]??"").localeCompare(b.text[sort.c]??"","en",{numeric:true})*sort.d);
  return l;
 },[rows,q,sort]);
 if(phase!=="ok")return <ReadState phase={phase} t={t}/>;
 const pages=Math.max(1,Math.ceil(shown.length/PER)),page=Math.min(pg,pages),slice=shown.slice((page-1)*PER,page*PER);
 const bar=rows.length>=2;
 return <>
  {bar&&<div className={r.listBar}>
   <input className={r.search} placeholder={t.search} aria-label={t.search} value={q} onChange={e=>{setQ(e.target.value);setPg(1);}}/>
   <span className={r.count} role="status">{shown.length?fill(t.showing,{a:(page-1)*PER+1,b:Math.min(page*PER,shown.length),n:shown.length}):t.nothingMatches}</span>
   {pages>1&&<span className={r.pager}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx(d.sm,i+1===page&&d.p,r.rowCtl)} aria-label={fill(t.pageN,{n:i+1})}
    aria-current={i+1===page?"page":undefined} onClick={()=>setPg(i+1)}>{i+1}</button>)}</span>}
  </div>}
  <div className={r.listWrap}>
   <table className={cx(d.tb,"list-rows")} aria-describedby={why?id+"-why":undefined}>
    <thead><tr>{cols.map((c,i)=>{const I=c.action?null:fieldIcon(c.label);
     const label=<>{I&&<I aria-hidden="true"/>}{c.action?<span className="visually-hidden">{c.label}</span>:c.label}</>;
     return <th key={i} aria-sort={sort?.c===i?(sort.d>0?"ascending":"descending"):undefined}>
      {bar&&!c.action?<button type="button" className={r.th} title={t.sort} onClick={()=>setSort(s=>({c:i,d:s?.c===i?(s.d>0?-1:1):1}))}>{label}</button>:<span className={r.th}>{label}</span>}</th>;})}</tr></thead>
    <tbody>
     {slice.map(x=><tr key={x.key} className={r.rowClick} tabIndex={0} aria-label={x.text.filter(Boolean).join(", ")}
      onClick={e=>{if(!(e.target as HTMLElement).closest("button,a,input,select,textarea,label"))setOpen(x);}}
      onKeyDown={e=>{if(e.key==="Enter"&&e.target===e.currentTarget)setOpen(x);}}>
      {x.cells.map((c,i)=>{const I=i===0?(x.firstIcon===undefined?itemIcon(x.text[0]??""):x.firstIcon):null;
       return <td key={i}>{I?<span className={r.cellIcon}><I aria-hidden="true"/>{c}</span>:c}</td>;})}</tr>)}
     {!rows.length&&<tr><td colSpan={cols.length}>{empty?<span className={r.empty}>{empty}</span>:<span aria-hidden="true">—</span>}</td></tr>}
    </tbody>
   </table>
   {why&&<span id={id+"-why"} className="visually-hidden">{why}</span>}
  </div>
  <DrawnSidePanel open={!!open} title={t.details} closeLabel={t.close} onClose={()=>setOpen(null)}>
   {open&&<>{open.cells.map((c,i)=>cols[i]?.action?null:<div key={i} style={{borderBottom:"1px solid #D9E0E7",padding:"8px 0"}}><small className={d.small}>{cols[i]?.label}</small><div>{c}</div></div>)}
    <div style={{display:"grid",gap:8,marginTop:14}}>{open.cells.map((c,i)=>cols[i]?.action?<div key={i}>{c}</div>:null)}</div></>}
  </DrawnSidePanel>
 </>;
}
