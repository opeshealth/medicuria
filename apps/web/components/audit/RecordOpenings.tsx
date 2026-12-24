"use client";
/** Who opened a patient's record: by patient, by member of staff, or both. The read log is copied here from the clinical service every few seconds. */
import {useState} from "react";
import {Search} from "lucide-react";
import {call,uuid} from "../../lib/audit/client";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import {showTime} from "../../lib/facility-profile";
import {useStaffNames} from "../notes/use-staff-names";
import {FormActions,FormError,Panel,WorklistTable,type Column} from "../dashboards/kit";
import {Pager} from "./AuditWorkbench";
import {SubjectPicker} from "../privacy/SubjectPicker";
import {usePatientLabel,useStaffLabel} from "../privacy/people";
import styles from "../../app/workforce/audit/audit.module.css";
type Row={id:string;subject_ref:string;source_actor:string;action:string;outcome:string;occurred_at:string};
const PAGE=25;
const texts={
 en:{title:"Who opened this record",patient:"Patient",staff:"Member of staff",anyone:"Everybody",when:"Opened",what:"What was read",search:"Search",none:"Nobody opened a record that matches.",need:"Choose a patient, a member of staff, or both.",failed:"The list could not be read. Try again."},
 fr:{title:"Qui a ouvert ce dossier",patient:"Patient",staff:"Membre du personnel",anyone:"Tout le monde",when:"Ouvert le",what:"Ce qui a été lu",search:"Rechercher",none:"Aucune ouverture de dossier ne correspond.",need:"Choisissez un patient, un membre du personnel, ou les deux.",failed:"La liste n’a pas pu être lue. Réessayez."}
} as const;
export function RecordOpenings({lang}:{lang:"en"|"fr"}){
 const t=texts[lang],[patient,setPatient]=useState(""),[staff,setStaff]=useState(""),[rows,setRows]=useState<Row[]|null>(null),[page,setPage]=useState(0),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const people=useStaffNames().people,person=useStaffLabel(lang),name=usePatientLabel((rows??[]).map(r=>r.subject_ref),lang);
 const search=async(n:number)=>{
  if(!uuid.test(patient)&&!uuid.test(staff)){setError(t.need);return;}
  setBusy(true);setError("");
  try{const r=await call<Row[]>("GET","record-openings",{query:{...(patient?{patient}:{}),...(staff?{staff}:{}),limit:PAGE+1,offset:n*PAGE}});
   if(r.ok){setRows(r.data.slice(0,PAGE));setMore(r.data.length>PAGE);setPage(n);}else{setRows(null);setError(t.failed);}
  }finally{setBusy(false);}
 };
 const columns:Column<Row>[]=[{key:"when",label:t.when,render:r=>showTime(r.occurred_at,{seconds:true,zone:true})},{key:"staff",label:t.staff,render:r=>person(r.source_actor)},
  {key:"patient",label:t.patient,render:r=>name(r.subject_ref)},{key:"what",label:t.what,render:r=>codeLabel(r.action,lang)}];
 return <Panel title={t.title}><div className={styles.stack}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void search(0);}}>
   <SubjectPicker id="m34-open-patient" lang={lang} value={patient} onChange={setPatient}/>
   <div className="field field-wide"><label htmlFor="m34-open-staff">{t.staff}</label><select id="m34-open-staff" value={staff} onChange={e=>setStaff(e.target.value)}>
    <option value="">{t.anyone}</option>{people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName}</option>)}</select></div>
   {error&&<FormError message={error}/>}
   <FormActions primary={t.search} primaryClassName="button-secondary" busy={busy} icon={<Search aria-hidden="true"/>}/>
  </form>
  {rows&&<WorklistTable caption={t.title} columns={columns} rows={rows} rowKey={r=>r.id} state={rows.length?undefined:{kind:"empty",message:t.none}}/>}
  {rows&&<Pager page={page} more={more} onPage={n=>void search(n)} busy={busy} lang={lang}/>}
 </div></Panel>;
}
