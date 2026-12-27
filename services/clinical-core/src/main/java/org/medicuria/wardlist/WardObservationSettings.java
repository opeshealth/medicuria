package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M04 ward settings (V821/R821): hours between nursing rounds, when a task is late, observation thresholds and two bed rules, facility settings
 * m04.wards.*. One person proposes a version (clinical:workflow_rules); another approves or declines it (rule ward.limits_second_person; while the
 * hospital has switched that rule off, the version applies as soon as it is saved); the approved version is in force,
 * otherwise the install defaults. Append-only, outbox in the same transaction. V821 repeats the bounds and the two-person rule.
 */
public final class WardObservationSettings {
 private WardObservationSettings(){}
 public static final String READ="bed:read";
 public static final String CHANGE="clinical:workflow_rules";
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");

 /** name, column, min, max, install default (NEWS2 RCP 2017 trigger points; common ward practice for rounds and late tasks). */
 public record Bound(String name,String column,int min,int max,int dflt){}
 public static final List<Bound> NUMBERS=List.of(
  new Bound("roundHours","round_hours",1,24,4),
  new Bound("taskLateMinutes","task_late_minutes",5,240,30),
  new Bound("feverTenthsC","fever_tenths",370,400,380),
  new Bound("lowSpo2","low_spo2",85,96,94),
  new Bound("slowPulse","slow_pulse",30,60,50),
  new Bound("fastPulse","fast_pulse",90,150,110),
  new Bound("fastBreathing","fast_breathing",18,35,24));
 public static final List<String> FLAGS=List.of("cleanBeforeReuse","isolationWarning");
 private static final List<String> FLAG_COLUMNS=List.of("clean_before_reuse","isolation_warning");

 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Proposal(UUID command,Map<String,Integer> numbers,Map<String,Boolean> flags,String reasonCode){}
 public record Outcome(boolean replayed,long version){}

 public static void checkRead(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
 }
 /** Refuses a proposal before any SQL: permission, reason, every value present and in bounds, slow pulse below fast pulse. */
 public static void checkPropose(TrustedAccessContext a,Proposal p){
  if(!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  if(p==null||p.command()==null||p.reasonCode()==null||!REASON.matcher(p.reasonCode()).matches()||p.numbers()==null||p.flags()==null
   ||p.numbers().size()!=NUMBERS.size()||p.flags().size()!=FLAGS.size())throw new Refused("invalid_settings");
  for(Bound b:NUMBERS){Integer v=p.numbers().get(b.name());if(v==null||v<b.min()||v>b.max())throw new Refused("invalid_settings");}
  for(String f:FLAGS)if(p.flags().get(f)==null)throw new Refused("invalid_settings");
  if(p.numbers().get("slowPulse")>=p.numbers().get("fastPulse"))throw new Refused("invalid_settings");
 }
 public static void checkDecide(TrustedAccessContext a,UUID command,String decision,String reasonCode){
  if(!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  if(command==null||!Set.of("APPROVE","DECLINE").contains(decision)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_settings");
 }

 private static PreparedStatement ps(Connection c,String sql,Object... b)throws SQLException{
  PreparedStatement s=c.prepareStatement(sql);s.setQueryTimeout(5);
  for(int i=0;i<b.length;i++){if(b[i] instanceof Instant t)s.setObject(i+1,OffsetDateTime.ofInstant(t,ZoneOffset.UTC));else s.setObject(i+1,b[i]);}
  return s;
 }
 private static String cols(){StringBuilder sb=new StringBuilder();for(Bound b:NUMBERS)sb.append(b.column()).append(',');for(String f:FLAG_COLUMNS)sb.append(f).append(',');return sb.toString();}
 /** The same columns qualified by a table alias, for a query that joins the table to itself (an unqualified name is ambiguous). */
 private static String cols(String alias){StringBuilder sb=new StringBuilder();for(Bound b:NUMBERS)sb.append(alias).append('.').append(b.column()).append(',');for(String f:FLAG_COLUMNS)sb.append(alias).append('.').append(f).append(',');return sb.toString();}
 private static Map<String,Object> values(ResultSet r,int from)throws SQLException{
  Map<String,Object> m=new LinkedHashMap<>();int i=from;
  for(Bound b:NUMBERS)m.put(b.name(),r.getInt(i++));
  for(String f:FLAGS)m.put(f,r.getBoolean(i++));
  return m;
 }
 public static Map<String,Object> defaults(){
  Map<String,Object> m=new LinkedHashMap<>();for(Bound b:NUMBERS)m.put(b.name(),b.dflt());for(String f:FLAGS)m.put(f,true);return m;
 }

 /** Values in force (approved or default), defaults, bounds, the version in force and an open proposal awaiting another person. */
 public static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  checkRead(a);
  UUID t=a.tenantId(),f=a.facilityId();
  Map<String,Object> res=new LinkedHashMap<>();
  // Two values apply only once the hospital approved a version: until then no round is late and the task's own rule decides. The answer says so instead of showing a default nobody uses.
  Map<String,Object> now=defaults();now.put("roundHours",null);now.put("taskLateMinutes",null);
  res.put("values",now);res.put("defaults",defaults());res.put("version",0L);res.put("approvedBy",null);res.put("approvedAt",null);
  List<Map<String,Object>> bounds=new ArrayList<>();
  for(Bound b:NUMBERS){Map<String,Object> m=new LinkedHashMap<>();m.put("name",b.name());m.put("min",b.min());m.put("max",b.max());bounds.add(m);}
  res.put("bounds",bounds);
  try(PreparedStatement s=ps(c,"SELECT p.version,"+cols("p")+"d.changed_by,d.changed_at FROM adt_ward_observation_settings d JOIN adt_ward_observation_settings p ON p.tenant_id=d.tenant_id AND p.facility_id=d.facility_id AND p.version=d.refers_version "
    +"WHERE d.tenant_id=? AND d.facility_id=? AND d.kind='APPROVED' ORDER BY d.version DESC LIMIT 1",t,f);ResultSet r=s.executeQuery()){
   if(r.next()){int n=NUMBERS.size()+FLAGS.size();res.put("version",r.getLong(1));res.put("values",values(r,2));res.put("approvedBy",r.getString(n+2));res.put("approvedAt",r.getObject(n+3,OffsetDateTime.class).toInstant().toString());}
  }
  Map<String,Object> pending=null;
  try(PreparedStatement s=ps(c,"SELECT p.version,"+cols()+"p.reason_code,p.changed_by,p.changed_at FROM adt_ward_observation_settings p WHERE p.tenant_id=? AND p.facility_id=? AND p.kind='PROPOSED' "
    +"AND NOT EXISTS (SELECT 1 FROM adt_ward_observation_settings d WHERE d.tenant_id=p.tenant_id AND d.facility_id=p.facility_id AND d.refers_version=p.version) ORDER BY p.version DESC LIMIT 1",t,f);ResultSet r=s.executeQuery()){
   if(r.next()){int n=NUMBERS.size()+FLAGS.size();pending=new LinkedHashMap<>();pending.put("version",r.getLong(1));pending.put("values",values(r,2));
    pending.put("reasonCode",r.getString(n+2));pending.put("proposedBy",r.getString(n+3));pending.put("proposedAt",r.getObject(n+4,OffsetDateTime.class).toInstant().toString());}
  }
  res.put("pending",pending);
  // Whether a change waits for another person: the pages say it as the hospital decided.
  res.put("secondPerson",WorkflowRules.on(c,a,WorkflowRule.WARD_LIMITS_SECOND_PERSON));
  return res;
 }

 /** The version in force of one column, or null when none was ever approved. Internal reads for the rules below: no permission of their own. */
 private static Object inForce(Connection c,TrustedAccessContext a,String column)throws SQLException{
  try(PreparedStatement s=ps(c,"SELECT p."+column+" FROM adt_ward_observation_settings d JOIN adt_ward_observation_settings p ON p.tenant_id=d.tenant_id AND p.facility_id=d.facility_id AND p.version=d.refers_version "
    +"WHERE d.tenant_id=? AND d.facility_id=? AND d.kind='APPROVED' ORDER BY d.version DESC LIMIT 1",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){return r.next()?r.getObject(1):null;}
 }
 /** Setting "A bed is cleaned before it is used again"; the install default is on. Read by the bed authority inside its placement transaction. */
 public static boolean cleanBeforeReuse(Connection c,TrustedAccessContext a)throws SQLException{
  return !(inForce(c,a,"clean_before_reuse") instanceof Boolean b)||b;
 }
 /** Setting "Hours between nursing rounds": the approved value, or null when the hospital has approved none (then no round is marked late). */
 public static Integer approvedRoundHours(Connection c,TrustedAccessContext a)throws SQLException{
  return inForce(c,a,"round_hours") instanceof Integer h?h:null;
 }
 /**
  * Setting "A task is late after (minutes)": the approved value, or null when the hospital has approved none. Read by nursing tasks
  * (through facility.api.WardRuleReads) so a ward's approved limit shows a task late on the nurse's list (handoff 14-H10).
  */
 public static Integer approvedTaskLateMinutes(Connection c,TrustedAccessContext a)throws SQLException{
  return inForce(c,a,"task_late_minutes") instanceof Integer m?m:null;
 }

 private static void lock(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=ps(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))","ward-observation-settings|"+a.tenantId()+"|"+a.facilityId())){s.executeQuery().close();}
 }
 private static long next(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=ps(c,"SELECT COALESCE(max(version),0)+1 FROM adt_ward_observation_settings WHERE tenant_id=? AND facility_id=?",a.tenantId(),a.facilityId());ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}
 }
 private static void outbox(Connection c,TrustedAccessContext a,long version,String event,UUID command)throws SQLException{
  try(PreparedStatement s=ps(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'ward_observation_settings',?,?,?,1,?,'{}'::jsonb)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),version,event,command)){s.executeUpdate();}
 }
 /** Replay lookup: the version of an earlier row with this command id, or -1. */
 private static long replay(Connection c,TrustedAccessContext a,UUID command,String kind,Long refers)throws SQLException{
  try(PreparedStatement s=ps(c,"SELECT version,kind,refers_version,changed_by FROM adt_ward_observation_settings WHERE tenant_id=? AND facility_id=? AND command_id=?",a.tenantId(),a.facilityId(),command);ResultSet r=s.executeQuery()){
   if(!r.next())return -1;
   Long ref=r.getObject(3)==null?null:r.getLong(3);
   if(!kind.equals(r.getString(2))||!Objects.equals(ref,refers)||!a.actorId().equals(r.getObject(4,UUID.class)))throw new Refused("command_id_reused");
   return r.getLong(1);
  }
 }

 /** A new proposal; an open one must be decided first (one at a time). Applied at once while the hospital lets one person do both. */
 public static Outcome propose(Connection c,TrustedAccessContext a,Proposal p,Instant now)throws SQLException{
  checkPropose(a,p);lock(c,a);
  long old=replay(c,a,p.command(),"PROPOSED",null);if(old>0)return new Outcome(true,old);
  try(PreparedStatement s=ps(c,"SELECT 1 FROM adt_ward_observation_settings x WHERE x.tenant_id=? AND x.facility_id=? AND x.kind='PROPOSED' AND NOT EXISTS (SELECT 1 FROM adt_ward_observation_settings d WHERE d.tenant_id=x.tenant_id AND d.facility_id=x.facility_id AND d.refers_version=x.version)",a.tenantId(),a.facilityId());
      ResultSet r=s.executeQuery()){if(r.next())throw new Refused("proposal_open");}
  long v=next(c,a);
  List<Object> binds=new ArrayList<>(List.of(a.tenantId(),a.facilityId(),v,p.command()));
  for(Bound b:NUMBERS)binds.add(p.numbers().get(b.name()));
  for(String f:FLAGS)binds.add(p.flags().get(f));
  binds.addAll(List.of(p.reasonCode(),a.actorId(),a.actorId(),now));
  try(PreparedStatement s=ps(c,"INSERT INTO adt_ward_observation_settings(tenant_id,facility_id,version,command_id,kind,"+cols()+"reason_code,proposed_by,changed_by,changed_at) VALUES(?,?,?,?,'PROPOSED',"+"?,".repeat(NUMBERS.size()+FLAGS.size())+"?,?,?,?)",binds.toArray())){s.executeUpdate();}
  outbox(c,a,v,"ward.settings_proposed",p.command());
  // One person may do both: the same transaction writes the approval, with its own audit line. Its command id comes from the proposal's, so a retry finds both.
  if(!WorkflowRules.on(c,a,WorkflowRule.WARD_LIMITS_SECOND_PERSON))
   decide(c,a,UUID.nameUUIDFromBytes(("ward-settings-applied|"+p.command()).getBytes(java.nio.charset.StandardCharsets.UTF_8)),v,"APPROVE",p.reasonCode(),now);
  return new Outcome(false,v);
 }

 /** Another person (or the same one, while the hospital allows it) approves or declines the open proposal {@code proposalVersion}. */
 public static Outcome decide(Connection c,TrustedAccessContext a,UUID command,long proposalVersion,String decision,String reasonCode,Instant now)throws SQLException{
  checkDecide(a,command,decision,reasonCode);lock(c,a);
  String kind="APPROVE".equals(decision)?"APPROVED":"DECLINED";
  long old=replay(c,a,command,kind,proposalVersion);if(old>0)return new Outcome(true,old);
  UUID author;
  try(PreparedStatement s=ps(c,"SELECT p.changed_by,EXISTS(SELECT 1 FROM adt_ward_observation_settings d WHERE d.tenant_id=p.tenant_id AND d.facility_id=p.facility_id AND d.refers_version=p.version) FROM adt_ward_observation_settings p WHERE p.tenant_id=? AND p.facility_id=? AND p.version=? AND p.kind='PROPOSED'",a.tenantId(),a.facilityId(),proposalVersion);
      ResultSet r=s.executeQuery()){
   if(!r.next())throw new Refused("not_found");
   if(r.getBoolean(2))throw new Refused("stale_revision");
   author=r.getObject(1,UUID.class);
  }
  boolean alone=author.equals(a.actorId());
  if(alone&&WorkflowRules.on(c,a,WorkflowRule.WARD_LIMITS_SECOND_PERSON))throw new Refused("self_approval");
  long v=next(c,a);
  try(PreparedStatement s=ps(c,"INSERT INTO adt_ward_observation_settings(tenant_id,facility_id,version,command_id,kind,refers_version,reason_code,proposed_by,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),v,command,kind,proposalVersion,reasonCode,author,a.actorId(),now)){s.executeUpdate();}
  outbox(c,a,v,"APPROVED".equals(kind)?"ward.settings_approved":"ward.settings_declined",command);
  if(alone)SafetyAudit.record(c,a,null,"M04","settings.ward_limits_one_person",command,"STAFF-JOB-RIGHT","OK",null);
  return new Outcome(false,v);
 }
}
