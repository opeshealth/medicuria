package org.medicuria.workflowrules;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital workflow rules (V504/R504): which two-person checks and workflow blockers are on at this facility. Row level security limits every read
 * and write to the facility of the connection. Each change is a new version with its author, time and reason, applied to the next action at once.
 */
public final class WorkflowRules {
 private WorkflowRules(){}
 /** The right to change the rules, held by the hospital's administrator. Reading them needs it too: the screen that shows them is the one that changes them. */
 public static final String CHANGE="clinical:workflow_rules";
 /**
  * The right to change the one rule that opens patient records. It opens no record itself. The hospital administrator and the IT administrator switch the
  * rule on and off; the director, whom it lets read, may only switch it off.
  */
 public static final String RECORD_ACCESS="clinical:record_access_rule";
 /** Held by the hospital director. It opens nothing while the rule note.director_reads is off. */
 public static final String DIRECTOR_READER="note.read.by_hospital_rule";
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");

 /** How a check asks whether a rule is on for the actor's facility. */
 @FunctionalInterface public interface Reader { boolean on(TrustedAccessContext a,WorkflowRule rule); }
 /** The catalogue defaults, for code paths that hold no database (unit tests). Never wired by a composition root. */
 public static final Reader DEFAULTS=(a,rule)->rule.defaultOn();
 /**
  * Reads the rule in force on the actor's own scoped connection, every time: a change applies to the next action. A rule that cannot be read is
  * an error, never a default, so an outage cannot switch a check off.
  */
 public static Reader reader(BedOccupancyHttpHandler.ScopedConnections connections){
  Objects.requireNonNull(connections);
  return (a,rule)->{
   try(Connection c=connections.forActor(a).open()){return on(c,a,rule);}
   catch(SQLException e){throw new IllegalStateException("workflow_rules_unavailable",e);}
  };
 }
 /**
  * Whether a check applies: the rule in force, or {@code true} when it cannot be read. A check is never switched off by an outage; the caller
  * that asks this is the check itself.
  */
 public static boolean enforced(Reader reader,TrustedAccessContext a,WorkflowRule rule){
  if(reader==null)return rule.defaultOn();
  try{return reader.on(a,rule);}catch(RuntimeException unreadable){return true;}
 }

 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** waiting: a protected rule stays on until another person switches it off too; version is then the one still in force. */
 public record Outcome(boolean replayed,long version,boolean waiting){public Outcome(boolean replayed,long version){this(replayed,version,false);}}

 /** The rule in force, read inside the caller's transaction (same scope, same snapshot as the action it decides). */
 public static boolean on(Connection c,TrustedAccessContext a,WorkflowRule rule)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT clinical_workflow_rule_on(?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,rule.key());
   try(ResultSet r=s.executeQuery()){r.next();return r.getBoolean(1);}
  }
 }

 /** Every rule with its value in force, its default, its version (0 for the default) and who last changed it, when and why. */
 public static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  if(!a.capabilities().contains(CHANGE)&&!a.capabilities().contains(RECORD_ACCESS))throw new Refused("permission_denied");
  Map<String,Map<String,Object>> rows=new LinkedHashMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT rule_key,default_on FROM clinical_workflow_rule_catalogue() ORDER BY rule_key")){
   s.setQueryTimeout(5);
   try(ResultSet r=s.executeQuery()){while(r.next()){
    // A former rule stays in the database for its old rows (registration.sex_required). It decides nothing any more, so no switch is shown for it.
    if(WorkflowRule.of(r.getString(1)).isEmpty())continue;
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("key",r.getString(1));m.put("enabled",r.getBoolean(2));m.put("defaultOn",r.getBoolean(2));m.put("version",0L);
    m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
    m.put("protected",WorkflowRule.of(r.getString(1)).map(WorkflowRule::isProtected).orElse(false));m.put("offAsked",null);
    m.put("looseValue",WorkflowRule.of(r.getString(1)).map(WorkflowRule::looseValue).orElse(false));
    rows.put(r.getString(1),m);
   }}
  }
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT ON (rule_key) rule_key,enabled,version,changed_at,changed_by,reason_code FROM clinical_workflow_rules"
    +" WHERE tenant_id=? AND facility_id=? ORDER BY rule_key,version DESC")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Map<String,Object> m=rows.get(r.getString(1));if(m==null)continue;
    m.put("enabled",r.getBoolean(2));m.put("version",r.getLong(3));
    m.put("changedAt",r.getObject(4,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(5,UUID.class).toString());m.put("reasonCode",r.getString(6));
   }}
  }
  // A wish to switch a protected rule off that still waits for another person: it counts only for the version in force.
  try(PreparedStatement s=c.prepareStatement("SELECT rule_key,base_version,requested_by,requested_at,reason_code FROM clinical_workflow_rule_off_requests WHERE tenant_id=? AND facility_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Map<String,Object> m=rows.get(r.getString(1));if(m==null||!m.get("version").equals(r.getLong(2)))continue;
    Map<String,Object> asked=new LinkedHashMap<>();
    asked.put("by",r.getObject(3,UUID.class).toString());asked.put("at",r.getObject(4,OffsetDateTime.class).toInstant().toString());asked.put("reasonCode",r.getString(5));
    m.put("offAsked",asked);
   }}
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("rules",List.copyOf(rows.values()));
  out.put("choicesAsked",choicesAsked(c,a));
  // Each value also under its key with "_" for ".", the form the settings screen reads (it splits value paths on dots).
  for(var m:rows.values())out.put(((String)m.get("key")).replace('.','_'),m.get("enabled"));
  // "<key>_waits": switching this rule off now would wait for another administrator. False once somebody else asked: then this person finishes it.
  boolean guarded=Boolean.TRUE.equals(out.get("settings_switch_off_second_person"));
  for(var m:rows.values()){
   WorkflowRule rule=WorkflowRule.of((String)m.get("key")).orElse(null);
   if(rule==null||!rule.isProtected())continue;
   boolean another=m.get("offAsked") instanceof Map<?,?> asked&&!a.actorId().toString().equals(asked.get("by"));
   out.put(rule.key().replace('.','_')+"_waits",!m.get("enabled").equals(rule.looseValue())&&!another&&needsSecond(rule,()->guarded));
  }
  return out;
 }

 /**
  * Stores a new version of one rule. {@code seenVersion} is the version the administrator saw (0 for the default): a change made meanwhile by
  * someone else is refused as stale. Null means "on top of whatever is in force". The same command with the same values is a replay; with other
  * values it is refused.
  */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,String key,Long seenVersion,boolean enabled,String reasonCode,Instant now)throws SQLException{
  if(!a.capabilities().contains(CHANGE)&&!a.capabilities().contains(RECORD_ACCESS))throw new Refused("permission_denied");
  WorkflowRule rule=WorkflowRule.of(key).orElseThrow(()->new Refused("not_found"));
  // Nobody opens patient records for themselves, whatever other right they hold. Closing them again is always allowed.
  if(enabled&&rule==WorkflowRule.NOTE_DIRECTOR_READS&&a.capabilities().contains(DIRECTOR_READER))throw new Refused("own_access_forbidden");
  if(!a.capabilities().contains(rule==WorkflowRule.NOTE_DIRECTOR_READS?RECORD_ACCESS:CHANGE))throw new Refused("permission_denied");
  if(command==null||(seenVersion!=null&&seenVersion<0)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_settings");
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"workflow-rules|"+a.tenantId()+"|"+a.facilityId()+"|"+rule.key());s.executeQuery().close();
  }
  try(PreparedStatement s=c.prepareStatement("SELECT rule_key,version,enabled,changed_by,reason_code FROM clinical_workflow_rules WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){
    if(!rule.key().equals(r.getString(1))||(seenVersion!=null&&r.getLong(2)!=seenVersion+1)||r.getBoolean(3)!=enabled
      ||!a.actorId().equals(r.getObject(4,UUID.class))||!reasonCode.equals(r.getString(5)))throw new Refused("command_id_reused");
    return new Outcome(true,r.getLong(2));
   }}
  }
  long inForce=0;boolean onNow=rule.defaultOn();
  try(PreparedStatement s=c.prepareStatement("SELECT version,enabled FROM clinical_workflow_rules WHERE tenant_id=? AND facility_id=? AND rule_key=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,rule.key());
   try(ResultSet r=s.executeQuery()){if(r.next()){inForce=r.getLong(1);onNow=r.getBoolean(2);}}
  }
  if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("stale_revision");
  if(enabled==rule.looseValue()&&onNow!=enabled&&needsSecond(rule,()->on(c,a,WorkflowRule.SETTINGS_SWITCH_OFF_SECOND_PERSON))&&waitsForSecond(c,a,command,rule.key(),inForce,reasonCode,now))return new Outcome(false,inForce,true);
  long version=inForce+1;
  try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,rule.key());s.setLong(4,version);s.setObject(5,command);
   s.setBoolean(6,enabled);s.setString(7,reasonCode);s.setObject(8,a.actorId());s.setObject(9,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.executeUpdate();
  }
  return new Outcome(false,version);
 }
 private interface Asked{boolean on()throws SQLException;}
 private static boolean needsSecond(WorkflowRule rule,Asked guarded)throws SQLException{
  return rule.isProtected()&&(rule==WorkflowRule.SETTINGS_SWITCH_OFF_SECOND_PERSON||guarded.on());
 }
 /**
  * For a choice kept in the settings of a department (clinical_second_person_flags, V1590) that is about to reach its loose value: true when the wish was
  * stored, or already was, and another person must make the same change; false when somebody else asked before, or the hospital does not ask for two. Call
  * it inside the change, after its lock and version check, with the version in force.
  */
 public static boolean choiceWaits(Connection c,TrustedAccessContext a,UUID command,String key,long inForce,String reasonCode,Instant now)throws SQLException{
  return on(c,a,WorkflowRule.SETTINGS_SWITCH_OFF_SECOND_PERSON)&&waitsForSecond(c,a,command,key,inForce,reasonCode,now);
 }
 /** The wishes on those choices that still wait, for the page that lists what waits for approval. Another holder of the right makes the same change there. */
 public static List<Map<String,Object>> choicesAsked(Connection c,TrustedAccessContext a)throws SQLException{
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT q.rule_key,q.requested_by,q.requested_at,q.reason_code,f.loose FROM clinical_workflow_rule_off_requests q JOIN clinical_second_person_flags() f ON f.flag_key=q.rule_key"
    +" WHERE q.tenant_id=? AND q.facility_id=? AND q.base_version=clinical_second_person_flag_version(q.tenant_id,q.facility_id,q.rule_key) ORDER BY q.requested_at,q.rule_key")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("key",r.getString(1));m.put("by",r.getObject(2,UUID.class).toString());m.put("at",r.getObject(3,OffsetDateTime.class).toInstant().toString());
    m.put("reasonCode",r.getString(4));m.put("asked",r.getBoolean(5));out.add(m);
   }}
  }
  return out;
 }
 /** Switching a protected rule off: the first person's wish is stored and waits (true); when somebody else asked before, this person finishes it (false). */
 private static boolean waitsForSecond(Connection c,TrustedAccessContext a,UUID command,String key,long inForce,String reasonCode,Instant now)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT requested_by FROM clinical_workflow_rule_off_requests WHERE tenant_id=? AND facility_id=? AND rule_key=? AND base_version=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,key);s.setLong(4,inForce);
   // The same person again, or a repeated send: still waiting, nothing new to store.
   try(ResultSet r=s.executeQuery()){if(r.next())return a.actorId().equals(r.getObject(1,UUID.class));}
  }
  // A command that asked before, for a version that is gone or for another rule, is not a new wish.
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM clinical_workflow_rule_off_requests WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next())throw new Refused("command_id_reused");}
  }
  try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_workflow_rule_off_requests(tenant_id,facility_id,rule_key,base_version,command_id,reason_code,requested_by,requested_at) VALUES(?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,key);s.setLong(4,inForce);s.setObject(5,command);
   s.setString(6,reasonCode);s.setObject(7,a.actorId());s.setObject(8,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.executeUpdate();
  }
  return true;
 }
}
