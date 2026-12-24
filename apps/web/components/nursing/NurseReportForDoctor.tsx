"use client";
/**
 * What the nurse reported, on the doctor's Notifications page (2-doctor.html, the notification's preview). The notification itself carries no
 * name and no clinical word; this part reads the report behind it (GET /api/nursing/proxy/doctor-reports/by-message/{messageId}, V1165),
 * where the server checks the permission. It shows who, what and when, and opens the patient so the doctor can act. A message that is not a
 * nurse's report shows nothing. Acknowledging stays the notification's own button.
 */
import {useEffect,useState} from "react";
import Link from "next/link";
import {FileBadge,FolderOpen,HeartPulse} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {nursingCall} from "../../lib/nursing/client";
import {reasonLabel} from "../../lib/nursing/reason-codes";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientIdentities} from "../shared-pickers/pickers";

const TEXT={
 en:{patient:"Patient",what:"What",about:"About",reason:"Reason",words:"What the nurse wrote",colleague:"Colleague present",found:"Time found",when:"When",by:"Reported by",
  open:"Open the patient",death:"Record the death",reading:"Reading the nurse's report…",failed:"The nurse's report could not be read. Call the ward.",unknown:"Name not available",
  kinds:{DEATH:"A death was reported. Only a doctor can confirm it.",DOSE_NOT_GIVEN:"A dose was not given",SIDE_EFFECT:"Side effect after a dose",WARD_CONCERN:"Worry on the ward round",VITAL_SIGN:"Vital signs outside the normal range",ORDER_NOT_DONE:"A medicine order was not carried out",CAESAREAN_CALLED:"Emergency caesarean requested",LABOUR_ALERT:"Labour reading outside the limits",MOTHER_ALERT:"Check the mother now",ANTENATAL_ALERT:"Warning at an antenatal visit",POSTNATAL_ALERT:"Warning at a check after birth"} as Record<string,string>,
  outcomes:{HELD:"Held",REFUSED:"Refused by the patient",OMITTED:"Not given"} as Record<string,string>},
 fr:{patient:"Patient",what:"Quoi",about:"Concerne",reason:"Motif",words:"Ce que l’infirmière a écrit",colleague:"Collègue présent",found:"Heure de la constatation",when:"Quand",by:"Signalé par",
  open:"Ouvrir le patient",death:"Constater le décès",reading:"Lecture du signalement de l’infirmière…",failed:"Le signalement de l’infirmière n’a pas pu être lu. Appelez le service.",unknown:"Nom non disponible",
  kinds:{DEATH:"Un décès a été signalé. Seul un médecin peut le constater.",DOSE_NOT_GIVEN:"Une dose n’a pas été administrée",SIDE_EFFECT:"Effet indésirable après une dose",WARD_CONCERN:"Inquiétude pendant le tour de salle",VITAL_SIGN:"Constantes hors de la plage normale",ORDER_NOT_DONE:"Une prescription de médicament n’a pas été exécutée",CAESAREAN_CALLED:"Césarienne demandée",LABOUR_ALERT:"Mesure du travail hors limites",MOTHER_ALERT:"Voir la mère maintenant",ANTENATAL_ALERT:"Alerte à une consultation prénatale",POSTNATAL_ALERT:"Alerte à un contrôle après la naissance"} as Record<string,string>,
  outcomes:{HELD:"Suspendue",REFUSED:"Refusée par le patient",OMITTED:"Non administrée"} as Record<string,string>},
} as const;
type Report={kind:string;patientId:string;encounterId:string|null;outcome:string|null;reasonCode:string|null;subject:string|null;note:string|null;reportedBy:string;happenedAt:string|null};
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
function parse(d:Record<string,unknown>):Report|null{
 const kind=str(d.kind),patientId=str(d.patientId),reportedBy=str(d.reportedBy);
 return kind&&patientId&&reportedBy?{kind,patientId:patientId.toLowerCase(),reportedBy,encounterId:str(d.encounterId),outcome:str(d.outcome),reasonCode:str(d.reasonCode),subject:str(d.subject),note:str(d.note),happenedAt:str(d.happenedAt)}:null;
}

/** The nurse's report behind a message, shown to the doctor who received it. */
export function NurseReportForDoctor({messageId}:{messageId:string}){
 const [lang]=useShellLanguage();const L=lang==="fr"?"fr":"en";const t=TEXT[L];
 const staff=useStaffDirectory();
 // null: this message is no nurse's report (404), or this person may not read it (403): nothing is shown
 const [state,setState]=useState<Report|"reading"|"failed"|null>("reading");
 useEffect(()=>{let live=true;setState("reading");
  void nursingCall("GET","doctor-reports/by-message/"+encodeURIComponent(messageId.toLowerCase())).then(r=>{if(!live)return;
   setState(r.ok?parse(r.data)??"failed":r.status===404||r.status===403?null:"failed");});
  return()=>{live=false;};},[messageId]);
 const report=state&&typeof state==="object"?state:null;
 const who=usePatientIdentities(report?[report.patientId]:[])[report?.patientId??""];
 if(state===null)return null;
 if(state==="reading")return <p role="status">{t.reading}</p>;
 if(!report)return <p role="alert">{t.failed}</p>;
 const death=report.kind==="DEATH";
 // The maternity reports open the drawn labour ward or the births page, where the doctor can act (14-wards-maternity.html).
 const maternityView=report.kind==="CAESAREAN_CALLED"||report.kind==="LABOUR_ALERT"?"labour":report.kind==="MOTHER_ALERT"||report.kind==="POSTNATAL_ALERT"?"births":report.kind==="ANTENATAL_ALERT"?"anc":null;
 const what=(t.kinds[report.kind]??report.kind)+(report.outcome?" · "+(t.outcomes[report.outcome]??report.outcome):"");
 const rows:[string,string][]=[[t.patient,who?.name??(who?.loading?"…":t.unknown)],[t.what,what]];
 if(report.subject)rows.push([death?t.colleague:t.about,report.subject]);
 if(report.reasonCode)rows.push([t.reason,reasonLabel(report.reasonCode,L)]);
 if(report.note)rows.push([t.words,report.note]);
 rows.push([death?t.found:t.when,report.happenedAt?showTime(report.happenedAt,{zone:true}):"—"],[t.by,staff.find(report.reportedBy)?.displayName??"—"]);
 return <div data-nurse-report={report.kind}>
  <dl className="cx-kv">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd style={{whiteSpace:"pre-wrap"}}>{v}</dd></div>)}</dl>
  <div className="cx-row">
   <PatientTaskLink screen="M05-S01" patient={report.patientId} encounter={report.encounterId} className="button-secondary"><FolderOpen aria-hidden="true"/>{t.open}</PatientTaskLink>
   {/* the doctor's Inpatients page holds the drawn "Record a death" */}
   {maternityView&&<Link href={"/workforce/wards/maternity?view="+maternityView} className="button-primary"><HeartPulse aria-hidden="true"/>{L==="fr"?"Ouvrir la maternité":"Open maternity"}</Link>}
   {death&&<Link href={screenPath("M04-S04")} className="button-primary"><FileBadge aria-hidden="true"/>{t.death}</Link>}
  </div>
 </div>;
}
export default NurseReportForDoctor;
