package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward task rules (V661/R661): propose, approve or decline by a different person, retire with a reason. Every change writes its
 * ward_task_rule_events row in the same transaction. Refusals of permission and shape happen before any SQL.
 */
public final class WardTaskRules {
 private WardTaskRules(){}
 public static final String READ="bed:read";
 public static final String CHANGE=WardListSettings.CHANGE;
 private static final Pattern CATEGORY=Pattern.compile("^[A-Z][A-Z0-9_]{1,39}$");
 /** Bounds of a rule's minutes: one minute to one week (same as the V661 CHECK). */
 public static final int MAX_MINUTES=10080;

 public record Proposal(String categoryCode,int minutesBeforeOverdue,boolean critical,Integer escalateAfterMinutes,boolean secondNurseVerifies,String policyReference){}
 public record Outcome(boolean replayed,UUID ruleId,String state,long version){}

 static void need(TrustedAccessContext a,String cap){if(!a.capabilities().contains(cap)&&!a.capabilities().contains(CHANGE))throw new WardListSettings.Refused("permission_denied");}
 /** Refuses a proposal before any SQL. A critical task always needs a time after which it is escalated. */
 public static void checkProposal(TrustedAccessContext a,UUID command,Proposal p){
  need(a,CHANGE);
  if(command==null||p==null||p.categoryCode()==null||!CATEGORY.matcher(p.categoryCode()).matches()||p.minutesBeforeOverdue()<1||p.minutesBeforeOverdue()>MAX_MINUTES
    ||(p.escalateAfterMinutes()!=null&&(p.escalateAfterMinutes()<1||p.escalateAfterMinutes()>MAX_MINUTES))||(p.critical()&&p.escalateAfterMinutes()==null)
    ||p.policyReference()==null||p.policyReference().isBlank()||p.policyReference().length()>200)throw new WardListSettings.Refused("invalid_settings");
 }

 /** The facility's rules, at most 200, with who proposed, decided and retired each. Needs bed:read. */
 public static List<Map<String,Object>> list(Connection c,TrustedAccessContext a)throws SQLException{
  need(a,READ);
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT rule_id,category_code,minutes_before_overdue,critical,escalate_after_minutes,second_nurse_verifies,policy_reference,state,proposed_by,proposed_at,decided_by,decided_at,retired_by,retired_at,retire_reason,version"
    +" FROM ward_task_rules WHERE tenant_id=? AND facility_id=? ORDER BY category_code,proposed_at DESC LIMIT 200")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("ruleId",r.getObject(1,UUID.class).toString());m.put("categoryCode",r.getString(2));m.put("minutesBeforeOverdue",r.getInt(3));m.put("critical",r.getBoolean(4));
    int esc=r.getInt(5);m.put("escalateAfterMinutes",r.wasNull()?null:esc);m.put("secondNurseVerifies",r.getBoolean(6));m.put("policyReference",r.getString(7));m.put("state",r.getString(8));
    m.put("proposedBy",r.getObject(9,UUID.class).toString());m.put("proposedAt",ts(r,10));m.put("decidedBy",id(r,11));m.put("decidedAt",ts(r,12));
    m.put("retiredBy",id(r,13));m.put("retiredAt",ts(r,14));m.put("retireReason",r.getString(15));m.put("version",r.getLong(16));
    out.add(m);
   }}
  }
  return out;
 }
 private static String ts(ResultSet r,int i)throws SQLException{var v=r.getObject(i,OffsetDateTime.class);return v==null?null:v.toInstant().toString();}
 private static String id(ResultSet r,int i)throws SQLException{var v=r.getObject(i,UUID.class);return v==null?null:v.toString();}

 /**
  * The stored result when this command ran before. The same id for another rule, action or person is refused.
  * An approval sent again as a decline (or the reverse) also answers the stored decision.
  */
 private static Optional<Outcome> replay(Connection c,TrustedAccessContext a,UUID command,String action,UUID rule)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT e.action,e.rule_id,e.actor_id,t.state,t.version FROM ward_task_rule_events e JOIN ward_task_rules t ON t.tenant_id=e.tenant_id AND t.facility_id=e.facility_id AND t.rule_id=e.rule_id"
    +" WHERE e.tenant_id=? AND e.facility_id=? AND e.command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(!r.next())return Optional.empty();
    boolean same=(action.equals(r.getString(1))||("APPROVE".equals(action)||"DECLINE".equals(action))&&Set.of("APPROVE","DECLINE").contains(r.getString(1)))
      &&(rule==null||rule.equals(r.getObject(2,UUID.class)))&&a.actorId().equals(r.getObject(3,UUID.class));
    if(!same)throw new WardListSettings.Refused("command_id_reused");
    return Optional.of(new Outcome(true,r.getObject(2,UUID.class),r.getString(4),r.getLong(5)));
   }
  }
 }
 private static void lock(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"ward-task-rules|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
 }
 private static void event(Connection c,TrustedAccessContext a,UUID rule,UUID command,String action,Instant now,String reason)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("INSERT INTO ward_task_rule_events(tenant_id,facility_id,event_id,rule_id,command_id,action,actor_id,occurred_at,reason) VALUES(?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,rule);s.setObject(5,command);s.setString(6,action);
   s.setObject(7,a.actorId());s.setObject(8,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.setString(9,reason);s.executeUpdate();
  }
 }

 /** Proposes a rule for one task category. It has no effect until somebody else approves it. */
 public static Outcome propose(Connection c,TrustedAccessContext a,UUID command,Proposal p,Instant now)throws SQLException{
  checkProposal(a,command,p);
  lock(c,a);
  var prior=replay(c,a,command,"PROPOSE",null);if(prior.isPresent())return prior.get();
  UUID rule=UUID.randomUUID();
  try(PreparedStatement s=c.prepareStatement("INSERT INTO ward_task_rules(tenant_id,facility_id,rule_id,command_id,category_code,minutes_before_overdue,critical,escalate_after_minutes,second_nurse_verifies,policy_reference,state,proposed_by,proposed_at,version)"
    +" VALUES(?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,1)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,rule);s.setObject(4,command);s.setString(5,p.categoryCode());s.setInt(6,p.minutesBeforeOverdue());
   s.setBoolean(7,p.critical());if(p.escalateAfterMinutes()==null)s.setNull(8,Types.INTEGER);else s.setInt(8,p.escalateAfterMinutes());s.setBoolean(9,p.secondNurseVerifies());
   s.setString(10,p.policyReference().strip());s.setObject(11,a.actorId());s.setObject(12,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.executeUpdate();
  }
  event(c,a,rule,command,"PROPOSE",now,null);
  return new Outcome(false,rule,"PROPOSED",1);
 }

 public static void checkDecision(TrustedAccessContext a,UUID command,UUID rule,long version,String decision){
  need(a,CHANGE);
  if(command==null||rule==null||version<1||!("APPROVE".equals(decision)||"DECLINE".equals(decision)))throw new WardListSettings.Refused("invalid_settings");
 }
 /**
  * Approves or declines a proposed rule. The proposer may not decide.
  * An approved rule retires the active rule of the same category in the same transaction.
  */
 public static Outcome decide(Connection c,TrustedAccessContext a,UUID command,UUID rule,long version,String decision,Instant now)throws SQLException{
  checkDecision(a,command,rule,version,decision);
  lock(c,a);
  var prior=replay(c,a,command,decision,rule);if(prior.isPresent())return prior.get();
  Row r=row(c,a,rule);
  if(!"PROPOSED".equals(r.state))throw new WardListSettings.Refused("invalid_state");
  if(r.version!=version)throw new WardListSettings.Refused("stale_revision");
  if(a.actorId().equals(r.proposedBy))throw new WardListSettings.Refused("self_approval_denied");
  String next="APPROVE".equals(decision)?"ACTIVE":"DECLINED";
  if("ACTIVE".equals(next)){
   // The approved rule replaces the category's active one, which is retired in the same transaction.
   try(PreparedStatement s=c.prepareStatement("SELECT rule_id,version FROM ward_task_rules WHERE tenant_id=? AND facility_id=? AND category_code=? AND state='ACTIVE' FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,r.category);
    try(ResultSet q=s.executeQuery()){if(q.next()){UUID old=q.getObject(1,UUID.class);long ov=q.getLong(2);q.close();
     update(c,a,old,ov,"RETIRED",now,"Replaced by an approved rule");event(c,a,old,UUID.randomUUID(),"RETIRE",now,"Replaced by an approved rule");}}
   }
  }
  update(c,a,rule,version,next,now,null);
  event(c,a,rule,command,decision,now,null);
  return new Outcome(false,rule,next,version+1);
 }

 public static void checkRetire(TrustedAccessContext a,UUID command,UUID rule,long version,String reason){
  need(a,CHANGE);
  if(command==null||rule==null||version<1||reason==null||reason.isBlank()||reason.length()>500)throw new WardListSettings.Refused("invalid_settings");
 }
 /** Ends an active rule, with a reason. The row and its events are kept. */
 public static Outcome retire(Connection c,TrustedAccessContext a,UUID command,UUID rule,long version,String reason,Instant now)throws SQLException{
  checkRetire(a,command,rule,version,reason);
  lock(c,a);
  var prior=replay(c,a,command,"RETIRE",rule);if(prior.isPresent())return prior.get();
  Row r=row(c,a,rule);
  if(!"ACTIVE".equals(r.state))throw new WardListSettings.Refused("invalid_state");
  if(r.version!=version)throw new WardListSettings.Refused("stale_revision");
  update(c,a,rule,version,"RETIRED",now,reason.strip());
  event(c,a,rule,command,"RETIRE",now,reason.strip());
  return new Outcome(false,rule,"RETIRED",version+1);
 }

 private record Row(String state,long version,UUID proposedBy,String category){}
 private static Row row(Connection c,TrustedAccessContext a,UUID rule)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT state,version,proposed_by,category_code FROM ward_task_rules WHERE tenant_id=? AND facility_id=? AND rule_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,rule);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new WardListSettings.Refused("not_found");return new Row(r.getString(1),r.getLong(2),r.getObject(3,UUID.class),r.getString(4));}
  }
 }
 /** Changes the state of one rule, only when it still has the version that was read. */
 private static void update(Connection c,TrustedAccessContext a,UUID rule,long version,String state,Instant now,String reason)throws SQLException{
  String sql="RETIRED".equals(state)
   ?"UPDATE ward_task_rules SET state='RETIRED',retired_by=?,retired_at=?,retire_reason=?,version=version+1 WHERE tenant_id=? AND facility_id=? AND rule_id=? AND version=?"
   :"UPDATE ward_task_rules SET state=?,decided_by=?,decided_at=?,version=version+1 WHERE tenant_id=? AND facility_id=? AND rule_id=? AND version=?";
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);int i=1;
   if("RETIRED".equals(state)){s.setObject(i++,a.actorId());s.setObject(i++,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.setString(i++,reason);}
   else{s.setString(i++,state);s.setObject(i++,a.actorId());s.setObject(i++,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));}
   s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());s.setObject(i++,rule);s.setLong(i,version);
   if(s.executeUpdate()!=1)throw new WardListSettings.Refused("stale_revision");
  }
 }
}
