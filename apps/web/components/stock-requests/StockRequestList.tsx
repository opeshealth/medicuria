"use client";
/**
 * Department "Stock requests" list (drawings 1 to 6, shared page): status tabs with counts, search, the department's requests and
 * New request. Rows are the server's list for the units the person is a member of (scope=mine); nothing is kept in the browser.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowRight,ClipboardList,Plus,Search} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {failure,getRequestUnits,listRequests,type RequestStatus,type RequestUnit,type StockRequestSummary} from "../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TABS} from "../../lib/stock-requests/labels";
import {LoadProblem,PageHead,PriorityPill,StatusPill,css,cx,useDates,useStockText,type Loaded} from "./shared";
import {StockShell} from "../stock-office/StockShell";

const PER_PAGE=10;
export const DEPT_BASE="/workforce/stock-requests";

export function StockRequestList(){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const [units,setUnits]=useState<Loaded<RequestUnit[]>>({state:"loading"});
 const [unit,setUnit]=useState<string>("");
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [tab,setTab]=useState<RequestStatus|"ALL">("ALL");
 const [q,setQ]=useState("");
 const [page,setPage]=useState(1);

 useEffect(()=>{getRequestUnits().then(value=>setUnits({state:"ok",value}),e=>setUnits({state:"failed",f:failure(e)}));},[]);
 const load=useCallback(()=>{
  setRows({state:"loading"});
  listRequests({scope:"mine",unit:unit||null}).then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));
 },[unit]);
 useEffect(load,[load]);

 const all=rows.state==="ok"?rows.value:[];
 const unitName=(code:string)=>{const u=units.state==="ok"?units.value.find(x=>x.unitCode===code):undefined;return u?u[lang]:code;};
 const shown=useMemo(()=>{
  const needle=q.trim().toLowerCase();
  return all.filter(r=>(tab==="ALL"||r.status===tab)&&(!needle||[r.requestNo,r.requestedByName??"",r.priority,unitName(r.unitCode)].join(" ").toLowerCase().includes(needle)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[all,tab,q,lang,units]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE));
 const at=Math.min(page,pages);
 const tabs=DEPT_TABS.filter(s=>s!=="HEAD_APPROVAL"||all.some(r=>r.status===s));
 const subUnit=unit?unitName(unit):units.state==="ok"&&units.value.length===1?units.value[0][lang]:t.allUnits;

 return <StockShell>
  <PageHead icon={ClipboardList} title={t.stockRequests} sub={t.deptSub(subUnit)}>
   {units.state==="ok"&&units.value.length>1&&<label className={css.field}><span className="visually-hidden">{t.unit}</span>
    <select className={css.select} value={unit} onChange={e=>{setUnit(e.target.value);setPage(1);}} aria-label={t.unit}>
     <option value="">{t.allUnits}</option>
     {units.value.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}
    </select></label>}
   {!(units.state==="ok"&&units.value.length===0)&&<Link className={cx("button-primary",css.btn)} href={DEPT_BASE+"/new"}><Plus aria-hidden="true"/>{t.newRequest}</Link>}
  </PageHead>

  {units.state==="ok"&&units.value.length===0?<StateMessage kind="denied" lang={lang} message={t.noUnit}/>:
  rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:<>
   <div className={css.tabs} role="group" aria-label={t.status}>
    <button type="button" className={css.tab} aria-pressed={tab==="ALL"} onClick={()=>{setTab("ALL");setPage(1);}}>{t.all} <b>{all.length}</b></button>
    {tabs.map(s=><button key={s} type="button" className={css.tab} aria-pressed={tab===s} onClick={()=>{setTab(s);setPage(1);}}>
     {DEPT_STATUS[lang][s]} <b>{all.filter(r=>r.status===s).length}</b></button>)}
   </div>
   <label className={css.search}><Search aria-hidden="true"/><input type="search" value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} placeholder={t.search} aria-label={t.search}/></label>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    shown.length===0?<div className={cx(css.card,css.empty)}>{all.length?t.noMatch:t.noRequests}</div>:<>
    <div className="list-rows-wrap"><table className="list-rows">
     <caption className="visually-hidden">{t.stockRequests}</caption>
     <thead><tr><th scope="col">{t.request}</th><th scope="col">{t.items}</th><th scope="col">{t.neededBy}</th><th scope="col">{t.priority}</th><th scope="col">{t.status}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
     <tbody>{shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=><tr key={r.requestNo}>
      <td data-label={t.request} data-primary=""><Link className={css.recLink} href={DEPT_BASE+"/"+r.requestNo}>{r.requestNo}</Link>
       <span className={css.cellSub}>{when(r.createdAt)} · {r.requestedByName??t.unknownPerson}</span></td>
      <td data-label={t.items}>{t.itemsCount(r.lineCount)}{!unit&&units.state==="ok"&&units.value.length>1&&<span className={css.cellSub}>{unitName(r.unitCode)}</span>}</td>
      <td data-label={t.neededBy} data-time="">{day(r.neededBy)}</td>
      <td data-label={t.priority}><PriorityPill priority={r.priority} lang={lang}/></td>
      <td data-label={t.status}><StatusPill status={r.status} lang={lang}/></td>
      <td data-action=""><Link className={cx("button-open",css.rowBtn)} href={DEPT_BASE+"/"+r.requestNo}><ArrowRight aria-hidden="true"/>{t.open}</Link></td>
     </tr>)}</tbody>
    </table></div>
    {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx("button-secondary",css.btn)} aria-current={at===i+1?"page":undefined} aria-label={t.page(i+1,pages)} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
   </>}
  </>}
 </StockShell>;
}
