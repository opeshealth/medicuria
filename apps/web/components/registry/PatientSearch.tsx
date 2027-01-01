"use client";
import {showDate} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {Search,X,FolderOpen,UserPlus,UserCheck,CalendarPlus,Check,ListFilter,RefreshCw} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {classifyQuery,validBirthDate,birthDateMax,searchRequest,phoneSearchRequest,ageOf,sexLabel,recordNumber} from "../../lib/registry/patient-search";
import {liveSearch} from "../../lib/registry/live-search.ts";
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {Badge,StateMessage,WorklistTable,type Column,type StateProps,type Tone} from "../dashboards/kit";
import s from "./patient-search.module.css";

type Lang="en"|"fr";
type Hit={patientId:string;identityStatus:string};
type Detail={patientId:string;identityStatus:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;administrativeSex?:string|null};
export type FoundPatient={patientId:string;identityStatus:string;name:string|null;dob:string|null;age:number|null;/** Whole months, only under two years. */ageMonths:number|null;/** The age is the estimate of the registration. */ageEstimated:boolean;sex:string|null};
const MAX_ROWS=20;
const dict={
 en:{query:"Name or phone number",queryHint:"Type a first or last name, or a phone number of 6 digits or more.",dob:"Date of birth (optional)",search:"Search",clear:"Clear",
  results:"Patients found",name:"Name",sex:"Sex",age:"Age",born:"Date of birth",record:"Record no.",identity:"Identity",actions:"Actions",years:"y",unknownName:"Name not recorded",
  open:"Open record",checkIn:"Check in",book:"Book appointment",select:"Select",
  loading:"Searching…",empty:"No patient matches this search. Check the spelling or the phone number. If the patient is new, register them.",
  short:"Enter at least 2 letters of the name, or a phone number of 6 digits or more.",badDob:"Enter a valid date of birth that is not in the future.",
  notConfigured:"Search by name is not switched on for this hospital yet. Ask your administrator.",login:"Sign in to search patients.",denied:"Your role cannot search patients.",limited:"Too many searches in a short time. Wait a minute and try again.",unavailable:"The patient list could not be read. Try again in a moment.",
  retry:"Try again",newPatient:"Register new patient",more:"More than 20 patients matched; only the first 20 are shown. Add a date of birth to narrow the search."},
 fr:{query:"Nom ou numéro de téléphone",queryHint:"Saisissez un prénom ou un nom, ou un numéro de téléphone de 6 chiffres ou plus.",dob:"Date de naissance (facultatif)",search:"Rechercher",clear:"Effacer",
  results:"Patients trouvés",name:"Nom",sex:"Sexe",age:"Âge",born:"Date de naissance",record:"N° de dossier",identity:"Identité",actions:"Actions",years:"ans",unknownName:"Nom non renseigné",
  open:"Ouvrir le dossier",checkIn:"Enregistrer l'arrivée",book:"Prendre rendez-vous",select:"Choisir",
  loading:"Recherche…",empty:"Aucun patient ne correspond à cette recherche. Vérifiez l'orthographe ou le téléphone. Si le patient est nouveau, enregistrez-le.",
  short:"Saisissez au moins 2 lettres du nom, ou un téléphone de 6 chiffres ou plus.",badDob:"Saisissez une date de naissance valide, non future.",
  notConfigured:"La recherche par nom n'est pas encore activée pour cet hôpital. Contactez l'administrateur.",login:"Connectez-vous pour rechercher des patients.",denied:"Votre rôle ne permet pas de rechercher des patients.",limited:"Trop de recherches en peu de temps. Patientez une minute puis réessayez.",unavailable:"La liste des patients n'a pas pu être lue. Réessayez dans un instant.",
  retry:"Réessayer",newPatient:"Enregistrer un nouveau patient",more:"Plus de 20 patients correspondent ; seuls les 20 premiers sont affichés. Ajoutez la date de naissance pour affiner."}
} as const;
const tone=(status:string):Tone|undefined=>status==="VERIFIED"?"good":status==="PROVISIONAL"?"warning":status==="MERGED"?"info":undefined;

/** The one patient search (M01-S01). Each result carries the patient onward: open the record, check in or book. With onPick, a result is chosen in place instead. */
export function PatientSearch({lang,onPick,showRegister=true}:{lang:Lang;onPick?:(patient:FoundPatient)=>void;showRegister?:boolean}){
 const t=dict[lang];
 const [query,setQuery]=useState(""),[dob,setDob]=useState("");
 const [identityChip,setIdentityChip]=useState("ALL");
 const [rows,setRows]=useState<FoundPatient[]|null>(null),[state,setState]=useState<StateProps|null>(null);
 const [inputError,setInputError]=useState(""),[busy,setBusy]=useState(false),[truncated,setTruncated]=useState(false);
 const generation=useRef(0);
 const fail=(status:number,error:string):StateProps=>error==="search_not_configured"?{kind:"unavailable",message:t.notConfigured}:status===401?{kind:"login",message:t.login}:status===403?{kind:"denied",message:t.denied}:status===429?{kind:"unavailable",message:t.limited}:{kind:"error",message:t.unavailable};
 const detail=async(id:string):Promise<FoundPatient|null>=>{
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(!r.ok||r.data?.patientId!==id)return null;
  const d=r.data;
  const {ageYears:age,ageMonths,ageEstimated}=ageOf(d.dateOfBirth,d.estimatedAgeYears);
  return {patientId:id,identityStatus:d.identityStatus,name:d.legalName,dob:d.dateOfBirth,age,ageMonths,ageEstimated,sex:d.administrativeSex??null};
 };
 /** asked: the Search button or Enter, which say what is wrong with the words; typing searches by itself and stays quiet until the words can be searched. */
 const run=async(words:string=query,born:string=dob,asked:boolean=true)=>{
  setInputError("");
  const q=classifyQuery(words);
  if(q.kind==="empty"||q.kind==="short"){
   if(asked)setInputError(t.short);
   // The box was emptied while typing: the patients of the earlier words leave the page with them.
   else if(q.kind==="empty"){generation.current++;setRows(null);setTruncated(false);setBusy(false);setState(null);}
   return;
  }
  if(born&&!validBirthDate(born)){if(asked)setInputError(t.badDob);return;}
  const epoch=++generation.current;setBusy(true);setRows(null);setTruncated(false);setState({kind:"loading",message:t.loading});
  try{
   let found:FoundPatient[]=[];
   if(q.kind==="reference"){
    const one=await detail(q.patientId);
    if(epoch!==generation.current)return;
    found=one?[one]:[];
   }else{
    const body=q.kind==="number"?{patientNumber:q.patientNumber}:q.kind==="phone"?phoneSearchRequest(q.phone,born):searchRequest(q.legalName,born);
    const r=await bff<{items:Hit[]}>("registry","POST","search",{body});
    if(epoch!==generation.current)return;
    if(!r.ok){setState(fail(r.status,r.error));return;}
    const hits=Array.isArray(r.data?.items)?r.data.items:[];
    setTruncated(hits.length>MAX_ROWS);
    const read=await Promise.all(hits.slice(0,MAX_ROWS).map(async h=>await detail(h.patientId)??{patientId:h.patientId,identityStatus:h.identityStatus,name:null,dob:null,age:null,ageMonths:null,ageEstimated:false,sex:null}));
    if(epoch!==generation.current)return;
    found=read;
   }
   setRows(found);setState(found.length?null:{kind:"empty",message:t.empty});
  }catch{if(epoch===generation.current)setState({kind:"error",message:t.unavailable});}
  finally{if(epoch===generation.current)setBusy(false);}
 };
 // Search while typing: after a short pause, the search before it left behind (run drops an answer to earlier words by its generation).
 const latest=useRef(run);latest.current=run;
 const live=useMemo(()=>liveSearch((typed:{words:string;born:string})=>latest.current(typed.words,typed.born,false),{searching(){},answer(){}}),[]);
 useEffect(()=>()=>live.cancel(),[live]);
 const clear=()=>{live.cancel();generation.current++;setQuery("");setDob("");setRows(null);setInputError("");setTruncated(false);setBusy(false);setState(null);};
 const who=(p:FoundPatient)=>p.name??recordNumber(p.patientId);
 const onward=(p:FoundPatient,screen:string,label:string,icon:ReactNode,className:string=s.secondary)=>
  <Link className={className} href={screenPath(screen)} onClick={()=>setPatientHandoff(p.patientId)} aria-label={label+": "+who(p)}>{icon}{label}</Link>;
 const columns:Column<FoundPatient>[]=[
  {key:"name",label:t.name,render:p=><strong className={s.name}>{p.name??t.unknownName}</strong>},
  {key:"age",label:t.age,render:p=>identityAge(p,lang)||"—"},
  {key:"sex",label:t.sex,render:p=>sexLabel(p.sex,lang)},
  {key:"born",label:t.born,render:p=>p.dob?showDate(p.dob,lang,"UTC"):"—"},
  {key:"record",label:t.record,render:p=><span className={s.mono}>{recordNumber(p.patientId)}</span>},
  {key:"identity",label:t.identity,render:p=><Badge tone={tone(p.identityStatus)}>{stateLabel(p.identityStatus,lang)}</Badge>},
  {key:"actions",label:t.actions,render:p=><span className={s.actions}>{onPick
   ?<button type="button" className="button-open" onClick={()=>onPick(p)} aria-label={t.select+": "+who(p)}><Check size={20} aria-hidden="true"/>{t.select}</button>
   :<>{onward(p,"M01-S03",t.open,<FolderOpen size={20} aria-hidden="true"/>,"button-open")}
     {p.identityStatus!=="MERGED"&&onward(p,"M03-S01",t.checkIn,<UserCheck size={20} aria-hidden="true"/>)}
     {p.identityStatus!=="MERGED"&&onward(p,"M02-S02",t.book,<CalendarPlus size={20} aria-hidden="true"/>)}</>}</span>}
 ];
 // The drawn filter chips (FINAL-reception.html patients(): Verified, Provisional, Merged) filter the rows already read; no new search.
 const chipStates=rows?[...new Set(rows.map(p=>p.identityStatus))].sort():[];
 const chip=identityChip==="ALL"||chipStates.includes(identityChip)?identityChip:"ALL";
 const shown=rows&&chip!=="ALL"?rows.filter(p=>p.identityStatus===chip):rows;
 const errId="m01-search-error",hintId="m01-search-hint";
 return <div className={s.root} lang={lang} data-m01-search="">
  <form className={s.form} role="search" data-live-search="" onSubmit={e=>{e.preventDefault();live.cancel();void run();}}>
   <label className={s.field} htmlFor="m01-q"><span>{t.query}</span>
    <input id="m01-q" type="search" value={query} maxLength={200} autoComplete="off" spellCheck={false} aria-describedby={hintId+(inputError?" "+errId:"")} aria-invalid={inputError?true:undefined} onChange={e=>{setQuery(e.target.value);live.type({words:e.target.value,born:dob});}}/></label>
   <label className={s.dob} htmlFor="m01-dob"><span>{t.dob}</span>
    <DateInput id="m01-dob" type="date" value={dob} max={birthDateMax()} onChange={e=>{setDob(e.target.value);if(query.trim())live.type({words:query,born:e.target.value});}}/></label>
   <div className={s.actions}>
    <button type="submit" className={s.primary} aria-busy={busy||undefined}><Search size={20} aria-hidden="true"/>{t.search}</button>
    <button type="button" className={s.quiet} disabled={!query&&!dob&&!rows&&!state} onClick={clear}><X size={20} aria-hidden="true"/>{t.clear}</button>
   </div>
   <p id={hintId} className={s.hint}>{t.queryHint}</p>
   {inputError&&<p id={errId} className={s.error} role="alert">{inputError}</p>}
  </form>
  <div className={s.results} aria-live="polite">
   {state&&<StateMessage {...state} action={state.kind==="error"?<button type="button" className={s.secondary} onClick={()=>void run()}><RefreshCw size={20} aria-hidden="true"/>{t.retry}</button>
    :state.kind==="empty"&&showRegister?<Link className={s.secondary} href={screenPath("M01-S02")}><UserPlus size={20} aria-hidden="true"/>{t.newPatient}</Link>:undefined}/>}
   {!state&&rows&&chipStates.length>1&&<div className={s.rdChips} role="group" aria-label={t.identity} data-drawn-chips>
    {["ALL",...chipStates].map(k=><button key={k} type="button" aria-pressed={chip===k} onClick={()=>setIdentityChip(k)}><ListFilter size={20} aria-hidden="true"/>{k==="ALL"?(lang==="fr"?"Tous":"All"):stateLabel(k,lang)}<em>{k==="ALL"?rows.length:rows.filter(p=>p.identityStatus===k).length}</em></button>)}</div>}
   {!state&&shown&&<WorklistTable caption={t.results+" ("+shown.length+")"} columns={columns} rows={shown} rowKey={p=>p.patientId}/>}
   {truncated&&<p className={s.hint} role="note">{t.more}</p>}
  </div>
 </div>;
}
