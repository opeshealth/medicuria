"use client";
import {useRef,useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {Search,X,FolderOpen,UserPlus} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {classifyQuery,validBirthDate,searchRequest,ageYears,sexLabel,recordNumber,OPEN_PATIENT_KEY} from "../../lib/registry/patient-search";
import {Panel,Badge,StateMessage,type StateProps,type Tone} from "../dashboards/kit";
import s from "./patient-search.module.css";

type Lang="en"|"fr";
type Hit={patientId:string;identityStatus:string};
type Detail={patientId:string;identityStatus:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;administrativeSex?:string|null};
export type FoundPatient={patientId:string;identityStatus:string;name:string|null;dob:string|null;age:number|null;sex:string|null};
const MAX_ROWS=20;
const dict={
 en:{query:"Name, record number or phone",queryHint:"Enter the full name as registered, for example Marie Ngono, with the date of birth. You can also paste a patient reference.",dob:"Date of birth",search:"Search",clear:"Clear",
  results:"Patients found",name:"Name",sex:"Sex",age:"Age / date of birth",record:"Record no.",identity:"Identity",open:"Open",years:"y",unknownName:"Name not available",
  idle:"Search for the patient before registering a new one.",loading:"Searching…",empty:"No patient matches this name and date of birth. Check the spelling, or register a new patient.",
  short:"Enter the patient's first and last name (at least two words, no digits).",phone:"Search by phone number is not available yet. Search by full name instead.",needDob:"Enter the date of birth. Name search needs both the name and the date of birth.",badDob:"Enter a valid date of birth that is not in the future.",
  notConfigured:"Name search is not switched on for this hospital yet. Ask your system administrator.",login:"Sign in to search patients.",denied:"Your role cannot search patients.",limited:"Too many searches in a short time. Wait a minute and try again.",unavailable:"The patient registry is not responding. Try again in a moment.",
  newPatient:"Register new patient",more:"More than 20 patients matched; only the first 20 are shown. Check the name spelling to narrow the search."},
 fr:{query:"Nom, numéro de dossier ou téléphone",queryHint:"Saisissez le nom complet tel qu'enregistré, par exemple Marie Ngono, avec la date de naissance. Vous pouvez aussi coller une référence patient.",dob:"Date de naissance",search:"Rechercher",clear:"Effacer",
  results:"Patients trouvés",name:"Nom",sex:"Sexe",age:"Âge / date de naissance",record:"N° de dossier",identity:"Identité",open:"Ouvrir",years:"ans",unknownName:"Nom non disponible",
  idle:"Recherchez le patient avant d'enregistrer un nouveau patient.",loading:"Recherche…",empty:"Aucun patient ne correspond à ce nom et à cette date de naissance. Vérifiez l'orthographe ou enregistrez un nouveau patient.",
  short:"Saisissez le prénom et le nom du patient (au moins deux mots, sans chiffres).",phone:"La recherche par téléphone n'est pas encore disponible. Recherchez par nom complet.",needDob:"Saisissez la date de naissance. La recherche exige le nom et la date de naissance.",badDob:"Saisissez une date de naissance valide, non future.",
  notConfigured:"La recherche par nom n'est pas encore activée pour cet hôpital. Contactez l'administrateur.",login:"Connectez-vous pour rechercher des patients.",denied:"Votre rôle ne permet pas de rechercher des patients.",limited:"Trop de recherches en peu de temps. Patientez une minute puis réessayez.",unavailable:"Le registre des patients ne répond pas. Réessayez dans un instant.",
  newPatient:"Enregistrer un nouveau patient",more:"Plus de 20 patients correspondent ; seuls les 20 premiers sont affichés. Ajoutez la date de naissance pour affiner."}
} as const;
const tone=(status:string):Tone|undefined=>status==="VERIFIED"?"good":status==="PROVISIONAL"?"warning":status==="MERGED"?"info":undefined;

/** Reception patient search (M01-S01). With onPick, the row action selects the patient in place instead of opening the profile. */
export function PatientSearch({lang,onPick,showRegister=true}:{lang:Lang;onPick?:(patient:FoundPatient)=>void;showRegister?:boolean}){
 const t=dict[lang];const router=useRouter();
 const [query,setQuery]=useState(""),[dob,setDob]=useState("");
 const [rows,setRows]=useState<FoundPatient[]|null>(null),[state,setState]=useState<StateProps|null>({kind:"empty",message:t.idle});
 const [inputError,setInputError]=useState(""),[busy,setBusy]=useState(false),[truncated,setTruncated]=useState(false);
 const generation=useRef(0);
 const fail=(status:number,error:string):StateProps=>error==="search_not_configured"?{kind:"unavailable",message:t.notConfigured}:status===401?{kind:"login",message:t.login}:status===403?{kind:"denied",message:t.denied}:status===429?{kind:"unavailable",message:t.limited}:{kind:"unavailable",message:t.unavailable};
 const detail=async(id:string):Promise<FoundPatient|null>=>{
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(!r.ok||r.data?.patientId!==id)return null;
  const d=r.data;
  return {patientId:id,identityStatus:d.identityStatus,name:d.legalName,dob:d.dateOfBirth,age:ageYears(d.dateOfBirth)??d.estimatedAgeYears??null,sex:d.administrativeSex??null};
 };
 const run=async()=>{
  setInputError("");
  const q=classifyQuery(query);
  if(q.kind==="empty"||q.kind==="short"){setInputError(t.short);return;}
  if(q.kind==="phone"){setRows(null);setState({kind:"unavailable",message:t.phone});return;}
  if(q.kind==="name"&&!dob){setInputError(t.needDob);return;}
  if(!validBirthDate(dob)){setInputError(t.badDob);return;}
  const epoch=++generation.current;setBusy(true);setRows(null);setTruncated(false);setState({kind:"loading",message:t.loading});
  try{
   let found:FoundPatient[]=[];
   if(q.kind==="reference"){
    const one=await detail(q.patientId);
    if(epoch!==generation.current)return;
    found=one?[one]:[];
   }else{
    const r=await bff<{items:Hit[]}>("registry","POST","search",{body:searchRequest(q.legalName,dob)});
    if(epoch!==generation.current)return;
    if(!r.ok){setState(fail(r.status,r.error));return;}
    const hits=Array.isArray(r.data?.items)?r.data.items:[];
    setTruncated(hits.length>MAX_ROWS);
    const read=await Promise.all(hits.slice(0,MAX_ROWS).map(async h=>await detail(h.patientId)??{patientId:h.patientId,identityStatus:h.identityStatus,name:null,dob:null,age:null,sex:null}));
    if(epoch!==generation.current)return;
    found=read;
   }
   setRows(found);setState(found.length?null:{kind:"empty",message:t.empty});
  }catch{if(epoch===generation.current)setState({kind:"unavailable",message:t.unavailable});}
  finally{if(epoch===generation.current)setBusy(false);}
 };
 const clear=()=>{generation.current++;setQuery("");setDob("");setRows(null);setInputError("");setTruncated(false);setBusy(false);setState({kind:"empty",message:t.idle});};
 const open=(p:FoundPatient)=>{
  if(onPick){onPick(p);return;}
  try{sessionStorage.setItem(OPEN_PATIENT_KEY,p.patientId);}catch{}
  router.push(screenPath("M01-S03"));
 };
 const initials=(n:string|null)=>{const w=(n??"").trim().split(/\s+/).filter(Boolean);return w.length?((w[0][0]??"")+(w.length>1?w[w.length-1][0]:"")).toUpperCase():"?";};
 const card=(p:FoundPatient)=><li key={p.patientId} className={s.card}>
  <span className={s.avatar} aria-hidden="true">{initials(p.name)}</span>
  <div className={s.cardBody}>
   <strong className={s.cardName}>{p.name??t.unknownName}</strong>
   <span className={s.cardMeta}>{[sexLabel(p.sex,lang),p.age!==null?p.age+" "+t.years:"",p.dob??""].filter(x=>x&&x!=="—").join(" · ")||"—"}</span>
   <span className={s.cardMeta}>{t.record} <span className={s.mono}>{recordNumber(p.patientId)}</span></span>
  </div>
  <Badge tone={tone(p.identityStatus)}>{stateLabel(p.identityStatus,lang)}</Badge>
  <button type="button" className={s.secondary} onClick={()=>open(p)}><FolderOpen size={20} aria-hidden="true"/>{t.open}</button>
 </li>;
 const errId="m01-search-error",hintId="m01-search-hint";
 return <div className={s.root} lang={lang} data-m01-search="">
  <form className={s.form} role="search" onSubmit={e=>{e.preventDefault();void run();}}>
   <label className={s.field} htmlFor="m01-q"><span>{t.query}</span>
    <input id="m01-q" type="search" value={query} maxLength={200} autoComplete="off" spellCheck={false} aria-describedby={hintId+(inputError?" "+errId:"")} aria-invalid={inputError?true:undefined} onChange={e=>setQuery(e.target.value)}/></label>
   <label className={s.dob} htmlFor="m01-dob"><span>{t.dob}</span>
    <input id="m01-dob" type="date" value={dob} max={new Date().toISOString().slice(0,10)} onChange={e=>setDob(e.target.value)}/></label>
   <div className={s.actions}>
    <button type="submit" className={s.primary} disabled={busy} aria-busy={busy||undefined}><Search size={20} aria-hidden="true"/>{t.search}</button>
    <button type="button" className={s.secondary} onClick={clear}><X size={20} aria-hidden="true"/>{t.clear}</button>
   </div>
   <p id={hintId} className={s.hint}>{t.queryHint}</p>
   {inputError&&<p id={errId} className={s.error} role="alert">{inputError}</p>}
  </form>
  <Panel title={t.results} headingLevel={3} action={showRegister?<Link className={s.secondary} href={screenPath("M01-S02")}><UserPlus size={20} aria-hidden="true"/>{t.newPatient}</Link>:undefined}>
   {state?<StateMessage {...state}/>:<ul className={s.cards} aria-label={t.results}>{(rows??[]).map(card)}</ul>}
   {truncated&&<p className={s.hint} role="note">{t.more}</p>}
  </Panel>
 </div>;
}
