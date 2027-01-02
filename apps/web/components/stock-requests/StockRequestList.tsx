"use client";
/**
 * Department "Stock requests" list (drawings 1 to 6, shared page): status tabs with counts, search, the department's requests and
 * New request. Rows are the server's list for the units the person is a member of (scope=mine); nothing is kept in the browser.
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,Boxes,ClipboardList,Plus,Search} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {StateMessage} from "../dashboards/kit";
import {PHARMACY_UNIT,askingUnits,failure,getRequestUnits,listRequests,medicineUnits,type RequestStatus,type RequestUnit,type StockRequestSummary} from "../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TABS,PRIORITY,refusalText} from "../../lib/stock-requests/labels";
import {LoadProblem,NoUnit,PageHead,PriorityPill,StatusPill,css,cx,useDates,useReceptionUnit,useStockText,type Loaded} from "./shared";
import {StockShell} from "../stock-office/StockShell";
import {StockListPreview} from "../stock-office/StockHeadActions";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useModuleOn} from "../../lib/app-shell/viewer-access";

/** Requests the front desk made before the stores request service: loaded for the front desk's unit only. */
const EarlierRequests=dynamic(()=>import("../dashboards/office/ReceptionStock").then(m=>m.EarlierRequests));
/** Loaded only for a department the hospital lets ask for medicines (M22 medicine_request_units). */
const DepartmentMedicineRequests=dynamic(()=>import("../stores/MedicineRequests").then(m=>m.DepartmentMedicineRequests));
const PER_PAGE=10;
export const DEPT_BASE="/workforce/stock-requests";

/** The requests of the person's own units. */
export function StockRequestList(){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const [units,setUnits]=useState<Loaded<RequestUnit[]>>({state:"loading"});
 const [unit,setUnit]=useState<string>("");
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [tab,setTab]=useState<RequestStatus|"ALL">("ALL");
 const [q,setQ]=useState("");
 const [page,setPage]=useState(1);

 const loadUnits=useCallback(()=>{getRequestUnits().then(value=>setUnits({state:"ok",value}),e=>setUnits({state:"failed",f:failure(e)}));},[]);
 useEffect(loadUnits,[loadUnits]);
 const load=useCallback(()=>{
  setRows({state:"loading"});
  listRequests({scope:"mine",unit:unit||null}).then(value=>setRows({state:"ok",value}),e=>setRows({state:"failed",f:failure(e)}));
 },[unit]);
 useEffect(load,[load]);
 // The store's answer appears by itself; a timed read that fails leaves the list as it is. A list that never came is asked for again.
 const wanted=useRef(unit);wanted.current=unit;
 useAutoRefresh(()=>listRequests({scope:"mine",unit:unit||null}).then(value=>{if(wanted.current===unit)setRows({state:"ok",value});},()=>{}),rows.state!=="loading");
 // The list carries no reason, so the words are also asked of the server (number, unit, reason, any item on the request); what it finds is added to the matches on screen.
 const [found,setFound]=useState<ReadonlySet<string>>(new Set());
 useEffect(()=>{
  const words=q.trim();if(!words){setFound(new Set());return;}
  let live=true;
  const wait=setTimeout(()=>{listRequests({scope:"mine",unit:unit||null,q:words}).then(v=>{if(live)setFound(new Set(v.map(r=>r.requestNo)));},()=>{if(live)setFound(new Set());});},250);
  return()=>{live=false;clearTimeout(wait);};
 },[q,unit]);
 const receptionUnit=useReceptionUnit();
 const frontDesk=!!receptionUnit&&units.state==="ok"&&units.value.some(u=>u.unitCode===receptionUnit);
 // The service sends no names: the person comes from the staff directory; a dash when it cannot tell.
 const staff=useStaffDirectory();
 const by=(r:StockRequestSummary)=>r.requestedByName??staff.find(r.requestedBy)?.displayName??t.unknownPerson;

 // The pharmacy asks on its own Procurement page; as shipped no other department may, and nothing is added here.
 const forMedicines=units.state==="ok"?medicineUnits(units.value).filter(u=>u.unitCode!==PHARMACY_UNIT):[];

 const refused=[units,rows].some(x=>x.state==="failed"&&x.f.kind==="denied");
 const all=rows.state==="ok"?rows.value:[];
 const stockOn=useModuleOn("M22");
 const unitName=(code:string)=>{const u=units.state==="ok"?units.value.find(x=>x.unitCode===code):undefined;return u?u[lang]:code;};
 const shown=useMemo(()=>{
  const needle=q.trim().toLowerCase();
  return all.filter(r=>(tab==="ALL"||r.status===tab)&&(!needle||found.has(r.requestNo)||[r.requestNo,by(r),r.priority,PRIORITY[lang][r.priority],unitName(r.unitCode)].join(" ").toLowerCase().includes(needle)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[all,tab,q,lang,units,found,staff.entries]);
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
   {/* What the department holds and its stock book (V1850): for a member of a department, as the requests are. */}
   {units.state==="ok"&&units.value.length>0&&!refused&&stockOn&&<Link className={cx("button-secondary",css.btn)} href={DEPT_BASE+"/department-stock"} data-stock-department><Boxes aria-hidden="true"/>{lang==="fr"?"Stock du service":"Department stock"}</Link>}
   {/* Offered only while the service has not refused: a person who may not ask for stock is not sent into a form that cannot be saved. */}
   {units.state==="ok"&&askingUnits(units.value).length>0&&!refused&&stockOn&&<Link className={cx("button-primary",css.btn)} href={DEPT_BASE+"/new"} data-stock-new><Plus aria-hidden="true"/>{t.newRequest}</Link>}
   {rows.state==="ok"&&<StockListPreview label={lang==="fr"?"Imprimer la liste":"Print list"} title={t.stockRequests+" · "+subUnit} lang={lang} cols={[t.request,t.items,t.neededBy,t.priority,t.status]}
    rows={shown.map(r=>({key:r.requestNo,cells:[<span key="r"><b>{r.requestNo}</b><small>{when(r.createdAt)} · {by(r)}</small></span>,
     <span key="i">{r.lineCount===0?t.noItems:r.firstTitle??t.itemsCount(r.lineCount)}{r.firstTitle&&r.lineCount>1&&<small>{t.moreItems(r.lineCount-1)}</small>}{!unit&&units.state==="ok"&&units.value.length>1&&<small>{unitName(r.unitCode)}</small>}</span>,
     day(r.neededBy),PRIORITY[lang][r.priority],DEPT_STATUS[lang][r.status]]}))}/>}
  </PageHead>

  {units.state==="ok"&&units.value.some(u=>u.requestsOff===true)&&<p className={css.note} role="status">{refusalText(lang,"laboratory_stock_requests_off")}</p>}
  {units.state==="ok"&&units.value.length===0?<NoUnit lang={lang} t={t} onRetry={()=>{loadUnits();load();}}/>:
  rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:<>
   <div className={css.tabs} role="group" aria-label={t.status}>
    <button type="button" className={css.tab} aria-pressed={tab==="ALL"} onClick={()=>{setTab("ALL");setPage(1);}}>{t.all} <b>{all.length}</b></button>
    {tabs.map(s=><button key={s} type="button" className={css.tab} aria-pressed={tab===s} onClick={()=>{setTab(s);setPage(1);}}>
     {DEPT_STATUS[lang][s]} <b>{all.filter(r=>r.status===s).length}</b></button>)}
   </div>
   <label className={css.search}><Search aria-hidden="true"/><input type="search" value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} placeholder={t.search} aria-label={t.search}/></label>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    shown.length===0?<div className={cx(css.card,css.empty)}>{all.length&&(q.trim()||tab!=="ALL")?t.noMatch:t.noRequests}</div>:<>
    <div className="list-rows-wrap" data-reception-list={frontDesk?"stock":undefined}><table className="list-rows">
     <caption className="visually-hidden">{t.stockRequests}</caption>
     <thead><tr><th scope="col">{t.request}</th><th scope="col">{t.items}</th><th scope="col">{t.neededBy}</th><th scope="col">{t.priority}</th><th scope="col">{t.status}</th><th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
     <tbody>{shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=><tr key={r.requestNo}>
      <td data-label={t.request} data-primary=""><Link className={css.recLink} href={DEPT_BASE+"/"+r.requestNo}>{r.requestNo}</Link>
       <span className={css.cellSub}>{when(r.createdAt)} · {by(r)}</span></td>
      <td data-label={t.items}>{r.lineCount===0?t.noItems:r.firstTitle??t.itemsCount(r.lineCount)}{r.firstTitle&&r.lineCount>1&&<span className={css.cellSub}>{t.moreItems(r.lineCount-1)}</span>}{!unit&&units.state==="ok"&&units.value.length>1&&<span className={css.cellSub}>{unitName(r.unitCode)}</span>}</td>
      <td data-label={t.neededBy} data-time="">{day(r.neededBy)}</td>
      <td data-label={t.priority}><PriorityPill priority={r.priority} lang={lang}/></td>
      <td data-label={t.status}><StatusPill status={r.status} lang={lang}/></td>
      <td data-action=""><Link className={cx("button-open",css.rowBtn)} href={DEPT_BASE+"/"+r.requestNo} data-stock-open><ArrowRight aria-hidden="true"/>{t.open}</Link></td>
     </tr>)}</tbody>
    </table></div>
    {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx("button-secondary",css.btn)} aria-current={at===i+1?"page":undefined} aria-label={t.page(i+1,pages)} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
   </>}
  </>}
  {forMedicines.length>0&&!refused&&stockOn&&<DepartmentMedicineRequests units={forMedicines}/>}
  {frontDesk&&<EarlierRequests lang={lang} on/>}
 </StockShell>;
}
