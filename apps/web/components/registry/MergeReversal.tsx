"use client";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {uuidV4} from "../../lib/uuid";
import {stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {EVIDENCE_KINDS,MERGE_DECISION_REASONS,cleanDocumentNumber,describeEvidence,evidenceRef,inList} from "../../lib/registry/governed-codes";
import {bff,evidence,reason} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
import {Check,RefreshCw,Send,Undo2} from "lucide-react";
import ps from "./patient-search.module.css";

/** M01-S06. What a merge reversal would do, and the records written after the merge that a person must attribute. One person proposes, another confirms. No record is moved. */
type Locale="en"|"fr";
type Count={recordType:string;count:number};
export type ReversalPreview={sourcePatientId:string;targetPatientId:string;mergedAt:string;restoreStatus:string;returning:Count[];ambiguous:Count[];ambiguousTotal:number;otherServices:string[];impactDigest:string};
type Item={itemId:string;recordType:string;recordRef:string;recordedAt:string;filedPatientId:string;sourcePatientId:string;targetPatientId:string;status:"OPEN"|"PROPOSED";version:number;assignedPatientId:string|null;evidenceRef:string|null};
/** Record names. A type missing here is shown by its table name, so a new one is never hidden. */
export const RECORD_TYPES:Record<string,[string,string]>={
 admission_consents:["Admission consent","Consentement d'admission"],allergy_assessments:["Allergy assessment","Évaluation d'allergie"],allergy_intolerance_versions:["Allergy or intolerance","Allergie ou intolérance"],
 allergy_reconciliations:["Allergy reconciliation","Rapprochement des allergies"],bed_assignments:["Bed assignment","Attribution de lit"],encounter_diagnoses:["Diagnosis","Diagnostic"],encounter_outcomes:["Encounter outcome","Issue de la prise en charge"],
 imaging_requests:["Imaging request","Demande d'imagerie"],lab_orders:["Laboratory order","Demande de laboratoire"],lab_specimens:["Laboratory specimen","Échantillon de laboratoire"],lab_results:["Laboratory result","Résultat de laboratoire"],
 stay_open_work_decisions:["Decision on open work at the end of a stay","Décision sur les actes en cours à la fin du séjour"],lab_reports:["Laboratory report","Compte rendu de laboratoire"],lab_critical_notifications:["Critical result notification","Notification de résultat critique"],m03_emergency_intakes:["Emergency intake","Admission aux urgences"],
 medication_orders:["Medication order","Prescription"],medication_order_doses:["Scheduled dose","Dose planifiée"],medication_dose_records:["Administered dose","Dose administrée"],medication_dose_corrections:["Dose correction","Correction de dose"],medication_dose_correction_countersigns:["Dose correction countersignature","Contre-signature de correction de dose"],
 medication_dose_witness_attestations:["Dose witness","Témoin de dose"],medication_reconciliations:["Medication reconciliation","Conciliation médicamenteuse"],medication_safety_assessments:["Medication safety check","Contrôle de sécurité médicamenteuse"],
 note_attachment_refs:["Note attachment","Pièce jointe de note"],nursing_care_plans:["Nursing care plan","Plan de soins infirmiers"],nursing_tasks:["Nursing task","Tâche infirmière"],nursing_handovers:["Nursing handover","Transmission infirmière"],
 observation_alerts:["Observation alert","Alerte d'observation"],observation_quarantine:["Observation in review","Observation en examen"],imaging_patient_identifiers:["Imaging patient identifier","Identifiant patient en imagerie"],
 consultation_arrivals:["Arrival check-in","Enregistrement à l'arrivée"],ward_rounds:["Ward round","Tour de salle"],ward_doctor_rounds:["Doctor’s ward round","Visite du médecin"],lab_report_acknowledgements:["Laboratory report acknowledgement","Accusé de lecture du compte rendu de laboratoire"],
 doctor_result_reviews:["Doctor’s review of a result","Lecture d’un résultat par le médecin"],
 medication_allergy_readings:["Allergies read before signing","Allergies lues avant signature"],
 medication_interaction_screens:["Interaction screening","Contrôle des interactions"],patient_identity_attributes:["Identity attribute","Attribut d'identité"],safety_input_state:["Clinical safety value","Valeur de sécurité clinique"],
 medicuria_triage_secure_events_quarantine:["Triage entry","Entrée de triage"],medicuria_longitudinal_events_quarantine:["Note or encounter entry","Note ou entrée de prise en charge"],
 adt_discharge_cancellations:["Discharge taken back","Sortie annulée"],patient_death_marks:["Mark that the patient died","Mention de décès du patient"],restricted_record_marks:["Record marked as restricted","Dossier marqué comme restreint"],service_payment_checks:["Payment check before a test","Contrôle du paiement avant un examen"],
 maternity_child_vaccines:["Child vaccine","Vaccin de l’enfant"],maternity_child_measurements:["Child weight or height","Poids ou taille de l’enfant"],
 adt_discharge_plan_lines:["Discharge plan item","Élément du plan de sortie"],adt_stay_details:["Hospital stay details","Détails du séjour"],ward_transfer_details:["Ward transfer","Transfert de service"],admission_request_details:["Admission request","Demande d’admission"],nurse_doctor_reports:["Nurse report to the doctor","Signalement infirmier au médecin"],
 adt_fluid_balance_entries:["Fluid balance entry","Entrée du bilan hydrique"],death_confirmations:["Death confirmation","Constat de décès"],nurse_death_reports:["Nurse death report","Déclaration de décès infirmière"],
 emergency_case_events:["Emergency case event","Événement du dossier d'urgence"],emergency_resuscitation_events:["Resuscitation event","Événement de réanimation"],
 m03_emergency_intake_companions:["Emergency companion","Accompagnant aux urgences"],m03_emergency_known_arrivals:["Expected emergency arrival","Arrivée attendue aux urgences"],
 imaging_critical_alerts:["Imaging critical result","Résultat critique d'imagerie"],lab_sendouts:["Laboratory send-out","Envoi à un laboratoire externe"],maternity_pregnancies:["Pregnancy","Grossesse"],
 maternity_labours:["Labour","Travail obstétrical"],maternity_planned_care:["Planned maternity care","Soins de maternité prévus"],maternity_newborns:["Birth record of the baby","Dossier de naissance du bébé"],medication_dose_effect_checks:["Dose effect check","Contrôle de l'effet de la dose"],nursing_handover_stability_marks:["Handover stability mark","Repère de stabilité de la transmission"],
 nursing_ward_checks:["Ward check","Ronde de service"],nursing_ward_check_entries:["Ward check entry","Entrée de ronde de service"],
 former_clinical_records:["Record of the former system","Enregistrement de l’ancien système"]};
const SERVICES:Record<string,[string,string]>={scheduling:["appointments","rendez-vous"],operations:["operations","opérations"],pharmacy:["pharmacy","pharmacie"],referrals:["referrals","orientations"],insurance:["insurance","assurance"],specialty:["specialty care","soins spécialisés"],nutrition:["nutrition","nutrition"],portal:["patient portal","portail patient"],privacy:["privacy","confidentialité"]};
const label=(map:Record<string,[string,string]>,key:string,lang:Locale)=>map[key]?.[lang==="fr"?1:0]??stateLabel(key,lang);
const dict={
 en:{preview:"Effect of the reversal",returning:"Records from before the merge, which return to their original patient",ambiguous:"Records written after the merge, which a person must attribute",none:"None",restores:"Identity status after reversal",merged:"Merged",
  others:"Not checked here. Ask these services to check their own records for both patients:",list:"Records to attribute after a reversal",listNote:"Each record stays as signed. Say which patient it is about, with evidence. Another person confirms, unless your hospital lets one person do both.",empty:"No record is waiting.",denied:"Your role cannot view this list.",fail:"The list is unavailable.",
  refresh:"Refresh",record:"Record",when:"Recorded",filed:"Filed under",status:"Status",open:"To attribute",proposed:"Proposed: ",choose:"Choose",about:"This record is about",original:"Restored patient",survivor:"Surviving patient",evidence:"Evidence reference",propose:"Propose",
  why:"Decision reason",documentNumber:"Document number",confirm:"Confirm",back:"Return to the list",invalid:"Choose the patient, the evidence type and the document number.",needWhy:"Choose a decision reason.",done:"The server accepted the action.",refused:"Refused: ",shown:"Shown",of:"of"},
 fr:{preview:"Effet de l'annulation",returning:"Éléments antérieurs à la fusion, qui reviennent à leur patient d'origine",ambiguous:"Éléments postérieurs à la fusion, qu'une personne doit attribuer",none:"Aucun",restores:"Statut d'identité après annulation",merged:"Fusionné",
  others:"Non contrôlé ici. Demandez à ces services de vérifier leurs propres dossiers pour les deux patients :",list:"Éléments à attribuer après une annulation",listNote:"Chaque élément reste tel qu'il a été signé. Indiquez le patient concerné, avec une preuve. Une autre personne confirme, sauf si votre hôpital permet à une seule personne de faire les deux.",empty:"Aucun élément en attente.",denied:"Votre rôle ne permet pas de voir cette liste.",fail:"Liste indisponible.",
  refresh:"Actualiser",record:"Élément",when:"Enregistré",filed:"Classé sous",status:"Statut",open:"À attribuer",proposed:"Proposé : ",choose:"Choisir",about:"Cet élément concerne",original:"Patient rétabli",survivor:"Patient conservé",evidence:"Référence de la preuve",propose:"Proposer",
  why:"Motif de décision",documentNumber:"Numéro du document",confirm:"Confirmer",back:"Remettre dans la liste",invalid:"Choisissez le patient, le type de preuve et le numéro du document.",needWhy:"Choisissez un motif de décision.",done:"Le serveur a accepté l'action.",refused:"Refusé : ",shown:"Affichés",of:"sur"}
} as const;
const at=(v:string,lang:Locale)=>showTime(v);
export function ReversalImpact({lang,preview}:{lang:Locale;preview:ReversalPreview}){
 useFacilityProfile();
 const t=dict[lang];
 const who=usePatientIdentities([preview.sourcePatientId,preview.targetPatientId]);
 const list=(rows:Count[])=>rows.length?<ul>{rows.map(r=><li key={r.recordType}>{label(RECORD_TYPES,r.recordType,lang)}: {r.count}</li>)}</ul>:<p className={styles.muted}>{t.none}</p>;
 return <section data-reversal-preview={preview.impactDigest}><h3>{t.preview}</h3>
  <p>{t.merged}: {at(preview.mergedAt,lang)} · {patientLabel(who[preview.sourcePatientId],lang)} → {patientLabel(who[preview.targetPatientId],lang)} · {t.restores}: {stateLabel(preview.restoreStatus,lang)}</p>
  <h4>{t.returning}</h4>{list(preview.returning)}<h4>{t.ambiguous} ({preview.ambiguousTotal})</h4>{list(preview.ambiguous)}
  <p role="note">{t.others} {preview.otherServices.map(s=>label(SERVICES,s,lang)).join(", ")}.</p></section>;
}
/** After an undone merge: entries that must be given to the right one of the two patients, each with proof and a decision. */
export function ReversalItems({lang,turn}:{lang:Locale;turn:number}){
 useFacilityProfile();
 const t=dict[lang];
 const [data,setData]=useState<{total:number;items:Item[]}|null>(null),[error,setError]=useState(""),[pick,setPick]=useState(""),[about,setAbout]=useState(""),[proof,setProof]=useState(""),[why,setWhy]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  const r=await bff<{total:number;items:Item[]}>("registry","GET","reversal-items");
  if(r.ok){setData(r.data);setError("");}else{setData(null);setError(r.status===403?t.denied:t.fail);}
 },[t]);
 useEffect(()=>{void load();},[load,turn]);
 const item=data?.items.find(i=>i.itemId===pick);
 const people=usePatientIdentities((data?.items??[]).flatMap(i=>[i.sourcePatientId,i.targetPatientId]));
 const named=(id:string)=>patientLabel(people[id],lang);
 const [proofKind,setProofKind]=useState("");
 /** One command id per decision or proposal (item, version, content); kept across retries, dropped after the service answers. */
 const intents=useRef<Record<string,string>>({});
 const [stale,setStale]=useState(false);
 const send=async(route:string,body:object)=>{
  if(busy||!item)return;setBusy(true);setNote("");setStale(false);
  try{
   const intent=JSON.stringify([route,item.itemId,item.version,body]);
   const commandId=(intents.current[intent]??=uuidV4());
   const r=await bff("registry","POST",route+"/"+item.itemId,{body:{commandId,expectedVersion:item.version,...body}});
   if(r.ok||r.status===409||r.status===422)delete intents.current[intent];
   // SY-14: the item changed after it was opened (another reviewer, a new version): reload it with the shared banner, not a refusal.
   const moved=!r.ok&&isStale(r.status,r.error);
   setStale(moved);
   setNote(r.ok?t.done:moved?"":refusedMessage(t.refused,r.error,lang));
   if(r.ok){setPick("");setAbout("");setProof("");setProofKind("");setWhy("");}
   await load();
  }finally{setBusy(false);}
 };
 const decide=(approve:boolean)=>{if(!inList(MERGE_DECISION_REASONS,why)||!reason.test(why)){setNote(t.needWhy);return;}void send("reversal-decision",{approve,reasonCode:why});};
 const who=(i:Item,id:string)=><>{id===i.sourcePatientId?t.original:t.survivor}: {named(id)}</>;
 return <section aria-labelledby="ri-title"><div className={styles.head}><h2 id="ri-title">{t.list}</h2><button className={act.secondary} type="button" onClick={()=>void load()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{t.refresh}</button></div><p className={styles.muted}>{t.listNote}</p>
  {error&&<p role="alert">{error}</p>}
  {data&&!data.items.length&&<p role="status">{t.empty}</p>}
  {data&&data.items.length>0&&<><p>{t.shown} {data.items.length} {t.of} {data.total}</p><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.choose}</th><th>{t.record}</th><th>{t.when}</th><th>{t.filed}</th><th>{t.status}</th></tr></thead>
   <tbody>{data.items.map(i=><tr key={i.itemId}><td><button type="button" aria-pressed={pick===i.itemId} onClick={()=>{setPick(i.itemId);setAbout("");setProof("");setWhy("");setNote("");}}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.choose}</button></td>
    <td>{label(RECORD_TYPES,i.recordType,lang)}</td><td>{at(i.recordedAt,lang)}</td><td>{who(i,i.filedPatientId)}</td><td>{i.status==="OPEN"?t.open:<>{t.proposed}{i.assignedPatientId&&who(i,i.assignedPatientId)} · {describeEvidence(i.evidenceRef??"",lang)}</>}</td></tr>)}</tbody></table></div></>}
  {item?.status==="OPEN"&&<><div className={styles.grid}>
   <label className={styles.field} htmlFor="ri-about">{t.about}<select id="ri-about" value={about} onChange={e=>setAbout(e.target.value)}><option value="">{t.choose}</option><option value={item.sourcePatientId}>{t.original}: {named(item.sourcePatientId)}</option><option value={item.targetPatientId}>{t.survivor}: {named(item.targetPatientId)}</option></select></label>
   <label className={styles.field} htmlFor="ri-proof-kind">{t.evidence}<select id="ri-proof-kind" value={proofKind} onChange={e=>setProofKind(e.target.value)}><option value="">{t.choose}</option>{EVIDENCE_KINDS.map(k=><option key={k.code} value={k.code}>{k[lang]}</option>)}</select></label>
   <label className={styles.field} htmlFor="ri-proof">{t.documentNumber}<input id="ri-proof" value={proof} maxLength={160} autoComplete="off" spellCheck={false} onChange={e=>setProof(cleanDocumentNumber(e.target.value))}/></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>{const ref=evidenceRef(proofKind,proof);if(!about||!ref||!evidence.test(ref)){setNote(t.invalid);return;}void send("reversal-proposal",{patientId:about,evidenceRef:ref});}}><Send className={ps.icon} size={20} aria-hidden="true"/>{t.propose}</button></div></>}
  {item?.status==="PROPOSED"&&<><div className={styles.grid}><label className={styles.field} htmlFor="ri-why">{t.why}<select id="ri-why" value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.choose}</option>{MERGE_DECISION_REASONS.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>decide(true)}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.confirm}</button><button className={act.secondary} type="button" disabled={busy} onClick={()=>decide(false)}><Undo2 className={ps.icon} size={20} aria-hidden="true"/>{t.back}</button></div></>}
  <StaleBanner lang={lang} show={stale}/>
  <p role="status" aria-live="polite">{note}</p>
 </section>;
}
