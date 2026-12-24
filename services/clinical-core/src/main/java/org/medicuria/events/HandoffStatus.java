package org.medicuria.events;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * How the hand-offs of the clinical service to the other services stand at one facility: each running link with its oldest waiting event and its last
 * delivery, and the events another service refused until the dispatcher gave up (V1244). Identifiers, times and error codes only, never the content of an
 * event. "Send again" puts one given-up event back in line; the request (who, when, which failure) and the change are one transaction, and the request row
 * is append-only, so the table is its own audit trail. "Told another way" (V1450) takes a line off the list with the reason, and the event stays given up. The caller binds the connection to the actor's facility.
 */
public final class HandoffStatus {
 /** Reads the list and sends again. A person without it is refused by the service, whatever the screen shows. */
 public static final String PERMISSION="clinical:hand_offs";
 /** Installation setting: after how many minutes without delivery a link or a waiting event is shown, and reported to the administrator, as late. */
 public static final String LATE_ENV="MEDICURIA_HAND_OFF_LATE_MINUTES";
 static final int DEFAULT_LATE_MINUTES=15,LIST=200;
 /** Events that wait on purpose: a reminder until its alert is answered, a patient held back until payment or vital signs, a reassessment until its time. They are never late; nor is a
  * laboratory result that no programme code exists for (NOT_MAPPABLE_*). */
 static final Set<String> WAIT_ON_PURPOSE=Set.of("observation_alert_reminder","consultation_intent","triage_reassessment");
 public static final class Refused extends RuntimeException {
  private final String code;
  Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Resent(UUID eventId,boolean replayed){}
 /** Nobody passed this failure on by telephone or in person: only then is it still open. */
 static final String OPEN=" AND NOT EXISTS(SELECT 1 FROM clinical_outbox_told_another_way w WHERE w.tenant_id=clinical_outbox.tenant_id AND w.facility_id=clinical_outbox.facility_id AND w.event_id=clinical_outbox.event_id AND w.dead_lettered_at=clinical_outbox.dead_lettered_at)";
 private HandoffStatus(){}

 /** A value outside 1..1440 falls back to the default: a typing error must not stop the service. */
 public static Duration lateAfter(String configured){
  try{int n=configured==null||configured.isBlank()?DEFAULT_LATE_MINUTES:Integer.parseInt(configured.trim());return Duration.ofMinutes(n<1||n>1440?DEFAULT_LATE_MINUTES:n);}
  catch(NumberFormatException e){return Duration.ofMinutes(DEFAULT_LATE_MINUTES);}
 }
 private static void need(TrustedAccessContext a){if(!a.capabilities().contains(PERMISSION))throw new Refused("permission_denied");}
 private static String text(Timestamp t){return t==null?null:t.toInstant().toString();}

 /**
  * The administrator's list: every link of this process and the newest events that were given up. Needs the permission of this class; shows event types
  * and ids, never the content of a message.
  */
 static Map<String,Object> view(Connection c,TrustedAccessContext a,Instant now,Duration late,List<ClinicalOutboxRunner> runners)throws SQLException{
  need(a);
  var links=new ArrayList<Object>();
  var ordered=new ArrayList<>(runners);
  ordered.sort(Comparator.comparing(r->String.join("+",new TreeSet<>(r.aggregateTypes()))+(r.eventTypes()==null?"":"/"+String.join("+",new TreeSet<>(r.eventTypes())))));
  for(ClinicalOutboxRunner r:ordered)links.add(link(c,a,now,late,r));
  var out=new LinkedHashMap<String,Object>();
  out.put("lateAfterMinutes",late.toMinutes());out.put("links",links);
  out.put("notConnected",KnownLinks.notConnected(runners).stream().map(l->(Object)new LinkedHashMap<String,Object>(Map.of("aggregates",List.of(l.aggregate()),"events",l.event()==null?List.of():List.of(l.event())))).toList());
  // A copy that leaves the timed work to another copy knows nothing about it.
  out.put("timers",!BackgroundWorkGate.active()?List.of():BackgroundTimers.of(a.facilityId()).stream().map(t->{
   var m=new LinkedHashMap<String,Object>();
   m.put("kind",t.kind());m.put("everySeconds",t.period().toSeconds());m.put("lastRunAt",t.last()==null?null:t.last().toString());m.put("late",t.late(now,late));
   return (Object)m;
  }).toList());
  try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND dead_lettered_at IS NOT NULL"+OPEN)){
   s.setQueryTimeout(10);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){r.next();out.put("undeliveredTotal",r.getLong(1));}
  }
  var rows=new ArrayList<Object>();
  try(PreparedStatement s=c.prepareStatement("SELECT event_id,event_type,aggregate_type,aggregate_id,created_at,dead_lettered_at,last_error_class,delivery_attempts FROM clinical_outbox "+
    "WHERE tenant_id=? AND facility_id=? AND dead_lettered_at IS NOT NULL"+OPEN+" ORDER BY dead_lettered_at DESC,event_id LIMIT "+LIST)){
   s.setQueryTimeout(10);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){
    while(r.next()){
     var m=new LinkedHashMap<String,Object>();
     m.put("eventId",r.getObject(1,UUID.class).toString());m.put("eventType",r.getString(2));m.put("aggregateType",r.getString(3));m.put("aggregateId",r.getObject(4,UUID.class).toString());
     m.put("createdAt",text(r.getTimestamp(5)));m.put("givenUpAt",text(r.getTimestamp(6)));m.put("reason",r.getString(7));m.put("attempts",r.getInt(8));rows.add(m);
    }
   }
  }
  out.put("undelivered",rows);
  return out;
 }
 /** One link and whether it is late. Kinds that wait on purpose and events the receiver has no code for do not count as late. */
 private static Map<String,Object> link(Connection c,TrustedAccessContext a,Instant now,Duration late,ClinicalOutboxRunner r)throws SQLException{
  var m=new LinkedHashMap<String,Object>();
  m.put("aggregates",new ArrayList<Object>(new TreeSet<>(r.aggregateTypes())));
  m.put("events",r.eventTypes()==null?List.of():new ArrayList<Object>(new TreeSet<>(r.eventTypes())));
  boolean running=r.state()==ClinicalOutboxRunner.State.RUNNING;
  m.put("running",running);m.put("lastRoundAt",r.lastRoundAt()==null?null:r.lastRoundAt().toString());
  String of="tenant_id=? AND facility_id=? AND aggregate_type=ANY(?)"+(r.eventTypes()==null?"":" AND event_type=ANY(?)");
  Instant oldest=null;
  try(PreparedStatement s=c.prepareStatement("SELECT count(*) FILTER (WHERE delivered_at IS NULL AND dead_lettered_at IS NULL),min(created_at) FILTER (WHERE delivered_at IS NULL AND dead_lettered_at IS NULL AND NOT aggregate_type=ANY(ARRAY['observation_alert_reminder','consultation_intent','triage_reassessment']) AND COALESCE(last_error_class,'') NOT LIKE 'NOT_MAPPABLE%'),max(delivered_at) "+
    "FROM clinical_outbox WHERE "+of)){
   s.setQueryTimeout(10);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setArray(3,c.createArrayOf("text",r.aggregateTypes().toArray()));
   if(r.eventTypes()!=null)s.setArray(4,c.createArrayOf("text",r.eventTypes().toArray()));
   try(ResultSet x=s.executeQuery()){
    x.next();Timestamp waiting=x.getTimestamp(2);oldest=waiting==null?null:waiting.toInstant();
    m.put("waiting",x.getLong(1));m.put("oldestWaitingAt",text(waiting));m.put("lastDeliveredAt",text(x.getTimestamp(3)));
   }
  }
  m.put("late",!running||(oldest!=null&&oldest.plus(late).isBefore(now)));
  return m;
 }

 /** Puts one given-up event back in line. The same command answers again; an event that is no longer given up is refused. */
 static Resent sendAgain(Connection c,TrustedAccessContext a,UUID command,UUID event)throws SQLException{
  need(a);
  try(PreparedStatement s=c.prepareStatement("SELECT event_id FROM clinical_outbox_resends WHERE tenant_id=? AND facility_id=? AND resend_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){if(!event.equals(r.getObject(1,UUID.class)))throw new Refused("command_id_reused");return new Resent(event,true);}}
  }
  lock(c,a,event);
  Timestamp dead;String reason;
  try(PreparedStatement s=c.prepareStatement("SELECT dead_lettered_at,last_error_class FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,event);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");dead=r.getTimestamp(1);reason=r.getString(2);}
  }
  if(dead==null)throw new Refused("already_sent_again");
  if(toldAnotherWay(c,a,event,dead))throw new Refused("already_told_another_way");
  // The unique key (event, failure) lets one of two people win; the other reads "already sent again".
  try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_outbox_resends(tenant_id,facility_id,resend_id,event_id,dead_lettered_at,error_class,requested_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);s.setObject(4,event);s.setTimestamp(5,dead);s.setString(6,reason);s.setObject(7,a.actorId());
   if(s.executeUpdate()!=1)throw new Refused("already_sent_again");
  }
  try(PreparedStatement s=c.prepareStatement("UPDATE clinical_outbox SET dead_lettered_at=NULL,next_attempt_at=NULL WHERE tenant_id=? AND facility_id=? AND event_id=? AND dead_lettered_at=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,event);s.setTimestamp(4,dead);
   if(s.executeUpdate()!=1)throw new Refused("already_sent_again");
  }
  return new Resent(event,false);
 }

 /** Two people may act on one line at the same moment, one sends again and one notes it as told: the second waits here and then reads what the first did. */
 private static void lock(Connection c,TrustedAccessContext a,UUID event)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT event_id FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_id=? AND dead_lettered_at IS NOT NULL FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,event);s.executeQuery().close();
  }
 }
 private static boolean toldAnotherWay(Connection c,TrustedAccessContext a,UUID event,Timestamp dead)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM clinical_outbox_told_another_way WHERE tenant_id=? AND facility_id=? AND event_id=? AND dead_lettered_at=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,event);s.setTimestamp(4,dead);
   try(ResultSet r=s.executeQuery()){return r.next();}
  }
 }

 /** Notes that the content reached the other service by telephone or in person. The line leaves the list; the event stays given up. The same command answers again. */
 static Resent tellAnotherWay(Connection c,TrustedAccessContext a,UUID command,UUID event,String reason)throws SQLException{
  need(a);
  try(PreparedStatement s=c.prepareStatement("SELECT event_id,reason FROM clinical_outbox_told_another_way WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){if(!event.equals(r.getObject(1,UUID.class))||!reason.equals(r.getString(2)))throw new Refused("command_id_reused");return new Resent(event,true);}}
  }
  lock(c,a,event);
  Timestamp dead;
  try(PreparedStatement s=c.prepareStatement("SELECT dead_lettered_at FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,event);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");dead=r.getTimestamp(1);}
  }
  if(dead==null)throw new Refused("already_sent_again");
  try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_outbox_told_another_way(tenant_id,facility_id,command_id,event_id,dead_lettered_at,reason,told_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);s.setObject(4,event);s.setTimestamp(5,dead);s.setString(6,reason);s.setObject(7,a.actorId());
   if(s.executeUpdate()!=1)throw new Refused("already_told_another_way");
  }
  return new Resent(event,false);
 }
}
