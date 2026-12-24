package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 structured diagnoses on PostgreSQL. Clinician-entered only: there is no suggestion, inference or coding assistance anywhere here.
 * A diagnosis is coded (system + code + display), carries an explicit certainty, may sit in a differential of a leading diagnosis, and is
 * append-only: a correction supersedes the row (new row, old row closed in the same transaction), a mistake is marked ENTERED_IN_ERROR with a
 * reason; nothing is overwritten or deleted. At most one active primary diagnosis per encounter. Idempotent by command id; outbox in the same
 * transaction. The encounter id is opaque (the encounter lives in the encrypted case aggregate); the patient must exist in scope and not be MERGED.
 */
public final class DiagnosisJdbc {
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Entry(String codeSystem,String code,String display,String certainty,String role,UUID differentialOf,UUID evidenceNoteRef,java.time.LocalDate onsetOn,String codeVersion){
  public Entry(String codeSystem,String code,String display,String certainty,String role,UUID differentialOf,UUID evidenceNoteRef){this(codeSystem,code,display,certainty,role,differentialOf,evidenceNoteRef,null,null);}
 }
 public record Result(UUID diagnosisId,boolean replayed){}
 private static final Set<String> SYSTEMS=Set.of("ICD-10","ICD-11","SNOMED-CT","LOCAL");
 private static final Set<String> CERTAINTY=Set.of("CONFIRMED","PROVISIONAL","SUSPECTED","RULED_OUT");
 private static final Set<String> ROLES=Set.of("PRIMARY","SECONDARY","COMPLICATION");
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9.\\-]{0,31}$");
 /** A WHO ICD-10 code: a letter, two digits, then at most two digits after the point. "Z99.99X" is not one. */
 private static final Pattern ICD10=Pattern.compile("^[A-Za-z][0-9]{2}(\\.[0-9]{1,2})?$");
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final BedOccupancyJdbc.Connections connections;
 public DiagnosisJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  String m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("\"diagnosis_one_active_primary\""))return "primary_exists";
   if(m.contains("\"diagnosis_one_active_code\""))return "code_already_recorded";
   return "conflict";
  }
  return switch(state){case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 private static void notFuture(TrustedAccessContext a,Entry e,Instant now){if(e.onsetOn()!=null&&e.onsetOn().isAfter(org.medicuria.safety.HospitalDay.of(a,now)))throw new Refused("invalid_diagnosis");}
 private static void validate(Entry e){
  if(e==null||!SYSTEMS.contains(e.codeSystem())||e.code()==null||!CODE.matcher(e.code()).matches()||e.display()==null||e.display().isBlank()||e.display().length()>200
     ||!CERTAINTY.contains(e.certainty())||!ROLES.contains(e.role()))throw new Refused("invalid_diagnosis");
  if("ICD-10".equals(e.codeSystem())&&!ICD10.matcher(e.code()).matches())throw new Refused("invalid_icd10_code");
  if(e.codeVersion()!=null&&(e.codeVersion().isBlank()||e.codeVersion().length()>80))throw new Refused("invalid_diagnosis");
  if(e.differentialOf()!=null&&!"SUSPECTED".equals(e.certainty()))throw new Refused("differential_must_be_suspected");
 }
 private void outbox(Connection c,TrustedAccessContext a,UUID id,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'diagnosis',?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),id,type,correlation);
 }
 private void checkPatient(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if("MERGED".equals(r.getString(1)))throw new Refused("patient_merged");}
  }
 }
 private UUID replay(Connection c,UUID command,UUID encounter,UUID patient,Entry e) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT diagnosis_id,encounter_id,patient_id,code_system,code,certainty,diagnosis_role,onset_on FROM encounter_diagnoses WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    if(!encounter.equals(r.getObject(2,UUID.class))||!patient.equals(r.getObject(3,UUID.class))||!e.codeSystem().equals(r.getString(4))||!e.code().equals(r.getString(5))
       ||!e.certainty().equals(r.getString(6))||!e.role().equals(r.getString(7))
       ||!Objects.equals(e.onsetOn(),r.getObject(8,java.time.LocalDate.class)))throw new Refused("command_id_reused");
    return r.getObject(1,UUID.class);
   }
  }
 }
 /** Writes one diagnosis. A differential must point to an active diagnosis of the same visit. */
 private void insert(Connection c,TrustedAccessContext a,UUID id,UUID command,UUID encounter,UUID patient,Entry e,UUID supersedes,Instant now) throws SQLException {
  if(e.differentialOf()!=null){
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,status FROM encounter_diagnoses WHERE diagnosis_id=?")){
    s.setQueryTimeout(5);s.setObject(1,e.differentialOf());
    try(ResultSet r=s.executeQuery()){
     if(!r.next()||!encounter.equals(r.getObject(1,UUID.class))||!"ACTIVE".equals(r.getString(2)))throw new Refused("invalid_differential");
    }
   }
  }
  exec(c,"INSERT INTO encounter_diagnoses (tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,differential_of,status,source,supersedes_id,evidence_note_ref,recorded_by,recorded_at,onset_on,code_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'ACTIVE','CLINICIAN_ENTERED',?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,encounter,patient,e.codeSystem(),e.code(),e.display().strip(),e.certainty(),e.role(),e.differentialOf(),supersedes,e.evidenceNoteRef(),a.actorId(),now,e.onsetOn(),e.codeVersion()==null?null:e.codeVersion().strip());
 }

 /** Records a diagnosis. Needs diagnosis:record; diagnosis, audit and event are one transaction. */
 public Result record(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,Entry e,Instant now){
  need(a,"diagnosis:record");validate(e);notFuture(a,e,now);
  return tx(c->{
   UUID done=replay(c,command,encounter,patient,e);if(done!=null)return new Result(done,true);
   checkPatient(c,patient);
   UUID id=UUID.randomUUID();insert(c,a,id,command,encounter,patient,e,null,now);
   outbox(c,a,id,"diagnosis.recorded",command);
   FacilityAudit.done(c,a,patient,"M05","diagnosis.recorded",command);
   return new Result(id,false);
  });
 }

 /** Correction: the old diagnosis is closed as SUPERSEDED and a new row (pointing back at it) becomes the live one, atomically. */
 public Result supersede(TrustedAccessContext a,UUID command,UUID oldId,Entry e,Instant now){
  need(a,"diagnosis:correct");validate(e);notFuture(a,e,now);
  return tx(c->{
   UUID encounter,patient;String status;
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id,patient_id,status FROM encounter_diagnoses WHERE diagnosis_id=?")){
    s.setQueryTimeout(5);s.setObject(1,oldId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");encounter=r.getObject(1,UUID.class);patient=r.getObject(2,UUID.class);status=r.getString(3);}
   }
   UUID done=replay(c,command,encounter,patient,e);if(done!=null)return new Result(done,true);
   if(!"ACTIVE".equals(status))throw new Refused("diagnosis_closed");
   checkPatient(c,patient);
   if(exec(c,"UPDATE encounter_diagnoses SET status='SUPERSEDED',closed_by=?,closed_at=? WHERE diagnosis_id=? AND status='ACTIVE'",a.actorId(),now,oldId)!=1)throw new Refused("diagnosis_closed");
   UUID id=UUID.randomUUID();insert(c,a,id,command,encounter,patient,e,oldId,now);
   outbox(c,a,oldId,"diagnosis.superseded",command);outbox(c,a,id,"diagnosis.recorded",command);
   FacilityAudit.done(c,a,patient,"M05","diagnosis.corrected",command);
   return new Result(id,false);
  });
 }

 /** Marks a diagnosis as entered in error, with a reason. Needs diagnosis:correct. The row stays; it only stops counting. */
 public void markEnteredInError(TrustedAccessContext a,UUID diagnosisId,String reasonCode,Instant now){
  need(a,"diagnosis:correct");
  if(reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_reason");
  tx(c->{
   UUID patient;
   try(PreparedStatement s=c.prepareStatement("SELECT status,patient_id FROM encounter_diagnoses WHERE diagnosis_id=?")){
    s.setQueryTimeout(5);s.setObject(1,diagnosisId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if(!"ACTIVE".equals(r.getString(1)))throw new Refused("diagnosis_closed");patient=r.getObject(2,UUID.class);}
   }
   if(exec(c,"UPDATE encounter_diagnoses SET status='ENTERED_IN_ERROR',error_reason=?,closed_by=?,closed_at=? WHERE diagnosis_id=? AND status='ACTIVE'",reasonCode,a.actorId(),now,diagnosisId)!=1)throw new Refused("diagnosis_closed");
   outbox(c,a,diagnosisId,"diagnosis.entered_in_error",UUID.randomUUID());
   FacilityAudit.done(c,a,patient,"M05","diagnosis.entered_in_error",diagnosisId);
   return null;
  });
 }

 /**
  * The diagnoses in force of one patient over every visit, newest first; a record merged into this one counts (V1236). Ruled-out ones are left out.
  * Each row names its visit. Only for a patient in the caller's care scope. At most 500 rows.
  */
 public List<Map<String,Object>> activeOfPatient(TrustedAccessContext a,UUID patient){
  need(a,"diagnosis:read");
  if(!a.permittedPatientIds().contains(patient))throw new Refused("not_found");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT diagnosis_id,encounter_id,code_system,code,display,certainty,diagnosis_role,status,recorded_by,recorded_at,onset_on,code_version FROM encounter_diagnoses WHERE patient_id IN (SELECT patient_chart_records(?)) AND status='ACTIVE' AND certainty<>'RULED_OUT' ORDER BY recorded_at DESC,diagnosis_id LIMIT 500")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("diagnosisId",r.getString(1));m.put("encounterId",r.getString(2));m.put("codeSystem",r.getString(3));m.put("code",r.getString(4));m.put("display",r.getString(5));m.put("certainty",r.getString(6));m.put("role",r.getString(7));
     m.put("status",r.getString(8));m.put("recordedBy",r.getString(9));m.put("recordedAt",r.getTimestamp(10).toInstant().toString());m.put("onsetOn",r.getString(11));m.put("codeVersion",r.getString(12));out.add(m);
    }}
   }
   if(!out.isEmpty())org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"diagnosis:read");
   return out;
  });
 }

 /** Diagnoses of one encounter including superseded and erroneous rows (full lineage), oldest first. */
 public List<Map<String,Object>> lineage(TrustedAccessContext a,UUID encounter){
  need(a,"diagnosis:read");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();Set<UUID> read=new LinkedHashSet<>();
   try(PreparedStatement s=c.prepareStatement("SELECT diagnosis_id,code_system,code,display,certainty,diagnosis_role,differential_of,status,supersedes_id,error_reason,recorded_by,recorded_at,onset_on,patient_id,code_version,evidence_note_ref FROM encounter_diagnoses WHERE encounter_id=? ORDER BY recorded_at,diagnosis_id")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("diagnosisId",r.getString(1));m.put("codeSystem",r.getString(2));m.put("code",r.getString(3));m.put("display",r.getString(4));m.put("certainty",r.getString(5));m.put("role",r.getString(6));
     m.put("differentialOf",r.getString(7));m.put("status",r.getString(8));m.put("supersedes",r.getString(9));m.put("errorReason",r.getString(10));m.put("recordedBy",r.getString(11));m.put("recordedAt",r.getTimestamp(12).toInstant().toString());m.put("onsetOn",r.getString(13));m.put("codeVersion",r.getString(15));m.put("evidenceNoteRef",r.getString(16));out.add(m);read.add(r.getObject(14,UUID.class));
    }}
   }
   for(UUID patient:read)org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"diagnosis:read");
   return out;
  });
 }
}
