package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 identity lifecycle on PostgreSQL: demographic update and correction with superseded-state lineage, identity verification (maker-checker),
 * duplicate-candidate lookup and merge governance (a request with evidence, a DIFFERENT person decides, never automatic).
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
 public PatientIdentityJdbc(RegistrationJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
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
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static void bind(PreparedStatement s,Object... binds) throws SQLException {
  for(int i=0;i<binds.length;i++){
   Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof java.time.LocalDate d)s.setDate(i+1,java.sql.Date.valueOf(d));
   else s.setObject(i+1,b);
  }
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);bind(s,binds);return s.executeUpdate();}
 }
 private static String reason(String r){if(r==null||!REASON.matcher(r).matches())throw new Refused("invalid_reason");return r;}
 private static String evidence(String e){if(e==null||!EVIDENCE.matcher(e).matches())throw new Refused("invalid_evidence");return e;}

 private record Master(String status,long revision,UUID mergedInto){}
 private Master lock(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status,revision,merged_into_patient_id FROM patient_master_index WHERE patient_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new Master(r.getString(1),r.getLong(2),r.getObject(3,UUID.class));}
  }
 }
 /** Locks both records in one fixed order, so a proposal for A and B and one for B and A wait for each other instead of deadlocking. */
 private Master[] lockPair(Connection c,UUID source,UUID target) throws SQLException {
  if(source.compareTo(target)<0){Master s=lock(c,source);return new Master[]{s,lock(c,target)};}
  Master t=lock(c,target);return new Master[]{lock(c,source),t};
 }
 /** Returns the revision of an earlier identical command, or null when the command id is new. Same id with another effect is refused. */
 private Long replay(Connection c,UUID command,UUID patient,String kind) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,event_kind,patient_revision FROM patient_identity_events WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    if(!patient.equals(r.getObject(1,UUID.class))||!kind.equals(r.getString(2)))throw new Refused("command_id_reused");
    return r.getLong(3);
   }
  }
 }
 private record Recorded(long revision,Timestamp at){}
 /**
  * Serialises one command id until this transaction ends, then returns what it recorded earlier, or null when it is new.
  * The patient, kind, actor, reason, evidence and related patient must all match the recorded event.
  */
 private Recorded recorded(Connection c,TrustedAccessContext a,UUID command,UUID patient,String kind,String reason,String evidence,UUID related) throws SQLException {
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
  try(PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language FROM ("
    +"SELECT revision,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language FROM patient_demographic_history WHERE patient_id=? AND revision>=?"
    +" UNION ALL SELECT 9223372036854775807,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language FROM patient_registration_demographics WHERE patient_id=?"
    +") states ORDER BY revision LIMIT 1")){
   s.setQueryTimeout(5);bind(s,patient,revision,patient);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return false;
    java.sql.Date dob=r.getDate(2);int age=r.getInt(3);Integer years=r.wasNull()?null:age;
    return Objects.equals(d.legalName(),r.getString(1))&&Objects.equals(d.dateOfBirth(),dob==null?null:dob.toLocalDate())&&Objects.equals(d.estimatedAgeYears(),years)
     &&d.birthInformation().name().equals(r.getString(4))&&Objects.equals(d.language(),r.getString(5));
   }
  }
 }
 private void event(Connection c,TrustedAccessContext a,UUID command,UUID patient,long revision,String kind,String reason,String evidence,UUID related,Instant now) throws SQLException {
  exec(c,"INSERT INTO patient_identity_events (tenant_id,facility_id,event_id,command_id,patient_id,patient_revision,event_kind,actor_id,reason_code,evidence_ref,related_patient_id,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),command,patient,revision,kind,a.actorId(),reason,evidence,related,now);
 }
 private void outbox(Connection c,TrustedAccessContext a,UUID patient,long revision,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'patient',?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),patient,revision,type,correlation);
 }

 /** Demographic update (plain) or correction (extra authority; the only way to change name or birth data of a VERIFIED identity). */
 public Outcome changeDemographics(TrustedAccessContext a,UUID command,UUID patient,long expectedRevision,RegistrationDraft draft,boolean correction,String reasonCode,Instant now){
  need(a,correction?"patient:correct":"patient:update");reason(reasonCode);Objects.requireNonNull(draft);
  if(!draft.plausibleAt(java.time.LocalDate.ofInstant(now,java.time.ZoneOffset.UTC)))throw new Refused("implausible_birth_date");
  String kind=correction?"DEMOGRAPHICS_CORRECTED":"DEMOGRAPHICS_UPDATED";
  return tx(c->{
   Recorded done=recorded(c,a,command,patient,kind,reasonCode,null,null);
   if(done!=null){
    if(done.revision()!=expectedRevision+1||!storedDemographics(c,patient,done.revision(),draft))throw new Refused("command_id_reused");
    return new Outcome(true,done.revision());
   }
   Master m=lock(c,patient);
   if("MERGED".equals(m.status()))throw new Refused("patient_merged");
   if(m.revision()!=expectedRevision)throw new Refused("stale_revision");
   String oldName;java.sql.Date oldDob;Integer oldAge;String oldBirth,oldLang;Timestamp oldAt;
   try(PreparedStatement s=c.prepareStatement("SELECT legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at FROM patient_registration_demographics WHERE patient_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     oldName=r.getString(1);oldDob=r.getDate(2);int age=r.getInt(3);oldAge=r.wasNull()?null:age;oldBirth=r.getString(4);oldLang=r.getString(5);oldAt=r.getTimestamp(6);
    }
   }
   boolean identityFieldsChange=!Objects.equals(oldName,draft.legalName())||!Objects.equals(oldDob==null?null:oldDob.toLocalDate(),draft.dateOfBirth());
   if("VERIFIED".equals(m.status())&&identityFieldsChange&&!correction)throw new Refused("verified_requires_correction");
   exec(c,"INSERT INTO patient_demographic_history (tenant_id,facility_id,patient_id,revision,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,superseded_at,superseded_by,change_kind,reason_code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),patient,m.revision(),oldName,oldDob==null?null:oldDob.toLocalDate(),oldAge,oldBirth,oldLang,oldAt.toInstant(),now,a.actorId(),correction?"CORRECTION":"UPDATE",reasonCode);
   long next=m.revision()+1;
   if(exec(c,"UPDATE patient_registration_demographics SET legal_name=?,date_of_birth=?,estimated_age_years=?,birth_information_status=?,preferred_language=?,recorded_at=? WHERE patient_id=?",
     draft.legalName(),draft.dateOfBirth(),draft.estimatedAgeYears(),draft.birthInformation().name(),draft.language(),now,patient)!=1)throw new Refused("not_found");
   if(exec(c,"UPDATE patient_master_index SET revision=? WHERE patient_id=? AND revision=?",next,patient,m.revision())!=1)throw new Refused("stale_revision");
   event(c,a,command,patient,next,kind,reasonCode,null,null,now);
   outbox(c,a,patient,next,correction?"patient.demographics.corrected":"patient.demographics.updated",command);
   return new Outcome(false,next);
  });
 }

 /** PROVISIONAL -> VERIFIED with evidence, by someone other than the person who registered the patient. */
 public Outcome verifyIdentity(TrustedAccessContext a,UUID command,UUID patient,long expectedRevision,String evidenceRef,Instant now){
  need(a,"patient:identity-verify");evidence(evidenceRef);
  return tx(c->{
   Recorded done=recorded(c,a,command,patient,"IDENTITY_VERIFIED",null,evidenceRef,null);
   if(done!=null){if(done.revision()!=expectedRevision+1)throw new Refused("command_id_reused");return new Outcome(true,done.revision());}
   Master m=lock(c,patient);
   if("MERGED".equals(m.status()))throw new Refused("patient_merged");
   if(!"PROVISIONAL".equals(m.status()))throw new Refused("not_provisional");
   if(m.revision()!=expectedRevision)throw new Refused("stale_revision");
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_registration_audit WHERE patient_id=? AND actor_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);s.setObject(2,a.actorId());
    try(ResultSet r=s.executeQuery()){if(r.next())throw new Refused("maker_checker_same_person");}
   }
   long next=m.revision()+1;
   event(c,a,command,patient,next,"IDENTITY_VERIFIED",null,evidenceRef,null,now);
   if(exec(c,"UPDATE patient_master_index SET identity_status='VERIFIED',revision=? WHERE patient_id=? AND revision=?",next,patient,m.revision())!=1)throw new Refused("stale_revision");
   outbox(c,a,patient,next,"patient.identity.verified",command);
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

 /** A different person approves (source becomes MERGED into target, terminal) or rejects. Refused if either record changed since the evidence. */
 public Outcome decideMerge(TrustedAccessContext a,UUID command,UUID requestId,boolean approve,String reasonCode,Instant now){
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
   Recorded done=recorded(c,a,command,source,kind,reasonCode,null,target);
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
   if(requester.equals(a.actorId()))throw new Refused("maker_checker_same_person");
   Master[] pair=lockPair(c,source,target);Master s=pair[0],t=pair[1];
   if(approve&&("MERGED".equals(s.status())||"MERGED".equals(t.status())))throw new Refused("patient_merged");
   if(approve&&(s.revision()!=srcRev||t.revision()!=tgtRev))throw new Refused("stale_merge_basis");
   if(exec(c,"UPDATE patient_merge_requests SET status=?,decided_by=?,decided_at=?,decision_reason=? WHERE request_id=? AND status='PENDING'",approve?"APPROVED":"REJECTED",a.actorId(),now,reasonCode,requestId)!=1)throw new Refused("already_decided");
   long rev=s.revision();
   if(approve){
    rev=s.revision()+1;
    event(c,a,command,source,rev,kind,reasonCode,null,target,now);
    if(exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=? WHERE patient_id=? AND revision=?",target,rev,source,s.revision())!=1)throw new Refused("stale_merge_basis");
    outbox(c,a,source,rev,"patient.merged",command);
   }else{
    event(c,a,command,source,rev,kind,reasonCode,null,target,now);
    outbox(c,a,source,rev,"patient.merge.rejected",command);
   }
   return new Outcome(false,rev);
  });
 }

 /** Proposes reversing the current merge of this patient, with evidence. Nothing changes until a different person approves. A replay returns the original request. */
 public UUID requestUnmerge(TrustedAccessContext a,UUID command,UUID requestId,UUID source,String evidenceRef,Instant now){
  need(a,"patient:merge-request");evidence(evidenceRef);
  return tx(c->{
   if(replay(c,command,source,"UNMERGE_REQUESTED")!=null){
    try(PreparedStatement s=c.prepareStatement("SELECT request_id FROM patient_unmerge_requests WHERE source_patient_id=? ORDER BY requested_at DESC LIMIT 1")){
     s.setQueryTimeout(5);s.setObject(1,source);
     try(ResultSet r=s.executeQuery()){if(r.next())return r.getObject(1,UUID.class);throw new Refused("not_found");}
    }
   }
   Master s=lock(c,source);
   if(!"MERGED".equals(s.status())||s.mergedInto()==null)throw new Refused("not_merged");
   UUID merge;
   try(PreparedStatement q=c.prepareStatement("SELECT request_id FROM patient_merge_requests WHERE source_patient_id=? AND target_patient_id=? AND status='APPROVED' ORDER BY decided_at DESC LIMIT 1")){
    q.setQueryTimeout(5);q.setObject(1,source);q.setObject(2,s.mergedInto());
    try(ResultSet r=q.executeQuery()){if(!r.next())throw new Refused("not_merged");merge=r.getObject(1,UUID.class);}
   }
   // VERIFIED never downgrades and is only reached through a recorded verification, so that event decides what the patient returns to.
   String restore;
   try(PreparedStatement q=c.prepareStatement("SELECT 1 FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_VERIFIED' LIMIT 1")){
    q.setQueryTimeout(5);q.setObject(1,source);
    try(ResultSet r=q.executeQuery()){restore=r.next()?"VERIFIED":"PROVISIONAL";}
   }
   exec(c,"INSERT INTO patient_unmerge_requests (tenant_id,facility_id,request_id,merge_request_id,source_patient_id,target_patient_id,merged_revision,restore_status,evidence_ref,requested_by,requested_at,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING')",
    a.tenantId(),a.facilityId(),requestId,merge,source,s.mergedInto(),s.revision(),restore,evidenceRef,a.actorId(),now);
   event(c,a,command,source,s.revision(),"UNMERGE_REQUESTED",null,evidenceRef,s.mergedInto(),now);
   outbox(c,a,source,s.revision(),"patient.unmerge.requested",command);
   return requestId;
  });
 }

 /** A different person approves (the patient returns to its pre-merge status and the pointer clears) or rejects. Refused if the patient changed since the request. */
 public Outcome decideUnmerge(TrustedAccessContext a,UUID command,UUID requestId,boolean approve,String reasonCode,Instant now){
  need(a,"patient:merge-decide");reason(reasonCode);
  return tx(c->{
   UUID source,target,requester;long mergedRev;String status,restore;
   try(PreparedStatement q=c.prepareStatement("SELECT source_patient_id,target_patient_id,merged_revision,requested_by,status,restore_status FROM patient_unmerge_requests WHERE request_id=?")){
    q.setQueryTimeout(5);q.setObject(1,requestId);
    try(ResultSet r=q.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     source=r.getObject(1,UUID.class);target=r.getObject(2,UUID.class);mergedRev=r.getLong(3);requester=r.getObject(4,UUID.class);status=r.getString(5);restore=r.getString(6);
    }
   }
   String kind=approve?"UNMERGE_APPROVED":"UNMERGE_REJECTED";
   Long done=replay(c,command,source,kind);if(done!=null)return new Outcome(true,done);
   if(!"PENDING".equals(status))throw new Refused("already_decided");
   if(requester.equals(a.actorId()))throw new Refused("maker_checker_same_person");
   Master s=lock(c,source);
   if(approve&&(!"MERGED".equals(s.status())||!target.equals(s.mergedInto())||s.revision()!=mergedRev))throw new Refused("stale_merge_basis");
   if(exec(c,"UPDATE patient_unmerge_requests SET status=?,decided_by=?,decided_at=?,decision_reason=? WHERE request_id=? AND status='PENDING'",approve?"APPROVED":"REJECTED",a.actorId(),now,reasonCode,requestId)!=1)throw new Refused("already_decided");
   long rev=s.revision();
   if(approve){
    rev=s.revision()+1;
    event(c,a,command,source,rev,kind,reasonCode,null,target,now);
    if(exec(c,"UPDATE patient_master_index SET identity_status=?,merged_into_patient_id=NULL,revision=? WHERE patient_id=? AND revision=?",restore,rev,source,s.revision())!=1)throw new Refused("stale_merge_basis");
    outbox(c,a,source,rev,"patient.unmerged",command);
   }else{
    event(c,a,command,source,rev,kind,reasonCode,null,target,now);
    outbox(c,a,source,rev,"patient.unmerge.rejected",command);
   }
   return new Outcome(false,rev);
  });
 }

 private static String instant(ResultSet r,int column)throws SQLException{Timestamp t=r.getTimestamp(column);return t==null?null:t.toInstant().toString();}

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
   Map<String,Object> out=new LinkedHashMap<>();out.put("merges",merges);out.put("unmerges",unmerges);return out;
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
   try(PreparedStatement s=c.prepareStatement("SELECT request_id,source_patient_id,target_patient_id,restore_status,evidence_ref,requested_at FROM patient_unmerge_requests WHERE status='PENDING' ORDER BY requested_at,request_id LIMIT 100")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("requestId",r.getString(1));m.put("sourcePatientId",r.getString(2));m.put("targetPatientId",r.getString(3));m.put("restoreStatus",r.getString(4));m.put("evidenceRef",r.getString(5));m.put("requestedAt",instant(r,6));unmerges.add(m);}}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("merges",merges);out.put("unmerges",unmerges);return out;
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
   return out;
  });
 }

 /** One patient in the actor's own facility: status, revision, current demographics and the superseded lineage. Demographics are null when none is recorded, as in the list. */
 public Map<String,Object> read(TrustedAccessContext a,UUID patient){
  need(a,"patient:read");
  return tx(c->{
   Map<String,Object> out=new LinkedHashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT m.identity_status,m.revision,m.merged_into_patient_id,d.legal_name,d.date_of_birth,d.estimated_age_years,d.birth_information_status,d.preferred_language FROM patient_master_index m LEFT JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id WHERE m.patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     out.put("patientId",patient.toString());out.put("identityStatus",r.getString(1));out.put("revision",r.getLong(2));
     out.put("mergedInto",r.getObject(3)==null?null:r.getObject(3).toString());
     out.put("legalName",r.getString(4));out.put("dateOfBirth",r.getDate(5)==null?null:r.getDate(5).toString());
     int age=r.getInt(6);out.put("estimatedAgeYears",r.wasNull()?null:age);out.put("birthInformation",r.getString(7));out.put("language",r.getString(8));
    }
   }
   List<Map<String,Object>> hist=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT revision,change_kind,reason_code,superseded_by,superseded_at FROM patient_demographic_history WHERE patient_id=? ORDER BY revision")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> h=new LinkedHashMap<>();h.put("supersededRevision",r.getLong(1));h.put("changeKind",r.getString(2));h.put("reasonCode",r.getString(3));h.put("supersededBy",r.getObject(4).toString());h.put("supersededAt",r.getTimestamp(5).toInstant().toString());hist.add(h);
    }}
   }
   out.put("history",hist);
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
   String sql="SELECT patient_id,identity_status,revision FROM patient_master_index"+(after==null?"":" WHERE patient_id>?")+" ORDER BY patient_id LIMIT ?";
   try(PreparedStatement s=c.prepareStatement(sql)){
    s.setQueryTimeout(5);int i=1;if(after!=null)s.setObject(i++,after);s.setInt(i,limit+1);
    try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r.getObject(1).toString());m.put("identityStatus",r.getString(2));m.put("revision",r.getLong(3));rows.add(m);}}
   }
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);
   if(more)out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(("patients|"+items.get(items.size()-1).get("patientId")).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   return out;
  });
 }
}
