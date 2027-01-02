package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.registration.PatientIdentityJdbc.*;
import org.medicuria.registration.api.MergedRecords;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.registration.PatientIdentityJdbc.*;

/**
 * M01 controlled merge reversal (owner decision 7). A merge only sets a pointer, so every record keeps the patient it was written for: records from before the merge return
 * to their original identity by that preserved provenance. Records written after the merge may be about either person. They stay where they are and go to a worklist, where
 * one person proposes and a different person approves which patient each one is about. No clinical or signed record is moved, rewritten or deleted.
 */
public final class PatientMergeReversal {
 /**
  * {@code ref} names the record and {@code at} is when it was recorded. A test compares this list with every table of the schema that names a patient.
  * A table belongs here when a row is something a member of staff or the patient stated or decided about one person, so that after a merge a
  * person has to say which of the two it is about. A row that depends on another record is still listed on its own (a dose witness, a result
  * acknowledgement): the reviewer sees each, and nothing follows another record silently.
  */
 record Source(String table,String ref,String at){}
 static final List<Source> RECORDS=List.of(
  new Source("admission_consents","consent_id::text","recorded_at"),new Source("allergy_assessments","assessment_id::text","recorded_at"),
  new Source("allergy_intolerance_versions","allergy_id::text||':'||version","recorded_at"),new Source("allergy_reconciliations","reconciliation_id::text","prepared_at"),
  new Source("bed_assignments","assignment_id::text","assigned_at"),new Source("encounter_diagnoses","diagnosis_id::text","recorded_at"),
  new Source("encounter_outcomes","outcome_id::text","proposed_at"),new Source("imaging_patient_identifiers","mapping_id::text","proposed_at"),new Source("imaging_requests","request_id::text","created_at"),
  new Source("lab_orders","order_id::text","requested_at"),new Source("lab_specimens","specimen_id::text","created_at"),
  new Source("lab_results","result_id::text","entered_at"),new Source("lab_reports","report_id::text","released_at"),
  new Source("lab_critical_notifications","notification_id::text","created_at"),new Source("m03_emergency_intakes","command_id::text","created_at"),
  new Source("medication_orders","order_id::text","created_at"),new Source("medication_order_doses","dose_id::text","issued_at"),
  new Source("medication_dose_records","dose_id::text","recorded_at"),new Source("medication_dose_corrections","correction_id::text","recorded_at"),new Source("medication_dose_correction_countersigns","countersign_id::text","countersigned_at"),
  new Source("medication_dose_witness_attestations","attestation_id::text","attested_at"),new Source("medication_reconciliations","reconciliation_id::text","prepared_at"),
  new Source("medication_safety_assessments","assessment_id::text","recorded_at"),new Source("note_attachment_refs","attachment_id::text","registered_at"),
  new Source("nursing_care_plans","plan_id::text","created_at"),new Source("nursing_tasks","task_id::text","created_at"),new Source("nursing_handovers","handover_id::text","submitted_at"),
  new Source("observation_alerts","alert_id::text","raised_at"),new Source("observation_quarantine","quarantine_id::text","quarantined_at"),new Source("patient_identity_attributes","attribute_id::text","created_at"),
  new Source("safety_input_state","input_id::text","recorded_at"),
  new Source("medicuria_triage_secure_events_quarantine","case_id::text||':'||revision","occurred_at"),
  // What the person declared on arrival (name, telephone, answers to the hospital's questions). A self check-in that was never linked to a patient is not read.
  new Source("consultation_arrivals","arrival_id::text","recorded_at"),
  // A bedside round: the checks made, the pain and early-warning values read, the note.
  new Source("ward_rounds","round_id::text","recorded_at"),
  // A clinician's statement that a released laboratory report was read. One per report version, so the report names it.
  new Source("lab_report_acknowledgements","report_id::text","acknowledged_at"),
  // What a doctor did after reading a result of the patient (V1172): one row per doctor and result version.
  new Source("doctor_result_reviews","review_id::text","reviewed_at"),
  // What was decided about open work when a stay of the patient ended (V1446).
  new Source("stay_open_work_decisions","command_id::text||':'||kind||':'||item_id","decided_at"),
  // The interaction screening that let a prescription through, with its findings and any override reason. Kept for good, unlike a dose check.
  new Source("medication_interaction_screens","screen_id::text","screened_at"),
  // The allergies a prescriber read before signing a prescription (V1211), as they stood then.
  new Source("medication_allergy_readings","reading_id::text","read_at"),
  // Round-2 records of care. Each is something staff recorded about one person, so a reversed merge asks which patient it is about.
  // Discharge plan, stay details and transfer details: one revision per encounter, written by the ward team.
  new Source("adt_discharge_plan_lines","encounter_id::text||':'||revision","recorded_at"),new Source("adt_stay_details","encounter_id::text||':'||revision","recorded_at"),
  new Source("ward_transfer_details","encounter_id::text||':'||revision","recorded_at"),
  // A discharge taken back, with the reason (V1240).
  new Source("adt_discharge_cancellations","cancellation_id::text","cancelled_at"),
  // Why a laboratory test or an examination was done: paid, pays later, or a person's reason (V1249).
  new Source("service_payment_checks","check_id::text","decided_at"),
  // The ward asked and the reason of an admission request (V1163).
  new Source("admission_request_details","encounter_id::text||':'||revision","recorded_at"),
  // A doctor's ward round note saved on a stay (V1176).
  new Source("ward_doctor_rounds","round_id::text","recorded_at"),
  // What a nurse reported to the doctor about the patient (V1165).
  new Source("nurse_doctor_reports","report_id::text","reported_at"),
  // A fluid intake or output measured on the ward.
  new Source("adt_fluid_balance_entries","entry_id::text","recorded_at"),
  // A doctor's confirmation of death, and a nurse's report of finding a patient dead.
  // The mark that follows a death (V1241) is listed too: it stops new visits and orders, so nobody keeps the other person's mark unseen.
  new Source("patient_death_marks","patient_id::text||':'||revision","recorded_at"),
  new Source("death_confirmations","confirmation_id::text","confirmed_at"),new Source("nurse_death_reports","report_id::text","reported_at"),
  // Emergency case events and the resuscitation record: what was done and found in the emergency room.
  new Source("emergency_case_events","event_id::text","recorded_at"),new Source("emergency_resuscitation_events","event_id::text","recorded_at"),
  // Who came with the patient and how they arrived, as stated at emergency intake.
  new Source("m03_emergency_intake_companions","case_id::text","recorded_at"),new Source("m03_emergency_known_arrivals","case_id::text","recorded_at"),
  // A critical imaging finding raised to a clinician, with its acknowledgement.
  new Source("imaging_critical_alerts","alert_id::text","raised_at"),
  // A test sent to an outside laboratory for this patient.
  new Source("lab_sendouts","sendout_id::text","requested_at"),
  // Pregnancy registration and the labour record.
  new Source("maternity_pregnancies","pregnancy_id::text","registered_at"),new Source("maternity_labours","labour_id::text","started_at"),
  // An antenatal visit or a birth planned (and charged) for this woman before it takes place (V1396).
  new Source("maternity_planned_care","plan_id::text","planned_at"),
  // The privacy officer's decision that this person's record asks for a reason (V1332). It stays in force on the record it was filed under.
  new Source("restricted_record_marks","patient_id::text||':'||version","set_at"),
  // The birth record of a baby who is a patient (V1242).
  new Source("maternity_newborns","newborn_id::text","born_at"),
  // A vaccine given to a child, and a weight or height measured (V1300).
  new Source("maternity_child_vaccines","record_id::text","recorded_at"),new Source("maternity_child_measurements","record_id::text","recorded_at"),
  // The check a nurse made of a dose's effect.
  new Source("medication_dose_effect_checks","effect_check_id::text","checked_at"),
  // The stability a nurse marked for the patient at handover.
  new Source("nursing_handover_stability_marks","mark_id::text","recorded_at"),
  // Ward checks chosen for this patient (with the reason) and each check recorded.
  new Source("nursing_ward_checks","check_id::text","added_at"),new Source("nursing_ward_check_entries","entry_id::text","recorded_at"),
  // What the hospital's former system held about the patient (V1697).
  new Source("former_clinical_records","record_id::text","loaded_at"));
 /** Notes and encounter events are visible one encounter at a time, so they are read per encounter of the patient. */
 static final Source ENCOUNTER=new Source("medicuria_longitudinal_events_quarantine","encounter_id::text||':'||revision","occurred_at");
 /**
  * Tables that name a patient but hold no separate record of care: identity rows, audit and command logs, outboxes, receipts, projections and expiring technical checks.
  * Waiting-room state is here too. consultation_queue_entries and consultation_held_requests say where a patient waits, in which state and for
  * which point; what was found or decided in the visit is in the triage case and the encounter, which are read above. consultation_queue_calls and
  * lab_patient_calls are call logs (who was called to which door, and whether they answered) with no clinical content. medicuria_triage_open_patients
  * is an index of patients who may have open triage work, rebuilt from the triage cases.
  */
 static final Set<String> NOT_RECORDS=Set.of("consultation_queue_entries","consultation_held_requests","consultation_queue_calls","lab_patient_calls","medicuria_triage_open_patients","allergy_list_state","encounter_worklist_index","note_signature_worklist_index","imaging_viewer_launches","medication_dose_checks","medication_release_tickets",
  "medicuria_longitudinal_cases_quarantine","medicuria_longitudinal_outbox_quarantine","medicuria_longitudinal_receipts_quarantine","medicuria_triage_secure_cases_quarantine",
  "medicuria_triage_secure_outbox_quarantine","medicuria_triage_secure_receipts_quarantine","patient_attribute_events","patient_demographic_history","patient_identity_events",
  "patient_identity_lookup","patient_identity_proof_revocations","patient_identity_proofs","patient_master_index","patient_provisional_reasons","patient_registration_audit","patient_registration_command_claim",
  "patient_registration_demographics","patient_safety_state","safety_command_audit","safety_revision_log",
  // A telephone call log (who was called, the outcome); no clinical content, like the other call logs.
  "consultation_patient_calls",
  // The list of patients in an emergency shift handover; the handover itself and the case hold the record.
  "emergency_shift_handover_patients",
  // A safety incident report: a governance record about an event, reviewed by the safety team, not a record of care.
  "incident_reports",
  // A queue of observation corrections waiting for a second person; the observation and its approved correction are the record.
  "observation_correction_queue",
  // The patient's portal care-team choice, mirrored from portal events (the portal holds the record), and the audit of chart openings
  // made while it was withdrawn: consent and audit, not records of care.
  "portal_care_team_choices","chart_openings_against_portal_choice",
  // Who opened a marked record and why (V1332): an access log, not a record of care.
  "restricted_record_openings",
  // The hospital's number of each record (V1380): identity. Both records keep their own number through a merge and its reversal.
  "patient_hospital_numbers",
  // When a triage case became an emergency (V1388): a copy of one mark of the triage case, read by the payment rule. The case is the record.
  "triage_emergency_changes");
 /** Services with their own database. Their records cannot be read here, so the preview names them and a person checks them. */
 static final List<String> OTHER_SERVICES=List.of("scheduling","operations","pharmacy","referrals","insurance","specialty","nutrition","portal","privacy");

 /**
  * Chart reads use these two pieces so that a record two people assigned after a reversal is shown with the patient it is about. The record itself keeps the
  * patient it was filed under. {@code table} must be a constant from {@link #RECORDS}; {@code ref} and {@code filed} are SQL expressions of the read's own row.
  * {@link #chartOwner} gives the patient the chart shows the record for. {@link #chartFiledUnder} lists the patients whose rows can belong to this chart and
  * takes the chart patient twice as parameters. A record merged into the chart patient belongs to the chart too: compare the owner with {@link #CHART}, which
  * takes the chart patient once (V1236). After a reversal the pointer is gone and so are its rows.
  */
 public static final String CHART="(SELECT patient_chart_records(?::uuid))";
 public static String chartOwner(String table,String ref,String filed){
  known(table);
  return "COALESCE((SELECT ra.assigned_patient_id FROM patient_reversal_items ra WHERE ra.status='ASSIGNED' AND ra.record_type='"+table+"' AND ra.record_ref="+ref
   +" AND ra.filed_patient_id="+filed+" ORDER BY ra.decided_at DESC LIMIT 1),"+filed+")";
 }
 public static String chartFiledUnder(String table){
  known(table);
  return "(SELECT patient_chart_records(?::uuid) UNION SELECT rf.filed_patient_id FROM patient_reversal_items rf WHERE rf.status='ASSIGNED' AND rf.record_type='"+table+"' AND rf.assigned_patient_id IN "+CHART+")";
 }
 private static void known(String table){if(RECORDS.stream().noneMatch(x->x.table().equals(table)))throw new IllegalArgumentException("not a patient record table");}

 public record Requested(boolean replayed,UUID requestId){}
 private record Item(String type,String ref,UUID filed,Timestamp at){}
 private record Basis(UUID merge,Timestamp mergedAt,UUID source,UUID target){}
 private record Impact(List<Item> ambiguous,String digest){}
 private final PatientIdentityJdbc db;
 public PatientMergeReversal(RegistrationJdbc.Connections connections){this(connections,MergedRecords.NONE);}
 public PatientMergeReversal(RegistrationJdbc.Connections connections,MergedRecords followers){db=new PatientIdentityJdbc(connections,followers);}

 private static Refused no(String code){return new Refused(code);}
 private static void scope(Connection c,UUID patient,UUID encounter) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.patient_id',?,true),set_config('app.encounter_id',?,true)")){
   s.setQueryTimeout(5);s.setString(1,patient.toString());s.setString(2,encounter==null?"":encounter.toString());s.executeQuery().close();
  }
 }
 private static void reversalOf(Connection c,String patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.merge_reversal_patient_id',?,true)")){s.setQueryTimeout(5);s.setString(1,patient);s.executeQuery().close();}
 }
 /** Every visit that any clinical table knows for this patient, because encounter diagnoses are readable one visit at a time only. */
 private static List<UUID> encounters(Connection c,UUID patient) throws SQLException {
  List<UUID> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT encounter_id FROM encounter_worklist_index WHERE patient_id=? UNION SELECT encounter_id FROM bed_assignments WHERE patient_id=?"
    +" UNION SELECT encounter_id FROM encounter_diagnoses WHERE patient_id=? UNION SELECT encounter_id FROM encounter_outcomes WHERE patient_id=?"
    +" UNION SELECT encounter_id FROM admission_consents WHERE patient_id=? UNION SELECT encounter_id FROM medication_orders WHERE patient_id=?"
    +" UNION SELECT encounter_id FROM lab_orders WHERE patient_id=? UNION SELECT encounter_id FROM imaging_requests WHERE patient_id=?")){
   s.setQueryTimeout(5);bind(s,patient,patient,patient,patient,patient,patient,patient,patient);
   try(ResultSet r=s.executeQuery()){while(r.next())if(r.getObject(1)!=null)out.add(r.getObject(1,UUID.class));}
  }
  return out;
 }
 private static void read(Connection c,Source x,UUID patient,Timestamp from,Timestamp until,List<Item> out) throws SQLException {
  // Table and column names come only from the constant list above.
  try(PreparedStatement s=c.prepareStatement("SELECT "+x.ref()+","+x.at()+" FROM "+x.table()+" WHERE patient_id=?"+(from==null?"":" AND "+x.at()+">=?")+(until==null?"":" AND "+x.at()+"<?"))){
   s.setQueryTimeout(10);int i=1;s.setObject(i++,patient);if(from!=null)s.setTimestamp(i++,from);if(until!=null)s.setTimestamp(i,until);
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(new Item(x.table(),r.getString(1),patient,r.getTimestamp(2)));}
  }
 }
 /** The records of one patient in a period. It narrows the connection's scope per visit, so the caller sets it again before its next read. */
 private static List<Item> collect(Connection c,UUID patient,Timestamp from,Timestamp until) throws SQLException {
  List<Item> out=new ArrayList<>();
  scope(c,patient,null);
  // R1210: every doctor's result reviews of this patient are readable here, for this read only; elsewhere a doctor sees their own.
  reversalOf(c,patient.toString());
  for(Source x:RECORDS)read(c,x,patient,from,until,out);
  reversalOf(c,"");
  for(UUID e:encounters(c,patient)){scope(c,patient,e);read(c,ENCOUNTER,patient,from,until,out);}
  return out;
 }
 /** What a reversal would touch, with a digest of it. The approver confirms that digest, so a record added in between makes the approval stale. */
 private static Impact impact(Connection c,Basis b,Master s,Master t) throws SQLException {
  List<Item> items=collect(c,b.source(),b.mergedAt(),null);items.addAll(collect(c,b.target(),b.mergedAt(),null));
  TreeSet<String> lines=new TreeSet<>();for(Item i:items)lines.add(i.type()+"|"+i.ref()+"|"+i.filed());
  try{
   MessageDigest d=MessageDigest.getInstance("SHA-256");
   d.update((b.merge()+"|"+b.source()+"|"+s.revision()+"|"+b.target()+"|"+t.revision()).getBytes(StandardCharsets.UTF_8));
   for(String l:lines)d.update(("\n"+l).getBytes(StandardCharsets.UTF_8));
   return new Impact(items,HexFormat.of().formatHex(d.digest()));
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /** The approved merge that is in force for this patient. A later merge of the surviving record has to be reversed first. */
 private Basis basis(Connection c,UUID source,Master s,Master t,UUID target) throws SQLException {
  if(!"MERGED".equals(s.status())||!target.equals(s.mergedInto()))throw no("not_merged");
  if("MERGED".equals(t.status()))throw no("survivor_merged_elsewhere");
  try(PreparedStatement q=c.prepareStatement("SELECT m.request_id,m.decided_at FROM patient_merge_requests m WHERE m.source_patient_id=? AND m.target_patient_id=? AND m.status='APPROVED'"
    +" AND NOT EXISTS(SELECT 1 FROM patient_unmerge_requests u WHERE u.tenant_id=m.tenant_id AND u.merge_request_id=m.request_id AND u.status='APPROVED')")){
   q.setQueryTimeout(5);bind(q,source,target);
   try(ResultSet r=q.executeQuery()){
    if(!r.next())throw no("not_merged");
    Basis b=new Basis(r.getObject(1,UUID.class),r.getTimestamp(2),source,target);
    if(r.next())throw no("unavailable"); // never guess between two merges
    return b;
   }
  }
 }
 private UUID survivor(Connection c,UUID source) throws SQLException {
  try(PreparedStatement q=c.prepareStatement("SELECT merged_into_patient_id FROM patient_master_index WHERE patient_id=?")){
   q.setQueryTimeout(5);q.setObject(1,source);
   try(ResultSet r=q.executeQuery()){if(!r.next())throw no("not_found");UUID t=r.getObject(1,UUID.class);if(t==null)throw no("not_merged");return t;}
  }
 }
 /** VERIFIED never downgrades and is only reached through a recorded verification, so that event decides what the patient returns to. */
 private static String restores(Connection c,UUID source) throws SQLException {
  try(PreparedStatement q=c.prepareStatement("SELECT 1 FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_VERIFIED' LIMIT 1")){
   q.setQueryTimeout(5);q.setObject(1,source);try(ResultSet r=q.executeQuery()){return r.next()?"VERIFIED":"PROVISIONAL";}
  }
 }
 private static List<Map<String,Object>> counts(List<Item> items){
  Map<String,Integer> n=new TreeMap<>();for(Item i:items)n.merge(i.type(),1,Integer::sum);
  List<Map<String,Object>> out=new ArrayList<>();n.forEach((k,v)->{Map<String,Object> m=new LinkedHashMap<>();m.put("recordType",k);m.put("count",v);out.add(m);});return out;
 }

 /** What a reversal would do, read now. Nothing changes. The digest must be sent with the proposal and, after a fresh preview, with the approval. */
 public Map<String,Object> preview(TrustedAccessContext a,UUID source){
  if(!a.capabilities().contains("patient:merge-decide"))need(a,"patient:merge-request");
  return db.tx(c->{
   UUID target=survivor(c,source);Master[] pair=db.lockPair(c,source,target);
   Basis b=basis(c,source,pair[0],pair[1],target);Impact i=impact(c,b,pair[0],pair[1]);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("sourcePatientId",source);out.put("targetPatientId",target);out.put("mergeRequestId",b.merge());out.put("mergedAt",b.mergedAt().toInstant());
   out.put("sourceRevision",pair[0].revision());out.put("targetRevision",pair[1].revision());out.put("restoreStatus",restores(c,source));
   out.put("returning",counts(collect(c,source,null,b.mergedAt())));out.put("ambiguous",counts(i.ambiguous()));out.put("ambiguousTotal",i.ambiguous().size());
   out.put("otherServices",OTHER_SERVICES);out.put("impactDigest",i.digest());
   return out;
  });
 }

 /** Proposes reversing the current merge, with evidence and the previewed impact. A rejected reversal can be proposed again; the rejected request stays as it is. */
 public Requested request(TrustedAccessContext a,UUID command,UUID requestId,UUID source,String evidenceRef,String impactDigest,Instant now){
  need(a,"patient:merge-request");evidence(evidenceRef);digest(impactDigest);
  return db.tx(c->{
   UUID target=null;Recorded done=null;
   // The earlier command names its own survivor: the patient may have been restored since.
   try(PreparedStatement q=c.prepareStatement("SELECT related_patient_id FROM patient_identity_events WHERE command_id=?")){
    q.setQueryTimeout(5);q.setObject(1,command);try(ResultSet r=q.executeQuery()){if(r.next())target=r.getObject(1,UUID.class);}
   }
   if(target==null)target=survivor(c,source);
   done=db.recorded(c,a,command,source,"UNMERGE_REQUESTED",null,evidenceRef,target);
   if(done!=null){
    try(PreparedStatement q=c.prepareStatement("SELECT request_id FROM patient_unmerge_requests WHERE source_patient_id=? AND target_patient_id=? AND requested_by=? AND evidence_ref=? AND impact_digest=? AND requested_at=?")){
     q.setQueryTimeout(5);bind(q,source,target,a.actorId(),evidenceRef,impactDigest);q.setTimestamp(6,done.at());
     try(ResultSet r=q.executeQuery()){if(!r.next())throw no("command_id_reused");UUID id=r.getObject(1,UUID.class);if(r.next())throw no("unavailable");return new Requested(true,id);}
    }
   }
   Master[] pair=db.lockPair(c,source,target);Basis b=basis(c,source,pair[0],pair[1],target);
   if(!impact(c,b,pair[0],pair[1]).digest().equals(impactDigest))throw no("stale_impact_preview");
   exec(c,"INSERT INTO patient_unmerge_requests (tenant_id,facility_id,request_id,merge_request_id,source_patient_id,target_patient_id,merged_revision,target_revision,impact_digest,restore_status,evidence_ref,requested_by,requested_at,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING')",
    a.tenantId(),a.facilityId(),requestId,b.merge(),source,target,pair[0].revision(),pair[1].revision(),impactDigest,restores(c,source),evidenceRef,a.actorId(),now);
   db.event(c,a,command,source,pair[0].revision(),"UNMERGE_REQUESTED",null,evidenceRef,target,now);
   db.outbox(c,a,source,pair[0].revision(),"patient.unmerge.requested",command);
   return new Requested(false,requestId);
  });
 }
 private static String digest(String d){if(d==null||!d.matches("[0-9a-f]{64}"))throw no("invalid_impact_digest");return d;}

 /** A different person decides. An approval needs the impact digest of a preview that still holds, and both patients at the versions of the proposal. */
 public Outcome decide(TrustedAccessContext a,UUID command,UUID requestId,boolean approve,String reasonCode,String impactDigest,Instant now){
  need(a,"patient:merge-decide");reason(reasonCode);if(approve)digest(impactDigest);
  return db.tx(c->{
   UUID source,target,requester;long mergedRev;Long targetRev;String restore;
   try(PreparedStatement q=c.prepareStatement("SELECT source_patient_id,target_patient_id,merged_revision,target_revision,requested_by,restore_status FROM patient_unmerge_requests WHERE request_id=?")){
    q.setQueryTimeout(5);q.setObject(1,requestId);
    try(ResultSet r=q.executeQuery()){
     if(!r.next())throw no("not_found");
     source=r.getObject(1,UUID.class);target=r.getObject(2,UUID.class);mergedRev=r.getLong(3);targetRev=(Long)r.getObject(4);requester=r.getObject(5,UUID.class);restore=r.getString(6);
    }
   }
   String kind=approve?"UNMERGE_APPROVED":"UNMERGE_REJECTED",status;Timestamp decidedAt;
   Recorded done=db.recorded(c,a,command,source,kind,reasonCode,null,target);
   try(PreparedStatement q=c.prepareStatement("SELECT status,decided_at FROM patient_unmerge_requests WHERE request_id=?")){
    q.setQueryTimeout(5);q.setObject(1,requestId);try(ResultSet r=q.executeQuery()){if(!r.next())throw no("not_found");status=r.getString(1);decidedAt=r.getTimestamp(2);}
   }
   if(done!=null){if(!done.at().equals(decidedAt))throw no("command_id_reused");return new Outcome(true,done.revision());}
   if(!"PENDING".equals(status))throw no("already_decided");
   if(requester.equals(a.actorId())&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.REGISTRATION_UNMERGE_SECOND_PERSON))throw no("maker_checker_same_person");
   Master[] pair=db.lockPair(c,source,target);Master s=pair[0],t=pair[1];Impact impact=null;
   if(approve){
    if(s.revision()!=mergedRev||targetRev==null||t.revision()!=targetRev)throw no("stale_merge_basis");
    impact=impact(c,basis(c,source,s,t,target),s,t);
    if(!impact.digest().equals(impactDigest))throw no("stale_impact_preview");
   }
   if(exec(c,"UPDATE patient_unmerge_requests SET status=?,decided_by=?,decided_at=?,decision_reason=?,approved_impact_digest=? WHERE request_id=? AND status='PENDING'",approve?"APPROVED":"REJECTED",a.actorId(),now,reasonCode,approve?impactDigest:null,requestId)!=1)throw no("already_decided");
   long rev=s.revision()+(approve?1:0);
   db.event(c,a,command,source,rev,kind,reasonCode,null,target,now);
   if(approve){
    if(exec(c,"UPDATE patient_master_index SET identity_status=?,merged_into_patient_id=NULL,revision=? WHERE patient_id=? AND revision=?",restore,rev,source,s.revision())!=1)throw no("stale_merge_basis");
    store(c,a,requestId,source,target,impact.ambiguous());
    // While merged, either record may have been used for the other person, so a proof of either no longer says who is who.
    PatientIdentityProofService.revokeOnIdentityChange(db,c,a,command,source,rev,"MERGE_REVERSED",now);
    PatientIdentityProofService.revokeOnIdentityChange(db,c,a,command,target,t.revision(),"MERGE_REVERSED",now);
   }
   // Each of the two patients keeps only what is their own from here on.
   if(approve){db.follow(c,a,command,target,source,now);db.follow(c,a,command,source,target,now);}
   if(approve)db.outbox(c,a,source,rev,"patient.unmerged",command,target);else db.outbox(c,a,source,rev,"patient.unmerge.rejected",command);
   return new Outcome(false,rev);
  });
 }
 private static void store(Connection c,TrustedAccessContext a,UUID request,UUID source,UUID target,List<Item> items) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_reversal_items(tenant_id,facility_id,item_id,unmerge_request_id,record_type,record_ref,filed_patient_id,recorded_at,source_patient_id,target_patient_id,status,version)"
    +" VALUES(?,?,?,?,?,?,?,?,?,?,'OPEN',1) ON CONFLICT (tenant_id,facility_id,unmerge_request_id,record_type,record_ref) DO NOTHING")){
   s.setQueryTimeout(30);
   for(Item i:items){bind(s,a.tenantId(),a.facilityId(),UUID.randomUUID(),request,i.type(),i.ref(),i.filed());s.setTimestamp(8,i.at());s.setObject(9,source);s.setObject(10,target);s.addBatch();}
   if(!items.isEmpty())s.executeBatch();
  }
 }

 /** Worklist rows matching a fixed condition. {@code where} is code, never text from a request. */
 static List<Map<String,Object>> items(Connection c,String where,Object... args) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT item_id,record_type,record_ref,recorded_at,filed_patient_id,source_patient_id,target_patient_id,status,version,assigned_patient_id,evidence_ref,proposed_by,decided_at"
    +" FROM patient_reversal_items WHERE "+where+" ORDER BY recorded_at,item_id LIMIT 200")){
   s.setQueryTimeout(5);bind(s,args);
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();m.put("itemId",r.getString(1));m.put("recordType",r.getString(2));m.put("recordRef",r.getString(3));m.put("recordedAt",instant(r,4));
    m.put("filedPatientId",r.getString(5));m.put("sourcePatientId",r.getString(6));m.put("targetPatientId",r.getString(7));m.put("status",r.getString(8));m.put("version",r.getLong(9));
    m.put("assignedPatientId",r.getString(10));m.put("evidenceRef",r.getString(11));m.put("proposedBy",r.getString(12));m.put("decidedAt",instant(r,13));out.add(m);
   }}
  }
  return out;
 }
 /** Records that still need a person to say who they are about, oldest first. A write that was in progress during the approval is picked up here. */
 public Map<String,Object> worklist(TrustedAccessContext a){
  if(!a.capabilities().contains("patient:merge-decide"))need(a,"patient:merge-request");
  return db.tx(c->{
   record Late(UUID request,UUID source,UUID target,Timestamp from,Timestamp until){}
   List<Late> recent=new ArrayList<>();
   try(PreparedStatement q=c.prepareStatement("SELECT u.request_id,u.source_patient_id,u.target_patient_id,m.decided_at,u.decided_at FROM patient_unmerge_requests u JOIN patient_merge_requests m ON m.tenant_id=u.tenant_id AND m.facility_id=u.facility_id AND m.request_id=u.merge_request_id"
     +" WHERE u.status='APPROVED' AND u.approved_impact_digest IS NOT NULL AND u.decided_at>clock_timestamp()-interval '1 hour' ORDER BY u.decided_at DESC LIMIT 20")){
    q.setQueryTimeout(5);try(ResultSet r=q.executeQuery()){while(r.next())recent.add(new Late(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getTimestamp(4),r.getTimestamp(5)));}
   }
   for(Late l:recent){List<Item> found=collect(c,l.source(),l.from(),l.until());found.addAll(collect(c,l.target(),l.from(),l.until()));store(c,a,l.request(),l.source(),l.target(),found);}
   Map<String,Object> out=new LinkedHashMap<>();
   try(PreparedStatement q=c.prepareStatement("SELECT count(*) FROM patient_reversal_items WHERE status<>'ASSIGNED'");ResultSet r=q.executeQuery()){r.next();out.put("total",r.getLong(1));}
   out.put("items",items(c,"status<>'ASSIGNED'"));return out;
  });
 }
 private record Row(UUID filed,UUID source,UUID target,String status,long version,UUID assigned,String evidence,UUID proposer,String type){}
 private static Row row(Connection c,UUID item) throws SQLException {
  // Not FOR UPDATE: an assigned item is readable but no longer updatable, and the version in the UPDATE decides between two people.
  try(PreparedStatement s=c.prepareStatement("SELECT filed_patient_id,source_patient_id,target_patient_id,status,version,assigned_patient_id,evidence_ref,proposed_by,record_type FROM patient_reversal_items WHERE item_id=?")){
   s.setQueryTimeout(5);s.setObject(1,item);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw no("not_found");
    return new Row(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getLong(5),r.getObject(6,UUID.class),r.getString(7),r.getObject(8,UUID.class),r.getString(9));}
  }
 }
 /** The event id names the item and its version, so a command id reused for another item is refused. */
 private static UUID eventId(UUID command,UUID item,long version){return UUID.nameUUIDFromBytes((command+"|"+item+"|"+version).getBytes(StandardCharsets.UTF_8));}
 private static Outcome replayed(Connection c,UUID command,UUID item,long version) throws SQLException {
  try(PreparedStatement q=c.prepareStatement("SELECT 1 FROM patient_identity_events WHERE command_id=? AND event_id=?")){
   q.setQueryTimeout(5);bind(q,command,eventId(command,item,version));try(ResultSet r=q.executeQuery()){if(!r.next())throw no("command_id_reused");}
  }
  return new Outcome(true,version+1);
 }
 /** Proposes which of the two patients one record is about. */
 public Outcome propose(TrustedAccessContext a,UUID command,UUID item,long expectedVersion,UUID patient,String evidenceRef,Instant now){
  need(a,"patient:merge-request");evidence(evidenceRef);Objects.requireNonNull(patient);
  return db.tx(c->{
   Row r=row(c,item);
   if(!patient.equals(r.source())&&!patient.equals(r.target()))throw no("not_a_party");
   if(db.recorded(c,a,command,r.filed(),"ATTRIBUTION_PROPOSED",null,evidenceRef,patient)!=null)return replayed(c,command,item,expectedVersion);
   r=row(c,item);
   if(!"OPEN".equals(r.status())||r.version()!=expectedVersion)throw no("stale_revision");
   Master m=db.lock(c,r.filed());
   if(exec(c,"UPDATE patient_reversal_items SET status='PROPOSED',version=version+1,assigned_patient_id=?,evidence_ref=?,proposed_by=?,proposed_at=? WHERE item_id=? AND version=? AND status='OPEN'",patient,evidenceRef,a.actorId(),now,item,expectedVersion)!=1)throw no("stale_revision");
   db.event(c,a,eventId(command,item,expectedVersion),command,r.filed(),m.revision(),"ATTRIBUTION_PROPOSED",null,evidenceRef,patient,now);
   db.outbox(c,a,r.filed(),m.revision(),"patient.record.attribution_proposed",command);
   return new Outcome(false,expectedVersion+1);
  });
 }
 /** A different person (rule registration.unmerge_second_person) confirms the attribution, or returns the record to the open list. */
 public Outcome confirm(TrustedAccessContext a,UUID command,UUID item,long expectedVersion,boolean approve,String reasonCode,Instant now){
  need(a,"patient:merge-decide");reason(reasonCode);
  return db.tx(c->{
   Row r=row(c,item);String kind=approve?"ATTRIBUTION_APPROVED":"ATTRIBUTION_REJECTED";
   Recorded done=prior(c,a,command,r,kind,reasonCode);
   if(done!=null)return replayed(c,command,item,expectedVersion);
   r=row(c,item);
   if(!"PROPOSED".equals(r.status())||r.version()!=expectedVersion)throw no("stale_revision");
   if(a.actorId().equals(r.proposer())&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.REGISTRATION_UNMERGE_SECOND_PERSON))throw no("maker_checker_same_person");
   Master m=db.lock(c,r.filed());
   int n=approve?exec(c,"UPDATE patient_reversal_items SET status='ASSIGNED',version=version+1,decided_by=?,decided_at=? WHERE item_id=? AND version=? AND status='PROPOSED'",a.actorId(),now,item,expectedVersion)
    :exec(c,"UPDATE patient_reversal_items SET status='OPEN',version=version+1,assigned_patient_id=NULL,evidence_ref=NULL,proposed_by=NULL,proposed_at=NULL WHERE item_id=? AND version=? AND status='PROPOSED'",item,expectedVersion);
   if(n!=1)throw no("stale_revision");
   db.event(c,a,eventId(command,item,expectedVersion),command,r.filed(),m.revision(),kind,reasonCode,null,r.assigned(),now);
   if(approve&&r.assigned()!=null&&!r.assigned().equals(r.filed())&&r.type().equals("allergy_intolerance_versions")){
    db.follow(c,a,command,r.assigned(),r.filed(),now);db.follow(c,a,command,r.filed(),r.assigned(),now);
   }
   db.outbox(c,a,r.filed(),m.revision(),approve?"patient.record.attribution_approved":"patient.record.attribution_rejected",command);
   return new Outcome(false,expectedVersion+1);
  });
 }
 /** After a rejection the item no longer names the proposed patient, so the retry takes it from its own recorded event. */
 private Recorded prior(Connection c,TrustedAccessContext a,UUID command,Row r,String kind,String reasonCode) throws SQLException {
  UUID related=r.assigned();
  try(PreparedStatement q=c.prepareStatement("SELECT related_patient_id FROM patient_identity_events WHERE command_id=?")){
   q.setQueryTimeout(5);q.setObject(1,command);try(ResultSet x=q.executeQuery()){if(x.next())related=x.getObject(1,UUID.class);}
  }
  return db.recorded(c,a,command,r.filed(),kind,reasonCode,null,related);
 }
}
