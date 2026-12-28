"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {detailedPath} from "../../lib/app-shell/detailed-view.mjs";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {useMayRead,useModuleOn} from "../../lib/app-shell/viewer-access";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {CalendarPlus,ClipboardList,FileText,Folders,HeartPulse,PencilLine,UserCheck,UserPlus,Users,RefreshCw} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {canRequestCorrection,duplicatePanelMode,duplicateFlag,DUPLICATE_CANDIDATE_ROUTE_CONNECTED,type DuplicateFlag,type Row} from "../../lib/registry/patient-filter";
import {ageOf,sexLabel,sexShort,recordNumber} from "../../lib/registry/patient-search";
import {PatientAttributesPanel,type AttributeLeaveGuard} from "./PatientAttributes";
import {ageLine} from "../../lib/consultation/queue-row-words.mjs";
import {showDate} from "../../lib/facility-profile";
import {DeathMarkPanel,DeceasedNote} from "./DeathMark";
import {PatientSearch} from "./PatientSearch";
import {Panel,Badge,PatientBanner,StateMessage,type StateProps,type Tone} from "../dashboards/kit";
import s from "./patient-search.module.css";
type Detail=Row&{deceased?:boolean;mergedInto:string|null;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:string;language:string;administrativeSex?:string|null;history:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string}[]};
const dict={
 en:{searchIntro:"Find the patient first. Register a new patient only when the search finds no one.",recordIntro:"Identity, contact details and earlier versions of one patient record.",newPatient:"Register new patient",find:"Find the patient",profile:"Identity",sex:"Sex",dob:"Date of birth",years:"years",estimated:"estimated",record:"Record no.",status:"Identity check",unknownName:"Name not recorded",language:"Preferred language",merged:"Merged into record",
  lineage:"Earlier versions of these details",none:"No earlier versions.",fix:"Request a correction",bookAppt:"Book appointment",sendTriage:"Check in",openEncounters:"Visits",openChart:"Clinical chart",documents:"Clinical documents",change:"Change patient",loading:"Opening the patient record…",
  login:"Sign in to open patient records.",denied:"This record is not available to your role.",unavailable:"The patient record could not be read. Try again in a moment.",
  dup:"Possible duplicates",dupUnknown:"Open a patient to check for possible duplicates.",dupNone:"No possible duplicate found. This does not prove the patient is registered only once.",dupLeads:"possible duplicate record(s) found with the same name and date of birth. Review before merging anything.",dupUnavailable:"Duplicate check not available for your role, or it could not be read. This does not mean there are no duplicates.",review:"Review duplicates",dupOff:"The duplicate check is not available on this screen."},
 fr:{searchIntro:"Cherchez d'abord le patient. N'enregistrez un nouveau patient que si la recherche ne trouve personne.",recordIntro:"Identité, coordonnées et versions antérieures d'un dossier patient.",newPatient:"Enregistrer un nouveau patient",find:"Trouver le patient",profile:"Identité",sex:"Sexe",dob:"Date de naissance",years:"ans",estimated:"estimé",record:"N° de dossier",status:"Contrôle d'identité",unknownName:"Nom non renseigné",language:"Langue préférée",merged:"Fusionné dans le dossier",
  lineage:"Versions antérieures de ces données",none:"Aucune version antérieure.",fix:"Demander une correction",bookAppt:"Prendre rendez-vous",sendTriage:"Enregistrer l'arrivée",openEncounters:"Séjours et consultations",openChart:"Dossier clinique",documents:"Documents cliniques",change:"Changer de patient",loading:"Ouverture du dossier patient…",
  login:"Connectez-vous pour ouvrir les dossiers patients.",denied:"Ce dossier n'est pas accessible à votre rôle.",unavailable:"Le dossier patient n'a pas pu être lu. Réessayez dans un instant.",
  dup:"Doublons possibles",dupUnknown:"Ouvrez un patient pour vérifier les doublons possibles.",dupNone:"Aucun doublon possible trouvé. Cela ne prouve pas que le patient n'est enregistré qu'une fois.",dupLeads:"dossier(s) en doublon possible avec le même nom et la même date de naissance. Examinez-les avant toute fusion.",dupUnavailable:"Vérification des doublons indisponible pour votre rôle, ou elle n'a pas pu être lue. Cela ne signifie pas qu'il n'y a pas de doublon.",review:"Examiner les doublons",dupOff:"La vérification des doublons n'est pas disponible sur cet écran."}
} as const;
const tone=(status:string):Tone|undefined=>status==="VERIFIED"?"good":status==="PROVISIONAL"?"warning":status==="MERGED"?"info":undefined;

/** M01-S01 reception search and M01-S03 identity profile. Read only; scope always comes from the server session. */
export function PatientIdentityPanel({screen}:{screen:"M01-S01"|"M01-S03"}){
 const [lang]=useShellLanguage();const t=dict[lang];const sidebar=useSidebarRoutes();
 const booking=useModuleOn("M02"),arrivals=useModuleOn("M03");
 // Only a job that reviews identities may ask for the possible duplicates: nobody else is shown that part, and the service is not asked in vain.
 const mayDuplicates=useMayRead("duplicates");
 const [sel,setSel]=useState<Detail|null>(null),[state,setState]=useState<StateProps|null>(null);
 const attributeGuard=useRef<AttributeLeaveGuard>(proceed=>proceed()),openGeneration=useRef(0);
 const registerAttributeGuard=useCallback((guard:AttributeLeaveGuard)=>{attributeGuard.current=guard;},[]);
 useEffect(()=>()=>{openGeneration.current++;},[]);
 const [dupFlag,setDupFlag]=useState<DuplicateFlag>({state:"unknown"});
 const open=useCallback(async(id:string)=>{
  if(!id)return;
  const epoch=++openGeneration.current;setSel(null);setDupFlag({state:"unknown"});setState({kind:"loading",message:t.loading});
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(epoch!==openGeneration.current)return;
  if(!r.ok){setState(r.status===401?{kind:"login",message:t.login}:r.status===403||r.status===404?{kind:"denied",message:t.denied}:{kind:"unavailable",message:t.unavailable});return;}
  if(r.data?.patientId!==id){setState({kind:"unavailable",message:t.unavailable});return;}
  setSel(r.data);setState(null);
  if(screen==="M01-S03"&&DUPLICATE_CANDIDATE_ROUTE_CONNECTED&&mayDuplicates&&r.data.identityStatus!=="MERGED"){
   const c=await bff<{items:unknown}>("registry","GET","candidates/"+id);
   if(epoch!==openGeneration.current)return;
   setDupFlag(c.ok?duplicateFlag(c.data.items):{state:"unavailable"});
  }
 },[screen,t,mayDuplicates]);
 useEffect(()=>{
  if(screen!=="M01-S03")return;
  const id=takePatientHandoff();
  if(id)void open(id);
 },[screen,open]);
 // The drawn page head (FINAL-reception.html, Patients): icon mark beside the title and its line.
 const head=(intro:string,action?:React.ReactNode)=><header className={s.pageHead+" "+s.rdHead}><div className={s.rdTitle}><span className={s.rdMark}><Folders aria-hidden="true"/></span><div><h1>{screenLabel(screen,lang)}</h1><p>{intro}</p></div></div>{action}</header>;
 if(screen==="M01-S01")return <section className={s.root} data-m01-panel={screen} lang={lang}>
  {head(t.searchIntro,sidebar.includes(screenPath("M01-S02"))?undefined:<Link className={s.secondary} href={screenPath("M01-S02")}><UserPlus size={20} aria-hidden="true"/>{t.newPatient}</Link>)}
  <PatientSearch lang={lang}/></section>;
 const age=sel?ageLine(ageOf(sel.dateOfBirth,sel.estimatedAgeYears),lang):"";
 const change=()=>attributeGuard.current(()=>{openGeneration.current++;setSel(null);setState(null);setDupFlag({state:"unknown"});});
 return <section className={s.root} lang={lang} data-m01-panel={screen}>
  {head(t.recordIntro)}
  {!sel&&!state&&<Panel title={t.find} headingLevel={2}><PatientSearch lang={lang} showRegister={false} onPick={p=>attributeGuard.current(()=>void open(p.patientId))}/></Panel>}
  {state&&<StateMessage {...state} action={state.kind!=="loading"?<button type="button" className={s.secondary} onClick={change}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button>:undefined}/>}
  {sel&&<DeceasedNote patient={sel.patientId} lang={lang} known={sel.deceased===true}/>}
  {sel&&<PatientBanner lang={lang} name={sel.legalName??t.unknownName} identifier={recordNumber(sel.patientId)/* the banner writes "Record no." itself */}
   demographics={[age,sexShort(sel.administrativeSex,lang)].filter(Boolean).join(" · ")||undefined}
   action={<button type="button" className={s.secondary} onClick={change}><RefreshCw size={20} aria-hidden="true"/>{t.change}</button>}/>}
  {sel&&<Panel title={t.profile} headingLevel={2}>
   <div className={s.profile} aria-live="polite">
    <dl className={s.facts}>
     <div><dt>{t.status}</dt><dd><Badge tone={tone(sel.identityStatus)}>{stateLabel(sel.identityStatus,lang)}</Badge></dd></div>
     <div><dt>{t.sex}</dt><dd>{sexLabel(sel.administrativeSex,lang)}</dd></div>
     <div><dt>{t.dob}</dt><dd>{sel.dateOfBirth?showDate(sel.dateOfBirth,lang,"UTC"):"—"}</dd></div>
     <div><dt>{t.language}</dt><dd>{sel.language==="fr"?"Français":sel.language==="en"?"English":"—"}</dd></div>
     {sel.mergedInto&&<div><dt>{t.merged}</dt><dd className={s.mono}>{recordNumber(sel.mergedInto)}</dd></div>}
    </dl>
    <div className={s.actions}>
     {!sel.mergedInto&&<>
      {!sel.deceased&&<>{booking&&<Link className={s.primary} href={screenPath("M02-S02")} onClick={()=>setPatientHandoff(sel.patientId)}><CalendarPlus size={20} aria-hidden="true"/>{t.bookAppt}</Link>}
      {arrivals&&<Link className={s.secondary} href={screenPath("M03-S01")} onClick={()=>setPatientHandoff(sel.patientId)}><UserCheck size={20} aria-hidden="true"/>{t.sendTriage}</Link>}</>}
      <Link className={s.secondary} href={screenPath("M04-S01")} onClick={()=>setPatientHandoff(sel.patientId)}><ClipboardList size={20} aria-hidden="true"/>{t.openEncounters}</Link>
      <Link className={s.secondary} href={screenPath("M05-S01")} onClick={()=>setPatientHandoff(sel.patientId)}><HeartPulse size={20} aria-hidden="true"/>{t.openChart}</Link>
      {sidebar.includes(screenPath("M31-S04"))&&<Link className={s.secondary} href={screenPath("M31-S04")} onClick={()=>setPatientHandoff(sel.patientId)}><FileText size={20} aria-hidden="true"/>{t.documents}</Link>}
     </>}
     {canRequestCorrection(sel.identityStatus,sel.mergedInto)&&<Link className={s.secondary} href={screenPath("M01-S04")} onClick={()=>setPatientHandoff(sel.patientId)}><PencilLine size={20} aria-hidden="true"/>{t.fix}</Link>}
    </div>
   </div>
  </Panel>}
  {sel&&<Panel title={t.lineage} headingLevel={3}>{!sel.history.length?<p className={s.hint}>{t.none}</p>:<ul className={s.list}>{sel.history.map(h=><li key={h.supersededRevision}>{stateLabel(h.changeKind,lang)} · {stateLabel(h.reasonCode,lang)} · {h.supersededAt.slice(0,10)}</li>)}</ul>}</Panel>}
  {sel&&!sel.mergedInto&&<DeathMarkPanel key={"death-"+sel.patientId} patient={sel.patientId} lang={lang} editable={sidebar.includes(screenPath("M01-S04"))}/>}
  {sel&&<PatientAttributesPanel key={sel.patientId} onGuardReady={registerAttributeGuard} patientId={sel.patientId} lang={lang} editable={canRequestCorrection(sel.identityStatus,sel.mergedInto)}/>}
  {sel&&mayDuplicates&&<Panel title={t.dup} headingLevel={3} icon={Users}>{duplicatePanelMode(DUPLICATE_CANDIDATE_ROUTE_CONNECTED)==="not_connected"?<p className={s.hint} role="note">{t.dupOff}</p>:
   <div aria-live="polite">{dupFlag.state==="unknown"?<p className={s.hint}>{t.dupUnknown}</p>:dupFlag.state==="unavailable"?<p role="alert">{t.dupUnavailable}</p>:dupFlag.state==="none"?<p className={s.hint}>{t.dupNone}</p>:
    <div className={s.actions}><p role="status"><strong>{dupFlag.count}</strong> {t.dupLeads}</p><Link className={s.secondary} href={detailedPath("M01-S05")}><Users size={20} aria-hidden="true"/>{t.review}</Link></div>}</div>}</Panel>}
 </section>;
}
