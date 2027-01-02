"use client";
/**
 * Former system records: choose a list, search it, limit the dates, sort, turn the pages, print on the letterhead and export. Reading only; the
 * search, the dates and the sort are worked out by the service, which also decides which lists this person sees. These records are history and are
 * never part of today's stock or money, and the page says so.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Archive,ArrowDownWideNarrow,ArrowUpNarrowWide,ChevronLeft,ChevronRight,Columns3,Download,Printer,RotateCcw,Search} from "lucide-react";
import {StockShell} from "../stock-office/StockShell";
import {FormerLaboratory} from "./FormerPatientRecords";
import {Empty,Head,Line,Table,drawnCss as css} from "../drawn-work/DrawnWork";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {ListOutput} from "../print/ListOutput";
import {DateInput} from "../ui/DateInput";
import {getJson,refused} from "../hospital-areas/data";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {dateInputText} from "../../lib/date-input";
import {csvOf,separatorFor} from "../../lib/list-output";
import {BATCH_SIZE,PAGE_SIZE,PRINT_ROWS,SETS_PATH,columnsShown,paperColumns,readAll,rowsPath,setName,setNote,tableOf,type FormerAsk,type FormerPage,type FormerRow,type FormerSet} from "../../lib/former-records/list";

const T={
 en:{title:"Former system records",sub:"The hospital’s lists from the system it used before. For reading only: they are not part of today’s stock or money.",list:"List",STOCK:"Purchasing and stock",MONEY:"Money",GENERAL:"Hospital, laboratory and users",
  search:"Search this list",find:"Search",from:"From",to:"To",sort:"Sort by",byDate:"Date",byOrder:"Order in the file",up:"Smallest or oldest first",down:"Largest or newest first",clear:"Clear",allCols:"Show all columns",mainCols:"Show the main columns",
  loading:"Reading the list…",denied:"You have no access to these records. The administrator can give it.",failed:"The list could not be read.",retry:"Try again",none:"No former system records are loaded yet.",empty:"No row matches this search.",
  rows:(a:string,b:string,n:string)=>`Rows ${a} to ${b} of ${n}`,page:(a:string,b:string)=>`Page ${a} of ${b}`,prev:"Previous",next:"Next",period:(a:string,b:string)=>`Dates from ${a} to ${b}.`,source:(f:string)=>`Source: ${f}`,
  prepare:(n:string)=>`Print or export these ${n} rows`,exportAll:(n:string)=>`Export these ${n} rows for Excel`,reading:(a:string,b:string)=>`Reading ${a} of ${b} rows…`,stop:"Stop",first:(a:string,b:string)=>`Print the first ${a} of ${b} rows`,tooMany:(n:string)=>`One paper holds ${n} rows at most. To print the others, search or limit the dates.`,printed:(a:string,b:string)=>a===b?`${a} rows`:`${a} of ${b} rows printed. The others are not on this paper.`,broken:"Not every row could be read, so nothing was printed or exported. Try again.",
  ask:"Print or export the list",found:"The rows found",main:"Main columns",all:"All columns",noun:"rows",file:"former-system",range:"The last date is before the first date.",order:"Reverse the order"},
 fr:{title:"Archives de l’ancien système",sub:"Les listes de l’hôpital provenant du système utilisé auparavant. En lecture seule : elles ne font pas partie du stock ni de l’argent d’aujourd’hui.",list:"Liste",STOCK:"Achats et stock",MONEY:"Finances",GENERAL:"Hôpital, laboratoire et utilisateurs",
  search:"Rechercher dans cette liste",find:"Rechercher",from:"Du",to:"Au",sort:"Trier par",byDate:"Date",byOrder:"Ordre du fichier",up:"Plus petit ou plus ancien d’abord",down:"Plus grand ou plus récent d’abord",clear:"Effacer",allCols:"Afficher toutes les colonnes",mainCols:"Afficher les colonnes principales",
  loading:"Lecture de la liste…",denied:"Vous n’avez pas accès à ces archives. L’administrateur peut le donner.",failed:"La liste n’a pas pu être lue.",retry:"Réessayer",none:"Aucune archive de l’ancien système n’est encore chargée.",empty:"Aucune ligne ne correspond à cette recherche.",
  rows:(a:string,b:string,n:string)=>`Lignes ${a} à ${b} sur ${n}`,page:(a:string,b:string)=>`Page ${a} sur ${b}`,prev:"Précédent",next:"Suivant",period:(a:string,b:string)=>`Dates du ${a} au ${b}.`,source:(f:string)=>`Source : ${f}`,
  prepare:(n:string)=>`Imprimer ou exporter ces ${n} lignes`,exportAll:(n:string)=>`Exporter ces ${n} lignes pour Excel`,reading:(a:string,b:string)=>`Lecture de ${a} lignes sur ${b}…`,stop:"Arrêter",first:(a:string,b:string)=>`Imprimer les ${a} premières lignes sur ${b}`,tooMany:(n:string)=>`Une impression contient ${n} lignes au plus. Pour imprimer les autres, recherchez ou limitez les dates.`,printed:(a:string,b:string)=>a===b?`${a} lignes`:`${a} lignes imprimées sur ${b}. Les autres ne sont pas sur ce papier.`,broken:"Toutes les lignes n’ont pas pu être lues : rien n’a été imprimé ni exporté. Réessayez.",
  ask:"Imprimer ou exporter la liste",found:"Les lignes trouvées",main:"Colonnes principales",all:"Toutes les colonnes",noun:"lignes",file:"ancien-systeme",range:"La dernière date est avant la première.",order:"Inverser l’ordre"},
};
const NOTHING:FormerAsk={q:"",from:"",to:"",sort:"",dir:"desc"};
type Read<V>={phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"ready";data:V};

export function FormerRecords(){
 const [raw]=useShellLanguage(),lang=raw==="fr"?"fr":"en",t=T[lang],format=useFacilityProfile().values;
 const day=useCallback((d:string)=>dateInputText(d,"date",format)||d,[format]);
 const n=(x:number)=>x.toLocaleString(lang==="fr"?"fr-FR":"en-GB");
 const [sets,setSets]=useState<Read<FormerSet[]>>({phase:"loading"}),[tick,setTick]=useState(0);
 const [key,setKey]=useState(""),[typed,setTyped]=useState(""),[ask,setAsk]=useState<FormerAsk>(NOTHING),[page,setPage]=useState(0),[all,setAll]=useState(false);
 const [rows,setRows]=useState<Read<FormerPage>>({phase:"loading"});
 // Every row found, read on request for paper or a file; dropped as soon as the question changes.
 const [whole,setWhole]=useState<FormerRow[]|null>(null),[progress,setProgress]=useState<[number,number]|null>(null),[broken,setBroken]=useState(false);
 const job=useRef<AbortController|null>(null),output_=useRef<HTMLDivElement>(null);
 // The rows were read because the person asked to print: the print panel opens by itself, without a second press.
 useEffect(()=>{if(whole)output_.current?.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")?.click();},[whole]);

 useEffect(()=>{
  const c=new AbortController();setSets({phase:"loading"});
  void getJson<{sets?:FormerSet[]}>(SETS_PATH,c.signal).then(r=>{
   if(c.signal.aborted)return;
   if(!r.ok||!Array.isArray(r.data.sets)){setSets({phase:!r.ok&&refused(r.status)?"denied":"failed"});return;}
   const list=r.data.sets;setSets({phase:"ready",data:list});setKey(k=>list.some(s=>s.key===k)?k:list[0]?.key??"");
  });
  return()=>c.abort();
 },[tick]);
 const wrong=!!ask.from&&!!ask.to&&ask.to<ask.from;
 useEffect(()=>{
  job.current?.abort();setWhole(null);setProgress(null);setBroken(false);
 },[key,ask]);
 useEffect(()=>()=>job.current?.abort(),[]);
 useEffect(()=>{
  if(!key||wrong)return;
  const c=new AbortController();setRows({phase:"loading"});
  void getJson<FormerPage>(rowsPath(key,ask,page,PAGE_SIZE,"VIEW"),c.signal).then(r=>{
   if(!c.signal.aborted)setRows(r.ok&&Array.isArray(r.data.rows)?{phase:"ready",data:r.data}:{phase:!r.ok&&refused(r.status)?"denied":"failed"});
  });
  return()=>c.abort();
 },[key,ask,page,wrong,tick]);

 const change=(x:Partial<FormerAsk>)=>{setAsk(a=>({...a,...x}));setPage(0);};
 const pick=(k:string)=>{setKey(k);setTyped("");setAsk(NOTHING);setPage(0);setAll(false);};
 const set=sets.phase==="ready"?sets.data.find(s=>s.key===key):undefined;
 const total=rows.phase==="ready"?rows.data.total:0,pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
 const printable=total<=PRINT_ROWS;
 const readWhole=async(purpose:"PRINT"|"EXPORT")=>{
  const c=new AbortController();job.current?.abort();job.current=c;setBroken(false);setProgress([0,purpose==="PRINT"?Math.min(total,PRINT_ROWS):total]);
  try{
   const got=await readAll(async p=>{
    const r=await getJson<FormerPage>(rowsPath(key,ask,p,BATCH_SIZE,purpose),c.signal);
    if(!r.ok)throw new Error(r.code);return r.data;
   },(a,b)=>{if(!c.signal.aborted)setProgress([a,b]);},purpose==="PRINT"?PRINT_ROWS:Infinity);
   if(c.signal.aborted||!set)return;
   if(purpose==="PRINT"){setWhole(got);return;}
   const x=tableOf(set,got,{all:true,lang,file:true,day});
   const url=URL.createObjectURL(new Blob([csvOf(x.head,x.rows,separatorFor(lang))],{type:"text/csv;charset=utf-8"}));
   const a=document.createElement("a");a.href=url;a.download=t.file+"-"+set.key+"-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(url);
  }catch{if(!c.signal.aborted)setBroken(true);}
  finally{if(!c.signal.aborted)setProgress(null);}
 };
 const said=[ask.q.trim()&&"“"+ask.q.trim()+"”",ask.from&&t.from+" "+day(ask.from),ask.to&&t.to+" "+day(ask.to)].filter(Boolean).join(" · ");
 // On paper the order stands beside the search and the dates: of a long list it decides which rows are the first.
 const order=set?t.sort+" "+(set.columns.find(c=>c.key===ask.sort)?.[lang]??(set.dateFrom?t.byDate:t.byOrder))+", "+(ask.dir==="asc"?t.up:t.down).toLocaleLowerCase(lang):"";
 const btn="button-secondary "+css.btn;

 const filters=set&&<form className={css.tools} role="search" onSubmit={e=>{e.preventDefault();change({q:typed});}}>
  <label className={css.search}><Search aria-hidden="true"/><input type="search" value={typed} maxLength={80} onChange={e=>setTyped(e.target.value)} placeholder={t.search} aria-label={t.search}/></label>
  <button type="submit" className={btn}><Search aria-hidden="true"/><span>{t.find}</span></button>
  {set.dateFrom&&<><label className={css.filter}>{t.from}<DateInput type="date" value={ask.from} onChange={e=>change({from:e.target.value})}/></label>
   <label className={css.filter}>{t.to}<DateInput type="date" value={ask.to} onChange={e=>change({to:e.target.value})}/></label></>}
  <label className={css.filter}>{t.sort}<select value={ask.sort} onChange={e=>change({sort:e.target.value})}><option value="">{set.dateFrom?t.byDate:t.byOrder}</option>{set.columns.map(c=><option key={c.key} value={c.key}>{c[lang]}</option>)}</select></label>
  <button type="button" className={btn} title={t.order} onClick={()=>change({dir:ask.dir==="asc"?"desc":"asc"})}>{ask.dir==="asc"?<ArrowUpNarrowWide aria-hidden="true"/>:<ArrowDownWideNarrow aria-hidden="true"/>}<span>{ask.dir==="asc"?t.up:t.down}</span></button>
  {columnsShown(set,false).length<set.columns.length&&<button type="button" className={btn} onClick={()=>setAll(v=>!v)}><Columns3 aria-hidden="true"/><span>{all?t.mainCols:t.allCols}</span></button>}
  {(said||typed||ask.sort)&&<button type="button" className={btn} onClick={()=>{setTyped("");setAsk(NOTHING);setPage(0);}}><RotateCcw aria-hidden="true"/><span>{t.clear}</span></button>}
 </form>;
 const body=()=>{
  if(!set)return null;
  if(wrong)return <p className={css.crit} role="alert">{t.range}</p>;
  if(rows.phase==="loading")return <Line>{t.loading}</Line>;
  if(rows.phase!=="ready")return <Failed text={rows.phase==="denied"?t.denied:t.failed} retry={rows.phase==="failed"?t.retry:""} onRetry={()=>setTick(x=>x+1)}/>;
  if(!rows.data.rows.length)return <Empty>{t.empty}</Empty>;
  const x=tableOf(set,rows.data.rows,{all,lang,file:false,day}),at=columnsShown(set,all);
  return <><Table caption={setName(set,lang)} cols={x.head} numeric={at.flatMap((c,i)=>set.columns[c].type==="number"?[i]:[])} rows={x.rows.map((cells,i)=>({key:String(rows.data.rows[i].no),cells:cells.map(v=>v||"—")}))}/>
   <nav className={css.pages} aria-label={t.page(n(page+1),n(pages))}><span role="status">{t.rows(n(page*PAGE_SIZE+1),n(page*PAGE_SIZE+rows.data.rows.length),n(total))}</span>
    <button type="button" className={btn} disabled={page===0} onClick={()=>setPage(p=>p-1)}><ChevronLeft aria-hidden="true"/><span>{t.prev}</span></button><span>{t.page(n(page+1),n(pages))}</span>
    <button type="button" className={btn} disabled={page+1>=pages} onClick={()=>setPage(p=>p+1)}><span>{t.next}</span><ChevronRight aria-hidden="true"/></button></nav></>;
 };
 const output=()=>{
  if(!set||wrong||rows.phase!=="ready"||!total)return null;
  if(progress)return <><Line>{t.reading(n(progress[0]),n(progress[1]))}</Line><button type="button" className={btn} onClick={()=>{job.current?.abort();setProgress(null);}}>{t.stop}</button></>;
  if(whole)return <><ListOutput lang={lang} title={t.title+" · "+setName(set,lang)} ask={t.ask} noun={t.noun} fileName={t.file+"-"+set.key} documentKind="FORMER_SYSTEM_LIST"
   choices={[{key:"found",label:t.found,count:whole.length,said:[said,order].filter(Boolean).join(" · ")}]}
   paper={columns=>({columns:paperColumns(set,columns==="all",lang),count:t.printed(n(whole.length),n(total))})} saveAll={printable?undefined:()=>void readWhole("EXPORT")} first="found" columns={[{key:"main",label:t.main},...(columnsShown(set,false).length<set.columns.length?[{key:"all",label:t.all}]:[])]} prefer={all?"all":"main"}
   table={(_,columns,file)=>tableOf(set,whole,{all:columns==="all",lang,file,day})} notes={[setNote(set,lang),printable?"":t.printed(n(whole.length),n(total))].filter(Boolean)}
   look={{button:btn,primary:"button-primary",input:css.select,hint:css.line,error:css.crit,acts:css.bar}}
   panel={p=><DrawnDialog label={p.title} onClose={p.onClose}><h2>{p.title}</h2><div className={css.fields} style={{gridTemplateColumns:"1fr"}}>{p.children}</div>
    <button type="button" className={btn} onClick={p.onClose}>{p.closeLabel}</button></DrawnDialog>}/>{broken&&<p className={css.crit} role="alert">{t.broken}</p>}</>;
  return <><button type="button" className={btn} onClick={()=>void readWhole("PRINT")}><Printer aria-hidden="true"/><span>{printable?t.prepare(n(total)):t.first(n(PRINT_ROWS),n(total))}</span></button>
   {!printable&&<button type="button" className={btn} onClick={()=>void readWhole("EXPORT")}><Download aria-hidden="true"/><span>{t.exportAll(n(total))}</span></button>}
   {!printable&&<Line>{t.tooMany(n(PRINT_ROWS))}</Line>}{broken&&<p className={css.crit} role="alert">{t.broken}</p>}</>;
 };
 return <StockShell>
  <Head icon={Archive} title={t.title} sub={t.sub}/>
  {sets.phase==="loading"?<Line>{t.loading}</Line>:sets.phase!=="ready"?<Failed text={sets.phase==="denied"?t.denied:t.failed} retry={sets.phase==="failed"?t.retry:""} onRetry={()=>setTick(x=>x+1)}/>:!sets.data.length?<Empty>{t.none}</Empty>:<>
   <div className={css.card}>
    <div className={css.tools}><label className={css.filter}>{t.list}<select value={key} onChange={e=>pick(e.target.value)}>{(["STOCK","MONEY","GENERAL"] as const).map(g=>{
     const of=sets.data.filter(s=>s.group===g).sort((a,b)=>setName(a,lang).localeCompare(setName(b,lang),lang));
     return of.length?<optgroup key={g} label={t[g]}>{of.map(s=><option key={s.key} value={s.key}>{setName(s,lang)} ({n(s.rowCount)})</option>)}</optgroup>:null;})}</select></label></div>
    {set&&<Line>{[setNote(set,lang),set.dateFrom&&set.dateTo?t.period(day(set.dateFrom),day(set.dateTo)):"",t.source(set.sourceFile)].filter(Boolean).join(" ")}</Line>}
    {filters}
    {body()}
   </div>
   <div className="listtools" ref={output_}>{output()}</div></>}
  <FormerLaboratory lang={lang}/>
 </StockShell>;
}
function Failed({text,retry,onRetry}:{text:string;retry:string;onRetry:()=>void}){
 return <><p className={css.crit} role="alert">{text}</p>{retry&&<button type="button" className={"button-secondary "+css.btn} onClick={onRetry}><RotateCcw aria-hidden="true"/><span>{retry}</span></button>}</>;
}
