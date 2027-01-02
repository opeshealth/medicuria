package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.api.StayEnding;
import org.medicuria.facility.api.StayReads;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.registration.PatientIdentityJdbc;
import org.medicuria.registration.api.DeathMarks;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M04 admission / discharge / transfer workflow data on PostgreSQL (V040-V042), next to the bed authority (V024):
 * ward privilege grants, admission consent evidence, maker-checker encounter outcomes (discharged, left against advice, deceased, admission
 * cancelled as DISTINCT states) and the scoped census / throughput / length-of-stay projections.
 *
 * Fail-closed by construction: nothing here decides clinical eligibility. Outcomes are proposed by one actor and confirmed by a different actor
 * holding the matching capability (death has its own), they bind to the case aggregate through {@link EncounterAdmissionGateway} (no gateway, no
 * outcome), and a confirmed outcome ends the active bed stay in the same transaction. Scope comes only from the bound connection / verified identity.
 */
public final class AdtWorkflowJdbc {
 public static final Set<String> OUTCOMES=Set.of("DISCHARGED","LEFT_AGAINST_ADVICE","DECEASED","ADMISSION_CANCELLED","ABSCONDED","TRANSFERRED_OUT");
 private static final Set<String> PRIVILEGES=Set.of("ADMIT","TRANSFER","DISCHARGE");
 private static final Set<String> DECISIONS=Set.of("GRANTED","REFUSED","WITHDRAWN");
 private static final Set<String> BASES=Set.of("PATIENT","LEGAL_REPRESENTATIVE");
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 _./:#-]{2,199}$");
 public record Outcome(UUID outcomeId,UUID encounterId,String outcome,String status,boolean replayed){}

 private final BedOccupancyJdbc.Connections connections;private final EncounterAdmissionGateway gateway;private final BedOccupancyJdbc beds;private final GatedPlacementGuard.PatientGate patients;
 /** The M01 patient gate is mandatory: consent and outcome intake refuse a merged, unknown or out-of-scope patient before anything is written. */
 public AdtWorkflowJdbc(BedOccupancyJdbc.Connections connections,EncounterAdmissionGateway gateway,GatedPlacementGuard.PatientGate patients){
  this.connections=Objects.requireNonNull(connections);this.gateway=Objects.requireNonNull(gateway);this.patients=Objects.requireNonNull(patients,"patient gate required");this.beds=new BedOccupancyJdbc(connections);
 }

 private DischargePaymentClearance billing=DischargePaymentClearance.UNCONFIGURED;
 /** Who answers for billing at the last step of a discharge (V1231). Without it billing counts as not answering. */
 AdtWorkflowJdbc dischargePayment(DischargePaymentClearance clearance){this.billing=Objects.requireNonNull(clearance);return this;}

 private StayEnding stay=StayEnding.NONE;
 /** What ends with the stay, in the same transaction: the medicine orders and the visit. */
 AdtWorkflowJdbc stay(StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}

 private org.medicuria.facility.api.OpenLabour labour=org.medicuria.facility.api.OpenLabour.UNKNOWN;
 /** Who says that a woman is in labour, so that maternity staff may name the ward asked for her. */
 AdtWorkflowJdbc openLabour(org.medicuria.facility.api.OpenLabour reads){this.labour=Objects.requireNonNull(reads);return this;}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new BedOccupancyJdbc.Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(BedOccupancyJdbc.Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new BedOccupancyJdbc.Refused(map(e));}
   catch(RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new BedOccupancyJdbc.Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();String msg=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(msg.contains("\"encounter_one_live_outcome\""))return "outcome_exists";
   if(msg.contains("\"ward_staff_one_live_grant\""))return "grant_exists";
   return "conflict";
  }
  return switch(state){case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new BedOccupancyJdbc.Refused("permission_denied");}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID aggregate,long revision,String type,UUID correlation) throws SQLException {
  outbox(c,a,"encounter_outcome",aggregate,revision,type,correlation);
 }
 private static void outbox(Connection c,TrustedAccessContext a,String kind,UUID aggregate,long revision,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),kind,aggregate,revision,type,correlation);
 }
 /**
  * M01 identity gate for intake. The gate answers on its own connection, so the row is then re-read here under FOR SHARE: a merge that commits after the gate
  * answered is seen and refused, and a merge that starts later waits for this transaction. Another facility or tenant is not_found, the same as an unknown patient.
  */
 private void patientUsable(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  try{patients.requireActive(a,patient);}
  catch(PatientIdentityJdbc.Refused r){
   throw new BedOccupancyJdbc.Refused(switch(r.code()){case "patient_merged","permission_denied"->r.code();case "patient_not_found"->"not_found";default->"unavailable";});
  }
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status,merged_into_patient_id FROM patient_master_index WHERE patient_id=? FOR SHARE")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");if("MERGED".equals(r.getString(1))||r.getObject(2)!=null)throw new BedOccupancyJdbc.Refused("patient_merged");}
  }
 }
 private EncounterAdmissionGateway.AdmissionFacts facts(TrustedAccessContext a,UUID encounter,UUID patient){
  EncounterAdmissionGateway.AdmissionFacts f;
  try{f=gateway.admissionOf(a,encounter,patient).orElse(null);}catch(RuntimeException e){throw new BedOccupancyJdbc.Refused("unavailable");}
  if(f==null)throw new BedOccupancyJdbc.Refused("encounter_unverified");
  if(!encounter.equals(f.encounterId())||!patient.equals(f.patientId()))throw new BedOccupancyJdbc.Refused("encounter_patient_mismatch");
  return f;
 }

 // ---------------------------------------------------------------- ward privilege grants
 /** Grants a ward privilege to another staff member (never to oneself). Requires bed:manage. */
 public UUID grantWardPrivilege(TrustedAccessContext a,UUID ward,UUID staff,String privilege,Instant validUntil,Instant now){
  need(a,"bed:manage");
  if(staff==null||!PRIVILEGES.contains(privilege)||(validUntil!=null&&!validUntil.isAfter(now)))throw new BedOccupancyJdbc.Refused("invalid_input");
  if(a.actorId().equals(staff))throw new BedOccupancyJdbc.Refused("self_grant_refused");
  UUID id=UUID.randomUUID();
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT status FROM ward_units WHERE ward_id=? FOR SHARE")){
    s.setQueryTimeout(5);s.setObject(1,ward);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");if(!"ACTIVE".equals(r.getString(1)))throw new BedOccupancyJdbc.Refused("ward_closed");}
   }
   exec(c,"INSERT INTO ward_staff_grants (tenant_id,facility_id,grant_id,ward_id,staff_id,privilege,granted_by,granted_at,valid_until) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,ward,staff,privilege,a.actorId(),now,validUntil);
   FacilityAudit.done(c,a,null,"M04","ward.privilege_granted",id);
   return id;
  });
 }
 /** Ends a person's right to place patients in a ward. Needs bed:manage. The grant row stays with who ended it and when; the audit row is written with it. */
 public void revokeWardPrivilege(TrustedAccessContext a,UUID grant,Instant now){
  need(a,"bed:manage");
  tx(c->{
   if(exec(c,"UPDATE ward_staff_grants SET revoked_by=?,revoked_at=? WHERE grant_id=? AND revoked_at IS NULL",a.actorId(),now,grant)!=1){
    try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM ward_staff_grants WHERE grant_id=?")){
     s.setQueryTimeout(5);s.setObject(1,grant);
     try(ResultSet r=s.executeQuery()){throw new BedOccupancyJdbc.Refused(r.next()?"already_revoked":"not_found");}
    }
   }
   FacilityAudit.done(c,a,null,"M04","ward.privilege_revoked",grant);
   return null;
  });
 }
 public List<Map<String,Object>> wardGrants(TrustedAccessContext a,UUID ward){
  need(a,"bed:manage");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT grant_id,staff_id,privilege,granted_by,granted_at,valid_until,revoked_at FROM ward_staff_grants WHERE ward_id=? ORDER BY granted_at,grant_id")){
    s.setQueryTimeout(5);s.setObject(1,ward);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("grantId",r.getString(1));m.put("staffId",r.getString(2));m.put("privilege",r.getString(3));m.put("grantedBy",r.getString(4));
     m.put("grantedAt",r.getTimestamp(5).toInstant().toString());m.put("validUntil",r.getTimestamp(6)==null?null:r.getTimestamp(6).toInstant().toString());
     m.put("revokedAt",r.getTimestamp(7)==null?null:r.getTimestamp(7).toInstant().toString());out.add(m);
    }}
   }
   return out;
  });
 }

 // ---------------------------------------------------------------- admission consent evidence
 /** Appends consent evidence (a reference to the consent record, not its content). Replay-safe by command id. Returns true if this was a replay. */
 public boolean recordConsent(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,String decision,String basis,String evidenceRef,Instant now){
  need(a,"adt:consent:record");
  if(command==null||encounter==null||patient==null||!DECISIONS.contains(decision)||!BASES.contains(basis)||evidenceRef==null||!REF.matcher(evidenceRef).matches())throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,patient_id,decision FROM admission_consents WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(1,UUID.class))||!patient.equals(r.getObject(2,UUID.class))||!decision.equals(r.getString(3)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return true;}}
   }
   patientUsable(c,a,patient);
   facts(a,encounter,patient);
   exec(c,"INSERT INTO admission_consents (tenant_id,facility_id,consent_id,command_id,encounter_id,patient_id,decision,basis,evidence_ref,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),command,encounter,patient,decision,basis,evidenceRef.strip(),a.actorId(),now);
   FacilityAudit.done(c,a,patient,"M04","admission.consent_recorded",command);
   return false;
  });
 }
 /** The newest consent evidence of the visit. Needs bed:read. */
 public Map<String,Object> consentStatus(TrustedAccessContext a,UUID encounter){
  need(a,"bed:read");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT decision,basis,recorded_at,patient_id FROM admission_consents WHERE encounter_id=? ORDER BY seq DESC LIMIT 1")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
     Map<String,Object> m=new LinkedHashMap<>();m.put("decision",r.getString(1));m.put("basis",r.getString(2));m.put("recordedAt",r.getTimestamp(3).toInstant().toString());m.put("patientId",r.getString(4));return m;
    }
   }
  });
 }

 // ---------------------------------------------------------------- admission requests waiting for a bed (V1163)
 public record RequestRecorded(long revision,boolean replayed){}
 /**
  * Keeps the ward asked and the reason next to an admission request (drawn doctor form "Admit a patient": Ward, Reason), so that the admissions
  * desk and the ward can read them. The request itself is the encounter command {@code encounter.request_admission}; nothing is approved here.
  * Refused when the visit is closed or no admission was requested. Append-only revisions; the same command id with the same content is a replay.
  */
 public RequestRecorded recordAdmissionRequest(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID wardAsked,String reason,Instant now){
  // The right the admission request itself needs. Maternity staff may do it for a woman in labour: checked below, in the transaction.
  boolean forLabour=!a.capabilities().contains("encounter.write")&&a.capabilities().contains("maternity:write");
  if(!forLabour)need(a,"encounter.write");
  String why=reason==null?"":reason.strip();
  if(command==null||encounter==null||patient==null||why.isEmpty()||why.length()>1000||why.chars().anyMatch(ch->ch<32&&ch!='\n'))throw new BedOccupancyJdbc.Refused("invalid_input");
  String digest=sha256Hex(encounter+"|"+patient+"|"+wardAsked+"|"+why);
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT revision,content_digest,recorded_by FROM admission_request_details WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!digest.equals(r.getString(2))||!a.actorId().equals(r.getObject(3,UUID.class)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return new RequestRecorded(r.getLong(1),true);}}
   }
   patientUsable(c,a,patient);
   if(forLabour&&!labour.of(c,a.tenantId(),a.facilityId(),patient))throw new BedOccupancyJdbc.Refused("permission_denied");
   var f=facts(a,encounter,patient);
   if(f.stage()!=Stage.ACTIVE)throw new BedOccupancyJdbc.Refused("encounter_closed");
   if(!f.admissionApproved()){
    // Not approved yet: the worklist index (written with the case) says whether an admission was asked for.
    try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM encounter_worklist_index WHERE encounter_id=? AND patient_id=? AND admission_awaiting_approval")){
     s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,patient);
     try(ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("admission_not_requested");}
    }
   }
   if(wardAsked!=null)try(PreparedStatement s=c.prepareStatement("SELECT status FROM ward_units WHERE ward_id=?")){
    s.setQueryTimeout(5);s.setObject(1,wardAsked);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");if(!"ACTIVE".equals(r.getString(1)))throw new BedOccupancyJdbc.Refused("ward_closed");}
   }
   long revision;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(revision),0)+1 FROM admission_request_details WHERE encounter_id=?")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){r.next();revision=r.getLong(1);}
   }
   exec(c,"INSERT INTO admission_request_details (tenant_id,facility_id,encounter_id,revision,command_id,patient_id,ward_asked_id,reason,content_digest,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),encounter,(int)revision,command,patient,wardAsked,why,digest,a.actorId(),now);
   outbox(c,a,"admission_request",encounter,revision,"admission.request_recorded",command);
   FacilityAudit.done(c,a,patient,"M04","admission.request_recorded",command);
   return new RequestRecorded(revision,false);
  });
 }
 /**
  * The drawn list "Waiting for a bed" (14-wards-maternity.html: Patient, Ward asked, Reason), oldest first, at most 100: admissions requested and
  * not yet approved, and approved ones whose patient has not been given a bed. Readers of the encounter worklist or of the beds, and only patients
  * in the reader's care scope, as on the worklist. An approved request made before V1163 has no row here, so it is not listed after its approval.
  */
 public Map<String,Object> admissionRequests(TrustedAccessContext a){
  if(!a.capabilities().contains("encounter.worklist"))need(a,"bed:read");
  return tx(c->{
   List<Map<String,Object>> items=new ArrayList<>();boolean truncated=false;
   Map<String,Object> out=new LinkedHashMap<>();
   boolean second=WorkflowRules.on(c,a,WorkflowRule.ENCOUNTER_ADMISSION_SECOND_PERSON);
   if(!a.permittedPatientIds().isEmpty())try(PreparedStatement s=c.prepareStatement("SELECT i.encounter_id,i.patient_id,i.admission_awaiting_approval,d.ward_asked_id,w.ward_name,d.reason,d.recorded_at,d.recorded_by "
     +"FROM encounter_worklist_index i LEFT JOIN LATERAL (SELECT x.ward_asked_id,x.reason,x.recorded_at,x.recorded_by FROM admission_request_details x "
     +"WHERE x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.encounter_id=i.encounter_id ORDER BY x.revision DESC LIMIT 1) d ON true "
     +"LEFT JOIN ward_units w ON w.tenant_id=i.tenant_id AND w.facility_id=i.facility_id AND w.ward_id=d.ward_asked_id "
     +"WHERE i.tenant_id=? AND i.facility_id=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("i.patient_id",a.permittedPatientIds())+" AND i.stage='ACTIVE' AND (i.admission_awaiting_approval OR d.recorded_at IS NOT NULL) "
     // a stay that holds or held a bed is no longer waiting; a bed given by mistake does not count
     +"AND NOT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id=i.tenant_id AND b.facility_id=i.facility_id AND b.encounter_id=i.encounter_id AND (b.released_at IS NULL OR b.release_reason<>'ASSIGNED_IN_ERROR')) "
     +"AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.encounter_id=i.encounter_id AND o.status='CONFIRMED') "
     +"ORDER BY COALESCE(d.recorded_at,i.updated_at),i.encounter_id LIMIT 101")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setArray(3,org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(items.size()==100){truncated=true;break;}
     Map<String,Object> m=new LinkedHashMap<>();m.put("encounterId",r.getString(1));m.put("patientId",r.getString(2));
     m.put("state",r.getBoolean(3)?"AWAITING_APPROVAL":"WAITING_FOR_BED");m.put("wardAskedId",r.getString(4));m.put("wardAsked",r.getString(5));m.put("reason",r.getString(6));
     m.put("requestedAt",r.getTimestamp(7)==null?null:r.getTimestamp(7).toInstant().toString());
     // ownRequest: somebody else must approve it, so it is false when no second person is needed.
     m.put("ownRequest",second&&a.actorId().equals(r.getObject(8,UUID.class)));items.add(m);
    }}
   }
   out.put("items",items);out.put("truncated",truncated);return out;
  });
 }

 // ---------------------------------------------------------------- the doctor's round of the day (V1176)
 public record RoundRecorded(UUID roundId,boolean replayed){}
 /**
  * A doctor saved a ward round note on this stay (2-doctor.html, Inpatients "Save ward round"). Names the note only; the text stays in the case.
  * Needs encounter.write (the note itself needs it) and medication:prescribe, the right that marks a prescriber here as in StayDetails.
  */
 public RoundRecorded recordDoctorRound(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID note,Instant now){
  need(a,"encounter.write");need(a,"medication:prescribe");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT round_id,encounter_id,patient_id,note_id,recorded_by FROM ward_doctor_rounds WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(2,UUID.class))||!patient.equals(r.getObject(3,UUID.class))||!note.equals(r.getObject(4,UUID.class))||!a.actorId().equals(r.getObject(5,UUID.class)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return new RoundRecorded(r.getObject(1,UUID.class),true);}}
   }
   patientUsable(c,a,patient);
   var f=facts(a,encounter,patient);
   if(f.stage()!=Stage.ACTIVE&&f.stage()!=Stage.DISCHARGE_PLANNED&&!(f.stage()==Stage.DISCHARGED&&bedHeld(c,a,encounter)))throw new BedOccupancyJdbc.Refused("encounter_closed");
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO ward_doctor_rounds (tenant_id,facility_id,round_id,command_id,encounter_id,patient_id,note_id,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,encounter,patient,note,a.actorId(),now);
   outbox(c,a,"ward_doctor_round",id,1,"ward.doctor_round_recorded",command);
   FacilityAudit.done(c,a,patient,"M04","ward.doctor_round_recorded",command);
   return new RoundRecorded(id,false);
  });
 }
 /**
  * When a doctor last saw each of the caller's own stays: the newest saved ward round note, or a physician or multidisciplinary round recorded
  * at the bed (V481) by the doctor responsible for the stay: what a nurse writes there never takes the patient off the doctor's list. lastDoctorRoundAt is null when there is none. The reader decides what "today" is, in the hospital's time zone. Same
  * right and care scope as the worklist "My patients". truncated says when there are more than 500 stays.
  */
 public Map<String,Object> doctorRounds(TrustedAccessContext a){
  need(a,"encounter.worklist");
  return tx(c->{
   List<Map<String,Object>> items=new ArrayList<>();boolean truncated=false;
   if(!a.permittedPatientIds().isEmpty())try(PreparedStatement s=c.prepareStatement("SELECT i.encounter_id,GREATEST("
     +"(SELECT max(d.recorded_at) FROM ward_doctor_rounds d WHERE d.tenant_id=i.tenant_id AND d.facility_id=i.facility_id AND d.encounter_id=i.encounter_id),"
     +"(SELECT max(w.recorded_at) FROM ward_rounds w WHERE w.tenant_id=i.tenant_id AND w.facility_id=i.facility_id AND w.encounter_id=i.encounter_id AND w.round_type IN ('PHYSICIAN_ROUND','MULTIDISCIPLINARY') AND w.recorded_by=i.responsible_clinician)) "
     +"FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("i.patient_id",a.permittedPatientIds())+" AND i.stage IN ('ACTIVE','DISCHARGE_PLANNED') "
     +"AND (i.responsible_clinician=? OR ?::uuid=ANY(i.care_team)) ORDER BY i.encounter_id LIMIT 501")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setArray(3,org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()));s.setObject(4,a.actorId());s.setObject(5,a.actorId());
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(items.size()==500){truncated=true;break;}
     Map<String,Object> m=new LinkedHashMap<>();m.put("encounterId",r.getString(1));m.put("lastDoctorRoundAt",r.getTimestamp(2)==null?null:r.getTimestamp(2).toInstant().toString());items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("truncated",truncated);return out;
  });
 }

 // ---------------------------------------------------------------- encounter outcomes (maker-checker)
 private static String releaseReasonFor(String outcome){
  return switch(outcome){case "DECEASED"->"DECEASED";case "ADMISSION_CANCELLED"->"ASSIGNED_IN_ERROR";case "ABSCONDED","TRANSFERRED_OUT"->outcome;default->"DISCHARGED";};
 }
 private static boolean bedHeld(Connection c,TrustedAccessContext a,UUID encounter)throws SQLException{return StayReads.now(c,a.tenantId(),a.facilityId(),encounter).inBed();}
 private static boolean deathRecorded(Connection c,TrustedAccessContext a,UUID encounter)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM death_confirmations WHERE tenant_id=? AND facility_id=? AND encounter_id=? LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,encounter);
   try(ResultSet r=s.executeQuery()){return r.next();}
  }
 }
 /** What happened later replaces a proposal that waits: a death replaces every other one, anything else only a discharge. */
 private void withdrawWaiting(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,boolean death,Instant now)throws SQLException{
  UUID waiting=null;
  try(PreparedStatement s=c.prepareStatement("SELECT outcome_id FROM encounter_outcomes WHERE encounter_id=? AND status='PROPOSED' AND "+(death?"outcome<>'DECEASED'":"outcome='DISCHARGED'")+" FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,encounter);
   try(ResultSet r=s.executeQuery()){if(r.next())waiting=r.getObject(1,UUID.class);}
  }
  if(waiting==null)return;
  if(exec(c,"UPDATE encounter_outcomes SET status='WITHDRAWN',withdrawn_by=?,withdrawn_at=? WHERE outcome_id=? AND status='PROPOSED'",a.actorId(),now,waiting)!=1)throw new BedOccupancyJdbc.Refused("outcome_final");
  outbox(c,a,waiting,2,"outcome.withdrawn",UUID.randomUUID());
  FacilityAudit.done(c,a,patient,"M04","outcome.withdrawn",waiting);
 }
 /** Details an outcome needs: who left without telling anyone (last seen, who was told), or the receiving hospital or referral number. */
 public record OutcomeDetails(Instant lastSeenAt,String told,String destination){
  public static final OutcomeDetails NONE=new OutcomeDetails(null,null,null);
  boolean fits(String outcome,Instant now){
   return switch(outcome){
    case "ABSCONDED"->lastSeenAt!=null&&!lastSeenAt.isAfter(now)&&line(told)&&destination==null;
    case "TRANSFERRED_OUT"->line(destination)&&lastSeenAt==null&&told==null;
    default->lastSeenAt==null&&told==null&&destination==null;
   };
  }
  private static boolean line(String v){return v!=null&&v.strip().length()>=2&&v.strip().length()<=200&&v.chars().noneMatch(ch->ch<32);}
 }
 public Outcome proposeOutcome(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,String outcome,String reason,Instant now){return proposeOutcome(a,command,encounter,patient,outcome,reason,OutcomeDetails.NONE,now);}
 /**
  * Proposes an outcome. Binds to the case aggregate: DISCHARGED needs the aggregate to be DISCHARGED with the discharge authorised; the others need an open
  * encounter, or a patient who is still in the bed after the discharge was signed. A recorded death can always be closed with DECEASED.
  */
 public Outcome proposeOutcome(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,String outcome,String reason,OutcomeDetails details,Instant now){
  // The nurse finds the empty bed: "left without telling anyone" is an observation, not a decision. It still waits for its confirmation.
  if(!("ABSCONDED".equals(outcome)&&(a.capabilities().contains("nursing_task:write")||a.capabilities().contains("adt:outcome:confirm"))))need(a,"adt:outcome:propose");
  if(command==null||encounter==null||patient==null||outcome==null||!OUTCOMES.contains(outcome)||reason==null||reason.strip().length()<3||reason.length()>500||details==null||!details.fits(outcome,now))throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT outcome_id,encounter_id,outcome,status FROM encounter_outcomes WHERE propose_command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(2,UUID.class))||!outcome.equals(r.getString(3)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return new Outcome(r.getObject(1,UUID.class),encounter,outcome,r.getString(4),true);}}
   }
   patientUsable(c,a,patient);
   var f=facts(a,encounter,patient);
   if(outcome.equals("DISCHARGED")){
    if(f.stage()!=Stage.DISCHARGED||!f.dischargeAuthorized())throw new BedOccupancyJdbc.Refused("discharge_not_authorized");
   }else{
    boolean death=outcome.equals("DECEASED");
    if(f.stage()==Stage.DISCHARGED&&!(!outcome.equals("ADMISSION_CANCELLED")&&bedHeld(c,a,encounter)||death&&deathRecorded(c,a,encounter)))throw new BedOccupancyJdbc.Refused("encounter_closed");
    if(death||f.stage()==Stage.DISCHARGED)withdrawWaiting(c,a,encounter,patient,death,now);
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO encounter_outcomes (tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,last_seen_at,told,destination) VALUES (?,?,?,?,?,?,?,'PROPOSED',?,?,?,?::timestamptz,?,?)",
    a.tenantId(),a.facilityId(),id,encounter,patient,outcome,reason.strip(),command,a.actorId(),now,details.lastSeenAt()==null?null:details.lastSeenAt().toString(),strip(details.told()),strip(details.destination()));
   outbox(c,a,id,1,"outcome.proposed",command);
   FacilityAudit.done(c,a,patient,"M04","outcome.proposed",command);
   return new Outcome(id,encounter,outcome,"PROPOSED",false);
  });
 }
 /** A different actor confirms; the active bed stay (if any) ends in the same transaction. Replaying the same confirm command returns the same outcome. */
 public Outcome confirmOutcome(TrustedAccessContext a,UUID command,UUID outcomeId,Instant now){return confirmOutcome(a,command,outcomeId,null,now);}
 /** As above. When it would free the bed of a patient who leaves alive, it waits for the cashier unless {@code without} gives a ground that is allowed; the outcome then stays PROPOSED. */
 Outcome confirmOutcome(TrustedAccessContext a,UUID command,UUID outcomeId,DischargePaymentCheck.Without without,Instant now){
  need(a,"adt:outcome:confirm");
  if(command==null||outcomeId==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  DischargePaymentCheck.Decision payment=payment(a,outcomeId,without);
  UUID[] ended={null};
  Outcome done=tx(c->{
   UUID encounter;String outcome;String status;UUID proposer;UUID confirmCommand;
   // Plain read first: the update policy only exposes PROPOSED rows to a locking read, so a replay of an already confirmed command must not lock.
   for(boolean lock:new boolean[]{false,true}){
    try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,outcome,status,proposed_by,confirm_command_id FROM encounter_outcomes WHERE outcome_id=?"+(lock?" FOR UPDATE":""))){
     s.setQueryTimeout(5);s.setObject(1,outcomeId);
     try(ResultSet r=s.executeQuery()){
      if(!r.next()){
       if(lock)throw new BedOccupancyJdbc.Refused("outcome_final"); // settled by a concurrent transaction between the two reads
       throw new BedOccupancyJdbc.Refused("not_found");
      }
      encounter=r.getObject(1,UUID.class);outcome=r.getString(2);status=r.getString(3);proposer=r.getObject(4,UUID.class);confirmCommand=r.getObject(5,UUID.class);
     }
    }
    if(command.equals(confirmCommand)&&"CONFIRMED".equals(status))return new Outcome(outcomeId,encounter,outcome,status,true);
    if(!"PROPOSED".equals(status))throw new BedOccupancyJdbc.Refused("outcome_final");
    if(lock)return settle(c,a,command,outcomeId,encounter,outcome,proposer,payment,ended,now);
   }
   throw new BedOccupancyJdbc.Refused("unavailable");
  });
  if(ended[0]!=null)stay.afterCommit(a,ended[0]);
  return done;
 }
 private static final String IN_BED="EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id=o.tenant_id AND b.facility_id=o.facility_id AND b.encounter_id=o.encounter_id AND b.released_at IS NULL)";
 /** The outcome would free a bed and has to ask billing: the patient leaves alive (one who left without telling anyone never waits, the debt stays owed), or the admission is cancelled although care was recorded on the ward. */
 private static final String ASKS="("+IN_BED+" AND (o.outcome IN ('DISCHARGED','LEFT_AGAINST_ADVICE','TRANSFERRED_OUT') OR o.outcome='ADMISSION_CANCELLED' AND "+DischargePaymentCheck.care("o")+"))";
 /** What billing says before this outcome frees a bed; null when nothing has to be asked: rule off, a death, an admission cancelled before any care, no bed, or a confirmation refused anyway. */
 private DischargePaymentCheck.Decision payment(TrustedAccessContext a,UUID outcomeId,DischargePaymentCheck.Without without){
  boolean[] elsewhere={false};
  UUID[] stay=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT o.patient_id,o.encounter_id,o.outcome,o.proposed_by FROM encounter_outcomes o WHERE o.outcome_id=? AND o.status='PROPOSED' AND "+ASKS)){
    s.setQueryTimeout(5);s.setObject(1,outcomeId);
    try(ResultSet r=s.executeQuery()){
     if(!r.next()||!DischargePaymentCheck.applies(c,a)
       ||a.actorId().equals(r.getObject(4,UUID.class))&&WorkflowRules.on(c,a,WorkflowRule.ENCOUNTER_OUTCOME_SECOND_PERSON))return new UUID[0];
     elsewhere[0]="TRANSFERRED_OUT".equals(r.getString(3)); // a plain discharge is no urgent transfer, whatever reason is written
     return new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)};
    }
   }
  });
  return stay.length==0?null:DischargePaymentCheck.decide(billing,a,stay[0],stay[1],elsewhere[0],without);
 }
 /** The wait as the ward sees it. Once billing was silent for one row of a list it is not asked again for the others. */
 private Map<String,Object> paymentView(TrustedAccessContext a,UUID patient,UUID encounter,boolean asks,boolean[] silent){
  DischargePaymentClearance.Answer x=!asks||silent[0]?DischargePaymentClearance.Answer.SILENT:billing.current(a,patient,encounter);
  if(asks&&!x.answered())silent[0]=true;
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("state",!asks?"NOT_NEEDED":!x.answered()?"BILLING_NOT_ANSWERING":x.cleared()?"CLEARED":"WAITING_FOR_CASHIER");m.put("billingState",x.state());m.put("wardMayRelease",asks&&x.wardMayRelease());
  return m;
 }
 /**
  * Confirms how a stay ended. In one transaction it confirms the outcome, records the payment decision, frees the bed, writes outbox and audit, stops
  * the medicines and closes the visit, so a bed is never free while the patient still counts as admitted. A death needs its own right. A cancelled
  * admission leaves the visit open.
  */
 private Outcome settle(Connection c,TrustedAccessContext a,UUID command,UUID outcomeId,UUID encounter,String outcome,UUID proposer,DischargePaymentCheck.Decision payment,UUID[] ended,Instant now) throws SQLException {
  {
   // V1219: the doctor who decided the outcome confirms it, unless the hospital wants a second person; the database reads and stamps the same rule.
   if(proposer.equals(a.actorId())&&WorkflowRules.on(c,a,WorkflowRule.ENCOUNTER_OUTCOME_SECOND_PERSON))throw new BedOccupancyJdbc.Refused("maker_checker_required");
   if(outcome.equals("DECEASED"))need(a,"adt:outcome:confirm-death");
   if(exec(c,"UPDATE encounter_outcomes SET status='CONFIRMED',confirm_command_id=?,confirmed_by=?,confirmed_at=? WHERE outcome_id=? AND status='PROPOSED'",command,a.actorId(),now,outcomeId)!=1)throw new BedOccupancyJdbc.Refused("outcome_final");
   if(payment!=null)DischargePaymentCheck.record(c,a,command,payment,now);
   beds.releaseEncounterStay(c,a,command,encounter,releaseReasonFor(outcome),now);
   outbox(c,a,outcomeId,2,"outcome.confirmed",command);
   UUID patient=patientOf(c,outcomeId);
   FacilityAudit.done(c,a,patient,"M04","outcome.confirmed",command);
   // The medicines end with the stay. A cancelled admission leaves the visit open: the consultation it came from goes on.
   stay.stopMedicines(c,a,command,patient,encounter,outcome.equals("DECEASED"),now);
   if(!outcome.equals("ADMISSION_CANCELLED"))stay.closeVisit(c,a,command,patient,encounter,now);
   ended[0]=patient;
   return new Outcome(outcomeId,encounter,outcome,"CONFIRMED",false);
  }
 }
 private static String strip(String v){return v==null?null:v.strip();}
 private static UUID patientOf(Connection c,UUID outcomeId) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM encounter_outcomes WHERE outcome_id=?")){
   s.setQueryTimeout(5);s.setObject(1,outcomeId);
   try(ResultSet r=s.executeQuery()){return r.next()?r.getObject(1,UUID.class):null;}
  }
 }
 /** The proposer (or any holder of the propose capability) can withdraw a proposal that has not been confirmed. While the patient is still in the bed, withdrawing a discharge also takes the signed discharge back. */
 public void withdrawOutcome(TrustedAccessContext a,UUID outcomeId,Instant now){
  need(a,"adt:outcome:propose");
  tx(c->{
   if(exec(c,"UPDATE encounter_outcomes SET status='WITHDRAWN',withdrawn_by=?,withdrawn_at=? WHERE outcome_id=? AND status='PROPOSED'",a.actorId(),now,outcomeId)!=1){
    try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM encounter_outcomes WHERE outcome_id=?")){
     s.setQueryTimeout(5);s.setObject(1,outcomeId);
     try(ResultSet r=s.executeQuery()){throw new BedOccupancyJdbc.Refused(r.next()?"outcome_final":"not_found");}
    }
   }
   outbox(c,a,outcomeId,2,"outcome.withdrawn",UUID.randomUUID());
   UUID patient=patientOf(c,outcomeId);
   FacilityAudit.done(c,a,patient,"M04","outcome.withdrawn",outcomeId);
   UUID encounter=null;
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id FROM encounter_outcomes WHERE outcome_id=? AND outcome='DISCHARGED'")){
    s.setQueryTimeout(5);s.setObject(1,outcomeId);
    try(ResultSet r=s.executeQuery()){if(r.next())encounter=r.getObject(1,UUID.class);}
   }
   if(encounter!=null&&bedHeld(c,a,encounter)&&!deathRecorded(c,a,encounter))
    takeBack(c,a,UUID.nameUUIDFromBytes(("outcome.withdrawn|"+outcomeId).getBytes(java.nio.charset.StandardCharsets.UTF_8)),encounter,patient,"Discharge proposal withdrawn",now);
   return null;
  });
 }
 private void takeBack(Connection c,TrustedAccessContext a,UUID command,UUID encounter,UUID patient,String reason,Instant now)throws SQLException{
  UUID id=UUID.randomUUID();
  exec(c,"INSERT INTO adt_discharge_cancellations (tenant_id,facility_id,cancellation_id,command_id,encounter_id,patient_id,reason,cancelled_by,cancelled_at) VALUES (?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,encounter,patient,reason,a.actorId(),now);
  outbox(c,a,"discharge_cancellation",id,1,"discharge.cancelled",command);
  FacilityAudit.done(c,a,patient,"M04","discharge.cancelled",command);
  stay.reopenVisit(c,a,command,patient,encounter,reason,now);
 }
 /**
  * "Cancel discharge" with a reason: a planned or signed discharge is taken back while the patient is still in the bed, and the visit is open again.
  * A discharge proposal that waits for its confirmation is withdrawn with it. Returns true for a replay.
  */
 public boolean cancelDischarge(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,String reason,Instant now){
  need(a,"encounter.discharge.authorize");
  if(command==null||encounter==null||patient==null||reason==null||reason.strip().length()<3||reason.strip().length()>500)throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,patient_id FROM adt_discharge_cancellations WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(1,UUID.class))||!patient.equals(r.getObject(2,UUID.class)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return true;}}
   }
   patientUsable(c,a,patient);
   var f=facts(a,encounter,patient);
   if(f.stage()!=Stage.DISCHARGED&&f.stage()!=Stage.DISCHARGE_PLANNED)throw new BedOccupancyJdbc.Refused("no_discharge_to_cancel");
   if(!bedHeld(c,a,encounter)||deathRecorded(c,a,encounter))throw new BedOccupancyJdbc.Refused("stay_ended");
   withdrawWaiting(c,a,encounter,patient,false,now);
   takeBack(c,a,command,encounter,patient,reason.strip(),now);
   return false;
  });
 }
 // ---------------------------------------------------------------- death confirmation (drawn doctor form)
 public record DeathRequest(UUID patientId,UUID encounterId,boolean identityConfirmed,boolean examined,boolean noSignsOfLife,
  String causeDirect,String causeDueTo,String causeUnderlying,String manner,boolean familyTold,String familyNextSteps,String witnessName,boolean sentToMortuary,boolean belongingsListed){}
 public record DeathConfirmation(UUID confirmationId,UUID encounterId,String status,boolean replayed){}
 private static final Set<String> MANNERS=Set.of("NATURAL","ACCIDENT","VIOLENCE","UNKNOWN");
 private static String deathText(String v,int max,boolean required){
  if(v==null||v.isBlank()){if(required)throw new BedOccupancyJdbc.Refused("invalid_death_confirmation");return null;}
  String clean=v.strip();
  if(clean.length()>max||clean.chars().anyMatch(ch->ch<32))throw new BedOccupancyJdbc.Refused("invalid_death_confirmation");
  return clean;
 }
 private static String sha256Hex(String s){
  try{return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new BedOccupancyJdbc.Refused("unavailable");}
 }
 /**
  * The drawn death record (2-doctor.html): the doctor ticks identity/examination/no signs of life, records the
  * direct, due-to and underlying causes, the manner, whether the family was told and what happens next, and the
  * witness who was present; signing records the confirmation and frees the encounter's bed in the same
  * transaction. The ADT DECEASED outcome (maker-checker) remains the administrative closure and ends any stay
  * still open then. No witness PIN is taken or stored: the witness confirms in person and is named.
  */
 public DeathConfirmation confirmDeath(TrustedAccessContext a,UUID command,DeathRequest r,Instant now){
  need(a,"encounter.discharge.authorize");
  if(command==null||r==null||r.patientId()==null||r.encounterId()==null||!r.identityConfirmed()||!r.examined()||!r.noSignsOfLife()
   ||r.manner()==null||!MANNERS.contains(r.manner()))throw new BedOccupancyJdbc.Refused("invalid_death_confirmation");
  String direct=deathText(r.causeDirect(),500,true);
  String dueTo=deathText(r.causeDueTo(),500,false);
  String underlying=deathText(r.causeUnderlying(),500,false);
  String nextSteps=deathText(r.familyNextSteps(),1000,false);
  String witness=deathText(r.witnessName(),160,true);
  if(witness.length()<2)throw new BedOccupancyJdbc.Refused("invalid_death_confirmation");
  String digest=sha256Hex(String.join("|",r.patientId().toString(),r.encounterId().toString(),direct,String.valueOf(dueTo),String.valueOf(underlying),r.manner(),String.valueOf(r.familyTold()),String.valueOf(nextSteps),witness)
   // appended only when ticked, so a confirmation signed before V1164 replays with the digest it was stored with
   +(r.sentToMortuary()?"|mortuary":"")+(r.belongingsListed()?"|belongings":""));
  DeathConfirmation done=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT confirmation_id,content_digest FROM death_confirmations WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet rs=s.executeQuery()){if(rs.next()){
     if(!digest.equals(rs.getString(2)))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return new DeathConfirmation(rs.getObject(1,UUID.class),r.encounterId(),"RECORDED",true);}}
   }
   patientUsable(c,a,r.patientId());
   // One signed death per patient (V1239 enforces it too); after the records office corrected a mark, a death can be signed again.
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM death_confirmations d WHERE d.tenant_id=? AND d.facility_id=? AND d.patient_id=? AND NOT "
     +DeathMarks.correctedSince("d","confirmed_at")+" LIMIT 1")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,r.patientId());
    try(ResultSet rs=s.executeQuery()){if(rs.next())throw new BedOccupancyJdbc.Refused("death_already_recorded");}
   }
   var f=facts(a,r.encounterId(),r.patientId());
   // The discharge may be signed already: while the patient is in the bed the death is recorded all the same, and replaces the discharge.
   if(f.stage()==Stage.DISCHARGED&&!bedHeld(c,a,r.encounterId()))throw new BedOccupancyJdbc.Refused("encounter_closed");
   withdrawWaiting(c,a,r.encounterId(),r.patientId(),true,now);
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO death_confirmations (tenant_id,facility_id,confirmation_id,command_id,patient_id,encounter_id,confirmed_by,confirmed_at,"
    +"identity_confirmed,examined_by_confirmer,no_signs_of_life,cause_direct,cause_due_to,cause_underlying,manner_code,family_told,family_next_steps,witness_name,content_digest,sent_to_mortuary,belongings_listed) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,r.patientId(),r.encounterId(),a.actorId(),now,
    true,true,true,direct,dueTo,underlying,r.manner(),r.familyTold(),nextSteps,witness,digest,r.sentToMortuary(),r.belongingsListed());
   beds.releaseEncounterStay(c,a,command,r.encounterId(),"DECEASED",now);
   outbox(c,a,id,1,"death.confirmation.recorded",command);
   FacilityAudit.done(c,a,r.patientId(),"M04","death.confirmation_recorded",command);
   stay.stopMedicines(c,a,command,r.patientId(),r.encounterId(),true,now);
   stay.closeVisit(c,a,command,r.patientId(),r.encounterId(),now);
   return new DeathConfirmation(id,r.encounterId(),"RECORDED",false);
  });
  if(!done.replayed())stay.afterCommit(a,r.patientId());
  return done;
 }
 /** What is known of the civil registration of a signed death (V1330): the declaration and the code of each cause. */
 public record CivilRegistration(long revision,java.time.LocalDate declaredOn,String actNumber,String registryOffice,String codeDirect,String codeDueTo,String codeUnderlying){}
 /** One row of the deaths register: a signed V518 confirmation. corrected: the records office took the death back afterwards (V1241). */
 public record DeathEntry(UUID confirmationId,UUID patientId,UUID encounterId,UUID confirmedBy,Instant confirmedAt,String causeDirect,String causeDueTo,String causeUnderlying,String manner,
  boolean corrected,CivilRegistration civil){}
 private static void mayReadDeaths(TrustedAccessContext a){
  if(!a.capabilities().contains("triage:read")&&!a.capabilities().contains("adt:outcome:confirm-death")&&!a.capabilities().contains("adt:outcome:confirm"))need(a,"encounter.discharge.authorize");
 }
 /**
  * The deaths register (drawn 10-emergency "Deaths register"): signed confirmations from {@code from} until before {@code until}, newest first, at most
  * {@code limit}. Readers with triage, outcome, death-confirmation or discharge authority; the caller leaves out patients outside the reader's coverage.
  */
 public List<DeathEntry> deathRegister(TrustedAccessContext a,Instant from,Instant until,int limit){
  mayReadDeaths(a);
  return tx(c->{
   List<DeathEntry> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT d.confirmation_id,d.patient_id,d.encounter_id,d.confirmed_by,d.confirmed_at,d.cause_direct,d.cause_due_to,d.cause_underlying,d.manner_code,"
     +DeathMarks.correctedSince("d","confirmed_at")+",v.revision,v.declared_on,v.act_number,v.registry_office,v.code_direct,v.code_due_to,v.code_underlying FROM death_confirmations d "
     +"LEFT JOIN LATERAL (SELECT * FROM death_civil_registrations x WHERE x.tenant_id=d.tenant_id AND x.facility_id=d.facility_id AND x.confirmation_id=d.confirmation_id ORDER BY x.revision DESC LIMIT 1) v ON true "
     +"WHERE d.tenant_id=? AND d.facility_id=? AND d.confirmed_at>=? AND d.confirmed_at<? ORDER BY d.confirmed_at DESC,d.confirmation_id LIMIT ?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setTimestamp(3,Timestamp.from(from));s.setTimestamp(4,Timestamp.from(until));s.setInt(5,limit);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     long revision=r.getLong(11);
     out.add(new DeathEntry(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getTimestamp(5).toInstant(),r.getString(6),r.getString(7),r.getString(8),
      r.getString(9),r.getBoolean(10),revision==0?null:new CivilRegistration(revision,r.getObject(12,java.time.LocalDate.class),r.getString(13),r.getString(14),r.getString(15),r.getString(16),r.getString(17))));
    }}
   }
   return out;
  });
 }
 private static final Pattern CAUSE_CODE=Pattern.compile("^[A-Z0-9][A-Z0-9.]{1,11}$");
 private static String causeCode(String v){
  if(v==null||v.isBlank())return null;
  String code=v.strip().toUpperCase(Locale.ROOT);
  if(!CAUSE_CODE.matcher(code).matches())throw new BedOccupancyJdbc.Refused("invalid_civil_registration");
  return code;
 }
 private static String civilText(String v,int min,int max){
  if(v==null||v.isBlank())return null;
  String clean=v.strip();
  if(clean.length()<min||clean.length()>max||clean.chars().anyMatch(ch->ch<32))throw new BedOccupancyJdbc.Refused("invalid_civil_registration");
  return clean;
 }
 /**
  * Writes down the declaration at the civil registry and the codes of the causes, as a new revision (V1330). The signed confirmation stays as it was signed.
  * next.revision() is the revision the person saw, 0 for none. A repeated command answers with the revision it wrote.
  */
 public CivilRegistration registerDeath(TrustedAccessContext a,UUID command,UUID confirmation,CivilRegistration next,java.time.LocalDate today,Instant now){
  if(!a.capabilities().contains("adt:outcome:confirm-death")&&!a.capabilities().contains("adt:outcome:confirm"))need(a,"encounter.discharge.authorize");
  if(command==null||confirmation==null||next.declaredOn()!=null&&next.declaredOn().isAfter(today)||next.actNumber()!=null&&!next.actNumber().isBlank()&&next.declaredOn()==null)
   throw new BedOccupancyJdbc.Refused("invalid_civil_registration");
  var row=new CivilRegistration(next.revision()+1,next.declaredOn(),civilText(next.actNumber(),1,60),civilText(next.registryOffice(),2,160),causeCode(next.codeDirect()),causeCode(next.codeDueTo()),causeCode(next.codeUnderlying()));
  if(row.declaredOn()==null&&row.registryOffice()==null&&row.codeDirect()==null&&row.codeDueTo()==null&&row.codeUnderlying()==null)throw new BedOccupancyJdbc.Refused("invalid_civil_registration");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended('death-registration|' || ?::text,0))")){s.setQueryTimeout(5);s.setString(1,confirmation.toString());s.execute();}
   UUID patient;
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM death_confirmations WHERE tenant_id=? AND facility_id=? AND confirmation_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,confirmation);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");patient=r.getObject(1,UUID.class);}
   }
   if(!a.permittedPatientIds().contains(patient))throw new BedOccupancyJdbc.Refused("not_found");
   long last=0;
   try(PreparedStatement s=c.prepareStatement("SELECT revision,command_id,declared_on,act_number,registry_office,code_direct,code_due_to,code_underlying,confirmation_id FROM death_civil_registrations "
     +"WHERE tenant_id=? AND facility_id=? AND (confirmation_id=? OR command_id=?) ORDER BY revision")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,confirmation);s.setObject(4,command);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(command.equals(r.getObject(2,UUID.class))){
      var held=new CivilRegistration(r.getLong(1),r.getObject(3,java.time.LocalDate.class),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8));
      if(!confirmation.equals(r.getObject(9,UUID.class))||!held.equals(row))throw new BedOccupancyJdbc.Refused("command_id_reused");
      return held;
     }
     last=Math.max(last,r.getLong(1));
    }}
   }
   if(last!=next.revision())throw new BedOccupancyJdbc.Refused("stale_revision");
   exec(c,"INSERT INTO death_civil_registrations (tenant_id,facility_id,confirmation_id,revision,command_id,declared_on,act_number,registry_office,code_direct,code_due_to,code_underlying,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),confirmation,(int)row.revision(),command,row.declaredOn(),row.actNumber(),row.registryOffice(),row.codeDirect(),row.codeDueTo(),row.codeUnderlying(),a.actorId(),now);
   FacilityAudit.done(c,a,patient,"M04","death.civil_registration_recorded",command);
   return row;
  });
 }
 /** One body the doctor sent to the mortuary: who, from which ward and when. The cause of death is never part of it. */
 public record MortuaryEntry(UUID confirmationId,UUID patientId,String patientNumber,String administrativeSex,String ward,Instant confirmedAt,boolean belongingsListed){}
 /**
  * The mortuary's list (V1164): signed deaths whose body was sent to it since {@code since}, newest first, at most 200;
  * a death the records office took back is left out. It has its own narrow
  * right, because the deaths register also shows the cause and belongs to clinicians. The caller leaves out patients outside the reader's coverage.
  */
 public List<MortuaryEntry> sentToMortuary(TrustedAccessContext a,Instant since){
  need(a,"death:mortuary_read");
  return tx(c->{
   List<MortuaryEntry> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT d.confirmation_id,d.patient_id,"
     +"(SELECT w.ward_name FROM bed_assignments x JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id "
     +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id "
     +"WHERE x.tenant_id=d.tenant_id AND x.facility_id=d.facility_id AND x.encounter_id=d.encounter_id ORDER BY x.assigned_at DESC LIMIT 1),"
     +"d.confirmed_at,d.belongings_listed FROM death_confirmations d WHERE d.tenant_id=? AND d.facility_id=? AND d.sent_to_mortuary AND d.confirmed_at>=? AND NOT "+DeathMarks.correctedSince("d","confirmed_at")+" ORDER BY d.confirmed_at DESC,d.confirmation_id LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setTimestamp(3,Timestamp.from(since));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     UUID patient=r.getObject(2,UUID.class);
     String sex=org.medicuria.registration.api.PatientSexReads.administrativeSex(c,patient).map(d->d.administrativeSex()).orElse(null);
     out.add(new MortuaryEntry(r.getObject(1,UUID.class),patient,null,sex,r.getString(3),r.getTimestamp(4).toInstant(),r.getBoolean(5)));
    }}
   }
   var numbers=org.medicuria.registration.api.PatientRecordNumbers.of(c,out.stream().map(MortuaryEntry::patientId).toList());
   out.replaceAll(e->new MortuaryEntry(e.confirmationId(),e.patientId(),numbers.get(e.patientId()),e.administrativeSex(),e.ward(),e.confirmedAt(),e.belongingsListed()));
   return out;
  });
 }
 /** Proposals still waiting for their confirmation, oldest first, so that whoever confirms does not need to know an encounter id. Limited to outcome makers and checkers. */
 public Map<String,Object> pendingOutcomes(TrustedAccessContext a){
  if(!a.capabilities().contains("adt:outcome:propose"))need(a,"adt:outcome:confirm");
  List<Boolean> asks=new ArrayList<>();
  Map<String,Object> list=tx(c->{
   List<Map<String,Object>> items=new ArrayList<>();boolean truncated=false;
   boolean second=WorkflowRules.on(c,a,WorkflowRule.ENCOUNTER_OUTCOME_SECOND_PERSON);
   boolean waits=DischargePaymentCheck.applies(c,a);
   try(PreparedStatement s=c.prepareStatement("SELECT o.outcome_id,o.encounter_id,o.patient_id,o.outcome,o.status,o.reason,o.proposed_by,o.proposed_at,"+ASKS+",o.last_seen_at,o.told,o.destination FROM encounter_outcomes o WHERE o.status='PROPOSED' ORDER BY o.proposed_at,o.outcome_id LIMIT 101")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(items.size()==100){truncated=true;break;}
     Map<String,Object> m=new LinkedHashMap<>();m.put("outcomeId",r.getString(1));m.put("encounterId",r.getString(2));m.put("patientId",r.getString(3));m.put("outcome",r.getString(4));m.put("status",r.getString(5));m.put("reason",r.getString(6));
     // ownProposal: the reader must leave it to somebody else, so it is false when no second person is needed.
     m.put("ownProposal",second&&a.actorId().equals(r.getObject(7,UUID.class)));m.put("proposedAt",r.getTimestamp(8).toInstant().toString());putDetails(m,r,10);items.add(m);
     asks.add(waits&&r.getBoolean(9));
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("truncated",truncated);return out;
  });
  // Billing is asked after the transaction has ended.
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)list.get("items");
  boolean[] silent={false};long until=System.nanoTime()+3_000_000_000L; // a slow billing service never holds the ward list up
  for(int i=0;i<items.size();i++){if(System.nanoTime()-until>0)silent[0]=true;Map<String,Object> m=items.get(i);m.put("payment",paymentView(a,UUID.fromString((String)m.get("patientId")),UUID.fromString((String)m.get("encounterId")),asks.get(i),silent));}
  return list;
 }
 /** Stays that have ended in the last {@code days} days (1-90), newest first, at most 100: the confirmed outcomes, and the stays whose bed was freed for a discharge or a signed
  * death without an outcome of their own (then the id is that of the bed stay). A death taken back is left out. Read with bed:read; RLS scopes the facility. */
 public Map<String,Object> confirmedOutcomes(TrustedAccessContext a,Instant now,int days){
  need(a,"bed:read");
  if(days<1||days>90)throw new BedOccupancyJdbc.Refused("invalid_request");
  return tx(c->{
   List<Map<String,Object>> items=new ArrayList<>();boolean truncated=false;
   try(PreparedStatement s=c.prepareStatement("SELECT outcome_id,encounter_id,patient_id,outcome,confirmed_at FROM encounter_outcomes WHERE status='CONFIRMED' AND confirmed_at>=? AND confirmed_at<=?"
    +" UNION ALL SELECT x.assignment_id,x.encounter_id,x.patient_id,x.release_reason,x.released_at FROM bed_assignments x WHERE x.release_reason IN ('DISCHARGED','DECEASED') AND x.released_at>=? AND x.released_at<=?"
    +" AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=x.tenant_id AND o.encounter_id=x.encounter_id AND o.status='CONFIRMED')"
    +" AND NOT EXISTS (SELECT 1 FROM bed_assignments y WHERE y.tenant_id=x.tenant_id AND y.encounter_id=x.encounter_id AND (y.released_at IS NULL OR y.assigned_at>x.assigned_at))"
    +" AND NOT (x.release_reason='DECEASED' AND "+DeathMarks.correctedSince("x","released_at")+") ORDER BY 5 DESC,1 LIMIT 101")){
    s.setQueryTimeout(5);for(int i=1;i<4;i+=2){s.setTimestamp(i,java.sql.Timestamp.from(now.minus(java.time.Duration.ofDays(days))));s.setTimestamp(i+1,java.sql.Timestamp.from(now));}
    try(ResultSet r=s.executeQuery()){while(r.next()){
     if(items.size()==100){truncated=true;break;}
     Map<String,Object> m=new LinkedHashMap<>();m.put("outcomeId",r.getString(1));m.put("encounterId",r.getString(2));m.put("patientId",r.getString(3));m.put("outcome",r.getString(4));
     m.put("confirmedAt",r.getTimestamp(5).toInstant().toString());items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("truncated",truncated);return out;
  });
 }
 /** Only the details the outcome has, so the other outcomes answer as before. */
 private static void putDetails(Map<String,Object> m,ResultSet r,int from)throws SQLException{
  if(r.getTimestamp(from)!=null)m.put("lastSeenAt",r.getTimestamp(from).toInstant().toString());
  if(r.getString(from+1)!=null)m.put("told",r.getString(from+1));
  if(r.getString(from+2)!=null)m.put("destination",r.getString(from+2));
 }
 /** The outcome of a stay with billing's answer. Billing is asked after the transaction, so a slow answer holds no lock. */
 public Map<String,Object> outcomeOf(TrustedAccessContext a,UUID encounter){
  need(a,"bed:read");
  boolean[] asks={false};
  Map<String,Object> found=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT o.outcome_id,o.outcome,o.status,o.reason,o.proposed_by,o.proposed_at,o.confirmed_by,o.confirmed_at,o.patient_id,"+ASKS+",o.last_seen_at,o.told,o.destination FROM encounter_outcomes o WHERE o.encounter_id=? AND o.status<>'WITHDRAWN'")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
     Map<String,Object> m=new LinkedHashMap<>();m.put("outcomeId",r.getString(1));m.put("patientId",r.getString(9));m.put("outcome",r.getString(2));m.put("status",r.getString(3));m.put("reason",r.getString(4));
     m.put("proposedBy",r.getString(5));m.put("proposedAt",r.getTimestamp(6).toInstant().toString());
     m.put("confirmedBy",r.getString(7));m.put("confirmedAt",r.getTimestamp(8)==null?null:r.getTimestamp(8).toInstant().toString());
     putDetails(m,r,11);
     asks[0]="PROPOSED".equals(r.getString(3))&&r.getBoolean(10)&&DischargePaymentCheck.applies(c,a);
     return m;
    }
   }
  });
  if("PROPOSED".equals(found.get("status")))found.put("payment",paymentView(a,UUID.fromString((String)found.get("patientId")),encounter,asks[0],new boolean[]{false}));
  return found;
 }

 // ---------------------------------------------------------------- projections (read only, scoped by RLS)
 /** Current census per active ward at {@code now}: beds, occupied, reserved for a visit, free (a reserved bed is not free), occupancy rate and stay age. No patient identifiers. */
 public Map<String,Object> census(TrustedAccessContext a,Instant now){
  need(a,"bed:read");
  return tx(c->{
   List<Map<String,Object>> wards=new ArrayList<>();long inService=0,occupied=0,oos=0,reserved=0;
   try(PreparedStatement s=c.prepareStatement("SELECT w.ward_id,w.ward_code,w.ward_name,count(DISTINCT b.bed_id) FILTER (WHERE b.status='IN_SERVICE'),count(DISTINCT b.bed_id) FILTER (WHERE b.status='OUT_OF_SERVICE'),count(x.assignment_id),"
     +"COALESCE(round(max(extract(epoch FROM (?::timestamptz - x.assigned_at)))/3600.0,2),0),COALESCE(round(avg(extract(epoch FROM (?::timestamptz - x.assigned_at)))/3600.0,2),0),"+WardBoardJdbc.BEDS_HELD+" "
     +"FROM ward_units w LEFT JOIN ward_beds b ON b.tenant_id=w.tenant_id AND b.facility_id=w.facility_id AND b.ward_id=w.ward_id "
     +"LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL "
     +"WHERE w.status='ACTIVE' GROUP BY w.ward_id,w.ward_code,w.ward_name ORDER BY w.ward_code")){
    s.setQueryTimeout(5);s.setTimestamp(1,Timestamp.from(now));s.setTimestamp(2,Timestamp.from(now));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     long ins=r.getLong(4),o=r.getLong(5),occ=r.getLong(6),held=r.getLong(9);
     Map<String,Object> m=new LinkedHashMap<>();m.put("wardId",r.getString(1));m.put("ward",r.getString(2));m.put("name",r.getString(3));
     m.put("bedsInService",ins);m.put("bedsOutOfService",o);m.put("occupied",occ);m.put("reserved",held);m.put("free",Math.max(0,ins-occ-held));m.put("occupancyPercent",ratePercent(occ,ins));
     m.put("longestStayHours",r.getBigDecimal(7));m.put("averageStayHours",r.getBigDecimal(8));wards.add(m);
     inService+=ins;oos+=o;occupied+=occ;reserved+=held;
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("asOf",now.toString());out.put("wards",wards);
   Map<String,Object> total=new LinkedHashMap<>();total.put("bedsInService",inService);total.put("bedsOutOfService",oos);total.put("occupied",occupied);
   total.put("reserved",reserved);total.put("free",Math.max(0,inService-occupied-reserved));total.put("occupancyPercent",ratePercent(occupied,inService));out.put("facility",total);
   return out;
  });
 }
 private static java.math.BigDecimal ratePercent(long occupied,long inService){
  if(inService<=0)return java.math.BigDecimal.ZERO.setScale(1);
  return java.math.BigDecimal.valueOf(occupied*100L).divide(java.math.BigDecimal.valueOf(inService),1,java.math.RoundingMode.HALF_UP);
 }
 private static void window(int days){if(days<1||days>90)throw new BedOccupancyJdbc.Refused("invalid_input");}

 /** Admissions (first placements, i.e. not created by a transfer; a bed given in error is none, as in the hospital statistics), discharges by release reason and transfers per ward in the last {@code days} days. */
 public Map<String,Object> throughput(TrustedAccessContext a,Instant now,int days){
  need(a,"bed:read");window(days);
  Instant from=now.minus(java.time.Duration.ofDays(days));
  return tx(c->{
   Map<String,Map<String,Object>> byWard=new TreeMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT w.ward_code,count(*) FROM bed_assignments x JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id "
     +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id "
     +"WHERE x.assigned_at>=? AND x.assigned_at<=? AND x.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' AND NOT EXISTS (SELECT 1 FROM bed_assignments y WHERE y.tenant_id=x.tenant_id AND y.facility_id=x.facility_id AND y.release_command_id=x.command_id) GROUP BY w.ward_code")){
    s.setQueryTimeout(5);s.setTimestamp(1,Timestamp.from(from));s.setTimestamp(2,Timestamp.from(now));
    try(ResultSet r=s.executeQuery()){while(r.next())row(byWard,r.getString(1)).put("admissions",r.getLong(2));}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT w.ward_code,x.release_reason,count(*) FROM bed_assignments x JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id "
     +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id WHERE x.released_at>=? AND x.released_at<=? GROUP BY w.ward_code,x.release_reason")){
    s.setQueryTimeout(5);s.setTimestamp(1,Timestamp.from(from));s.setTimestamp(2,Timestamp.from(now));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     String reason=r.getString(2);long n=r.getLong(3);Map<String,Object> m=row(byWard,r.getString(1));
     String key=switch(reason){case "TRANSFERRED","BED_CHANGE"->"transfersOut";case "DISCHARGED"->"discharged";case "DECEASED"->"deceased";case "ABSCONDED"->"absconded";case "TRANSFERRED_OUT"->"sentElsewhere";default->"releasedInError";};
     m.merge(key,n,(x,y)->(Long)x+(Long)y);
    }}
   }
   List<Map<String,Object>> wards=new ArrayList<>();long ad=0,di=0,de=0,tr=0,er=0,ab=0,el=0;
   for(var e:byWard.entrySet()){
    Map<String,Object> m=e.getValue();m.put("ward",e.getKey());wards.add(m);
    ad+=(Long)m.get("admissions");di+=(Long)m.get("discharged");de+=(Long)m.get("deceased");tr+=(Long)m.get("transfersOut");er+=(Long)m.get("releasedInError");ab+=(Long)m.get("absconded");el+=(Long)m.get("sentElsewhere");
   }
   Map<String,Object> total=new LinkedHashMap<>();total.put("admissions",ad);total.put("discharged",di);total.put("deceased",de);total.put("transfersOut",tr);total.put("releasedInError",er);total.put("absconded",ab);total.put("sentElsewhere",el);
   Map<String,Object> out=new LinkedHashMap<>();out.put("days",days);out.put("from",from.toString());out.put("to",now.toString());out.put("wards",wards);out.put("facility",total);
   return out;
  });
 }
 private static Map<String,Object> row(Map<String,Map<String,Object>> m,String ward){
  return m.computeIfAbsent(ward,k->{Map<String,Object> r=new LinkedHashMap<>();for(String f:List.of("admissions","discharged","deceased","transfersOut","releasedInError","absconded","sentElsewhere"))r.put(f,0L);return r;});
 }

 /** Length of stay in hours of encounters whose whole bed history ended (DISCHARGED or DECEASED) in the window, per final ward and facility-wide. */
 public Map<String,Object> lengthOfStay(TrustedAccessContext a,Instant now,int days){
  need(a,"bed:read");window(days);
  Instant from=now.minus(java.time.Duration.ofDays(days));
  return tx(c->{
   List<Map<String,Object>> wards=new ArrayList<>();Map<String,Object> facility=null;
   try(PreparedStatement s=c.prepareStatement("WITH enc AS (SELECT x.encounter_id,min(x.assigned_at) a,max(x.released_at) r,(array_agg(x.release_reason ORDER BY x.released_at DESC))[1] last_reason,(array_agg(x.bed_id ORDER BY x.released_at DESC))[1] last_bed "
     +"FROM bed_assignments x GROUP BY x.encounter_id HAVING bool_and(x.released_at IS NOT NULL)), "
     +"closed AS (SELECT enc.*,extract(epoch FROM (enc.r-enc.a))/3600.0 hours FROM enc WHERE enc.last_reason IN ('DISCHARGED','DECEASED') AND enc.r>=? AND enc.r<=?) "
     +"SELECT w.ward_code,count(*),round(avg(closed.hours)::numeric,2),round((percentile_cont(0.5) WITHIN GROUP (ORDER BY closed.hours::double precision))::numeric,2),round(min(closed.hours)::numeric,2),round(max(closed.hours)::numeric,2) "
     +"FROM closed JOIN ward_beds b ON b.bed_id=closed.last_bed JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id GROUP BY ROLLUP(w.ward_code) ORDER BY w.ward_code NULLS LAST")){
    s.setQueryTimeout(8);s.setTimestamp(1,Timestamp.from(from));s.setTimestamp(2,Timestamp.from(now));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();String ward=r.getString(1);
     m.put("encounters",r.getLong(2));m.put("meanHours",r.getBigDecimal(3));m.put("medianHours",r.getBigDecimal(4));m.put("minHours",r.getBigDecimal(5));m.put("maxHours",r.getBigDecimal(6));
     if(ward==null)facility=m;else{m.put("ward",ward);wards.add(m);}
    }}
   }
   if(facility==null){facility=new LinkedHashMap<>();facility.put("encounters",0L);}
   Map<String,Object> out=new LinkedHashMap<>();out.put("days",days);out.put("from",from.toString());out.put("to",now.toString());out.put("wards",wards);out.put("facility",facility);
   return out;
  });
 }
}
