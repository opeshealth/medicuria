package org.medicuria.referrals;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * Tells the hospital management what RegisterReminderRelay could not hand over. A patient who leaves waits for the ambulance, so a transport request that
 * was refused, or that nobody took for the time of handOffs.lateAfterMinutes, needs a person. One M37 message for each fault, over the connection the
 * reminders use; it names the case and carries no patient.
 */
final class RegisterFaults{
 static final int DEFAULT_LATE_MINUTES=15;
 /** An older fault is history: after a restart nobody is told again about a departure of last month. */
 private static final Duration RECENT=Duration.ofDays(7);
 enum Kind{
  TRANSPORT_REFUSED("Ambulance not requested for a referral: call the transport desk / Ambulance non demandée pour une référence : appelez le service de transport"),
  TRANSPORT_WAITS("The ambulance request of a referral has not arrived: call the transport desk / La demande d’ambulance d’une référence n’est pas arrivée : appelez le service de transport"),
  REMINDER_REFUSED("A referral waits for its answer and the reminder was refused / Une référence attend sa réponse et le rappel a été refusé");
  final String title;
  Kind(String title){this.title=title;}
 }
 record Fault(Kind kind,UUID id,UUID caseId,boolean referral){
  Fault(Kind kind,UUID id,UUID caseId){this(kind,id,caseId,false);}
 }
 private static final System.Logger LOG=System.getLogger(RegisterFaults.class.getName());
 private final ReferralStore store;private final JdbcTemplate jdbc;private final RegisterReminderRelay.Inbox inbox;private final UUID serviceActor;private final Duration late;private final Clock clock;
 private final Set<UUID> told=ConcurrentHashMap.newKeySet();
 RegisterFaults(ReferralStore store,JdbcTemplate jdbc,RegisterReminderRelay.Inbox inbox,UUID serviceActor,Duration late,Clock clock){
  this.store=store;this.jdbc=jdbc;this.inbox=inbox;this.serviceActor=serviceActor;this.late=late;this.clock=clock;
 }
 /** The setting the other services read too (MEDICURIA_HAND_OFF_LATE_MINUTES). A value outside 1..1440 is the default. */
 static Duration late(String raw){
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=1440)return Duration.ofMinutes(n);}catch(RuntimeException e){/* the default below */}
  return Duration.ofMinutes(DEFAULT_LATE_MINUTES);
 }
 /** One look at one hospital. Returns how many messages were sent. */
 int look(RegisterReminderRelay.Scope s){
  int sent=0;
  for(Fault f:faults(s)){
   // Named after the fault, so a restart asks M37 for the same message and nothing is sent twice.
   UUID command=UUID.nameUUIDFromBytes(("m16-register-fault|"+f.kind()+"|"+f.id()).getBytes(StandardCharsets.UTF_8));
   if(told.contains(command))continue;
   try{
    var a=inbox.post(s.facility(),message(f,command),command);
    // 409: M37 has the message and somebody read it since.
    if(a!=null&&(a.status()==200||a.status()==201||a.status()==409)){told.add(command);sent++;}
    else LOG.log(System.Logger.Level.WARNING,"m16 fault not told, tried again");
   }catch(IOException|RuntimeException e){LOG.log(System.Logger.Level.WARNING,"m16 fault not told, tried again: "+e.getClass().getSimpleName());}
  }
  return sent;
 }
 static Map<String,Object> message(Fault f,UUID command){
  return Map.of("recordType","MESSAGE","commandId",command.toString(),"fields",Map.of("title",f.kind().title,"recipientRef","role:HOSPITAL_MANAGEMENT",
   "templateRef","HAND_OFF_UNDELIVERED","channel","internal","severity","HIGH","escalationRef",(f.referral()?"m16:referral/":"m16:register/")+f.caseId()));
 }
 private List<Fault> faults(RegisterReminderRelay.Scope s){
  Instant now=clock.instant();
  Timestamp recent=Timestamp.from(now.minus(RECENT)),waited=Timestamp.from(now.minus(late));
  return store.scoped(new Actor(serviceActor,s.cell(),s.facility(),Set.of()),()->jdbc.query(
   "SELECT CASE state WHEN 'PENDING' THEN 'TRANSPORT_WAITS' ELSE 'TRANSPORT_REFUSED' END AS kind,id,case_id,created_at,false AS referral FROM medicuria_referral.register_handoffs "+
   "WHERE cell_id=? AND facility_id=? AND created_at>? AND (state='DEAD_LETTERED' OR state='PENDING' AND created_at<?) UNION ALL "+
   "SELECT 'REMINDER_REFUSED',id,COALESCE(case_id,referral_id),created_at,referral_id IS NOT NULL FROM medicuria_referral.register_reminders WHERE cell_id=? AND facility_id=? AND created_at>? AND state='DEAD_LETTERED' "+
   "ORDER BY created_at DESC,id LIMIT 100",
   (r,n)->new Fault(Kind.valueOf(r.getString(1)),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getBoolean(5)),s.cell(),s.facility(),recent,waited,s.cell(),s.facility(),recent));
 }
}
