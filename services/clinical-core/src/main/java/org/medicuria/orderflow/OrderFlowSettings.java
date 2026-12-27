package org.medicuria.orderflow;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital order-flow settings (V498): how a doctor's order reaches the receiving department, and (V503) whether a second clinician must set the
 * triage priority (off by default, owner decision 2026-12-12). Without a row both are on, because the
 * owner's rule (2026-12-10) is that an order reaches the department straight from the doctor and extra hand-offs are a hospital's choice.
 * Row level security limits every read and write to the facility of this connection. Each change is a new version with its author, time
 * and reason, so the table is its own audit trail.
 */
public record OrderFlowSettings(long version,boolean labAutoAccept,boolean imagingWalkIn,boolean triageSecondCheck){
 /** The right to change these settings, held by the hospital's administrator. */
 public static final String CHANGE="clinical:order_flow_settings";
 public static final OrderFlowSettings DEFAULT=new OrderFlowSettings(0,true,true,false);
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** waiting: letting one person decide waits for another person, who makes the same change (V1590); version is then the one still in force. */
 public record Outcome(boolean replayed,long version,boolean waiting){public Outcome(boolean replayed,long version){this(replayed,version,false);}}

 /** The settings in force for the facility of this connection, or {@link #DEFAULT}. */
 public static OrderFlowSettings current(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT version,lab_auto_accept,imaging_walk_in,triage_priority_second_check FROM clinical_order_flow_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);
   try(ResultSet r=s.executeQuery()){return r.next()?new OrderFlowSettings(r.getLong(1),r.getBoolean(2),r.getBoolean(3),r.getBoolean(4)):DEFAULT;}
  }
 }
 /** What the administrator's screen shows: the values in force, their version, and who last changed them, when and why (null for the defaults). */
 public static Map<String,Object> view(Connection c) throws SQLException {
  OrderFlowSettings now=current(c);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",now.version());m.put("labAutoAccept",now.labAutoAccept());m.put("imagingWalkIn",now.imagingWalkIn());m.put("triageSecondCheck",now.triageSecondCheck());
  m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT changed_at,changed_by,reason_code FROM clinical_order_flow_settings WHERE version=?")){
   s.setQueryTimeout(5);s.setLong(1,now.version());
   try(ResultSet r=s.executeQuery()){if(r.next()){m.put("changedAt",r.getObject(1,java.time.OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(2,UUID.class).toString());m.put("reasonCode",r.getString(3));}}
  }
  return m;
 }
 /**
  * Stores a new version. {@code seenVersion} is the version the administrator saw (0 for the defaults): a change made meanwhile by someone else
  * is refused as stale instead of being overwritten. Null means "on top of whatever is in force" (the settings panel's plain form). The same command with the same values is a replay; with other values it is refused.
  */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,Long seenVersion,boolean labAutoAccept,boolean imagingWalkIn,String reasonCode,Instant now) throws SQLException {
  return change(c,a,command,seenVersion,labAutoAccept,imagingWalkIn,null,reasonCode,now);
 }
 /** As above, and also the triage second-clinician check; null keeps the value in force (a replay compares against what was stored). */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,Long seenVersion,boolean labAutoAccept,boolean imagingWalkIn,Boolean triageSecondCheck,String reasonCode,Instant now) throws SQLException {
  if(!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  if(command==null||(seenVersion!=null&&seenVersion<0)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_settings");
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"order-flow-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();
  }
  try(PreparedStatement s=c.prepareStatement("SELECT version,lab_auto_accept,imaging_walk_in,changed_by,reason_code,triage_priority_second_check FROM clinical_order_flow_settings WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){
    if((seenVersion!=null&&r.getLong(1)!=seenVersion+1)||r.getBoolean(2)!=labAutoAccept||r.getBoolean(3)!=imagingWalkIn||!a.actorId().equals(r.getObject(4,UUID.class))||!reasonCode.equals(r.getString(5))||(triageSecondCheck!=null&&r.getBoolean(6)!=triageSecondCheck))throw new Refused("command_id_reused");
    return new Outcome(true,r.getLong(1));
   }}
  }
  OrderFlowSettings before=current(c);
  long inForce=before.version();
  boolean secondCheck=triageSecondCheck==null?before.triageSecondCheck():triageSecondCheck;
  if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("stale_revision");
  if(before.triageSecondCheck()&&!secondCheck&&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"orderFlow.triageSecondCheck",inForce,reasonCode,now)){
   // The rest of the change would be lost without a word, so it is sent on its own.
   if(before.labAutoAccept()!=labAutoAccept||before.imagingWalkIn()!=imagingWalkIn)throw new Refused("send_change_alone");
   return new Outcome(false,inForce,true);
  }
  long version=inForce+1;
  try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at,triage_priority_second_check) VALUES(?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setLong(3,version);s.setObject(4,command);s.setBoolean(5,labAutoAccept);s.setBoolean(6,imagingWalkIn);
   s.setString(7,reasonCode);s.setObject(8,a.actorId());s.setObject(9,java.time.OffsetDateTime.ofInstant(now,java.time.ZoneOffset.UTC));s.setBoolean(10,secondCheck);s.executeUpdate();
  }
  return new Outcome(false,version);
 }
}
