"use client";
/** Hospital settings, Organisation: departments, wards and rooms as a tree. Reads the facility service through lib/facility-configuration/hierarchy;
 * changes to it are published on the review page (M29Impact.tsx). */
import {ArrowRight,ChevronsDownUp,ChevronsUpDown,Minus,Plus} from "lucide-react";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import type {CSSProperties,KeyboardEvent} from "react";
import {screenPath,screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {allKeys,treeKey,visibleRows} from "../../lib/facility-configuration/hierarchy";
import type {Hierarchy,TreeNode} from "../../lib/facility-configuration/hierarchy";
import {showTime} from "../../lib/facility-profile";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {PrintListLink} from "../print-lists/PrintListLink";
import {Badge,Field,Panel,StateMessage} from "../dashboards/kit";
import {readDepartments,readPoints,readWards,type Option} from "../hospital-areas/data";
import {stateWord} from "../reliability/state-words";
import {AREA,fill,isId,type Locale} from "./text";
import styles from "./facility-configuration.module.css";

/** undefined while it is read, null when it could not be read. */
type InUse={departments?:Option[]|null;wards?:Option[]|null;points?:Option[]|null};
/** Departments live with human resources, wards with the bed board and points with consultations: the plan below knows none of them. */
function useInUse(locale:Locale):InUse{
 const [lists,setLists]=useState<InUse>({});
 useEffect(()=>{let live=true;
  const put=(k:keyof InUse)=>(v:Option[]|null)=>{if(live)setLists(x=>({...x,[k]:v}));};
  void readDepartments().then(put("departments"),()=>put("departments")(null));void readWards().then(put("wards"),()=>put("wards")(null));void readPoints(locale).then(put("points"),()=>put("points")(null));
  return()=>{live=false;};},[locale]);
 return lists;
}
/** The hospital's departments, wards and rooms as a keyboard-operable tree, with the details of the chosen one. */
export function HierarchySection({tree,locale}:{tree:Hierarchy;locale:Locale}){
 const t=AREA[locale],mayStaff=useMayRead("hrStaff");
 const inUse=useInUse(locale);
 // "Nothing recorded" is said only when every list was read and is empty.
 const nothing=[inUse.departments,inUse.wards,inUse.points].every(l=>Array.isArray(l)&&l.length===0);
 const [expanded,setExpanded]=useState<ReadonlySet<string>>(()=>new Set(allKeys(tree)));
 const [focus,setFocus]=useState(tree.roots[0]||"");
 const [selectedKey,setSelectedKey]=useState("");
 const [filter,setFilter]=useState("");
 const refs=useRef(new Map<string,HTMLLIElement>());
 const rows=useMemo(()=>{
  const all=visibleRows(tree,expanded);
  const q=filter.trim().toLowerCase();
  return q?all.filter(r=>r.node.key.toLowerCase().includes(q)||r.node.title.toLowerCase().includes(q)):all;
 },[tree,expanded,filter]);
 const selected=tree.nodes.find(n=>n.key===selectedKey)||null;
 const titleOf=(ref:string)=>!ref?t.none:tree.nodes.find(n=>n.key===ref||n.id===ref)?.title||(isId(ref)?"—":ref);
 const toggle=(key:string)=>setExpanded(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;});
 const current=rows.some(r=>r.node.key===focus)?focus:rows[0]?.node.key;
 const onKey=(e:KeyboardEvent,node:TreeNode)=>{
  if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelectedKey(node.key);return;}
  const move=treeKey(rows,node.key,e.key);
  if(!move)return;
  e.preventDefault();
  if(move.toggle)toggle(move.toggle);
  if(move.focus){setFocus(move.focus);refs.current.get(move.focus)?.focus();}
 };
 const editor=screenLabel("M29-S02",locale);
 return <div className={styles.columns}>
  <Panel title={t.tree} headingLevel={3} id="m29-tree" action={<div className={styles.toolbar}>
    {mayStaff&&<PrintListLink list="departments" label={["Print departments","Imprimer les départements"]}/>}
    <PrintListLink list="service-points" label={["Print service points","Imprimer les points de service"]}/>
    {tree.nodes.length>0&&<><PrintListLink list="rooms-and-places" label={["Print rooms and places","Imprimer les salles et lieux"]}/>
    <button type="button" className="button-secondary" onClick={()=>setExpanded(new Set(allKeys(tree)))}><ChevronsUpDown aria-hidden="true"/>{t.expandAll}</button>
    <button type="button" className="button-secondary" onClick={()=>setExpanded(new Set())}><ChevronsDownUp aria-hidden="true"/>{t.collapseAll}</button></>}
   </div>}>
   {tree.truncated&&<StateMessage kind="unavailable" message={t.truncated}/>}
   {!nothing&&<section aria-labelledby="m29-in-use" data-in-use="">
    <h4 id="m29-in-use">{t.inUse}</h4><p className={styles.note}>{t.inUseNote}</p>
    <dl className={styles.values}>{([[t.inUseDepartments,inUse.departments],[t.inUseWards,inUse.wards],[t.inUsePoints,inUse.points]] as const).map(([label,list])=><div key={label}><dt>{label}</dt>
     <dd>{list===undefined?t.inUseLoading+"…":list===null?t.inUseFailed:list.length===0?t.inUseNone:list.map(x=>x.label||"—").join(", ")}</dd></div>)}</dl>
   </section>}
   {tree.nodes.length===0?<StateMessage kind="empty" title={nothing?t.treeEmpty:t.planEmpty} message={t.treeEmptyNote} action={<Link href={screenPath("M29-S02")}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:editor})}</Link>}/>:<>
    <Field lang={locale} label={t.treeFilter}><input type="search" value={filter} maxLength={160} autoComplete="off" onChange={e=>setFilter(e.target.value)}/></Field>
    {rows.length===0?<StateMessage kind="empty" message={t.treeNoMatch}/>:
     <ul role="tree" aria-labelledby="m29-tree-title" className={styles.tree}>
      {rows.map(({node,level,hasChildren,expanded:open})=><li key={node.key} role="treeitem" aria-level={level} aria-expanded={hasChildren?open:undefined}
       aria-selected={selectedKey===node.key} tabIndex={node.key===current?0:-1} ref={el=>{if(el)refs.current.set(node.key,el);else refs.current.delete(node.key);}}
       className={styles.treeItem} style={{"--level":level-1} as CSSProperties} onKeyDown={e=>onKey(e,node)} onFocus={()=>setFocus(node.key)}>
       {hasChildren?<button type="button" tabIndex={-1} className={styles.treeToggle} aria-label={(open?t.collapse:t.expand)+": "+(node.title||node.key)} onClick={()=>toggle(node.key)}>{open?<Minus aria-hidden="true"/>:<Plus aria-hidden="true"/>}</button>:<span className={styles.treeSpacer}/>}
       <button type="button" tabIndex={-1} className={styles.treeNode} onClick={()=>setSelectedKey(node.key)}>
        <strong>{node.title||node.key}</strong>
        <small>{node.key} · {stateWord(locale,node.recordType)}</small>
        <Badge tone={node.status.endsWith("PUBLISHED")?"good":undefined}>{stateWord(locale,node.status)}</Badge>
        {node.parentMissing&&<Badge tone="warning">{t.parentMissing}</Badge>}{node.inCycle&&<Badge tone="warning">{t.cycle}</Badge>}
       </button>
      </li>)}
     </ul>}
   </>}
  </Panel>
  <Panel title={t.details} headingLevel={3}>
   {!selected?<StateMessage kind="empty" message={t.noSelection}/>:<>
    <dl className={styles.values}>
     {([[t.code,selected.key],[t.type,stateWord(locale,selected.recordType)],[t.status,stateWord(locale,selected.status)],[t.version,String(selected.version)],[t.versions,String(selected.versions)],
       [t.parent,titleOf(selected.parentKey||selected.parentRef)],[t.department,titleOf(selected.departmentRef)],
       [t.effective,!selected.effectiveAt?t.none:Number.isNaN(Date.parse(selected.effectiveAt))?selected.effectiveAt:showTime(selected.effectiveAt)]] as const)
      .map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <div className={styles.rowActions}><Link href={screenPath("M29-S02")}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.edit,{page:editor})}</Link></div>
   </>}
  </Panel>
 </div>;
}
