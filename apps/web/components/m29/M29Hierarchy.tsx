"use client";
import {ArrowRight,ChevronsDownUp,ChevronsUpDown,Minus,Plus} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {KeyboardEvent} from "react";
import Link from "next/link";
import styles from "../../app/workforce/operations/operations.module.css";
import {call,OperationsError} from "../../lib/m29/api";
import {STRINGS,allKeys,treeKey,visibleRows} from "../../lib/m29/hierarchy";
import type {Hierarchy,Locale,TreeNode} from "../../lib/m29/hierarchy";
import {M29ScreenFrame,type LoadState} from "./M29ScreenFrame";
import {FacilitySettings} from "./FacilitySettings";
import {ConsultationPoints} from "../consultation/ConsultationPoints";

/** M29-S01: facility hierarchy as a keyboard-operable tree over the server-built read model. */
export function M29Hierarchy({name,nameFr}:{name:string;nameFr:string}){
 const [locale,setLocale]=useShellLanguage();
 const t=STRINGS[locale];
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [tree,setTree]=useState<Hierarchy|null>(null);
 const [expanded,setExpanded]=useState<ReadonlySet<string>>(new Set());
 const [focus,setFocus]=useState("");
 const [selected,setSelected]=useState<TreeNode|null>(null);
 const [filter,setFilter]=useState("");
 const refs=useRef(new Map<string,HTMLLIElement>());
 const load=useCallback(async()=>{
  setNotice("");
  try{
   const data=await call<Hierarchy>("M29/hierarchy");
   setTree(data);setExpanded(new Set(allKeys(data)));setFocus(data.roots[0]||"");setState("authorized");
   setSelected(old=>old?data.nodes.find(n=>n.key===old.key)||null:null);
  }catch(e){
   const status=e instanceof OperationsError?e.status:0;
   setState(status===401?"signin":status===403?"forbidden":"unavailable");
   setNotice(e instanceof Error?e.message.replaceAll("_"," "):"");
  }
 },[]);
 useEffect(()=>{load();},[load]);
 const rows=useMemo(()=>{
  if(!tree)return [];
  const all=visibleRows(tree,expanded);
  const q=filter.trim().toLowerCase();
  return q?all.filter(r=>r.node.key.toLowerCase().includes(q)||r.node.title.toLowerCase().includes(q)):all;
 },[tree,expanded,filter]);
 const toggle=(key:string)=>setExpanded(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;});
 const moveFocus=(key:string)=>{setFocus(key);refs.current.get(key)?.focus();};
 const current=rows.some(r=>r.node.key===focus)?focus:rows[0]?.node.key;
 const onKey=(e:KeyboardEvent,node:TreeNode)=>{
  if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelected(node);return;}
  const move=treeKey(rows,node.key,e.key);
  if(!move)return;
  e.preventDefault();
  if(move.toggle)toggle(move.toggle);
  if(move.focus)moveFocus(move.focus);
 };
 return <M29ScreenFrame screenId="M29-S01" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={t} state={state} notice={notice} onRefresh={load}>
  {tree&&<div className={styles.opsColumns}>
   <section className={styles.opsPanel} aria-labelledby="m29-tree-heading">
    <h2 id="m29-tree-heading">{t.tree}</h2>
    {tree.truncated&&<p role="alert">{t.truncated}</p>}
    <label className={styles.opsField}><span>{t.filter}</span>
     <input type="search" value={filter} maxLength={160} autoComplete="off" onChange={e=>setFilter(e.target.value)}/></label>
    <div className={styles.opsActions}>
     <button type="button" onClick={()=>setExpanded(new Set(allKeys(tree)))}><ChevronsUpDown aria-hidden="true"/>{t.expandAll}</button>
     <button type="button" onClick={()=>setExpanded(new Set())}><ChevronsDownUp aria-hidden="true"/>{t.collapseAll}</button>
    </div>
    {rows.length===0?<p>{t.empty}</p>:
     <ul role="tree" aria-labelledby="m29-tree-heading" className={styles.opsRecords}>
      {rows.map(({node,level,hasChildren,expanded:open})=><li key={node.key} role="treeitem" aria-level={level} aria-expanded={hasChildren?open:undefined}
       aria-selected={selected?.key===node.key} tabIndex={node.key===current?0:-1} ref={el=>{if(el)refs.current.set(node.key,el);else refs.current.delete(node.key);}}
       style={{paddingInlineStart:(level-1)*20}} onKeyDown={e=>onKey(e,node)} onFocus={()=>setFocus(node.key)}>
       <span className={styles.opsAction} style={{flexDirection:"row",alignItems:"stretch",maxWidth:"100%"}}>
        {hasChildren&&<button type="button" tabIndex={-1} aria-label={(open?t.collapseAll:t.expandAll)+": "+node.key} style={{flexShrink:0}} onClick={()=>toggle(node.key)}>{open?<Minus aria-hidden="true" className="icon-md" style={{marginInlineEnd:0}}/>:<Plus aria-hidden="true" className="icon-md" style={{marginInlineEnd:0}}/>}</button>}
        <button type="button" tabIndex={-1} className={styles.opsRecord} onClick={()=>setSelected(node)}>
         <strong>{node.title||node.key}</strong>
         <small>{node.key} · {node.recordType} · {node.status}{node.parentMissing?" · "+t.parentMissing:""}{node.inCycle?" · "+t.cycle:""}</small>
        </button>
       </span>
      </li>)}
     </ul>}
   </section>
   <section className={styles.opsPanel} aria-labelledby="m29-node-heading">
    <h2 id="m29-node-heading">{t.details}</h2>
    {!selected?<p>{t.noSelection}</p>:<>
     <dl className={styles.opsDetails}>
      {([[t.key,selected.key],[t.type,selected.recordType],[t.status,selected.status],[t.version,String(selected.version)],[t.versions,String(selected.versions)],
        [t.parent,selected.parentRef||t.none],[t.department,selected.departmentRef||t.none],[t.effective,selected.effectiveAt||t.none]] as const)
       .map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
     </dl>
     <Link className={styles.opsLink} href={screenPath("M29-S02")}><ArrowRight aria-hidden="true" className="icon-md"/>{t.open}</Link>
    </>}
   </section>
  </div>}
  <FacilitySettings locale={locale}/>
  <ConsultationPoints locale={locale} departments={(tree?.nodes??[]).filter(n=>n.recordType.includes("DEPARTMENT")&&n.title).map(n=>n.title)}/>
 </M29ScreenFrame>;
}
