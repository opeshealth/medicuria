"use client";
/**
 * Records of the hospital's former system (clinical-core V1697), reading only: those of one patient by kind, and the laboratory's register. They are history:
 * the page says so, and nothing here can be ordered, signed or paid.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {ChevronDown,RotateCcw} from "lucide-react";
import {DateInput} from "../ui/DateInput";
import {getJson,refused} from "../hospital-areas/data";
import {Empty,Line,Table,drawnCss as css} from "../drawn-work/DrawnWork";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {localiseCurrency} from "../../lib/facility-currency";
import {facilityToday,showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {FORMER_KINDS,type FormerKind} from "../../lib/former-records/patient-route";

type Lang="en"|"fr";
export type FormerRecord={recordId:string;patientId?:string;kind:FormerKind;at:string;title:string;state:string|null;visit:string|null;fields:Record<string,string>;lines:(string|null)[][]|null};
type Page={records:FormerRecord[];next:string|null};
type Read<V>={phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"ready";data:V};
const API="/api/clinical/former-records/";
const T={
 en:{note:"These records come from the system the hospital used before. They are history, for reading only.",loading:"Reading…",denied:"Your role cannot read this.",failed:"Could not be read. This does not mean there is nothing.",
  retry:"Try again",none:"The former system held nothing for this patient that your role can read.",more:"Show older records",kind:"Kind of record",date:"Date",record:"Record",state:"State",details:"Details",patient:"Patient",
  test:"Test",value:"Result",reference:"Reference",remark:"Remark",register:"Laboratory register of the former system",from:"From",to:"To",range:"The last date is before the first date.",nothing:"No laboratory record on these days."},
 fr:{note:"Ces enregistrements viennent du système que l’hôpital utilisait auparavant. C’est un historique, en lecture seule.",loading:"Lecture…",denied:"Votre rôle ne peut pas lire ceci.",failed:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",
  retry:"Réessayer",none:"L’ancien système n’avait rien pour ce patient que votre rôle puisse lire.",more:"Afficher les plus anciens",kind:"Type d’enregistrement",date:"Date",record:"Enregistrement",state:"État",details:"Détails",patient:"Patient",
  test:"Analyse",value:"Résultat",reference:"Référence",remark:"Remarque",register:"Registre de laboratoire de l’ancien système",from:"Du",to:"Au",range:"La dernière date est avant la première.",nothing:"Aucun enregistrement de laboratoire ces jours-là."},
};
const KIND:Record<FormerKind,[string,string]>={
 VISIT:["Outpatient visits","Consultations externes"],ADMISSION:["Admissions","Hospitalisations"],DIAGNOSIS:["Diagnoses","Diagnostics"],NOTE:["Notes","Notes"],VITALS:["Vital signs","Constantes"],
 LABORATORY:["Laboratory","Laboratoire"],IMAGING:["Imaging","Imagerie"],PRESCRIPTION:["Prescriptions","Ordonnances"],DISPENSING:["Pharmacy sales and consumables","Ventes de pharmacie et consommables"],TREATMENT:["Treatments given","Traitements administrés"],PROCEDURE:["Procedures","Actes"],
 BIRTH:["Births","Naissances"],RELATIVE:["Contact persons","Personnes à prévenir"],PROFILE:["Registration details","Détails de l’enregistrement"]};
/** States the loader writes. An unknown one is shown as it stands. */
const STATE:Record<string,[string,string]>={OPEN:["Not closed in the former system","Non clôturé dans l’ancien système"],CLOSED:["Closed","Clôturé"],DISCHARGED:["Discharged","Sorti"],RESULT:["Result recorded","Résultat enregistré"],
 NO_RESULT:["No result recorded","Aucun résultat enregistré"],REMOVED:["Removed in the former system","Supprimé dans l’ancien système"],GIVEN:["Given","Administré"],NOT_GIVEN:["Not recorded as given","Non noté comme administré"],NO_ORDER:["Result without a request","Résultat sans demande"]};
/** Names of the values (tools/legacy_import/history.py writes the same names). */
const FIELD:Record<string,[string,string]>={
 doctor:["Doctor","Médecin"],recordedBy:["Recorded by","Enregistré par"],technician:["Technician","Technicien"],requestedBy:["Requested by","Demandé par"],ward:["Ward","Service"],bed:["Bed","Lit"],dischargedAt:["Left on","Sortie le"],
 daysBilled:["Days billed","Jours facturés"],paid:["Paid","Payé"],movedFrom:["Moved from visit","Transféré de la visite"],observation:["Observation","Observation"],treatment:["Treatment","Traitement"],advice:["Advice","Recommandation"],symptoms:["Symptoms","Symptômes"],
 bloodPressure:["Blood pressure","Tension artérielle"],temperature:["Temperature","Température"],pulse:["Pulse","Pouls"],respiration:["Respiration","Respiration"],oxygen:["Oxygen saturation","Saturation en oxygène"],weight:["Weight","Poids"],height:["Height","Taille"],
 pain:["Pain","Douleur"],bowel:["Bowel movement","Selles"],allergies:["Allergies, as written","Allergies, telles qu’écrites"],medicines:["Medicines","Médicaments"],notes:["Notes","Notes"],complaint:["Complaint","Plainte"],
 dose:["Dose","Dose"],frequency:["Frequency","Fréquence"],days:["Days","Jours"],quantity:["Quantity","Quantité"],price:["Unit price ({currency})","Prix unitaire ({currency})"],note:["Note","Note"],givenAt:["Given at","Administré à"],givenBy:["Given by","Administré par"],plannedFor:["Planned for","Prévu le"],
 specimen:["Specimen","Prélèvement"],specialPrescription:["Special prescription","Prescription spéciale"],diet:["Diet","Régime"],interpretation:["Interpretation","Interprétation"],result:["Result","Résultat"],reference:["Reference","Référence"],bloodGroup:["Blood group","Groupe sanguin"],
 resultAt:["Result recorded on","Résultat enregistré le"],isolated:["Organism isolated","Germe isolé"],growth:["Growth","Croissance"],technique:["Technique","Technique"],antibiotic:["Antibiotic","Antibiotique"],other:["Other","Autre"],category:["Category","Catégorie"],
 mother:["Mother","Mère"],father:["Father","Père"],bornOn:["Born on","Date de naissance"],bornAt:["Time of birth","Heure de naissance"],place:["Place","Lieu"],deliveredBy:["Delivered by","Accouchement par"],assistedBy:["Assisted by","Assisté par"],kindOfBirth:["Kind of birth","Type de naissance"],
 rank:["Rank","Rang"],tear:["Tear","Déchirure"],sex:["Sex","Sexe"],apgar:["Apgar","Apgar"],child:["Child","Enfant"],heartRate:["Fetal heart rate","Rythme cardiaque fœtal"],at:["At","À"],hiv:["HIV","VIH"],
 saleNumber:["Sale number","N° de vente"],unit:["Unit","Unité"],name:["Name","Nom"],relation:["Relation","Lien"],phone:["Phone","Téléphone"],address:["Address","Adresse"],email:["Email","E-mail"],maritalStatus:["Marital status","Situation matrimoniale"],nationality:["Nationality","Nationalité"],religion:["Religion","Religion"],
 birthDateWritten:["Birth date as written","Date de naissance telle qu’écrite"],donor:["Blood donor","Donneur de sang"],donorSince:["Donor since","Donneur depuis"],archived:["Archived in the former system","Archivé dans l’ancien système"],occupation:["Occupation","Profession"],nationalId:["National ID","CNI"],formerNumber:["Former number","Ancien numéro"],
 motherDetails:["Mother, details","Mère, détails"],fatherDetails:["Father, details","Père, détails"]};
const WORD:Record<string,[string,string]>={YES:["Yes","Oui"],NO:["No","Non"],MALE:["Male","Masculin"],FEMALE:["Female","Féminin"]};
const say=(of:Record<string,[string,string]>,k:string,lang:Lang)=>of[k]?.[lang==="fr"?1:0]??k;
/** Kinds whose title is only the former system's own number. */
const NUMBERED=new Set<FormerKind>(["VISIT","ADMISSION","VITALS","BIRTH","PROFILE"]);
const STAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z$/;
const when=(at:string,lang:Lang)=>showDate(at,lang)+" "+showTime(at);
const shown=(v:string,lang:Lang)=>STAMP.test(v)?when(v,lang):/^\d{4}-\d{2}-\d{2}$/.test(v)?showDate(v,lang):say(WORD,v,lang);

function Details({record,lang}:{record:FormerRecord;lang:Lang}){
 const t=T[lang],fields=Object.entries(record.fields),currency=useFacilityProfile().values.defaultCurrency;
 return <>{fields.length>0&&<dl className={css.fields}>{fields.map(([k,v])=><div key={k}><dt>{localiseCurrency(say(FIELD,k,lang),currency)}</dt><dd style={{margin:0,overflowWrap:"anywhere"}}>{shown(v,lang)}</dd></div>)}</dl>}
  {record.lines&&record.lines.length>0&&<Table caption={record.title} cols={[t.test,t.value,t.reference,t.remark]} rows={record.lines.map((l,i)=>({key:String(i),cells:l.map(v=>v||"—")}))}/>}
  {!fields.length&&!record.lines?.length&&"—"}</>;
}
function List({records,lang,names}:{records:FormerRecord[];lang:Lang;names?:(id:string)=>string}){
 const t=T[lang];
 return <Table caption={t.record} cols={[t.date,...(names?[t.patient]:[]),t.record,t.state,t.details]} rows={records.map(x=>({key:x.recordId,cells:[when(x.at,lang),...(names?[names(x.patientId??"")]:[]),
  NUMBERED.has(x.kind)?say(KIND,x.kind,lang)+" · "+x.title:x.title,x.state?say(STATE,x.state,lang):"—",<Details key="d" record={x} lang={lang}/>]}))}/>;
}
/** Pages that follow one another under one address; a new address starts again. */
function usePages(path:string|null){
 const [state,setState]=useState<Read<Page>>({phase:"loading"}),[busy,setBusy]=useState(false),[tick,setTick]=useState(0),current=useRef(path);
 current.current=path;
 useEffect(()=>{
  if(!path)return;
  const c=new AbortController();setState({phase:"loading"});
  void getJson<Page>(API+path,c.signal).then(r=>{if(!c.signal.aborted)setState(r.ok&&Array.isArray(r.data.records)?{phase:"ready",data:r.data}:{phase:!r.ok&&refused(r.status)?"denied":"failed"});});
  return()=>c.abort();
 },[path,tick]);
 const more=useCallback(async()=>{
  if(!path||state.phase!=="ready"||!state.data.next)return;
  setBusy(true);
  const r=await getJson<Page>(API+path+(path.includes("?")?"&":"?")+"after="+encodeURIComponent(state.data.next));
  setBusy(false);
  if(current.current!==path)return;
  setState(r.ok&&Array.isArray(r.data.records)?{phase:"ready",data:{records:[...state.data.records,...r.data.records],next:r.data.next}}:{phase:"failed"});
 },[path,state]);
 return {state,busy,more,again:()=>setTick(x=>x+1)};
}
function Pages({of,lang,empty,names}:{of:ReturnType<typeof usePages>;lang:Lang;empty:string;names?:(id:string)=>string}){
 const t=T[lang],btn="button-secondary "+css.btn;
 if(of.state.phase==="loading")return <Line>{t.loading}</Line>;
 if(of.state.phase!=="ready")return <><p className={css.crit} role="alert">{of.state.phase==="denied"?t.denied:t.failed}</p>{of.state.phase==="failed"&&<button type="button" className={btn} onClick={of.again}><RotateCcw aria-hidden="true"/><span>{t.retry}</span></button>}</>;
 if(!of.state.data.records.length)return <Empty>{empty}</Empty>;
 return <><List records={of.state.data.records} lang={lang} names={names}/>{of.state.data.next&&<button type="button" className={btn} disabled={of.busy} onClick={()=>void of.more()}><ChevronDown aria-hidden="true"/><span>{of.busy?t.loading:t.more}</span></button>}</>;
}

export type FormerCounts={kind:FormerKind;count:number}[];
/** How many former records this patient has, or null while that is not known, refused or none: the tab is then left out. */
export function useFormerCounts(patientId:string):FormerCounts|null{
 const [counts,setCounts]=useState<FormerCounts|null>(null);
 useEffect(()=>{
  const c=new AbortController();setCounts(null);
  void getJson<{kinds:FormerCounts}>(API+"patients/"+patientId,c.signal).then(r=>{if(!c.signal.aborted&&r.ok&&Array.isArray(r.data.kinds)&&r.data.kinds.length)setCounts(r.data.kinds);});
  return()=>c.abort();
 },[patientId]);
 return counts;
}
/** The former records of one patient, one kind at a time. */
export function FormerPatientRecords({patientId,counts,lang}:{patientId:string;counts:FormerCounts;lang:Lang}){
 const t=T[lang],kinds=FORMER_KINDS.filter(k=>counts.some(c=>c.kind===k)),[kind,setKind]=useState<FormerKind|null>(null),open=kind&&kinds.includes(kind)?kind:kinds[0];
 const pages=usePages(open?"patients/"+patientId+"/"+open.toLowerCase():null);
 if(!open)return <Empty>{t.none}</Empty>;
 return <><Line>{t.note}</Line>
  <label className={css.filter}>{t.kind}<select value={open} onChange={e=>setKind(e.target.value as FormerKind)}>{kinds.map(k=><option key={k} value={k}>{say(KIND,k,lang)} ({counts.find(c=>c.kind===k)?.count})</option>)}</select></label>
  <Pages of={pages} lang={lang} empty={t.none}/></>;
}
/** The laboratory's register. Nothing is shown to someone who may not read it. */
export function FormerLaboratory({lang}:{lang:Lang}){
 const t=T[lang],[days,setDays]=useState(()=>{const to=facilityToday();return {from:(Number(to.slice(0,4))-1)+"-01-01",to};}),wrong=!days.from||!days.to||days.to<days.from;
 const pages=usePages(wrong?null:"laboratory?from="+days.from+"&to="+days.to);
 const ids=pages.state.phase==="ready"?[...new Set(pages.state.data.records.map(x=>x.patientId??""))].filter(Boolean):[];
 const identities=usePatientIdentities(ids);
 if(pages.state.phase==="denied")return null;
 return <section className={css.card} aria-label={t.register}><h2>{t.register}</h2><Line>{t.note}</Line>
  <div className={css.tools}><label className={css.filter}>{t.from}<DateInput type="date" value={days.from} onChange={e=>setDays(d=>({...d,from:e.target.value}))}/></label>
   <label className={css.filter}>{t.to}<DateInput type="date" value={days.to} onChange={e=>setDays(d=>({...d,to:e.target.value}))}/></label></div>
  {wrong?<p className={css.crit} role="alert">{t.range}</p>:<Pages of={pages} lang={lang} empty={t.nothing} names={id=>patientLabel(identities[id],lang)}/>}</section>;
}
