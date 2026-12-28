package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.registration.api.MergedRecords;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M01 identity lifecycle on PostgreSQL: demographic update and correction with superseded-state lineage, identity verification (maker-checker),
 * duplicate-candidate lookup and merge governance (a request with evidence, a DIFFERENT person decides unless the hospital switched
 * registration.merge_second_person off, never automatic).
 * Every operation runs in ONE explicit transaction on a connection already bound to the verified scope (ScopedDbTransaction); the database
 * (FORCE RLS, V023 transition guard, R003 grants) is the last line of defence, these checks give typed refusals before it.
 * Idempotent: a repeated commandId with the same effect replays the recorded result, also when the retries are concurrent;
 * the same commandId with a different effect, or from a different person, is refused.
 */
public final class PatientIdentityJdbc {
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Outcome(boolean replayed, long revision) {}
 /** The stored merge request. A replay carries the original request id, never the id proposed by the retry. */
 public record MergeRequested(boolean replayed, long revision, UUID requestId) {}
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final Pattern EVIDENCE=Pattern.compile("^[A-Za-z0-9:._/-]{8,200}$");
 private final RegistrationJdbc.Connections connections;
 /** Told of an approved merge, its reversal and a record given to the other patient, in the same transaction. */
 private final MergedRecords followers;
 public PatientIdentityJdbc(RegistrationJdbc.Connections connections){this(connections,MergedRecords.NONE);}
 public PatientIdentityJdbc(RegistrationJdbc.Connections connections,MergedRecords followers){this.connections=Objects.requireNonNull(connections);this.followers=Objects.requireNonNull(followers);}
 /** A record that is closed by now has nothing to bring up to date. A refusal of the follower undoes the decision: it can be sent again. */
 void follow(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID other,Instant now) throws SQLException {
  if("MERGED".equals(lock(c,patient).status()))return;
  try{followers.changed(c,a,command,patient,other,now);}
  catch(org.medicuria.safety.SafetyRefused r){throw new Refused("unavailable");}
 }

 interface Work<T> { T run(Connection c) throws SQLException; }
 <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(mapState(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String mapState(SQLException e){
  String s=e.getSQLState()==null?"":e.getSQLState();
  return switch(s){case "42501"->"forbidden";case "23505"->"conflict";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 static void bind(PreparedStatement s,Object... binds) throws SQLException {
  for(int i=0;i<binds.length;i++){
   Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof java.time.LocalDate d)s.setDate(i+1,java.sql.Date.valueOf(d));
   else s.setObject(i+1,b);
  }
 }
 static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);bind(s,binds);return s.executeUpdate();}
 }
 static String reason(String r){if(r==null||!REASON.matcher(r).matches())throw new Refused("invalid_reason");return r;}
 static String evidence(String e){if(e==null||!EVIDENCE.matcher(e).matches())throw new Refused("invalid_evidence");return e;}

 record Master(String status,long revision,UUID mergedInto){}
 Master lock(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status,revision,merged_into_patient_id FROM patient_master_index WHERE patient_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new Master(r.getString(1),r.getLong(2),r.getObject(3,UUID.class));}
  }
 }
 /** Locks both records in one fixed order, so a proposal for A and B and one for B and A wait for each other instead of deadlocking. */
 Master[] lockPair(Connection c,UUID source,UUID target) throws SQLException {
  if(source.compareTo(target)<0){Master s=lock(c,source);return new Master[]{s,lock(c,target)};}
  Master t=lock(c,target);return new Master[]{lock(c,source),t};
 }
 record Recorded(long revision,Timestamp at){}
 /**
  * Serialises one command id until this transaction ends, then returns what it recorded earlier, or null when it is new.
  * The patient, kind, actor, reason, evidence and related patient must all match the recorded event.
  */
 Recorded recorded(Connection c,TrustedAccessContext a,UUID command,UUID patient,String kind,String reason,String evidence,UUID related) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"m01-identity|"+a.tenantId()+"|"+a.facilityId()+"|"+command);s.executeQuery().close();
  }
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,event_kind,actor_id,reason_code,evidence_ref,related_patient_id,patient_revision,recorded_at FROM patient_identity_events WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    if(!patient.equals(r.getObject(1,UUID.class))||!kind.equals(r.getString(2))||!a.actorId().equals(r.getObject(3,UUID.class))
     ||!Objects.equals(reason,r.getString(4))||!Objects.equals(evidence,r.getString(5))||!Objects.equals(related,r.getObject(6,UUID.class)))throw new Refused("command_id_reused");
    return new Recorded(r.getLong(7),r.getTimestamp(8));
   }
  }
 }
 /** True when revision {@code revision} stored exactly these demographics: the first state superseded at or after it, else the current one. */
 private boolean storedDemographics(Connection c,UUID patient,long revision,RegistrationDraft d) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,administrative_sex FROM ("
    +"SELECT revision,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,administrative_sex FROM patient_demographic_history WHERE patient_id=? AND revision>=?"
    +" UNION ALL SELECT 9223372036854775807,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,administrative_sex FROM patient_registration_demographics WHERE patient_id=?"
    +") states ORDER BY revision LIMIT 1")){
   s.setQueryTimeout(5);bind(s,patient,revision,patient);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return false;
    java.sql.Date dob=r.getDate(2);int age=r.getInt(3);Integer years=r.wasNull()?null:age;
    return Objects.equals(d.legalName(),r.getString(1))&&Objects.equals(d.dateOfBirth(),dob==null?null:dob.toLocalDate())&&Objects.equals(d.estimatedAgeYears(),years)
     &&d.birthInformation().name().equals(r.getString(4))&&Objects.equals(d.language(),r.getString(5))&&Objects.equals(RegistrationDraft.AdministrativeSex.codeOf(d.administrativeSex()),r.getString(6));
   }
  }
 }
 void event(Connection c,TrustedAccessContext a,UUID command,UUID patient,long revision,String kind,String reason,String evidence,UUID related,Instant now) throws SQLException {
  event(c,a,UUID.randomUUID(),command,patient,revision,kind,reason,evidence,related,now);
 }
 void event(Connection c,TrustedAccessContext a,UUID eventId,UUID command,UUID patient,long revision,String kind,String reason,String evidence,UUID related,Instant now) throws SQLException {
  exec(c,"INSERT INTO patient_identity_events (tenant_id,facility_id,event_id,command_id,patient_id,patient_revision,event_kind,actor_id,reason_code,evidence_ref,related_patient_id,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),eventId,command,patient,revision,kind,a.actorId(),reason,evidence,related,now);
 }
 void outbox(Connection c,TrustedAccessContext a,UUID patient,long revision,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'patient',?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),patient,revision,type,correlation);
 }
 /** A merge or its reversal names the other patient of the pair (an id only), so its consumers need not guess it from the lineage. */
 void outbox(Connection c,TrustedAccessContext a,UUID patient,long revision,String type,UUID correlation,UUID other) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'patient',?,?,?,1,?,jsonb_build_object('targetPatientId',?::text))",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),patient,revision,type,correlation,other.toString());
 }

 /** Demographic update (plain) or correction (extra authority; the only way to change name or birth data of a VERIFIED identity). */
 public Outcome changeDemographics(TrustedAccessContext a,UUID command,UUID patient,long expectedRevision,RegistrationDraft draft,boolean correction,String reasonCode,Instant now){
  need(a,correction?"patient:correct":"patient:update");reason(reasonCode);Objects.requireNonNull(draft);
  if(!draft.plausibleAt(org.medicuria.safety.HospitalDay.of(a,now)))throw new Refused("implausible_birth_date");
  return tx(c->changeDemographicsIn(c,a,command,patient,expectedRevision,draft,correction,reasonCode,now));
 }
 /** The same change inside the caller's transaction. The caller has checked who may do it. */
 Outcome changeDemographicsIn(Connection c,TrustedAccessContext a,UUID command,UUID patient,long expectedRevision,RegistrationDraft draft,boolean correction,String reasonCode,Instant now) throws SQLException {
   String kind=correction?"DEMOGRAPHICS_CORRECTED":"DEMOGRAPHICS_UPDATED";
   Recorded done=recorded(c,a,command,patient,kind,reasonCode,null,null);
   if(done!=null){
    if(done.revision()!=expectedRevision+1||!storedDemographics(c,patient,done.revision(),draft))throw new Refused("command_id_reused");
    return new Outcome(true,done.revision());
   }
   Master m=lock(c,patient);
   if("MERGED".equals(m.status()))throw new Refused("patient_merged");
   if(m.revision()!=expectedRevision)throw new Refused("stale_revision");
   String oldName;java.sql.Date oldDob;Integer oldAge;String oldBirth,oldLang,oldSex;Timestamp oldAt;
   try(PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex FROM patient_registration_demographics WHERE patient_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     oldName=r.getString(1);oldDob=r.getDate(2);int age=r.getInt(3);oldAge=r.wasNull()?null:age;oldBirth=r.getString(4);oldLang=r.getString(5);oldAt=r.getTimestamp(6);oldSex=r.getString(7);
    }
   }
   String newSex=RegistrationDraft.AdministrativeSex.codeOf(draft.administrativeSex());
   // A recorded sex (male or female) is never cleared back to "not recorded"; a wrong one is corrected to the other value.
   if(oldSex!=null&&newSex==null)throw new Refused("administrative_sex_required");
   // Administrative sex is part of the identity a verifier checked, so changing it on a verified record is a correction too.
   boolean identityFieldsChange=!Objects.equals(oldName,draft.legalName())||!Objects.equals(oldDob==null?null:oldDob.toLocalDate(),draft.dateOfBirth())||!Objects.equals(newSex,oldSex);
   if("VERIFIED".equals(m.status())&&identityFieldsChange&&!correction)throw new Refused("verified_requires_correction");
   exec(c,"INSERT INTO patient_demographic_history (tenant_id,facility_id,patient_id,revision,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,superseded_at,superseded_by,change_kind,reason_code,administrative_sex) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),patient,m.revision(),oldName,oldDob==null?null:oldDob.toLocalDate(),oldAge,oldBirth,oldLang,oldAt.toInstant(),now,a.actorId(),correction?"CORRECTION":"UPDATE",reasonCode,oldSex);
   long next=m.revision()+1;
   if(exec(c,"UPDATE patient_registration_demographics SET legal_name=?,date_of_birth=?,estimated_age_years=?,birth_information_status=?,preferred_language=?,recorded_at=?,administrative_sex=? WHERE patient_id=?",
     draft.legalName(),draft.dateOfBirth(),draft.estimatedAgeYears(),draft.birthInformation().name(),draft.language(),now,newSex,patient)!=1)throw new Refused("not_found");
   if(exec(c,"UPDATE patient_master_index SET revision=? WHERE patient_id=? AND revision=?",next,patient,m.revision())!=1)throw new Refused("stale_revision");
   event(c,a,command,patient,next,kind,reasonCode,null,null,now);
   outbox(c,a,patient,next,correction?"patient.demographics.corrected":"patient.demographics.updated",command);
   return new Outcome(false,next);
 }

 /** PROVISIONAL -> VERIFIED with evidence, by someone other than the person who registered the patient, unless the hospital allows one person
  *  (rule registration.identity_second_person). The event then says that one person did both, and so does the audit (V1543). */
 public Outcome verifyIdentity(TrustedAccessContext a,UUID command,UUID patient,long expectedRevision,String evidenceRef,Instant now){
  need(a,"patient:identity-verify");evidence(evidenceRef);
  return tx(c->{
   Recorded done=recorded(c,a,command,patient,"IDENTITY_VERIFIED",null,evidenceRef,null);
   if(done!=null){if(done.revision()!=expectedRevision+1)throw new Refused("command_id_reused");return new Outcome(true,done.revision());}
   Master m=lock(c,patient);
   if("MERGED".equals(m.status()))throw new Refused("patient_merged");
   if(!"PROVISIONAL".equals(m.status()))throw new Refused("not_provisional");
   if(m.revision()!=expectedRevision)throw new Refused("stale_revision");
   boolean alone;
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_registration_audit WHERE patient_id=? AND actor_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);s.setObject(2,a.actorId());
    try(ResultSet r=s.executeQuery()){alone=r.next();}
   }
   if(alone&&WorkflowRules.on(c,a,WorkflowRule.REGISTRATION_IDENTITY_SECOND_PERSON))throw new Refused("maker_checker_same_person");
   long next=m.revision()+1;
   event(c,a,command,patient,next,"IDENTITY_VERIFIED",null,evidenceRef,null,now);
   if(exec(c,"UPDATE patient_master_index SET identity_status='VERIFIED',revision=? WHERE patient_id=? AND revision=?",next,patient,m.revision())!=1)throw new Refused("stale_revision");
   outbox(c,a,patient,next,"patient.identity.verified",command);
   if(alone)org.medicuria.safety.SafetyAudit.record(c,a,patient,"M01","patient.identity_verified_one_person",command,"STAFF-JOB-RIGHT","OK",null);
   return new Outcome(false,next);
  });
 }

 /**
  * Records a merge proposal with evidence. Nothing is merged. A replay returns the original request.
  * A pair has one open proposal, in either direction (V153). After a rejection a new command opens a new request; the rejected one stays as it is.
  */
 public MergeRequested requestMerge(TrustedAccessContext a,UUID command,UUID requestId,UUID source,UUID target,String evidenceRef,Instant now){
  need(a,"patient:merge-request");evidence(evidenceRef);
  if(source.equals(target))throw new Refused("same_patient");
  return tx(c->{
   Recorded done=recorded(c,a,command,source,"MERGE_REQUESTED",null,evidenceRef,target);
   if(done!=null){
    // The event and its request were written in one transaction with the same time, so these columns name that request.
    try(PreparedStatement q=c.prepareStatement("SELECT request_id FROM patient_merge_requests WHERE source_patient_id=? AND target_patient_id=? AND evidence_ref=? AND requested_by=? AND requested_at=?")){
     q.setQueryTimeout(5);bind(q,source,target,evidenceRef,a.actorId());q.setTimestamp(5,done.at());
     try(ResultSet r=q.executeQuery()){
      if(!r.next())throw new Refused("unavailable");
      UUID original=r.getObject(1,UUID.class);
      if(r.next())throw new Refused("unavailable"); // never guess between two requests
      return new MergeRequested(true,done.revision(),original);
     }
    }
   }
   Master[] pair=lockPair(c,source,target);Master s=pair[0],t=pair[1];
   if("MERGED".equals(s.status())||"MERGED".equals(t.status()))throw new Refused("patient_merged");
   exec(c,"INSERT INTO patient_merge_requests (tenant_id,facility_id,request_id,source_patient_id,target_patient_id,source_revision,target_revision,evidence_ref,requested_by,requested_at,status) VALUES (?,?,?,?,?,?,?,?,?,?,'PENDING')",
    a.tenantId(),a.facilityId(),requestId,source,target,s.revision(),t.revision(),evidenceRef,a.actorId(),now);
   event(c,a,command,source,s.revision(),"MERGE_REQUESTED",null,evidenceRef,target,now);
   outbox(c,a,source,s.revision(),"patient.merge.requested",command);
   return new MergeRequested(false,s.revision(),requestId);
  });
 }

 /** The two patients a recorded command was about; empty when they cannot be read. */
 Set<UUID> pairOf(UUID command){
  try{return tx(c->{
   Set<UUID> out=new LinkedHashSet<>();
   try(PreparedStatement s=c.prepareStatement("SELECT patient_id,related_patient_id FROM patient_identity_events WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){while(r.next())for(int i=1;i<3;i++)if(r.getObject(i)!=null)out.add(r.getObject(i,UUID.class));}
   }
   return out;
  });}catch(RuntimeException unread){return Set.of();}
 }

 /** A different person (rule registration.merge_second_person) approves (source becomes MERGED into target, terminal) or rejects. Refused if either record changed since the evidence. */
 public Outcome decideMerge(TrustedAccessContext a,UUID command,UUID requestId,boolean approve,String reasonCode,Instant now){
  return decideMerge(a,command,requestId,approve,reasonCode,true,now);
 }
 /** What is still open on a record, by kind (a bed, a queue ticket, orders...); empty when nothing is. */
 static Map<String,Object> openWork(Connection c,UUID patient)throws SQLException{
  Map<String,Object> out=new LinkedHashMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT work_kind,open_count FROM patient_open_work(?)")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){while(r.next())out.put(r.getString(1),r.getLong(2));}
  }
  return out;
 }
 /**
  * As above. {@code openWorkSeen}: the approver was shown the work still open on the record to be closed and goes on; without it an approval that would
  * leave open work behind is refused as open_work, so nobody approves it unaware.
  */
 public Outcome decideMerge(TrustedAccessContext a,UUID command,UUID requestId,boolean approve,String reasonCode,boolean openWorkSeen,Instant now){
  need(a,"patient:merge-decide");reason(reasonCode);
  return tx(c->{
   UUID source,target,requester;long srcRev,tgtRev;
   try(PreparedStatement s=c.prepareStatement("SELECT source_patient_id,target_patient_id,source_revision,target_revision,requested_by FROM patient_merge_requests WHERE request_id=?")){
    s.setQueryTimeout(5);s.setObject(1,requestId);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     source=r.getObject(1,UUID.class);target=r.getObject(2,UUID.class);srcRev=r.getLong(3);tgtRev=r.getLong(4);requester=r.getObject(5,UUID.class);
    }
   }
   String kind=approve?"MERGE_APPROVED":"MERGE_REJECTED";
   // The same person asked and decides: written on the identity event, so the history says it without comparing two records.
   boolean alone=requester.equals(a.actorId());String evidence=alone?"one-person:"+requestId:null;
   Recorded done=recorded(c,a,command,source,kind,reasonCode,evidence,target);
   // Read after the command lock: a concurrent retry must see the decision the first one committed.
   String status;Timestamp decidedAt;
   try(PreparedStatement q=c.prepareStatement("SELECT status,decided_at FROM patient_merge_requests WHERE request_id=?")){
    q.setQueryTimeout(5);q.setObject(1,requestId);
    try(ResultSet r=q.executeQuery()){if(!r.next())throw new Refused("not_found");status=r.getString(1);decidedAt=r.getTimestamp(2);}
   }
   if(done!=null){
    // The same patients can have an earlier decided request, so the recorded decision must be the one on THIS request.
    if(!done.at().equals(decidedAt))throw new Refused("command_id_reused");
    return new Outcome(true,done.revision());
   }
   if(!"PENDING".equals(status))throw new Refused("already_decided");
   if(alone&&WorkflowRules.on(c,a,WorkflowRule.REGISTRATION_MERGE_SECOND_PERSON))throw new Refused("maker_checker_same_person");
   Master[] pair=lockPair(c,source,target);Master s=pair[0],t=pair[1];
   if(approve&&("MERGED".equals(s.status())||"MERGED".equals(t.status())))throw new Refused("patient_merged");
   if(approve&&(s.revision()!=srcRev||t.revision()!=tgtRev))throw new Refused("stale_merge_basis");
   if(approve&&!openWorkSeen&&!openWork(c,source).isEmpty())throw new Refused("open_work");
   if(exec(c,"UPDATE patient_merge_requests SET status=?,decided_by=?,decided_at=?,decision_reason=? WHERE request_id=? AND status='PENDING'",approve?"APPROVED":"REJECTED",a.actorId(),now,reasonCode,requestId)!=1)throw new Refused("already_decided");
   long rev=s.revision();
   if(approve){
    rev=s.revision()+1;
    event(c,a,command,source,rev,kind,reasonCode,evidence,target,now);
    if(exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=? WHERE patient_id=? AND revision=?",target,rev,source,s.revision())!=1)throw new Refused("stale_merge_basis");
    outbox(c,a,source,rev,"patient.merged",command,target);
    follow(c,a,command,target,source,now);
    PatientIdentityProofService.revokeOnIdentityChange(this,c,a,command,source,rev,"PATIENT_MERGED",now);
   }else{
    event(c,a,command,source,rev,kind,reasonCode,evidence,target,now);
    outbox(c,a,source,rev,"patient.merge.rejected",command);
   }
   return new Outcome(false,rev);
  });
 }

 static String instant(ResultSet r,int column)throws SQLException{Timestamp t=r.getTimestamp(column);return t==null?null:t.toInstant().toString();}

 /** Merge and unmerge history of one patient, as source or target. */
 public Map<String,Object> lineage(TrustedAccessContext a,UUID patient){
  need(a,"patient:read");
  return tx(c->{
   lock(c,patient);
   List<Map<String,Object>> merges=new ArrayList<>(),unmerges=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT request_id,source_patient_id,target_patient_id,status,requested_at,decided_at,decision_reason FROM patient_merge_requests WHERE source_patient_id=? OR target_patient_id=? ORDER BY requested_at,request_id LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,patient);s.setObject(2,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("requestId",r.getString(1));m.put("sourcePatientId",r.getString(2));m.put("targetPatientId",r.getString(3));m.put("status",r.getString(4));m.put("requestedAt",instant(r,5));m.put("decidedAt",instant(r,6));m.put("decisionReason",r.getString(7));merges.add(m);}}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT request_id,merge_request_id,source_patient_id,target_patient_id,status,restore_status,evidence_ref,requested_by,requested_at,decided_at,decision_reason FROM patient_unmerge_requests WHERE source_patient_id=? OR target_patient_id=? ORDER BY requested_at,request_id LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,patient);s.setObject(2,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("requestId",r.getString(1));m.put("mergeRequestId",r.getString(2));m.put("sourcePatientId",r.getString(3));m.put("targetPatientId",r.getString(4));m.put("status",r.getString(5));m.put("restoreStatus",r.getString(6));m.put("evidenceRef",r.getString(7));m.put("requestedBy",r.getString(8));m.put("requestedAt",instant(r,9));m.put("decidedAt",instant(r,10));m.put("decisionReason",r.getString(11));unmerges.add(m);}}
   }
   Map<String,Object> out=new LinkedHashMap<>();numbered(c,merges,PAIR);numbered(c,unmerges,PAIR);out.put("merges",merges);out.put("unmerges",unmerges);out.put("attributions",PatientMergeReversal.items(c,"status='ASSIGNED' AND (source_patient_id=? OR target_patient_id=?)",patient,patient));return out;
  });
 }

 /** Requests waiting for a decision in the actor's facility, so a decider chooses from a queue. */
 public Map<String,Object> mergeQueue(TrustedAccessContext a){
  need(a,"patient:merge-decide");
  return tx(c->{
   List<Map<String,Object>> merges=new ArrayList<>(),unmerges=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT request_id,source_patient_id,target_patient_id,evidence_ref,requested_at FROM patient_merge_requests WHERE status='PENDING' ORDER BY requested_at,request_id LIMIT 100")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("requestId",r.getString(1));m.put("sourcePatientId",r.getString(2));m.put("targetPatientId",r.getString(3));m.put("evidenceRef",r.getString(4));m.put("requestedAt",instant(r,5));merges.add(m);}}
   }
   for(Map<String,Object> m:merges)m.put("openWork",openWork(c,UUID.fromString((String)m.get("sourcePatientId"))));
   try(PreparedStatement s=c.prepareStatement("SELECT request_id,source_patient_id,target_patient_id,restore_status,evidence_ref,requested_at FROM patient_unmerge_requests WHERE status='PENDING' ORDER BY requested_at,request_id LIMIT 100")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("requestId",r.getString(1));m.put("sourcePatientId",r.getString(2));m.put("targetPatientId",r.getString(3));m.put("restoreStatus",r.getString(4));m.put("evidenceRef",r.getString(5));m.put("requestedAt",instant(r,6));unmerges.add(m);}}
   }
   Map<String,Object> out=new LinkedHashMap<>();numbered(c,merges,PAIR);numbered(c,unmerges,PAIR);out.put("merges",merges);out.put("unmerges",unmerges);return out;
  });
 }

 /** Existing patients in scope sharing a server-computed keyed lookup HMAC (the index is populated by the reviewed indexing service). */
 public List<UUID> duplicateCandidates(TrustedAccessContext a,byte[] lookupHmac,int limit){
  need(a,"patient:register");
  if(lookupHmac==null||lookupHmac.length!=32)throw new Refused("invalid_lookup");
  if(limit<1||limit>50)throw new Refused("invalid_limit");
  return tx(c->{
   List<UUID> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT patient_id FROM patient_identity_lookup WHERE lookup_hmac=? ORDER BY patient_id LIMIT ?")){
    s.setQueryTimeout(5);s.setBytes(1,lookupHmac);s.setInt(2,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
   }
   return out;
  });
 }

 /**
  * Facility-wide duplicate pairs for the records officer (drawing 21, Possible duplicate patients): every pair of non-merged patients of
  * the actor's facility sharing a keyed lookup token, without a pending merge request between them. Opaque ids and the match basis only;
  * never auto-merges (a merge still needs a request and a different decider). Reviewer-only (patient:identity-review). At most 200 pairs.
  */
 public Map<String,Object> duplicatePairs(TrustedAccessContext a){
  need(a,"patient:identity-review");
  return tx(c->{
   List<Map<String,Object>> pairs=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT a.patient_id,b.patient_id,greatest(a.candidate_revision,b.candidate_revision) FROM patient_identity_lookup a "+
    "JOIN patient_identity_lookup b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.lookup_hmac=a.lookup_hmac AND b.patient_id>a.patient_id "+
    "JOIN patient_master_index ma ON ma.tenant_id=a.tenant_id AND ma.patient_id=a.patient_id AND ma.identity_status<>'MERGED' "+
    "JOIN patient_master_index mb ON mb.tenant_id=b.tenant_id AND mb.patient_id=b.patient_id AND mb.identity_status<>'MERGED' "+
    "WHERE a.tenant_id=? AND a.facility_id=? AND NOT EXISTS(SELECT 1 FROM patient_merge_requests r WHERE r.status='PENDING' AND "+
    "((r.source_patient_id=a.patient_id AND r.target_patient_id=b.patient_id) OR (r.source_patient_id=b.patient_id AND r.target_patient_id=a.patient_id))) "+
    "ORDER BY 3 DESC,1,2 LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("firstPatientId",r.getString(1));m.put("secondPatientId",r.getString(2));
     m.put("candidateRevision",r.getLong(3));m.put("basis","KEYED_NAME_DOB_MATCH");pairs.add(m);}}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("pairs",numbered(c,pairs,"firstPatientId","firstPatientNumber","secondPatientId","secondPatientNumber"));return out;
  });
 }

 /** Reviewer-only queue entry: other non-merged patients in the same facility whose keyed lookup token equals this patient's. Never auto-merges; a merge still needs request + a different decider. */
 public List<Map<String,Object>> reviewCandidates(TrustedAccessContext a,UUID patient,int limit){
  need(a,"patient:identity-review");
  if(limit<1||limit>20)throw new Refused("invalid_limit");
  return tx(c->{
   lock(c,patient);
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT o.patient_id,o.candidate_revision,m.identity_status FROM patient_identity_lookup me JOIN patient_identity_lookup o ON o.tenant_id=me.tenant_id AND o.facility_id=me.facility_id AND o.lookup_hmac=me.lookup_hmac AND o.patient_id<>me.patient_id JOIN patient_master_index m ON m.tenant_id=o.tenant_id AND m.patient_id=o.patient_id WHERE me.patient_id=? AND m.identity_status<>'MERGED' ORDER BY o.patient_id LIMIT ?")){
    s.setQueryTimeout(5);s.setObject(1,patient);s.setInt(2,limit);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r.getObject(1).toString());m.put("candidateRevision",r.getLong(2));m.put("identityStatus",r.getString(3));m.put("basis","KEYED_NAME_DOB_MATCH");out.add(m);}}
   }
   return numbered(c,out,"patientId","patientNumber");
  });
 }

 /**
  * The drawn "Possible duplicates" of one record: the keyed name and birth-date matches of {@link #reviewCandidates}, then the other non-merged
  * records of the facility with the same date of birth and the same recorded sex. Each item says on what basis it is listed. The same phone number
  * is added by the HTTP adapter, because the numbers are sealed. Reviewer-only (patient:identity-review); never merges anything.
  */
 public List<Map<String,Object>> possibleDuplicates(TrustedAccessContext a,UUID patient,int limit){
  List<Map<String,Object>> out=new ArrayList<>(reviewCandidates(a,patient,limit));
  Set<Object> seen=new HashSet<>();for(var m:out)seen.add(m.get("patientId"));
  if(out.size()>=limit)return out;
  out.addAll(tx(c->{
   List<Map<String,Object>> more=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT o.patient_id,m.revision,m.identity_status FROM patient_registration_demographics me "+
    "JOIN patient_registration_demographics o ON o.tenant_id=me.tenant_id AND o.facility_id=me.facility_id AND o.date_of_birth=me.date_of_birth AND o.administrative_sex=me.administrative_sex AND o.patient_id<>me.patient_id "+
    "JOIN patient_master_index m ON m.tenant_id=o.tenant_id AND m.patient_id=o.patient_id "+
    "WHERE me.tenant_id=? AND me.facility_id=? AND me.patient_id=? AND m.identity_status<>'MERGED' ORDER BY o.legal_name,o.patient_id LIMIT ?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,patient);s.setInt(4,limit+seen.size());
    try(ResultSet r=s.executeQuery()){while(r.next()&&out.size()+more.size()<limit){
     String id=r.getObject(1).toString();if(!seen.add(id))continue;
     Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",id);m.put("candidateRevision",r.getLong(2));m.put("identityStatus",r.getString(3));m.put("basis","SAME_BIRTH_DATE_AND_SEX");more.add(m);
    }}
   }
   return numbered(c,more,"patientId","patientNumber");
  }));
  return out;
 }

 private static final Pattern EVIDENCE_KIND=Pattern.compile("^([A-Z][A-Z_]{2,63}):.+$");
 /**
  * The change history of one record as the drawing shows it, oldest first: every replaced state with its OLD name, date of birth, sex and phone,
  * who replaced it, when and why; every phone change; and who verified the identity, when and on what evidence. Needs patient:read, like the record
  * itself. {@code phones} are the recorded own numbers (they need patient:attribute-read and are read by the caller); null when they may not or
  * could not be read, and then every phone is null. {@code fullEvidence} adds the evidence reference, which holds the document number, for a
  * holder of patient:attribute-read; everybody else gets only the kind of document.
  */
 public List<Map<String,Object>> changeHistory(TrustedAccessContext a,UUID patient,List<PatientAttributeService.PhoneRecord> phones,boolean fullEvidence){
  need(a,"patient:read");
  record Entry(Instant at,Map<String,Object> body){}
  List<Entry> all=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_master_index WHERE patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");}
   }
   List<Entry> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT superseded_at,superseded_by,change_kind,reason_code,legal_name,date_of_birth,estimated_age_years,birth_information_status,administrative_sex,preferred_language FROM patient_demographic_history WHERE patient_id=? ORDER BY revision LIMIT 500")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Instant at=r.getTimestamp(1).toInstant();Map<String,Object> m=new LinkedHashMap<>();
     m.put("kind","DETAILS_CHANGED");m.put("at",at.toString());m.put("actorId",r.getObject(2).toString());m.put("changeKind",r.getString(3));m.put("reasonCode",r.getString(4));
     m.put("legalName",r.getString(5));java.sql.Date dob=r.getDate(6);m.put("dateOfBirth",dob==null?null:dob.toLocalDate().toString());
     int age=r.getInt(7);m.put("estimatedAgeYears",r.wasNull()?null:age);m.put("birthInformation",r.getString(8));
     m.put("administrativeSex",RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(9)));m.put("language",r.getString(10));
     m.put("phone",phoneBefore(phones,at));
     out.add(new Entry(at,m));
    }}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT recorded_at,actor_id,evidence_ref,single_person_allowed FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_VERIFIED' ORDER BY recorded_at LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Instant at=r.getTimestamp(1).toInstant();String ref=r.getString(3);var kind=EVIDENCE_KIND.matcher(ref==null?"":ref);
     Map<String,Object> m=new LinkedHashMap<>();m.put("kind","IDENTITY_VERIFIED");m.put("at",at.toString());m.put("actorId",r.getObject(2).toString());
     m.put("evidenceKind",kind.matches()?kind.group(1):null);m.put("evidenceRef",fullEvidence?ref:null);m.put("onePerson",r.getBoolean(4));
     out.add(new Entry(at,m));
    }}
   }
   return out;
  });
  // A new number replaces the one before it: the entry carries the OLD number, like the other details.
  for(int i=1;phones!=null&&i<phones.size();i++){
   var p=phones.get(i);if(p.value().equals(phones.get(i-1).value()))continue;
   Map<String,Object> m=new LinkedHashMap<>();m.put("kind","PHONE_CHANGED");m.put("at",p.recordedAt().toString());m.put("actorId",p.recordedBy().toString());m.put("phone",phones.get(i-1).value());
   all.add(new Entry(p.recordedAt(),m));
  }
  all.sort(Comparator.comparing(Entry::at));
  List<Map<String,Object>> items=new ArrayList<>();for(Entry e:all)items.add(e.body());
  return items;
 }
 /** The number on the record just before that moment; null when none was recorded or the numbers were not read. */
 private static String phoneBefore(List<PatientAttributeService.PhoneRecord> phones,Instant at){
  String last=null;if(phones!=null)for(var p:phones)if(p.recordedAt().isBefore(at))last=p.value();
  return last;
 }

 /**
  * Aggregate counts for the reception Patients and Reports charts: every record of the actor's home
  * facility by identity state (VERIFIED, PROVISIONAL, MERGED) and by recorded sex (female, male, or
  * not recorded — never a third sex). Counts only; no patient leaves this read. Needs patient:read,
  * the same capability as the patient page it summarises.
  */
 public Map<String,Object> counts(TrustedAccessContext a){
  need(a,"patient:read");
  return tx(c->{
   Map<String,Long> byState=new LinkedHashMap<>(),bySex=new LinkedHashMap<>();
   bySex.put("female",0L);bySex.put("male",0L);bySex.put("notRecorded",0L);
   long total=0;
   try(PreparedStatement s=c.prepareStatement("SELECT m.identity_status,d.administrative_sex,count(*) FROM patient_master_index m "+
    "LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id AND d.facility_id=m.home_facility_id "+
    "WHERE m.tenant_id=? AND m.home_facility_id=? GROUP BY m.identity_status,d.administrative_sex")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){while(r.next()){
     String state=r.getString(1),sex=RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(2));
     long n=r.getLong(3);total+=n;
     byState.merge(state,n,Long::sum);
     bySex.merge(sex==null?"notRecorded":sex,n,Long::sum);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("total",total);out.put("byState",byState);out.put("bySex",bySex);
   return out;
  });
 }

 private static final String[] PAIR={"sourcePatientId","sourcePatientNumber","targetPatientId","targetPatientNumber"};
 /** The hospital patient number (V1380) of the patient_master_index row "m". */
 static final String NUMBER="(SELECT h.patient_number FROM patient_hospital_numbers h WHERE h.tenant_id=m.tenant_id AND h.patient_id=m.patient_id)";
 /** Puts the patient number under {@code name} beside the patient id under {@code id}: one read for the whole list. */
 static List<Map<String,Object>> numbered(Connection c,List<Map<String,Object>> rows,String... idThenName) throws SQLException {
  List<UUID> ids=new ArrayList<>();
  for(var m:rows)for(int i=0;i<idThenName.length;i+=2)if(m.get(idThenName[i]) instanceof String s)ids.add(UUID.fromString(s));
  var numbers=org.medicuria.registration.api.PatientRecordNumbers.of(c,ids);
  for(var m:rows)for(int i=0;i<idThenName.length;i+=2)m.put(idThenName[i+1],m.get(idThenName[i]) instanceof String s?numbers.get(UUID.fromString(s)):null);
  return rows;
 }
 /** The most patients one names read answers: the longest list page. */
 public static final int MAX_NAMES=50;
 /** Only who a patient is: name and patient number. For the jobs that carry or fetch a patient and never open the record (dispatcher, ambulance crew). */
 static final String NAMES="patient:names";
 /**
  * Who the patients of one list are, in one read: legal name, birth date, estimated age and sex. Permission patient:read as {@link #read}; a holder of
  * {@link #NAMES} alone gets the name and the patient number, and null for the rest. The same row-level security as {@link #read}; a patient the caller may not see, or who does not exist, is left out of the answer, so the two cannot be told apart.
  */
 public Map<String,Object> names(TrustedAccessContext a,Collection<UUID> patients){
  boolean details=a.capabilities().contains("patient:read");if(!details)need(a,NAMES);
  if(patients.isEmpty()||patients.size()>MAX_NAMES)throw new Refused("invalid_limit");
  return tx(c->{
   List<Map<String,Object>> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.patient_id,d.legal_name,d.date_of_birth,d.estimated_age_years,d.administrative_sex,"+NUMBER+",patient_is_deceased(m.tenant_id,m.patient_id) FROM patient_master_index m LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id WHERE m.patient_id=ANY(?) ORDER BY m.patient_id")){
    s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("uuid",patients.toArray()));
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("patientId",r.getObject(1).toString());m.put("legalName",r.getString(2));
     m.put("dateOfBirth",!details||r.getDate(3)==null?null:r.getDate(3).toString());
     int age=r.getInt(4);m.put("estimatedAgeYears",!details||r.wasNull()?null:age);
     m.put("administrativeSex",details?RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(5)):null);m.put("patientNumber",r.getString(6));m.put("deceased",details?r.getBoolean(7):null);
     items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);return out;
  });
 }

 /** One patient in the actor's own facility: status, revision, current demographics and the superseded lineage. Demographics are null when none is recorded, as in the list. */
 public Map<String,Object> read(TrustedAccessContext a,UUID patient){
  need(a,"patient:read");
  return tx(c->{
   Map<String,Object> out=new LinkedHashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.identity_status,m.revision,m.merged_into_patient_id,d.legal_name,d.date_of_birth,d.estimated_age_years,d.birth_information_status,d.preferred_language,d.administrative_sex,"+NUMBER+" FROM patient_master_index m LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id WHERE m.patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     out.put("patientId",patient.toString());out.put("patientNumber",r.getString(10));out.put("identityStatus",r.getString(1));out.put("revision",r.getLong(2));
     out.put("mergedInto",r.getObject(3)==null?null:r.getObject(3).toString());
     out.put("legalName",r.getString(4));out.put("dateOfBirth",r.getDate(5)==null?null:r.getDate(5).toString());
     int age=r.getInt(6);out.put("estimatedAgeYears",r.wasNull()?null:age);out.put("birthInformation",r.getString(7));out.put("language",r.getString(8));out.put("administrativeSex",RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(9)));
    }
   }
   List<Map<String,Object>> hist=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT revision,change_kind,reason_code,superseded_by,superseded_at,administrative_sex FROM patient_demographic_history WHERE patient_id=? ORDER BY revision")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> h=new LinkedHashMap<>();h.put("supersededRevision",r.getLong(1));h.put("changeKind",r.getString(2));h.put("reasonCode",r.getString(3));h.put("supersededBy",r.getObject(4).toString());h.put("supersededAt",r.getTimestamp(5).toInstant().toString());h.put("administrativeSex",RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(6)));hist.add(h);
    }}
   }
   out.put("history",hist);
   return out;
  });
 }

 /**
  * Reception "Patients" list: the facility's registrations, newest first by registration time (the single
  * patient_registration_audit row written when the record was created; demographic edits do not move a patient up).
  * Keyset paging on (registered_at DESC, patient_id DESC); the cursor is opaque base64url and carries no name.
  * Facility and tenant come only from the verified context and row-level security; needs patient:read like read().
  * statusFilter is null (all) or one of PROVISIONAL, VERIFIED, MERGED (the drawing's All/Verified/Provisional/Merged tabs).
  */
 public Map<String,Object> recentPage(TrustedAccessContext a,int limit,String cursor,String statusFilter){
  need(a,"patient:read");
  if(limit<1||limit>100)throw new Refused("invalid_limit");
  if(statusFilter!=null&&!Set.of("PROVISIONAL","VERIFIED","MERGED").contains(statusFilter))throw new Refused("invalid_limit");
  final java.time.Instant afterAt;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){afterAt=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Refused("invalid_cursor");
   try{
    String[] p=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(p.length!=3||!p[0].equals("recent"))throw new Refused("invalid_cursor");
    afterAt=java.time.Instant.parse(p[1]);afterId=UUID.fromString(p[2]);
   }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){throw new Refused("invalid_cursor");}
  }
  return tx(c->{
   List<Map<String,Object>> rows=new ArrayList<>();List<java.time.Instant> at=new ArrayList<>();
   // Only this facility's registrations (RLS also limits rows to the caller's tenant and facility).
   String sql="SELECT m.patient_id,m.identity_status,m.revision,ra.recorded_at,d.legal_name,d.date_of_birth,d.estimated_age_years,d.birth_information_status,d.administrative_sex,"+NUMBER
    +" FROM patient_registration_audit ra JOIN patient_master_index m ON m.tenant_id=ra.tenant_id AND m.patient_id=ra.patient_id"
    +" LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id"
    +" WHERE ra.facility_id=?"+(statusFilter==null?"":" AND m.identity_status=?")
    +(afterAt==null?"":" AND (ra.recorded_at,ra.patient_id)<(?,?)")
    +" ORDER BY ra.recorded_at DESC,ra.patient_id DESC LIMIT ?";
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);int i=1;s.setObject(i++,a.facilityId());
    if(statusFilter!=null)s.setString(i++,statusFilter);
    if(afterAt!=null){s.setObject(i++,java.time.OffsetDateTime.ofInstant(afterAt,java.time.ZoneOffset.UTC));s.setObject(i++,afterId);}
    s.setInt(i,limit+1);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("patientId",r.getObject(1).toString());m.put("patientNumber",r.getString(10));m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));
     java.time.Instant reg=r.getTimestamp(4).toInstant();at.add(reg);m.put("registeredAt",reg.toString());
     m.put("legalName",r.getString(5));
     java.sql.Date dob=r.getDate(6);m.put("dateOfBirth",dob==null?null:dob.toLocalDate().toString());
     Object est=r.getObject(7);m.put("estimatedAgeYears",est);m.put("birthInformationStatus",r.getString(8));
     m.put("administrativeSex",RegistrationDraft.AdministrativeSex.recordedOrNull(r.getString(9)));
     rows.add(m);
    }}
   }
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);
   if(more)out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(("recent|"+at.get(limit-1)+"|"+items.get(limit-1).get("patientId")).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   return out;
  });
 }

 /** Keyset page over the facility's patients ordered by patient id; the cursor is an opaque position and exposes nothing by itself. */
 public Map<String,Object> page(TrustedAccessContext a,int limit,String cursor){
  need(a,"patient:read");
  if(limit<1||limit>100)throw new Refused("invalid_limit");
  final UUID after;
  if(cursor==null||cursor.isEmpty())after=null;
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Refused("invalid_cursor");
   try{
    String[] p=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(p.length!=2||!p[0].equals("patients"))throw new Refused("invalid_cursor");
    after=UUID.fromString(p[1]);
   }catch(IllegalArgumentException e){throw new Refused("invalid_cursor");}
  }
  return tx(c->{
   List<Map<String,Object>> rows=new ArrayList<>();
   String sql="SELECT m.patient_id,m.identity_status,m.revision,"+NUMBER+" FROM patient_master_index m"+(after==null?"":" WHERE m.patient_id>?")+" ORDER BY m.patient_id LIMIT ?";
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);int i=1;if(after!=null)s.setObject(i++,after);s.setInt(i,limit+1);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r.getObject(1).toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));m.put("patientNumber",r.getString(4));rows.add(m);}}
   }
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);
   if(more)out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(("patients|"+items.get(items.size()-1).get("patientId")).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   return out;
  });
 }
}
