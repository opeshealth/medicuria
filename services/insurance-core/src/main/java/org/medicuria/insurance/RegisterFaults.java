package org.medicuria.insurance;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.medicuria.insurance.InsuranceApplication.*;

/**
 * Tells the hospital management about a reminder to chase a payer that RegisterReminderRelay gave up: the money stays unasked and no list showed it. One
 * M37 message for each, over the connection the reminders use; it names the case and carries no patient and no amount.
 */
final class RegisterFaults{
 static final String TITLE="A payer has to be chased and the reminder was refused / Un assureur est à relancer et le rappel a été refusé";
 /** An older fault is history: after a restart nobody is told again. */
 private static final Duration RECENT=Duration.ofDays(7);
 private static final System.Logger LOG=System.getLogger(RegisterFaults.class.getName());
 private final InsuranceStore store;private final JdbcTemplate jdbc;private final RegisterReminderRelay.Inbox inbox;private final UUID serviceActor;private final Clock clock;
 private final Set<UUID> told=ConcurrentHashMap.newKeySet();
 RegisterFaults(InsuranceStore store,JdbcTemplate jdbc,RegisterReminderRelay.Inbox inbox,UUID serviceActor,Clock clock){
  this.store=store;this.jdbc=jdbc;this.inbox=inbox;this.serviceActor=serviceActor;this.clock=clock;
 }
 /** One look at one hospital. Returns how many messages were sent. */
 int look(RegisterReminderRelay.Scope s){
  int sent=0;
  for(var f:refused(s).entrySet()){
   // Named after the reminder, so a restart asks M37 for the same message and nothing is sent twice.
   UUID command=UUID.nameUUIDFromBytes(("m20-register-fault|"+f.getKey()).getBytes(StandardCharsets.UTF_8));
   if(told.contains(command))continue;
   try{
    var a=inbox.post(s.facility(),message(command,f.getValue()),command);
    // 409: M37 has the message and somebody read it since.
    if(a!=null&&(a.status()==200||a.status()==201||a.status()==409)){told.add(command);sent++;}
    else LOG.log(System.Logger.Level.WARNING,"m20 fault not told, tried again");
   }catch(IOException|RuntimeException e){LOG.log(System.Logger.Level.WARNING,"m20 fault not told, tried again: "+e.getClass().getSimpleName());}
  }
  return sent;
 }
 static Map<String,Object> message(UUID command,UUID caseId){
  return Map.of("recordType","MESSAGE","commandId",command.toString(),"fields",Map.of("title",TITLE,"recipientRef","role:HOSPITAL_MANAGEMENT",
   "templateRef","HAND_OFF_UNDELIVERED","channel","internal","severity","HIGH","escalationRef","m20:register/"+caseId));
 }
 /** The refused reminders of the last days, each with its case. */
 private Map<UUID,UUID> refused(RegisterReminderRelay.Scope s){
  return store.scoped(new Actor(serviceActor,s.cell(),s.facility(),Set.of()),()->{
   Map<UUID,UUID> out=new LinkedHashMap<>();
   jdbc.query("SELECT id,case_id FROM medicuria_insurance.register_reminders WHERE cell_id=? AND facility_id=? AND created_at>? AND state='DEAD_LETTERED' ORDER BY created_at DESC,id LIMIT 100",
    r->{out.put(r.getObject(1,UUID.class),r.getObject(2,UUID.class));},s.cell(),s.facility(),Timestamp.from(clock.instant().minus(RECENT)));
   return out;
  });
 }
}
