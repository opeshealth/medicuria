package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M03 acuity policy governance on PostgreSQL (V035 + R036): versioned policy with maker-checker reviewed activation (reviewer differs from
 * proposer; activation retires the previous ACTIVE version in the same transaction). NO built-in labels, ranks or intervals here: while nothing is confirmed {@link StandardAcuity} answers, marked as such. Idempotent by command
 * id, outbox event in the same transaction, tenant/facility/actor only from the trusted context bound to the connection.
 */
public final class TriageAcuityPolicyJdbc implements TriageAcuityPolicy.Source {
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record LabelInput(String code,int rank,String labelEn,String labelFr,Integer reassessAfterSeconds) {}
 public record Proposal(String sourceRef,List<LabelInput> labels) {}
 public record Result(UUID id,boolean replayed) {}
 public record Version(UUID policyId,int version,String status,String sourceRef,UUID proposedBy,UUID reviewedBy) {}
 @FunctionalInterface public interface ActorConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }

 private final ActorConnections connections;
 public TriageAcuityPolicyJdbc(ActorConnections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(TrustedAccessContext a,Work<T> work){
  try(Connection c=connections.forActor(a).open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(RuntimeException r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();String m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("triage_acuity_one_proposed"))return "proposal_pending";
   if(m.contains("triage_acuity_one_active"))return "active_exists";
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
 private static void outbox(Connection c,TrustedAccessContext a,UUID id,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'triage_acuity_policy',?,1,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),id,type,correlation);
 }
 private static void validate(Proposal p){
  if(p==null||p.sourceRef()==null||p.sourceRef().strip().length()<3||p.sourceRef().length()>300||p.labels()==null||p.labels().isEmpty()||p.labels().size()>32)throw new Refused("invalid_policy");
  Set<String> codes=new HashSet<>();Set<Integer> ranks=new HashSet<>();
  for(var l:p.labels()){
   if(l==null||l.code()==null||!l.code().matches("^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")||l.rank()<1||!codes.add(l.code())||!ranks.add(l.rank())
     ||l.labelEn()==null||l.labelEn().isBlank()||l.labelEn().length()>80||l.labelFr()==null||l.labelFr().isBlank()||l.labelFr().length()>80
     ||l.reassessAfterSeconds()!=null&&(l.reassessAfterSeconds()<1||l.reassessAfterSeconds()>604800))throw new Refused("invalid_policy");
  }
 }

 /** Proposes the next policy version. Inert until a DIFFERENT person activates it. */
 public Result propose(TrustedAccessContext a,UUID command,Proposal p,Instant now){
  need(a,"triage:policy_propose");validate(p);
  return tx(a,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,source_ref FROM triage_acuity_policy_versions WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){
     if(r.next()){
      if(!p.sourceRef().strip().equals(r.getString(2)))throw new Refused("command_id_reused");
      return new Result(r.getObject(1,UUID.class),true);
     }
    }
   }
   int version;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(MAX(version),0)+1 FROM triage_acuity_policy_versions")){
    s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){r.next();version=r.getInt(1);}
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO triage_acuity_policy_versions (tenant_id,facility_id,policy_id,command_id,version,source_ref,status,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,'PROPOSED',?,?)",
    a.tenantId(),a.facilityId(),id,command,version,p.sourceRef().strip(),a.actorId(),now);
   for(var l:p.labels())
    exec(c,"INSERT INTO triage_acuity_labels (tenant_id,facility_id,policy_id,label_code,rank,label_en,label_fr,reassess_after_seconds) VALUES (?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,l.code(),l.rank(),l.labelEn().strip(),l.labelFr().strip(),l.reassessAfterSeconds());
   outbox(c,a,id,"triage_acuity_policy.proposed",command);
   return new Result(id,false);
  });
 }
 private static UUID proposerOf(Connection c,UUID policyId,String[] statusOut) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT status,proposed_by FROM triage_acuity_policy_versions WHERE policy_id=?")){
   s.setQueryTimeout(5);s.setObject(1,policyId);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");statusOut[0]=r.getString(1);return r.getObject(2,UUID.class);}
  }
 }
 /** Whether the person decides their own proposal; refused unless the hospital allows one person (rule triage.priority_policy_second_person, V1542). */
 private static boolean decidesOwn(Connection c,TrustedAccessContext reviewer,UUID proposer)throws SQLException{
  if(!proposer.equals(reviewer.actorId()))return false;
  if(WorkflowRules.on(c,reviewer,WorkflowRule.TRIAGE_PRIORITY_POLICY_SECOND_PERSON))throw new Refused("maker_checker");
  return true;
 }
 /** Says in the audit that one person proposed and decided, in the transaction of the decision. */
 private static void onePerson(Connection c,TrustedAccessContext a)throws SQLException{
  SafetyAudit.record(c,a,null,"M03","settings.acuity_policy_one_person",null,"STAFF-JOB-RIGHT","OK",null);
 }
 /** Activation by another person than the proposer, unless the hospital allows one person; the previous ACTIVE version is retired atomically. */
 public void activate(TrustedAccessContext reviewer,UUID policyId,String note,Instant now){
  need(reviewer,"triage:policy_review");
  tx(reviewer,c->{
   String[] st=new String[1];UUID proposer=proposerOf(c,policyId,st);
   if(!"PROPOSED".equals(st[0]))throw new Refused("policy_not_pending");
   boolean alone=decidesOwn(c,reviewer,proposer);
   exec(c,"UPDATE triage_acuity_policy_versions SET status='RETIRED',retired_by=?,retired_at=? WHERE status='ACTIVE'",reviewer.actorId(),now);
   if(exec(c,"UPDATE triage_acuity_policy_versions SET status='ACTIVE',reviewed_by=?,reviewed_at=?,review_note=? WHERE policy_id=? AND status='PROPOSED'",
      reviewer.actorId(),now,note==null||note.isBlank()?null:note.strip(),policyId)!=1)throw new Refused("policy_not_pending");
   outbox(c,reviewer,policyId,"triage_acuity_policy.activated",UUID.randomUUID());if(alone)onePerson(c,reviewer);
   return null;
  });
 }
 /** Rejects a proposed policy with a note. Needs triage:policy_review; the proposer may reject their own only where the hospital allows one person. */
 public void reject(TrustedAccessContext reviewer,UUID policyId,String note,Instant now){
  need(reviewer,"triage:policy_review");
  if(note==null||note.isBlank()||note.length()>300)throw new Refused("review_note_required");
  tx(reviewer,c->{
   String[] st=new String[1];UUID proposer=proposerOf(c,policyId,st);
   if(!"PROPOSED".equals(st[0]))throw new Refused("policy_not_pending");
   boolean alone=decidesOwn(c,reviewer,proposer);
   if(exec(c,"UPDATE triage_acuity_policy_versions SET status='REJECTED',reviewed_by=?,reviewed_at=?,review_note=? WHERE policy_id=? AND status='PROPOSED'",
      reviewer.actorId(),now,note.strip(),policyId)!=1)throw new Refused("policy_not_pending");
   outbox(c,reviewer,policyId,"triage_acuity_policy.rejected",UUID.randomUUID());if(alone)onePerson(c,reviewer);
   return null;
  });
 }
 /** Version history of the caller's facility, newest first. */
 public List<Version> history(TrustedAccessContext a){
  need(a,"triage:policy_read");
  return tx(a,c->{
   List<Version> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT policy_id,version,status,source_ref,proposed_by,reviewed_by FROM triage_acuity_policy_versions ORDER BY version DESC LIMIT 100")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(new Version(r.getObject(1,UUID.class),r.getInt(2),r.getString(3),r.getString(4),r.getObject(5,UUID.class),r.getObject(6,UUID.class)));}
   }
   return out;
  });
 }
 /** Labels of one version (any status), in rank order, so a reviewer sees exactly what a proposal would activate. Needs triage:policy_read. */
 public List<LabelInput> labelsOf(TrustedAccessContext a,UUID policyId){
  need(a,"triage:policy_read");
  return tx(a,c->{
   List<LabelInput> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT label_code,rank,label_en,label_fr,reassess_after_seconds FROM triage_acuity_labels WHERE policy_id=? ORDER BY rank")){
    s.setQueryTimeout(5);s.setObject(1,policyId);
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(new LabelInput(r.getString(1),r.getInt(2),r.getString(3),r.getString(4),(Integer)r.getObject(5)));}
   }
   return out;
  });
 }
 private static Optional<TriageAcuityPolicy> untilConfirmed(Connection c,TrustedAccessContext a)throws SQLException{
  return WorkflowRules.on(c,a,WorkflowRule.TRIAGE_STANDARD_LEVELS_UNTIL_CONFIRMED)?Optional.of(StandardAcuity.POLICY):Optional.empty();
 }
 /** ACTIVE policy of the actor's facility. Database failure throws (callers fail closed). No ACTIVE policy yields the standard
  * levels, marked as not confirmed, or nothing where the hospital switched them off (rule triage.standard_levels_until_confirmed, V1670). */
 @Override public Optional<TriageAcuityPolicy> active(TrustedAccessContext a){
  try{
   return tx(a,c->{
    UUID id;int version;
    try(PreparedStatement s=c.prepareStatement("SELECT policy_id,version FROM triage_acuity_policy_versions WHERE status='ACTIVE'")){
     s.setQueryTimeout(5);
     try(ResultSet r=s.executeQuery()){if(!r.next())return untilConfirmed(c,a);id=r.getObject(1,UUID.class);version=r.getInt(2);}
    }
    List<TriageAcuityPolicy.Label> labels=new ArrayList<>();
    try(PreparedStatement s=c.prepareStatement("SELECT label_code,rank,label_en,label_fr,reassess_after_seconds FROM triage_acuity_labels WHERE policy_id=? ORDER BY rank")){
     s.setQueryTimeout(5);s.setObject(1,id);
     try(ResultSet r=s.executeQuery()){while(r.next())labels.add(new TriageAcuityPolicy.Label(r.getString(1),r.getInt(2),r.getString(3),r.getString(4),(Integer)r.getObject(5)));}
    }
    return Optional.of(new TriageAcuityPolicy(id,version,labels));
   });
  }catch(Refused e){throw new IllegalStateException("acuity policy store unavailable");}
 }
}
