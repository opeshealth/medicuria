package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Ambulance pre-alerts (V843 + R843; drawing 10-emergency.html "Ambulance pre-alerts"). Record and close (ARRIVED or CANCELLED); each a new
 * append-only row written with its consultation_audit row and its references-only outbox event in one transaction. Idempotent by commandId:
 * a replay answers the stored record, the same id with other content is refused (command_id_reused). No patient is named.
 */
public final class PreAlerts {
 public static final String AGGREGATE="emergency_pre_alert";
 public static final String RECORDED="emergency.pre_alert.recorded",CLOSED="emergency.pre_alert.closed";
 public static final Set<String> OUTCOMES=Set.of("ARRIVED","CANCELLED");
 /** Validation ceiling only; the hospital's limit is the setting emergency.pre_alert_max_minutes (V844, default 600). */
 public static final int MAX_MINUTES=EmergencySettings.MAX_PRE_ALERT_MINUTES_CEILING;
 public record Alert(UUID alertId,String what,String from,Instant expectedAt,UUID recordedBy,Instant recordedAt,String outcome,UUID closedBy,Instant closedAt){}
 public record Result(Alert alert,boolean replayed){}

 /** Trimmed text of 1..max characters without control characters other than a new line. */
 static String text(String raw,int max,String field){
  String t=raw==null?null:raw.strip();
  if(t==null||t.isEmpty()||t.length()>max||t.chars().anyMatch(ch->ch<32&&ch!='\n'||ch==127))throw new IllegalArgumentException(field);
  return t;
 }
 static int minutes(Object raw){
  if(!(raw instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue())||n.intValue()<0||n.intValue()>MAX_MINUTES)throw new IllegalArgumentException("etaMinutes");
  return n.intValue();
 }
 static String digest(String what,String from,int minutes){
  try{var md=MessageDigest.getInstance("SHA-256");
   return HexFormat.of().formatHex(md.digest(String.join("\u001f",what,from,Integer.toString(minutes)).getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public PreAlerts(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }
 private static final String COLS="SELECT p.alert_id,p.what,p.from_place,p.expected_at,p.recorded_by,p.recorded_at,x.outcome,x.closed_by,x.closed_at FROM emergency_pre_alerts p "
   +"LEFT JOIN emergency_pre_alert_closures x ON x.tenant_id=p.tenant_id AND x.facility_id=p.facility_id AND x.alert_id=p.alert_id ";
 private static Alert row(ResultSet r) throws SQLException {
  Timestamp closed=r.getTimestamp(9);
  return new Alert(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getTimestamp(4).toInstant(),r.getObject(5,UUID.class),r.getTimestamp(6).toInstant(),
   r.getString(7),r.getObject(8,UUID.class),closed==null?null:closed.toInstant());
 }
 private static Optional<Alert> one(Connection c,UUID id) throws SQLException {return SafetySql.one(c,COLS+"WHERE p.alert_id=?",PreAlerts::row,id);}
 private static void outbox(Connection c,TrustedAccessContext a,UUID id,long revision,String type) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,revision,type,id,"{\"alertId\":\""+id+"\"}");
 }

 /** Open pre-alerts, and those recorded since {@code since} (the hospital's midnight), newest first. */
 public List<Alert> list(Instant since){
  return tx(c->SafetySql.query(c,COLS+"WHERE x.alert_id IS NULL OR p.recorded_at>=? ORDER BY p.expected_at ASC LIMIT 200",PreAlerts::row,Timestamp.from(since)));
 }

 public Result record(TrustedAccessContext a,UUID command,String rawWhat,String rawFrom,int minutes,Instant now){
  if(command==null)throw new IllegalArgumentException("commandId");
  String what=text(rawWhat,1000,"what"),from=text(rawFrom,200,"from");
  if(minutes<0||minutes>MAX_MINUTES)throw new IllegalArgumentException("etaMinutes");
  String digest=digest(what,from,minutes);
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT alert_id,content_digest,recorded_by FROM emergency_pre_alerts WHERE command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if(!digest.equals(p[1])||!a.actorId().equals(p[2]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(one(c,(UUID)p[0]).orElseThrow(),true);
   }
   int limit=EmergencySettings.current(c).preAlertMaxMinutes();
   if(minutes>limit)throw new ConsultationJdbc.Refused("over_setting");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO emergency_pre_alerts (tenant_id,facility_id,alert_id,command_id,what,from_place,expected_at,max_minutes,content_digest,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,what,from,Timestamp.from(now.plus(Duration.ofMinutes(minutes))),limit,digest,a.actorId(),Timestamp.from(now));
   ConsultationJdbc.audit(c,a,id,null,"emergency.pre_alert.recorded",null,now);
   outbox(c,a,id,1,RECORDED);
   return new Result(one(c,id).orElseThrow(),false);
  });
 }

 /** Closes a pre-alert as arrived or cancelled. A retry answers the stored record; closing it a second time is refused. */
 public Result close(TrustedAccessContext a,UUID command,UUID alertId,String outcome,Instant now){
  if(command==null||alertId==null||outcome==null||!OUTCOMES.contains(outcome))throw new IllegalArgumentException("outcome");
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT alert_id,outcome,closed_by FROM emergency_pre_alert_closures WHERE command_id=?",
    r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class)},command);
   if(prior.isPresent()){
    Object[] p=prior.get();
    if(!alertId.equals(p[0])||!outcome.equals(p[1])||!a.actorId().equals(p[2]))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(one(c,alertId).orElseThrow(),true);
   }
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"prealert|"+a.tenantId()+"|"+a.facilityId()+"|"+alertId);
   var al=one(c,alertId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(al.outcome()!=null)throw new ConsultationJdbc.Refused("already_closed");
   SafetySql.exec(c,"INSERT INTO emergency_pre_alert_closures (tenant_id,facility_id,alert_id,command_id,outcome,closed_by,closed_at) VALUES (?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),alertId,command,outcome,a.actorId(),Timestamp.from(now));
   ConsultationJdbc.audit(c,a,alertId,null,"emergency.pre_alert.closed",outcome,now);
   outbox(c,a,alertId,2,CLOSED);
   return new Result(one(c,alertId).orElseThrow(),false);
  });
 }

 static Map<String,Object> view(Alert p){
  var m=new LinkedHashMap<String,Object>();
  m.put("alertId",p.alertId().toString());m.put("what",p.what());m.put("from",p.from());m.put("expectedAt",p.expectedAt().toString());
  m.put("recordedBy",p.recordedBy().toString());m.put("recordedAt",p.recordedAt().toString());
  m.put("outcome",p.outcome());m.put("closedBy",p.closedBy()==null?null:p.closedBy().toString());m.put("closedAt",p.closedAt()==null?null:p.closedAt().toString());
  return m;
 }
}
