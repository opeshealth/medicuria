"use client";
/**
 * New stock request, edit of a draft, and reorder (a new request copied from an earlier one), as drawn on the department
 * "Stock requests" page: choose items from the store's catalogue on the left, the request on the right, then Submit to stock office
 * or Save draft. The catalogue, the available figures, the request number and every check come from the server.
 */
// The reception sheet before reception-kit, whose overrides must come after it.
import {DateInput} from "../ui/DateInput";
import "../drawn/Dw4";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowLeft,BriefcaseMedical,ClipboardList,Layers,Plus,Save,Search,Send,X} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {facilityToday} from "../../lib/facility-profile";
import {createRequest,failure,getCatalogue,getRequest,getRequestUnits,getUnitHelpers,saveDraft,submitRequest,PRIORITIES,
 askingUnits,type CatalogueEntry,type UnitHelpers,type Failure,type Priority,type RequestUnit,type StockRequest} from "../../lib/stock-requests/api";
import {PRIORITY,refusalText} from "../../lib/stock-requests/labels";
import {NoUnit,ActionProblem,LoadProblem,PageHead,css,cx,useCommand,useReceptionUnit,useStockText,type Loaded} from "./shared";
import {StockShell} from "../stock-office/StockShell";
import {DEPT_BASE} from "./StockRequestList";
import {getJson,useUnsavedWarning} from "../dashboards/office/reception-kit";
import {stockClassName} from "../stock-office/StockOfficeShared";

/** The front desk's leave-with-unsaved-changes question (m01.reception.unsavedChangesWarning, default OFF); rendered for its unit only. */
function LeaveWarning({dirty,lang}:{dirty:boolean;lang:"en"|"fr"}){useUnsavedWarning(dirty,lang);return null;}

type Line={stockItemId:string;sku:string;title:string;unit:string|null;quantity:number};
const addDay=(d:string,n:number)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};

/** Writes a request for supplies, as a draft or sent at once. */
export function StockRequestForm({requestNo,from}:{requestNo?:string;from?:string}){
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
 // Drawn "Add a kit", "Add items below par", "In your cupboard" and "Store has" (round 3): read for the chosen department.
 const [helpers,setHelpers]=useState<UnitHelpers|null>(null);
 const [kitId,setKitId]=useState(""),[kitCount,setKitCount]=useState("1");
 useEffect(()=>{setHelpers(null);if(!unitCode)return;let live=true;
  getUnitHelpers(unitCode).then(h=>{if(live)setHelpers(h);},()=>{if(live)setHelpers(null);});
  return ()=>{live=false;};},[unitCode]);

 const loadUnits=useCallback(()=>{getRequestUnits().then(value=>{const may=askingUnits(value);setUnits({state:"ok",value});if(may.length===1)setUnitCode(u=>u||may[0].unitCode);},
  e=>setUnits({state:"failed",f:failure(e)}));},[]);
 useEffect(loadUnits,[loadUnits]);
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
 const addMany=(items:{stockItemId:string;sku:string;title:string;unit:string|null;quantity:number}[])=>setLines(ls=>{
  const out=[...ls];for(const it of items){if(it.quantity<=0)continue;const at=out.findIndex(l=>l.stockItemId===it.stockItemId);
   if(at>=0)out[at]={...out[at],quantity:out[at].quantity+it.quantity};else out.push({stockItemId:it.stockItemId,sku:it.sku,title:it.title,unit:it.unit,quantity:it.quantity});}
  return out;});
 // The reception drawing has no kit or cupboard tools: for the front desk's unit they appear only when the hospital has set up par levels or
 // kits for that unit (its own M22 configuration). Every other department keeps them as they are.
 const receptionUnit=useReceptionUnit();
 const frontDesk=!!receptionUnit&&unitCode===receptionUnit;
 const showHelpers=!frontDesk||!!helpers&&(helpers.cupboard.length>0||helpers.kits.length>0);
 // Edited: a new request with an item or a reason, or a draft that differs from the one saved.
 const saved=requestNo&&source.state==="ok"?source.value:null;
 const items=(ls:{stockItemId:string;quantity:number}[])=>ls.map(l=>l.stockItemId+":"+l.quantity).join();
 const dirty=saved?items(lines)!==items(saved.lines.map(l=>({stockItemId:l.stockItemId,quantity:l.quantityRequested})))||neededBy!==saved.neededBy||priority!==saved.priority||reason!==saved.reason
  :lines.length>0||!!reason.trim();
 // The drawn line under the title names the person asking: the signed-in person's own staff record; left out when there is none.
 const [person,setPerson]=useState("");
 useEffect(()=>{let live=true;
  void getJson<{linked?:boolean;employment?:{givenName?:string|null;familyName?:string|null}}>("/api/hr/proxy/me/profile").then(r=>{
   if(live&&r.ok&&r.data?.linked)setPerson([r.data.employment?.givenName,r.data.employment?.familyName].filter(Boolean).join(" "));});
  return()=>{live=false;};},[]);
 const cupboardOf=(id:string)=>helpers?.cupboard.find(c=>c.stockItemId===id);
 const storeHas=(id:string)=>entries.find(e=>e.stockItemId===id)?.available??helpers?.cupboard.find(c=>c.stockItemId===id)?.available
  ??helpers?.kits.flatMap(k=>k.lines).find(l=>l.stockItemId===id)?.available;
 const addBelowPar=()=>{const below=(helpers?.cupboard??[]).filter(c=>c.belowPar>0);
  if(!below.length){setLocal(lang==="fr"?"Rien n’est sous le niveau dans votre armoire.":"Nothing in your cupboard is below par.");return;}
  setLocal(null);addMany(below.map(c=>({...c,quantity:c.belowPar})));};
 const addKit=()=>{const k=helpers?.kits.find(x=>x.kitId===kitId),n=Math.trunc(Number(kitCount));
  if(!k||!(n>=1)){setLocal(lang==="fr"?"Choisissez un kit et combien.":"Choose a kit and how many.");return;}
  setLocal(null);addMany(k.lines.map(l=>({...l,quantity:l.quantity*n})));};
 const setQty=(i:number,v:string)=>setLines(ls=>ls.map((l,n)=>n===i?{...l,quantity:Math.max(0,Math.trunc(Number(v)||0))}:l));

 async function save(submit:boolean){
  setLocal(null);setProblem(null);
  if(!unitCode){setLocal(t.needUnit);return;}
  if(!lines.length){setLocal(t.needLine);return;}
  // One message per problem, in the drawn order; the server still checks each of these itself. It also needs the reason on a draft.
  const bad=lines.find(l=>!(Number.isInteger(l.quantity)&&l.quantity>0));
  if(bad){setLocal(t.needQty(bad.title));return;}
  if(!neededBy||neededBy<today){setLocal(t.needDate);return;}
  if(!reason.trim()){setLocal(t.needReason);return;}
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
  sub={[units.state==="ok"&&unitCode?(units.value.find(u=>u.unitCode===unitCode)?.[lang]??unitCode):"",person].filter(Boolean).join(" · ")||undefined}>
  <Link className={cx("button-secondary",css.btn)} href={requestNo?DEPT_BASE+"/"+requestNo:DEPT_BASE}><ArrowLeft aria-hidden="true"/>{t.backToRequests}</Link>
 </PageHead>;

 if(units.state==="failed")return <StockShell>{head}<LoadProblem f={units.f} lang={lang} t={t}/></StockShell>;
 if(units.state==="ok"&&units.value.length===0)return <StockShell>{head}<NoUnit lang={lang} t={t} onRetry={loadUnits}/></StockShell>;
 // Switched off by the hospital for every department of this person: said in words instead of a form that cannot be saved. A draft can still be read.
 if(!requestNo&&units.state==="ok"&&!askingUnits(units.value).length)return <StockShell>{head}<StateMessage kind="unavailable" lang={lang} message={refusalText(lang,"laboratory_stock_requests_off")}/></StockShell>;
 if(source.state==="failed")return <StockShell>{head}<LoadProblem f={source.f} lang={lang} t={t}/></StockShell>;
 if(units.state==="loading"||source.state==="loading")return <StockShell>{head}<StateMessage kind="loading" lang={lang} message={t.loading}/></StockShell>;
 const notDraft=requestNo&&source.value&&source.value.status!=="DRAFT";

 return <StockShell>
  {head}
  {frontDesk&&<LeaveWarning dirty={dirty&&!busy} lang={lang}/>}
  {from&&!requestNo&&<p className={css.note}>{t.reorderOf(from)}</p>}
  {local&&<p className={css.note} role="alert">{local}</p>}
  <ActionProblem f={problem as Failure|null} lang={lang} t={t} onReload={()=>router.refresh()}/>
  {notDraft?<StateMessage kind="error" lang={lang} message={t.onlyDraft}/>:
  <div className={css.two}>
   <section className={css.card} aria-labelledby="sr-choose">
    <h2 id="sr-choose">{t.chooseItems}</h2>
    <label className={css.search}><Search aria-hidden="true"/><input type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder={t.searchItems} aria-label={t.searchItems}/></label>
    {classes.length>1&&<div className={css.tabs} role="group" aria-label={t.items}>
     <button type="button" className={css.tab} aria-pressed={cat==="ALL"} onClick={()=>setCat("ALL")}>{t.all} <b>{entries.length}</b></button>
     {classes.map(c=><button key={c} type="button" className={css.tab} aria-pressed={cat===c} onClick={()=>setCat(c)}>{stockClassName(c,lang)} <b>{entries.filter(e=>e.stockClass===c).length}</b></button>)}
    </div>}
    <div className={css.items}>
     {catalogue.state==="failed"?<LoadProblem f={catalogue.f} lang={lang} t={t}/>:catalogue.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
      visible.length===0?<div className={css.empty}>{t.noItem}</div>:visible.map(e=><div key={e.stockItemId} className={css.item}>
       <span className={css.itemMain}><b>{e.title}</b><span className={css.cellSub}>{e.sku}{e.unit?" · "+e.unit:""} · {t.inStock(e.available)}</span></span>
       {chosen.has(e.stockItemId)?<span className={cx(css.pill,css.toneGood)}>{t.added}</span>:
        <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>add(e)} aria-label={t.add+" "+e.title} data-stock-item><Plus aria-hidden="true"/>{t.add}</button>}
      </div>)}
    </div>
   </section>
   <section className={css.card} aria-labelledby="sr-lines">
    <h2 id="sr-lines">{t.requestCount(lines.length)}</h2>
    {askingUnits(units.value).length>1&&!requestNo&&<label className={css.field}>{t.unit}
     <select className={cx(css.input,css.select)} value={unitCode} onChange={e=>setUnitCode(e.target.value)} required data-stock-unit>
      <option value="">—</option>{askingUnits(units.value).map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}
     </select></label>}
    {helpers&&showHelpers&&<div className={css.bar}>
     <button type="button" className={cx("button-secondary",css.btn)} onClick={addBelowPar}><Layers aria-hidden="true"/>{lang==="fr"?"Ajouter ce qui est sous le niveau":"Add items below par"}</button>
     {helpers.kits.length>0&&<>
      <label className={css.field}>Kit<select className={cx(css.input,css.select)} value={kitId} onChange={e=>setKitId(e.target.value)}>
       <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>{helpers.kits.map(k=><option key={k.kitId} value={k.kitId}>{lang==="fr"?k.nameFr:k.nameEn}</option>)}</select></label>
      <label className={css.field}>{lang==="fr"?"Combien de kits":"How many kits"}<input className={cx(css.input,css.qty)} type="number" min={1} step={1} inputMode="numeric" value={kitCount} onChange={e=>setKitCount(e.target.value)}/></label>
      <button type="button" className={cx("button-secondary",css.btn)} onClick={addKit}><BriefcaseMedical aria-hidden="true"/>{lang==="fr"?"Ajouter un kit":"Add a kit"}</button></>}
    </div>}
    {lines.length?lines.map((l,i)=><div key={l.stockItemId} className={css.item}>
     <span className={css.itemMain}><b>{l.title}</b><span className={css.cellSub}>{showHelpers?<>{l.sku}{l.unit?" · "+l.unit:""}
      {" · "}{(lang==="fr"?"Dans votre armoire : ":"In your cupboard: ")+(cupboardOf(l.stockItemId)?.cupboardQuantity??(lang==="fr"?"non compté":"not counted"))}
      {storeHas(l.stockItemId)!==undefined&&<>{" · "}{(lang==="fr"?"Le magasin a : ":"Store has: ")+storeHas(l.stockItemId)}</>}</>:l.unit??"—"}</span></span>
     <input className={cx(css.input,css.qty)} data-stock-qty type="number" min={1} step={1} inputMode="numeric" value={l.quantity||""} onChange={e=>setQty(i,e.target.value)} aria-label={t.quantityOf(l.title)}/>
     <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))} aria-label={t.remove(l.title)}><X aria-hidden="true"/></button>
    </div>):<div className={css.empty}>{t.addFromList}</div>}
    <label className={css.field}>{t.neededBy}<DateInput className={css.input} type="date" min={today} value={neededBy} onChange={e=>setNeededBy(e.target.value)} required/></label>
    <label className={css.field}>{t.priority}<select className={cx(css.input,css.select)} value={priority} onChange={e=>setPriority(e.target.value as Priority)}>
     {PRIORITIES.map(p=><option key={p} value={p}>{PRIORITY[lang][p]}</option>)}</select></label>
    <label className={css.field}>{t.reason}<textarea className={cx(css.input,css.textarea)} rows={3} value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} required data-stock-reason/></label>
    <div className={css.bar}>
     <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} aria-busy={(busy?.startsWith("create:true")||busy?.startsWith("submit:"))||undefined} onClick={()=>void save(true)} data-stock-submit data-reception-run><Send aria-hidden="true"/>{t.submitToOffice}</button>
     <button type="button" className={cx("button-secondary",css.btn)} disabled={!!busy} aria-busy={(busy?.startsWith("draft:")||busy?.startsWith("create:false"))||undefined} onClick={()=>void save(false)} data-stock-draft><Save aria-hidden="true"/>{t.saveDraft}</button>
    </div>
   </section>
  </div>}
 </StockShell>;
}
