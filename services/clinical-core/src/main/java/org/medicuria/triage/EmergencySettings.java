package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * Emergency settings (V711 + R711, V844 + R844; facility settings emergency.observation_beds, emergency.arrival_modes,
 * emergency.common_concerns, emergency.pre_alert_max_minutes, emergency.settings_two_person). Without a stored version the install defaults of
 * emergency_settings_default() and emergency_settings_limits_default() apply. A change is a new append-only version with its author, time and
 * reason, idempotent by commandId and checked against the version it replaces (stale_version). While emergency.settings_two_person is on (the
 * default) a change is first a proposal; it becomes the version in force only when somebody other than its author approves it (V844 CHECK).
 * The capability is checked by the HTTP handler.
 */
public final class EmergencySettings {
 public static final String CHANGE="clinical:workflow_rules";
 public static final int MAX_PRE_ALERT_MINUTES_CEILING=1440;
 /** Install default of emergency.observation_review_minutes (V1169, as drawn); the column default is the same. */
 static final int DEFAULT_REVIEW_MINUTES=60;
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$"),REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 public record Values(long version,List<String> observationBeds,List<String> arrivalModes,List<String> commonConcerns,UUID changedBy,Instant changedAt,
   int preAlertMaxMinutes,boolean twoPerson,UUID approvedBy,int observationReviewMinutes){
  public Values(long version,List<String> observationBeds,List<String> arrivalModes,List<String> commonConcerns,UUID changedBy,Instant changedAt){
   this(version,observationBeds,arrivalModes,commonConcerns,changedBy,changedAt,600,true,null,DEFAULT_REVIEW_MINUTES);
  }
 }
 public record Proposal(UUID proposalId,long expectedVersion,List<String> observationBeds,List<String> arrivalModes,List<String> commonConcerns,
   int preAlertMaxMinutes,boolean twoPerson,String reason,UUID proposedBy,Instant proposedAt,String decision,UUID decidedBy,Instant decidedAt,int observationReviewMinutes){}
 /** What a change did: applied at once (single-person setting) or waiting for a second person. */
 public record Outcome(Values applied,Proposal proposal){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public EmergencySettings(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }
 private static List<String> list(Array a) throws SQLException {return a==null?List.of():List.of((String[])a.getArray());}
 private static final String VCOLS="version,observation_beds,arrival_modes,common_concerns,changed_by,changed_at,pre_alert_max_minutes,settings_two_person,approved_by,observation_review_minutes";
 private static Values values(ResultSet r) throws SQLException {
  return new Values(r.getLong(1),list(r.getArray(2)),list(r.getArray(3)),list(r.getArray(4)),r.getObject(5,UUID.class),r.getTimestamp(6).toInstant(),
   r.getInt(7),r.getBoolean(8),r.getObject(9,UUID.class),r.getInt(10));
 }

 /** The settings in force, read inside an open transaction (also used by EmergencyCaseEvents and PreAlerts). */
 static Values current(Connection c) throws SQLException {
  var row=SafetySql.one(c,"SELECT "+VCOLS+" FROM emergency_settings ORDER BY version DESC LIMIT 1",EmergencySettings::values);
  if(row.isPresent())return row.get();
  return SafetySql.one(c,"SELECT d.observation_beds,d.arrival_modes,d.common_concerns,l.pre_alert_max_minutes,l.settings_two_person FROM emergency_settings_default() d CROSS JOIN emergency_settings_limits_default() l",
   r->new Values(0,list(r.getArray(1)),list(r.getArray(2)),list(r.getArray(3)),null,null,r.getInt(4),r.getBoolean(5),null,DEFAULT_REVIEW_MINUTES)).orElseThrow();
 }
 public Values read(){return tx(EmergencySettings::current);}
 /** Whether another person confirms an outcome (rule emergency.outcome_second_person): kept with the workflow rules, shown with these settings. */
 public boolean outcomeSecondPerson(TrustedAccessContext a){return tx(c->WorkflowRules.on(c,a,WorkflowRule.EMERGENCY_OUTCOME_SECOND_PERSON));}

 static List<String> codes(List<String> raw,int min,int max){
  if(raw==null||raw.size()<min||raw.size()>max)throw new IllegalArgumentException("size");
  var out=new ArrayList<String>();
  for(var v:raw){if(v==null||!CODE.matcher(v).matches()||out.contains(v))throw new IllegalArgumentException("code");out.add(v);}
  return out;
 }
 static List<String> concerns(List<String> raw){
  if(raw==null||raw.size()>60)throw new IllegalArgumentException("size");
  var out=new ArrayList<String>();
  for(var v:raw){String s=v==null?"":v.strip();if(s.isEmpty()||s.length()>120||s.chars().anyMatch(ch->ch<32)||out.contains(s))throw new IllegalArgumentException("concern");out.add(s);}
  return out;
 }
 static int reviewMinutes(int v){if(v<5||v>1440)throw new IllegalArgumentException("observationReviewMinutes");return v;}
 static int minutes(int v){if(v<1||v>MAX_PRE_ALERT_MINUTES_CEILING)throw new IllegalArgumentException("preAlertMaxMinutes");return v;}

 /** V711 signature: keeps the limits in force. */
 public Values change(TrustedAccessContext a,UUID command,long expectedVersion,List<String> beds,List<String> modes,List<String> concerns,String reason,Instant now){
  var o=change(a,command,expectedVersion,beds,modes,concerns,null,null,reason,now);
  if(o.applied()==null)throw new ConsultationJdbc.Refused("second_person_required");
  return o.applied();
 }

 /** A change replacing {@code expectedVersion} (0 = the install defaults); null limits keep those in force. */
 public Outcome change(TrustedAccessContext a,UUID command,long expectedVersion,List<String> beds,List<String> modes,List<String> concerns,
   Integer preAlertMaxMinutes,Boolean twoPerson,String reason,Instant now){
  return change(a,command,expectedVersion,beds,modes,concerns,preAlertMaxMinutes,twoPerson,null,reason,now);
 }
 /** The same with the V1169 minutes until the next observation review (null keeps the value in force). */
 public Outcome change(TrustedAccessContext a,UUID command,long expectedVersion,List<String> beds,List<String> modes,List<String> concerns,
   Integer preAlertMaxMinutes,Boolean twoPerson,Integer observationReviewMinutes,String reason,Instant now){
  if(command==null||reason==null||!REASON.matcher(reason).matches())throw new IllegalArgumentException("reason");
  var b=codes(beds,0,60);var m=codes(modes,1,30);var k=concerns(concerns);
  if(preAlertMaxMinutes!=null)minutes(preAlertMaxMinutes);
  if(observationReviewMinutes!=null)reviewMinutes(observationReviewMinutes);
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT "+VCOLS+" FROM emergency_settings WHERE command_id=?",EmergencySettings::values,command);
   if(prior.isPresent()){
    var p=prior.get();
    if(!p.observationBeds().equals(b)||!p.arrivalModes().equals(m)||!p.commonConcerns().equals(k)||!a.actorId().equals(p.changedBy()))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Outcome(p,null);
   }
   var priorProposal=SafetySql.one(c,PCOLS+"WHERE p.command_id=?",EmergencySettings::proposal,command);
   if(priorProposal.isPresent()){
    var p=priorProposal.get();
    if(!p.observationBeds().equals(b)||!p.arrivalModes().equals(m)||!p.commonConcerns().equals(k)||!a.actorId().equals(p.proposedBy()))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Outcome(null,p);
   }
   lock(c,a);
   var cur=current(c);
   if(cur.version()!=expectedVersion)throw new ConsultationJdbc.Refused("stale_version");
   int max=preAlertMaxMinutes==null?cur.preAlertMaxMinutes():preAlertMaxMinutes;boolean two=twoPerson==null?cur.twoPerson():twoPerson;
   int review=observationReviewMinutes==null?cur.observationReviewMinutes():observationReviewMinutes;
   if(cur.twoPerson()){
    UUID id=UUID.randomUUID();
    Array ab=c.createArrayOf("text",b.toArray()),am=c.createArrayOf("text",m.toArray()),ak=c.createArrayOf("text",k.toArray());
    try{
     SafetySql.exec(c,"INSERT INTO emergency_settings_proposals (tenant_id,facility_id,proposal_id,command_id,expected_version,observation_beds,arrival_modes,common_concerns,pre_alert_max_minutes,settings_two_person,reason_code,proposed_by,proposed_at,observation_review_minutes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      a.tenantId(),a.facilityId(),id,command,expectedVersion,ab,am,ak,max,two,reason,a.actorId(),Timestamp.from(now),review);
    }finally{ab.free();am.free();ak.free();}
    ConsultationJdbc.audit(c,a,id,null,"emergency.settings.proposed",reason,now);
    return new Outcome(null,SafetySql.one(c,PCOLS+"WHERE p.proposal_id=?",EmergencySettings::proposal,id).orElseThrow());
   }
   return new Outcome(insertVersion(c,a,command,cur.version()+1,b,m,k,max,two,review,reason,a.actorId(),null,false,now),null);
  });
 }
 private static void lock(Connection c,TrustedAccessContext a) throws SQLException {
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"emergency-settings|"+a.tenantId()+"|"+a.facilityId());
 }
 /** Writes one version with its audit row. The row also keeps whether the two-person rule was on, which the database checks. */
 private static Values insertVersion(Connection c,TrustedAccessContext a,UUID command,long next,List<String> b,List<String> m,List<String> k,int max,boolean two,int review,String reason,
   UUID author,UUID approver,boolean underTwo,Instant now) throws SQLException {
  Array ab=c.createArrayOf("text",b.toArray()),am=c.createArrayOf("text",m.toArray()),ak=c.createArrayOf("text",k.toArray());
  try{
   SafetySql.exec(c,"INSERT INTO emergency_settings (tenant_id,facility_id,version,command_id,observation_beds,arrival_modes,common_concerns,reason_code,changed_by,changed_at,pre_alert_max_minutes,settings_two_person,approved_under_two_person,approved_by,observation_review_minutes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),next,command,ab,am,ak,reason,author,Timestamp.from(now),max,two,underTwo,approver,review);
  }finally{ab.free();am.free();ak.free();}
  ConsultationJdbc.audit(c,a,a.facilityId(),null,"emergency.settings.changed",reason,now);
  return new Values(next,b,m,k,author,now,max,two,approver,review);
 }

 private static final String PCOLS="SELECT p.proposal_id,p.expected_version,p.observation_beds,p.arrival_modes,p.common_concerns,p.pre_alert_max_minutes,p.settings_two_person,p.reason_code,"
   +"p.proposed_by,p.proposed_at,d.decision,d.decided_by,d.decided_at,p.observation_review_minutes FROM emergency_settings_proposals p LEFT JOIN emergency_settings_decisions d "
   +"ON d.tenant_id=p.tenant_id AND d.facility_id=p.facility_id AND d.proposal_id=p.proposal_id ";
 private static Proposal proposal(ResultSet r) throws SQLException {
  Timestamp dt=r.getTimestamp(13);
  return new Proposal(r.getObject(1,UUID.class),r.getLong(2),list(r.getArray(3)),list(r.getArray(4)),list(r.getArray(5)),r.getInt(6),r.getBoolean(7),r.getString(8),
   r.getObject(9,UUID.class),r.getTimestamp(10).toInstant(),r.getString(11),r.getObject(12,UUID.class),dt==null?null:dt.toInstant(),r.getInt(14));
 }
 /** Proposals waiting for a second person, newest first. */
 public List<Proposal> pending(){return tx(c->SafetySql.query(c,PCOLS+"WHERE d.proposal_id IS NULL ORDER BY p.proposed_at DESC LIMIT 50",EmergencySettings::proposal));}

 /** Approve or reject a proposal: never by its author. An approval of a proposal whose base version is no longer in force is refused (stale_version). */
 public Outcome decide(TrustedAccessContext a,UUID command,UUID proposalId,String decision,Instant now){
  if(command==null||proposalId==null||!("APPROVED".equals(decision)||"REJECTED".equals(decision)))throw new IllegalArgumentException("decision");
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT proposal_id,decision,decided_by FROM emergency_settings_decisions WHERE command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if(!proposalId.equals(p[0])||!decision.equals(p[1])||!a.actorId().equals(p[2]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Outcome("APPROVED".equals(decision)?current(c):null,SafetySql.one(c,PCOLS+"WHERE p.proposal_id=?",EmergencySettings::proposal,proposalId).orElseThrow());
   }
   lock(c,a);
   var p=SafetySql.one(c,PCOLS+"WHERE p.proposal_id=?",EmergencySettings::proposal,proposalId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(p.decision()!=null)throw new ConsultationJdbc.Refused("already_decided");
   if(p.proposedBy().equals(a.actorId()))throw new ConsultationJdbc.Refused("own_proposal");
   Values applied=null;
   if("APPROVED".equals(decision)){
    var cur=current(c);
    if(cur.version()!=p.expectedVersion())throw new ConsultationJdbc.Refused("stale_version");
    applied=insertVersion(c,a,command,cur.version()+1,p.observationBeds(),p.arrivalModes(),p.commonConcerns(),p.preAlertMaxMinutes(),p.twoPerson(),p.observationReviewMinutes(),p.reason(),
     p.proposedBy(),a.actorId(),true,now);
   }
   SafetySql.exec(c,"INSERT INTO emergency_settings_decisions (tenant_id,facility_id,proposal_id,command_id,decision,proposed_by,decided_by,decided_at) VALUES (?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),proposalId,command,decision,p.proposedBy(),a.actorId(),Timestamp.from(now));
   ConsultationJdbc.audit(c,a,proposalId,null,"emergency.settings."+decision.toLowerCase(Locale.ROOT),null,now);
   return new Outcome(applied,SafetySql.one(c,PCOLS+"WHERE p.proposal_id=?",EmergencySettings::proposal,proposalId).orElseThrow());
  });
 }
}
