"use client";
/**
 * "Department stock" (owner, 28 December 2026): what a department holds, medicines and the other things it needs, and its stock book: received,
 * used, sent back, expired and counted, each line with who and when. The head of department asks the stores from here ("Request for the department").
 * A dose given on the ward writes its own line (V1851), with the patient's hospital number and the nurse; an article of which doses took more than
 * the book held is marked "to count". The head of department sets the reorder level of an article and how much one unit holds.
 * Every figure, line and refusal is the server's (operations M22 department-stock, V1850 and V1851); the browser keeps nothing and decides nothing.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,BookOpen,Boxes,History,PencilLine,Pill as PillIcon,Plus,Printer,Save,SlidersHorizontal} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {BOOK_PAGE,PHARMACY_UNIT,askingUnits,failure,getDepartmentBook,getDepartmentStock,getRequestUnits,medicineUnits,recordDepartmentStock,setDepartmentArticle,
 type DepartmentStockItem,type DepartmentStockMovement,type MovementKind,type RequestUnit} from "../../lib/stock-requests/api";
import {ActionProblem,Done,LoadProblem,NoUnit,PageHead,Pill,css,cx,useCommand,useDates,useStockText,type Loaded} from "./shared";
import {StockShell} from "../stock-office/StockShell";
import {printStockList} from "../stock-office/StockHeadActions";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {DEPARTMENT_STOCK_TEXT,changeText,noteNeeded,type ByHand} from "../../lib/stock-requests/department-stock-text";

const REQUESTS="/workforce/stock-requests";
const BY_HAND:ByHand[]=["USED","RETURNED","EXPIRED","ADJUSTED"];
/** The papers of this page, through the one print engine (letterhead, date, who printed). */
const PAPER={en:{list:"Print list",book:"Print book",listTitle:(d:string)=>"Department stock: "+d,bookTitle:(d:string)=>"Department stock book: "+d,bookOf:(a:string,d:string)=>"Stock book of "+a+": "+d,
  unit:"Unit",level:"Reorder level",mark:"Low",low:"LOW",none:"NONE",toCount:"to count",notAll:(n:number)=>`This paper holds the ${n} most recent lines; earlier lines are on the screen.`,failed:"The book could not be read to its end: nothing was printed. Try again.",reading:"Reading the book…"},
 fr:{list:"Imprimer la liste",book:"Imprimer le livre",listTitle:(d:string)=>"Stock du service : "+d,bookTitle:(d:string)=>"Livre de stock du service : "+d,bookOf:(a:string,d:string)=>"Livre de stock de "+a+" : "+d,
  unit:"Unité",level:"Seuil de commande",mark:"Bas",low:"BAS",none:"VIDE",toCount:"à compter",notAll:(n:number)=>`Ce papier porte les ${n} lignes les plus récentes ; les lignes plus anciennes sont à l’écran.`,failed:"Le livre n’a pas pu être lu jusqu’au bout : rien n’a été imprimé. Réessayez.",reading:"Lecture du livre…"}} as const;
/** The most pages of the book read for one paper (each BOOK_PAGE lines). */
const BOOK_PAGES_ON_PAPER=40;

export function DepartmentStock(){
 const {lang,t}=useStockText();
 const w=DEPARTMENT_STOCK_TEXT[lang];
 const {when}=useDates();
 const staff=useStaffDirectory();
 const stockOn=useModuleOn("M22");
 const [units,setUnits]=useState<Loaded<RequestUnit[]>>({state:"loading"});
 const [unit,setUnit]=useState("");
 const [held,setHeld]=useState<Loaded<DepartmentStockItem[]>>({state:"loading"});
 const [book,setBook]=useState<Loaded<DepartmentStockMovement[]>>({state:"loading"});
 const [more,setMore]=useState(false);
 const [lowOnly,setLowOnly]=useState(false);
 const [only,setOnly]=useState<string|null>(null);
 const [open,setOpen]=useState<DepartmentStockItem|null>(null);
 const [kind,setKind]=useState<ByHand>("USED");
 const [quantity,setQuantity]=useState("");
 const [note,setNote]=useState("");
 const [done,setDone]=useState<string|null>(null);
 const [head,setHead]=useState(false);
 const [levels,setLevels]=useState<DepartmentStockItem|null>(null);
 const [reorder,setReorder]=useState("");
 const [perUnit,setPerUnit]=useState("");
 const [doseUnit,setDoseUnit]=useState("");
 const {run,busy,problem,setProblem}=useCommand();

 const loadUnits=useCallback(()=>{getRequestUnits().then(value=>{setUnits({state:"ok",value});setUnit(u=>u||value[0]?.unitCode||"");},e=>setUnits({state:"failed",f:failure(e)}));},[]);
 useEffect(loadUnits,[loadUnits]);
 // An answer that comes back after the person chose another department, or another article, is dropped.
 const wanted=useRef("");wanted.current=unit+"|"+(only??"");
 const load=useCallback(()=>{
  if(!unit)return;
  const asked=unit+"|"+(only??"");
  setHeld({state:"loading"});setBook({state:"loading"});
  getDepartmentStock(unit).then(v=>{if(wanted.current===asked){setHeld({state:"ok",value:v.items});setHead(v.head===true);}},e=>{if(wanted.current===asked)setHeld({state:"failed",f:failure(e)});});
  getDepartmentBook(unit,{itemKey:only}).then(v=>{if(wanted.current===asked){setBook({state:"ok",value:v});setMore(v.length===BOOK_PAGE);}},e=>{if(wanted.current===asked)setBook({state:"failed",f:failure(e)});});
 },[unit,only]);
 useEffect(load,[load]);
 const earlier=()=>{
  if(book.state!=="ok")return;
  const asked=wanted.current,have=book.value;
  getDepartmentBook(unit,{itemKey:only,offset:have.length}).then(v=>{
   if(wanted.current!==asked)return;
   const known=new Set(have.map(m=>m.movementId));
   setBook({state:"ok",value:[...have,...v.filter(m=>!known.has(m.movementId))]});setMore(v.length===BOOK_PAGE);
  },e=>setProblem(failure(e)));
 };

 const items=held.state==="ok"?held.value:[];
 const shown=useMemo(()=>lowOnly?items.filter(i=>i.low):items,[items,lowOnly]);
 const lowCount=items.filter(i=>i.low).length;
 const unitName=units.state==="ok"?units.value.find(u=>u.unitCode===unit)?.[lang]??unit:unit;
 const who=(id:string)=>staff.find(id)?.displayName??t.unknownPerson;
 const start=(i:DepartmentStockItem)=>{setLevels(null);setOpen(i);setKind("USED");setQuantity("");setNote("");setDone(null);setProblem(null);};
 const startLevels=(i:DepartmentStockItem)=>{setOpen(null);setLevels(i);setReorder(i.reorderLevel==null?"":String(i.reorderLevel));setPerUnit(i.dosePerUnit==null?"":String(i.dosePerUnit));
  setDoseUnit(i.doseUnit??"");setDone(null);setProblem(null);};
 const toCount=items.filter(i=>i.toCount).length;
 // The form of the levels: a whole number or nothing for the level; a number above zero with at most six decimals and a unit, or neither.
 const level=reorder.trim()===""?null:/^\d{1,10}$/.test(reorder.trim())?Number(reorder.trim()):NaN;
 const per=perUnit.trim()===""?null:/^\d{1,10}(?:[.,]\d{1,6})?$/.test(perUnit.trim())?Number(perUnit.trim().replace(",",".")):NaN;
 const unitOfDose=doseUnit.trim()||null;
 const pair=(per===null)===(unitOfDose===null);
 const levelsReady=levels!==null&&!Number.isNaN(level)&&!Number.isNaN(per)&&(per===null||per>0)&&pair;
 async function saveLevels(){
  if(!levels||!levelsReady)return;
  const article=levels;
  const saved=await run(["levels",unit,article.itemKey,level??"",per??"",unitOfDose??""].join("|"),()=>setDepartmentArticle(unit,{itemKey:article.itemKey,reorderLevel:level,doseUnit:unitOfDose,dosePerUnit:per}));
  if(saved){setLevels(null);setDone(w.levelsSaved(article.name));load();}
 }
 const amount=/^\d{1,10}$/.test(quantity.trim())?Number(quantity.trim()):null;
 const needsNote=open!==null&&amount!==null&&noteNeeded(kind,amount,open.quantity);
 const ready=open!==null&&amount!==null&&(kind==="ADJUSTED"?amount>=0:amount>=1)&&(!needsNote||note.trim().length>=5);
 async function save(){
  if(!open||amount===null||!ready)return;
  const words=note.trim()||null,article=open;
  const line=await run(["book",unit,article.itemKey,kind,amount,words??""].join("|"),id=>recordDepartmentStock(unit,{itemKey:article.itemKey,kind,quantity:amount,note:words,commandId:id}));
  if(line){setOpen(null);setDone(w.saved(article.name,line.balanceAfter,article.unit)+(line.storesTold===undefined?"":" "+(line.storesTold?w.storesTold:w.storesNotTold)));load();}
 }
 const p=PAPER[lang];const [printing,setPrinting]=useState(false);
 /** The list on paper: every article the department holds (not only those shown), with its unit, what is held, the reorder level and the low mark. */
 const printList=()=>printStockList({title:p.listTitle(unitName),lang,cols:[w.article,p.unit,w.holding,p.level,p.mark],
  rows:items.map(i=>[i.name,i.unit||"—",i.quantity<0?<span data-critical="">{changeText(i.quantity).replace("+","")}</span>:changeText(i.quantity).replace("+",""),i.reorderLevel==null?"—":String(i.reorderLevel),[i.quantity<=0?p.none:i.low?p.low:"",i.toCount?p.toCount:""].filter(Boolean).join(", ")||"—"])});
 /** The book on paper: the history of the open article, or of the whole department, read to its end before it is printed. */
 async function printBook(){
  const asked=wanted.current,article=only;setPrinting(true);setProblem(null);
  try{
   const lines:DepartmentStockMovement[]=[],known=new Set<string>();let whole=false;
   for(let page=0;page<BOOK_PAGES_ON_PAPER&&!whole;page++){
    const got=await getDepartmentBook(unit,{itemKey:article,offset:lines.length});
    for(const m of got)if(!known.has(m.movementId)){known.add(m.movementId);lines.push(m);}
    whole=got.length<BOOK_PAGE;
   }
   if(wanted.current!==asked)return;
   const name=article?items.find(i=>i.itemKey===article)?.name??"":"";
   printStockList({title:article?p.bookOf(name,unitName):p.bookTitle(unitName),lang,note:whole?undefined:p.notAll(lines.length),
    cols:[w.whenCol,w.article,w.what,w.change,w.after,w.by,w.note],
    rows:lines.map(m=>[when(m.recordedAt),m.name,w.kinds[m.kind],changeText(m.quantity)+(m.unit?" "+m.unit:""),changeText(m.balanceAfter).replace("+","")+(m.unit?" "+m.unit:""),who(m.actorId),[m.reference,about(m)].filter(Boolean).join(" · ")||"—"])});
  }catch(e){setProblem(failure(e));}finally{setPrinting(false);}
 }
 const tone=(k:MovementKind)=>k==="RECEIVED"?"good" as const:k==="USED"?"info" as const:k==="ADJUSTED"||k==="CORRECTED"?"warning" as const:"neutral" as const;
 /** What the last column says of a line: the request of a delivery, the dose that wrote the line with its patient, what the book lacked, the note. */
 const about=(m:DepartmentStockMovement)=>{
  const parts:string[]=[];
  if(m.doseId)parts.push(m.kind==="CORRECTED"?w.doseCorrected(m.patientLabel??null):w.dose(m.patientLabel??null,m.wardCode??null));
  if(m.shortBy&&m.shortBy>0)parts.push(w.missing(m.shortBy,m.unit));
  if(m.note)parts.push(m.note);
  return parts.join(" · ");
 };

 return <StockShell>
  <PageHead icon={Boxes} title={w.title} sub={unit?w.sub(unitName):undefined}>
   {units.state==="ok"&&units.value.length>1&&<label className={css.field}><span className="visually-hidden">{t.unit}</span>
    <select className={css.select} value={unit} onChange={e=>{setUnit(e.target.value);setOnly(null);setOpen(null);setDone(null);}} aria-label={t.unit}>
     {units.value.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}
    </select></label>}
   {units.state==="ok"&&askingUnits(units.value).length>0&&stockOn&&<Link className={cx("button-primary",css.btn)} href={REQUESTS+"/new"} data-department-stock-request><Plus aria-hidden="true"/>{w.ask}</Link>}
   {/* Medicines are asked for on the requests page, and only by a department the hospital lets ask (M22 medicine_request_units); the pharmacy asks on its own page. */}
   {units.state==="ok"&&medicineUnits(units.value).some(u=>u.unitCode===unit&&u.unitCode!==PHARMACY_UNIT)&&stockOn&&<Link className={cx("button-secondary",css.btn)} href={REQUESTS+"#department-medicines"} data-department-stock-medicines><PillIcon aria-hidden="true"/>{w.askMedicine}</Link>}
   {/* The two papers of the page: the list of what is held, and the book (of the open article, else of the whole department). */}
   <button type="button" className={cx("button-secondary",css.btn)} disabled={held.state!=="ok"||items.length===0} aria-haspopup="dialog" onClick={printList} data-department-stock-print-list><Printer aria-hidden="true"/>{p.list}</button>
   <button type="button" className={cx("button-secondary",css.btn)} disabled={printing||book.state!=="ok"||book.value.length===0} aria-haspopup="dialog" onClick={()=>void printBook()} data-department-stock-print-book><BookOpen aria-hidden="true"/>{printing?p.reading:p.book}</button>
  </PageHead>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  <Done message={done}/>

  {units.state==="failed"?<LoadProblem f={units.f} lang={lang} t={t} onRetry={loadUnits}/>:
  units.state==="ok"&&units.value.length===0?<NoUnit lang={lang} t={t} onRetry={loadUnits}/>:<>
   {open&&<section className={css.form} aria-labelledby="ds-record" data-department-stock-form>
    <h2 id="ds-record">{w.recordTitle(open.name)}</h2>
    <p className={css.cardLead}>{w.holds(open.quantity,open.unit)}</p>
    <label className={css.field}>{w.what}
     <select className={css.select} value={kind} onChange={e=>setKind(e.target.value as ByHand)}>{BY_HAND.map(k=><option key={k} value={k}>{w.byHand[k]}</option>)}</select></label>
    <label className={css.field}>{kind==="ADJUSTED"?w.counted:w.howMany}
     <input className={cx(css.input,css.qty)} type="number" min={kind==="ADJUSTED"?0:1} max={kind==="ADJUSTED"?1000000000:Math.max(open.quantity,0)} step={1} inputMode="numeric" value={quantity} onChange={e=>setQuantity(e.target.value)} required/></label>
    <label className={css.field}>{needsNote?w.noteRequired:w.note}
     <textarea className={cx(css.input,css.textarea)} rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} required={needsNote}/></label>
    {kind!=="ADJUSTED"&&amount!==null&&amount>open.quantity&&<p className={css.note} role="status">{w.countFirst}</p>}
    <div className={css.bar}>
     <button type="button" className={cx("button-primary",css.btn)} disabled={!ready||!!busy} onClick={()=>void save()}><Save aria-hidden="true"/>{w.save}</button>
     <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setOpen(null)}><ArrowLeft aria-hidden="true"/>{w.cancel}</button>
    </div>
   </section>}

   {levels&&<section className={css.form} aria-labelledby="ds-levels" data-department-stock-levels>
    <h2 id="ds-levels">{w.levelsTitle(levels.name)}</h2>
    <label className={css.field}>{w.reorderHelp}
     <input className={cx(css.input,css.qty)} type="number" min={0} max={1000000000} step={1} inputMode="numeric" value={reorder} onChange={e=>setReorder(e.target.value)}/></label>
    {!levels.stockItemId&&<>
     <p className={css.cardLead}>{w.perUnitHelp}</p>
     <label className={css.field}>{w.perUnit(levels.unit)}
      <input className={cx(css.input,css.qty)} type="text" inputMode="decimal" maxLength={17} value={perUnit} onChange={e=>setPerUnit(e.target.value)}/></label>
     <label className={css.field}>{w.doseUnit}
      <input className={cx(css.input,css.qty)} type="text" maxLength={40} value={doseUnit} onChange={e=>setDoseUnit(e.target.value)}/></label>
     {!pair&&<p className={css.note} role="status">{w.bothOrNone}</p>}
    </>}
    <div className={css.bar}>
     <button type="button" className={cx("button-primary",css.btn)} disabled={!levelsReady||!!busy} onClick={()=>void saveLevels()}><Save aria-hidden="true"/>{w.saveLevels}</button>
     <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setLevels(null)}><ArrowLeft aria-hidden="true"/>{w.cancel}</button>
    </div>
   </section>}

   <section aria-labelledby="ds-held">
    <div className={css.cardHead}><h2 id="ds-held"><Boxes aria-hidden="true"/>{w.heldTitle}</h2></div>
    {held.state==="failed"?<LoadProblem f={held.f} lang={lang} t={t} onRetry={load}/>:
     held.state==="loading"||units.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
     items.length===0?<div className={cx(css.card,css.empty)}>{w.nothingHeld}</div>:<>
     {toCount>0&&<p className={css.note} role="status" data-department-stock-to-count>{w.toCountNote(toCount)}</p>}
     <div className={css.tabs} role="group" aria-label={w.show}>
      <button type="button" className={css.tab} aria-pressed={!lowOnly} onClick={()=>setLowOnly(false)}>{t.all} <b>{items.length}</b></button>
      <button type="button" className={css.tab} aria-pressed={lowOnly} onClick={()=>setLowOnly(true)}>{w.low} <b>{lowCount}</b></button>
     </div>
     {shown.length===0?<div className={cx(css.card,css.empty)}>{w.nothingLow}</div>:
     <div className="list-rows-wrap"><table className="list-rows" data-department-stock>
      <caption className="visually-hidden">{w.heldTitle}</caption>
      <thead><tr><th scope="col">{w.article}</th><th scope="col">{w.holding}</th><th scope="col">{w.par}</th><th scope="col">{w.reorder}</th><th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.actions}</span></th></tr></thead>
      <tbody>{shown.map(i=><tr key={i.itemKey}>
       <td data-label={w.article} data-primary="">{i.name}<span className={css.cellSub}>{i.stockItemId?w.supply:w.medicine}</span></td>
       <td data-label={w.holding}>{changeText(i.quantity).replace("+","")}{i.unit?" "+i.unit:""}</td>
       <td data-label={w.par}>{i.parQuantity===null?"—":w.amount(i.parQuantity,i.unit)}</td>
       <td data-label={w.reorder}>{i.reorderLevel==null?"—":w.amount(i.reorderLevel,i.unit)}</td>
       <td data-label={w.state}><Pill tone={i.quantity<=0?"urgent":i.low?"warning":"good"}>{i.quantity<=0?w.none:i.low?w.low:w.enough}</Pill>{i.toCount&&<> <Pill tone="warning">{w.toCount}</Pill></>}</td>
       <td data-action="">
        <button type="button" className={cx("button-open",css.rowBtn)} onClick={()=>start(i)} data-department-stock-record><PencilLine aria-hidden="true"/>{w.record}</button>
        <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>setOnly(i.itemKey)}><History aria-hidden="true"/>{w.itsBook}</button>
        {head&&<button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>startLevels(i)} data-department-stock-set-levels><SlidersHorizontal aria-hidden="true"/>{w.levels}</button>}
       </td>
      </tr>)}</tbody>
     </table></div>}
    </>}
   </section>

   <section aria-labelledby="ds-book">
    <div className={css.cardHead}><h2 id="ds-book"><History aria-hidden="true"/>{only?w.bookOf(items.find(i=>i.itemKey===only)?.name??""):w.bookTitle}</h2></div>
    {only&&<div className={css.bar}><button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setOnly(null)}><ArrowLeft aria-hidden="true"/>{w.wholeBook}</button></div>}
    {book.state==="failed"?<LoadProblem f={book.f} lang={lang} t={t} onRetry={load}/>:
     book.state==="loading"||units.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
     book.value.length===0?<div className={cx(css.card,css.empty)}>{w.emptyBook}</div>:<>
     <div className="list-rows-wrap"><table className="list-rows" data-department-book>
      <caption className="visually-hidden">{w.bookTitle}</caption>
      <thead><tr><th scope="col">{w.whenCol}</th><th scope="col">{w.article}</th><th scope="col">{w.what}</th><th scope="col">{w.change}</th><th scope="col">{w.after}</th><th scope="col">{w.by}</th><th scope="col">{w.note}</th></tr></thead>
      <tbody>{book.value.map(m=><tr key={m.movementId}>
       <td data-label={w.whenCol} data-time="" data-primary="">{when(m.recordedAt)}</td>
       <td data-label={w.article}>{m.name}</td>
       <td data-label={w.what}><Pill tone={tone(m.kind)}>{w.kinds[m.kind]}</Pill></td>
       <td data-label={w.change}>{changeText(m.quantity)}{m.unit?" "+m.unit:""}</td>
       <td data-label={w.after}>{changeText(m.balanceAfter).replace("+","")}{m.unit?" "+m.unit:""}</td>
       <td data-label={w.by}>{who(m.actorId)}</td>
       <td data-label={w.note}>{m.reference&&/^REQ-[0-9]{4,9}$/.test(m.reference)?<Link className={css.recLink} href={REQUESTS+"/"+m.reference}>{m.reference}<ArrowRight aria-hidden="true"/></Link>:m.reference}{m.reference&&about(m)?" · ":""}{about(m)||(m.reference?"":"—")}</td>
      </tr>)}</tbody>
     </table></div>
     {more&&<div className={css.bar}><button type="button" className={cx("button-secondary",css.btn)} onClick={earlier}><History aria-hidden="true"/>{w.earlier}</button></div>}
    </>}
   </section>
  </>}
 </StockShell>;
}
