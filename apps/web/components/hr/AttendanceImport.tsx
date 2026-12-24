"use client";
/** Import of clock records from a file, on the attendance page. The file is read in the browser and checked against the staff list; the HR service
 * (lib/hr/client) receives the matched records in one command. */
import {FileUp,Upload} from "lucide-react";
import {useRef,useState} from "react";
import {call,newKey} from "../../lib/hr/client";
import type {Failure,Page} from "../../lib/hr/client";
import {parseAttendanceFile,type ImportProblem,type ImportRow} from "../../lib/hr/attendance-import.mjs";
import {ActionButton} from "../ui/ActionButton";
import {ActionError,M24,Notice,fmtDay,fmtTime,styles,useHr} from "./ui";

type Lang="en"|"fr";
const TEXT={
 en:{title:"Import attendance from a time clock file",intro:"A CSV file with one line per shift and these columns: staff_number, work_date (YYYY-MM-DD), clock_in, clock_out (date and time; clock_out may be empty), reference (the time clock's own line reference). A line whose reference was imported before is skipped.",
  file:"Attendance file (CSV)",reading:"Matching staff numbers to staff records…",ready:"{n} lines ready to import.",import:"Import attendance",
  done:"Imported {inserted} lines; {skipped} were already imported.",unknown:"No active staff record has this staff number",
  problem:"Line {line}: {what}",nothing:"Nothing was sent. Correct the file and choose it again.",lookupFailed:"Staff records could not be read, so the staff numbers could not be matched. Nothing was sent.",
  fields:{empty:"the file is empty",header:"the first line must be the column names staff_number, work_date, clock_in, clock_out, reference",too_many:"a file may hold at most 1000 lines",
   staff_number:"the staff number is missing or not valid",work_date:"the work date is not a valid date",clock_in:"the clock-in time is not a valid date and time",
   clock_out:"the clock-out time is not valid or is not after the clock-in time",reference:"the reference is missing, not valid or used twice in the file"},
  preview:"Lines to import",staff:"Staff",day:"Work date",in:"Clock in",out:"Clock out"},
 fr:{title:"Importer les présences depuis un fichier de pointeuse",intro:"Un fichier CSV avec une ligne par service et ces colonnes : staff_number, work_date (AAAA-MM-JJ), clock_in, clock_out (date et heure ; clock_out peut être vide), reference (la référence de ligne de la pointeuse). Une ligne déjà importée avec la même référence est ignorée.",
  file:"Fichier de présences (CSV)",reading:"Rapprochement des matricules avec les dossiers du personnel…",ready:"{n} lignes prêtes à importer.",import:"Importer les présences",
  done:"{inserted} lignes importées ; {skipped} l’étaient déjà.",unknown:"Aucun dossier actif ne porte ce matricule",
  problem:"Ligne {line} : {what}",nothing:"Rien n’a été envoyé. Corrigez le fichier et choisissez-le à nouveau.",lookupFailed:"Les dossiers du personnel n’ont pas pu être lus : les matricules n’ont pas pu être rapprochés. Rien n’a été envoyé.",
  fields:{empty:"le fichier est vide",header:"la première ligne doit contenir les noms de colonnes staff_number, work_date, clock_in, clock_out, reference",too_many:"un fichier peut contenir au plus 1000 lignes",
   staff_number:"le matricule est absent ou non valide",work_date:"la date de travail n’est pas valide",clock_in:"l’heure d’arrivée n’est pas une date et heure valide",
   clock_out:"l’heure de départ n’est pas valide ou n’est pas après l’heure d’arrivée",reference:"la référence est absente, non valide ou utilisée deux fois dans le fichier"},
  preview:"Lignes à importer",staff:"Agent",day:"Date de travail",in:"Arrivée",out:"Départ"}
} as const;
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));

type Resolved=ImportRow&{staffId:string;name:string};

/** Attendance import for the HR officer: read the file, match staff numbers to records, show every problem, then send once. */
export function AttendanceImport(){
 const {lang,caps}=useHr();
 const x=TEXT[lang as Lang];
 const [problems,setProblems]=useState<string[]>([]);
 const [rows,setRows]=useState<Resolved[]|null>(null);
 const [phase,setPhase]=useState<"idle"|"reading"|"ready"|"sending">("idle");
 const [failure,setFailure]=useState<Failure|null>(null);
 const [done,setDone]=useState<string|null>(null);
 // One key per file content: a retry after a lost answer reuses it; the service then imports the file once.
 const key=useRef<{fp:string;key:string}|null>(null);

 async function read(file:File){
  setFailure(null);setDone(null);setRows(null);setProblems([]);
  if(file.size>2_000_000){setProblems([fill(x.problem,{line:0,what:x.fields.too_many})]);return;}
  setPhase("reading");
  const parsed=parseAttendanceFile(await file.text());
  const said=(p:ImportProblem)=>fill(x.problem,{line:p.line,what:x.fields[p.field]});
  const found=new Map<string,{id:string;name:string}|null>();
  let lookupFailed=false;
  for(const number of [...new Set(parsed.rows.map(r=>r.staffNumber))]){
   const r=await call<Page<{id:string;staffNumber:string;givenName:string;familyName:string;status:string}>>("GET","staff",{query:{q:number,page:0,size:10}});
   if(!r.ok){lookupFailed=true;break;}
   const hit=r.data.items.find(s=>String(s.staffNumber).toUpperCase()===number&&s.status!=="TERMINATED");
   found.set(number,hit?{id:hit.id,name:`${hit.givenName} ${hit.familyName}`}:null);
  }
  if(lookupFailed){setProblems([x.lookupFailed]);setPhase("idle");return;}
  const unknown=parsed.rows.filter(r=>!found.get(r.staffNumber)).map(r=>fill(x.problem,{line:r.line,what:x.unknown+" ("+r.staffNumber+")"}));
  const all=[...parsed.problems.map(said),...unknown];
  setProblems(all);
  setRows(all.length?null:parsed.rows.map(r=>({...r,staffId:found.get(r.staffNumber)!.id,name:found.get(r.staffNumber)!.name})));
  setPhase(all.length?"idle":"ready");
 }
 /** Sends all matched records together. The same records keep their key while no answer came; the service skips those it already has. */
 async function send(){
  if(!rows||phase!=="ready")return;
  const records=rows.map(r=>({staffId:r.staffId,workDate:r.workDate,clockIn:r.clockIn,clockOut:r.clockOut,source:"IMPORT",importRef:r.importRef}));
  const fp=JSON.stringify(records);
  if(key.current?.fp!==fp)key.current={fp,key:newKey()};
  setPhase("sending");setFailure(null);
  const r=await call<{inserted:number;skipped:number}>("POST","attendance/import",{key:key.current.key,body:{records}});
  if(r.ok||r.status>0)key.current=null;
  if(!r.ok){setFailure(r);setPhase("ready");return;}
  setDone(fill(x.done,{inserted:r.data.inserted,skipped:r.data.skipped}));setRows(null);setPhase("idle");
 }
 return <section className={styles.panel} aria-labelledby="at-import">
  <h2 id="at-import">{x.title}</h2>
  <p className={styles.hint}>{x.intro}</p>
  <label className={styles.action} htmlFor="at-import-file"><span>{x.file}</span>
   <input id="at-import-file" type="file" accept=".csv,text/csv" disabled={phase==="reading"||phase==="sending"} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f);}}/>
  </label>
  {phase==="reading"&&<p role="status">{x.reading}</p>}
  {problems.length>0&&<div className={`${styles.banner} ${styles.bannerDanger}`} role="alert"><strong>{x.nothing}</strong><ul>{problems.slice(0,50).map((p,i)=><li key={i}>{p}</li>)}</ul></div>}
  <ActionError failure={failure}/>
  {done&&<Notice>{done}</Notice>}
  {rows&&<>
   <p role="status"><FileUp aria-hidden="true" className="icon-md"/> {fill(x.ready,{n:rows.length})}</p>
   <div className={styles.tableWrap}><table className={styles.table}><caption className="visually-hidden">{x.preview}</caption>
    <thead><tr><th scope="col">{x.staff}</th><th scope="col">{x.day}</th><th scope="col">{x.in}</th><th scope="col">{x.out}</th></tr></thead>
    <tbody>{rows.slice(0,100).map(r=><tr key={r.importRef}><td>{r.name} <span className={styles.mono}>{r.staffNumber}</span></td><td>{fmtDay(r.workDate)}</td><td>{fmtTime(lang,r.clockIn)}</td><td>{r.clockOut?fmtTime(lang,r.clockOut):"…"}</td></tr>)}</tbody>
   </table></div>
   <div className={styles.actions}><ActionButton lang={lang} tone="primary" icon={Upload} label={x.import} allowed={caps.can(M24.attendanceCapture)} busy={phase==="sending"} onClick={()=>void send()}/></div>
  </>}
 </section>;
}
