"use client";
/**
 * New stock request, edit of a draft, and reorder (a new request copied from an earlier one), as drawn on the department
 * "Stock requests" page: choose items from the store's catalogue on the left, the request on the right, then Submit to stock office
 * or Save draft. The catalogue, the available figures, the request number and every check come from the server.
 */
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import {ArrowLeft,ClipboardList,Layers,Package,Plus,Save,Search,Send,X} from "lucide-react";
import {FormButton,StockFormHost} from "../stock-office/StockForms";
import {StateMessage} from "../dashboards/kit";
import {facilityToday} from "../../lib/facility-profile";
import {createRequest,failure,getCatalogue,getRequest,getRequestUnits,saveDraft,submitRequest,PRIORITIES,
 type CatalogueEntry,type Failure,type Priority,type RequestUnit,type StockRequest} from "../../lib/stock-requests/api";
import {PRIORITY} from "../../lib/stock-requests/labels";
import {ActionProblem,LoadProblem,PageHead,css,cx,useCommand,useStockText,type Loaded} from "./shared";
import {DEPT_BASE} from "./StockRequestList";

type Line={stockItemId:string;sku:string;title:string;unit:string|null;quantity:number};
const addDay=(d:string,n:number)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};

export function StockRequestForm(p:{requestNo?:string;from?:string}){const {lang}=useStockText();return <StockFormHost lang={lang}><StockRequestFormBody {...p}/></StockFormHost>;}
function StockRequestFormBody({requestNo,from}:{requestNo?:string;from?:string}){
 const {lang,t}=useStockText();
 const router=useRouter();
 const {run,busy,problem,setProblem}=useCommand();
 const today=facilityToday();
 const [units,setUnits]=useState<Loaded<RequestUnit[]>>({state:"loading"});
 const [source,setSource]=useState<Loaded<StockRequest|null>>(requestNo||from?{state:"loading"}:{state:"ok",value:null});
 const [unitCode,setUnitCode]=useState("");
 const [lines,setLines]=useState<Line[]>([]);
 const [neededBy,setNeededBy]=useState(addDay(today,1));
 const [priority,setPriority]=useState<Priority>("ROUTINE");
 const [reason,setReason]=useState("");
 const [find,setFind]=useState("");
 const [cat,setCat]=useState("ALL");
 const [catalogue,setCatalogue]=useState<Loaded<CatalogueEntry[]>>({state:"loading"});
 const [local,setLocal]=useState<string|null>(null);

 useEffect(()=>{getRequestUnits().then(value=>{setUnits({state:"ok",value});if(value.length===1)setUnitCode(u=>u||value[0].unitCode);},
  e=>setUnits({state:"failed",f:failure(e)}));},[]);
 // The draft to edit, or the request to copy for a reorder.
 useEffect(()=>{
  const no=requestNo??from;if(!no)return;
  getRequest(no).then(r=>{
   setSource({state:"ok",value:r});
   setUnitCode(r.unitCode);setPriority(r.priority);setReason(r.reason);
   if(requestNo)setNeededBy(r.neededBy);
   setLines(r.lines.map(l=>({stockItemId:l.stockItemId,sku:l.sku,title:l.title,unit:l.unit,quantity:l.quantityRequested})));
  },e=>setSource({state:"failed",f:failure(e)}));
 },[requestNo,from]);
 // The store's catalogue, searched on the server.
 useEffect(()=>{
  const handle=setTimeout(()=>{getCatalogue(find).then(value=>setCatalogue({state:"ok",value}),e=>setCatalogue({state:"failed",f:failure(e)}));},250);
  return ()=>clearTimeout(handle);
 },[find]);

 const entries=catalogue.state==="ok"?catalogue.value:[];
 const classes=useMemo(()=>[...new Set(entries.map(e=>e.stockClass))].sort(),[entries]);
 const chosen=new Set(lines.map(l=>l.stockItemId));
 const visible=entries.filter(e=>cat==="ALL"||e.stockClass===cat);
 const add=(e:CatalogueEntry)=>setLines(ls=>ls.some(l=>l.stockItemId===e.stockItemId)?ls:[...ls,{stockItemId:e.stockItemId,sku:e.sku,title:e.title,unit:e.unit,quantity:1}]);
 const setQty=(i:number,v:string)=>setLines(ls=>ls.map((l,n)=>n===i?{...l,quantity:Math.max(0,Math.trunc(Number(v)||0))}:l));

 async function save(submit:boolean){
  setLocal(null);setProblem(null);
  if(!unitCode){setLocal(t.needUnit);return;}
  if(!lines.length){setLocal(t.needLine);return;}
  const body={neededBy,priority,reason:reason.trim(),lines:lines.map(l=>({stockItemId:l.stockItemId,quantity:l.quantity}))};
  let out:StockRequest|null;
  if(requestNo&&source.state==="ok"&&source.value){
   const draft=source.value;
   out=await run("draft:"+JSON.stringify(body),commandId=>saveDraft(draft.requestNo,{...body,expectedVersion:draft.version,commandId}));
   if(out){setSource({state:"ok",value:out});if(submit){const saved=out;out=await run("submit:"+saved.version,commandId=>submitRequest(saved.requestNo,{expectedVersion:saved.version,commandId}));}}
  }else out=await run("create:"+submit+":"+unitCode+":"+JSON.stringify(body),commandId=>createRequest({...body,unitCode,submit,commandId}));
  if(out)router.push(DEPT_BASE+"/"+out.requestNo);
 }

 const head=<PageHead icon={ClipboardList} title={requestNo?t.editTitle(requestNo):t.newTitle}
  sub={units.state==="ok"&&unitCode?(units.value.find(u=>u.unitCode===unitCode)?.[lang]??unitCode):undefined}>
  <Link className={cx("button-secondary",css.btn)} href={requestNo?DEPT_BASE+"/"+requestNo:DEPT_BASE}><ArrowLeft aria-hidden="true"/>{t.backToRequests}</Link>
 </PageHead>;

 if(units.state==="failed")return <div className={css.page}>{head}<LoadProblem f={units.f} lang={lang} t={t}/></div>;
 if(units.state==="ok"&&units.value.length===0)return <div className={css.page}>{head}<StateMessage kind="denied" lang={lang} message={t.noUnit}/></div>;
 if(source.state==="failed")return <div className={css.page}>{head}<LoadProblem f={source.f} lang={lang} t={t}/></div>;
 if(units.state==="loading"||source.state==="loading")return <div className={css.page}>{head}<StateMessage kind="loading" lang={lang} message={t.loading}/></div>;
 const notDraft=requestNo&&source.value&&source.value.status!=="DRAFT";

 return <div className={css.page}>
  {head}
  {from&&!requestNo&&<p className={css.note}>{t.reorderOf(from)}</p>}
  {local&&<p className={css.note} role="alert">{local}</p>}
  <ActionProblem f={problem as Failure|null} lang={lang} t={t} onReload={()=>router.refresh()}/>
  {notDraft?<StateMessage kind="error" lang={lang} message={t.onlyDraft}/>:
  <div className={css.two}>
   <section className={css.card} aria-labelledby="sr-choose">
    <h2 id="sr-choose">{t.chooseItems}</h2>
    <label className={css.search}><Search aria-hidden="true"/><input type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder={t.searchItems} aria-label={t.searchItems}/></label>
    <div className={css.bar}><FormButton action="addkit" icon={Package} label={lang==="fr"?"Ajouter un kit":"Add a kit"}/><FormButton action="addpar" icon={Layers} label={lang==="fr"?"Ajouter les articles sous le niveau":"Add items below par"}/></div>
    {classes.length>1&&<div className={css.tabs} role="group" aria-label={t.items}>
     <button type="button" className={css.tab} aria-pressed={cat==="ALL"} onClick={()=>setCat("ALL")}>{t.all} <b>{entries.length}</b></button>
     {classes.map(c=><button key={c} type="button" className={css.tab} aria-pressed={cat===c} onClick={()=>setCat(c)}>{c.replace(/_/g," ").toLowerCase().replace(/^./,x=>x.toUpperCase())} <b>{entries.filter(e=>e.stockClass===c).length}</b></button>)}
    </div>}
    <div className={css.items}>
     {catalogue.state==="failed"?<LoadProblem f={catalogue.f} lang={lang} t={t}/>:catalogue.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
      visible.length===0?<div className={css.empty}>{t.noItem}</div>:visible.map(e=><div key={e.stockItemId} className={css.item}>
       <span className={css.itemMain}><b>{e.title}</b><span className={css.cellSub}>{e.sku}{e.unit?" · "+e.unit:""} · {t.inStock(e.available)}</span></span>
       {chosen.has(e.stockItemId)?<span className={cx(css.pill,css.toneGood)}>{t.added}</span>:
        <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>add(e)} aria-label={t.add+" "+e.title}><Plus aria-hidden="true"/>{t.add}</button>}
      </div>)}
    </div>
   </section>
   <section className={css.card} aria-labelledby="sr-lines">
    <h2 id="sr-lines">{t.requestCount(lines.length)}</h2>
    {units.value.length>1&&!requestNo&&<label className={css.field}>{t.unit}
     <select className={cx(css.input,css.select)} value={unitCode} onChange={e=>setUnitCode(e.target.value)} required>
      <option value="">—</option>{units.value.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}
     </select></label>}
    {lines.length?lines.map((l,i)=><div key={l.stockItemId} className={css.item}>
     <span className={css.itemMain}><b>{l.title}</b><span className={css.cellSub}>{l.sku}{l.unit?" · "+l.unit:""}</span></span>
     <input className={cx(css.input,css.qty)} type="number" min={1} step={1} inputMode="numeric" value={l.quantity||""} onChange={e=>setQty(i,e.target.value)} aria-label={t.quantityOf(l.title)}/>
     <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))} aria-label={t.remove(l.title)}><X aria-hidden="true"/></button>
    </div>):<div className={css.empty}>{t.addFromList}</div>}
    <label className={css.field}>{t.neededBy}<input className={css.input} type="date" min={today} value={neededBy} onChange={e=>setNeededBy(e.target.value)} required/></label>
    <label className={css.field}>{t.priority}<select className={cx(css.input,css.select)} value={priority} onChange={e=>setPriority(e.target.value as Priority)}>
     {PRIORITIES.map(p=><option key={p} value={p}>{PRIORITY[lang][p]}</option>)}</select></label>
    <label className={css.field}>{t.reason}<textarea className={cx(css.input,css.textarea)} rows={3} value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} required/></label>
    <div className={css.bar}>
     <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} aria-busy={(busy?.startsWith("create:true")||busy?.startsWith("submit:"))||undefined} onClick={()=>void save(true)}><Send aria-hidden="true"/>{t.submitToOffice}</button>
     <button type="button" className={cx("button-secondary",css.btn)} disabled={!!busy} aria-busy={(busy?.startsWith("draft:")||busy?.startsWith("create:false"))||undefined} onClick={()=>void save(false)}><Save aria-hidden="true"/>{t.saveDraft}</button>
    </div>
   </section>
  </div>}
 </div>;
}
