package org.medicuria.events;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells the hospital's administrators, without anybody looking at a screen, that a message to another service was given up, or that a link has not
 * delivered for the set time, or that a timed check of critical values no longer runs. One M37 message a day at most for each of the three, to the jobs that receive urgent alerts (setting m37.urgentAlertJobs). The
 * message carries numbers only. It goes over the alert connection of the vital-sign alerts; when that connection is itself the broken one the message
 * waits, and the same facts stand on the list ({@link HandoffStatus}) and in the log.
 */
public final class HandoffWatch {
 public static final String PREFIX="MEDICURIA_M06_ALERTS_",TEMPLATE="HAND_OFF_UNDELIVERED";
 static final Duration PERIOD=Duration.ofMinutes(5);
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000000a2");
 private static final System.Logger LOG=System.getLogger(HandoffWatch.class.getName());
 record Finding(UUID facility,String kind,long count){}
 private final ServiceReader writer;private final ClinicalOutboxDispatcher.Connections dispatcher;private final UUID tenant;private final Clock clock;private final Duration late;
 private final Set<UUID> told=java.util.concurrent.ConcurrentHashMap.newKeySet();
 HandoffWatch(ServiceReader writer,ClinicalOutboxDispatcher.Connections dispatcher,UUID tenant,Clock clock,Duration late){
  this.writer=Objects.requireNonNull(writer);this.dispatcher=Objects.requireNonNull(dispatcher);this.tenant=Objects.requireNonNull(tenant);this.clock=Objects.requireNonNull(clock);this.late=Objects.requireNonNull(late);
 }
 /** Null, with a warning, when the alert connection is absent or invalid: the list still shows everything. */
 public static HandoffWatch configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,Duration late,List<String> warnings){
  String effect=": an undelivered hand-off is shown on the administrator's list and in the log only.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))return new HandoffWatch(new ServiceReader.Https(env,PREFIX,Set.of("m37:create"),cell,tenant,clock),dispatcher,tenant,clock,late);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 /** Checks every few minutes, only on the copy that is active for background work. A failed check is logged and repeated. Close the result to stop it. */
 public AutoCloseable start(){
  Thread loop=new Thread(()->{
   while(!Thread.currentThread().isInterrupted()){
    try{Thread.sleep(PERIOD.toMillis());}catch(InterruptedException e){return;}
    if(!BackgroundWorkGate.active())continue;
    try{runOnce();}catch(RuntimeException|SQLException e){LOG.log(System.Logger.Level.ERROR,"The check for undelivered hand-offs failed; it is repeated in "+PERIOD.toMinutes()+" minutes");}
   }
  },"hand-off-watch");
  loop.setDaemon(true);loop.start();
  return loop::interrupt;
 }
 /** One check. Returns how many messages were sent. */
 int runOnce()throws SQLException{
  int sent=0;
  for(Finding f:findings(clock.instant()))if(tell(f))sent++;
  return sent;
 }
 /** Per hospital, how many events were given up and how many wait longer than the set time. */
 private List<Finding> findings(Instant now)throws SQLException{
  List<Finding> out=new ArrayList<>();
  try(Connection c=dispatcher.open()){
   try{
    try(PreparedStatement s=c.prepareStatement("SELECT facility_id,count(*) FROM clinical_outbox WHERE tenant_id=? AND dead_lettered_at IS NOT NULL"+HandoffStatus.OPEN+" GROUP BY facility_id")){
     s.setQueryTimeout(10);s.setObject(1,tenant);
     try(ResultSet r=s.executeQuery()){while(r.next())out.add(new Finding(r.getObject(1,UUID.class),"UNDELIVERED",r.getLong(2)));}
    }
    Map<UUID,Long> waiting=new TreeMap<>();
    // Only what a running link should already have taken: an event nobody consumes is not late.
    for(ClinicalOutboxRunner link:ClinicalOutboxRunner.started())
     try(PreparedStatement s=c.prepareStatement("SELECT facility_id,count(*) FROM clinical_outbox WHERE tenant_id=? AND delivered_at IS NULL AND dead_lettered_at IS NULL AND created_at<? AND COALESCE(last_error_class,'') NOT LIKE 'NOT_MAPPABLE%' AND aggregate_type=ANY(?)"+
       (link.eventTypes()==null?"":" AND event_type=ANY(?)")+" GROUP BY facility_id")){
      s.setQueryTimeout(10);s.setObject(1,tenant);s.setTimestamp(2,Timestamp.from(now.minus(late)));s.setArray(3,c.createArrayOf("text",link.aggregateTypes().stream().filter(t->!HandoffStatus.WAIT_ON_PURPOSE.contains(t)).toArray()));
      if(link.eventTypes()!=null)s.setArray(4,c.createArrayOf("text",link.eventTypes().toArray()));
      try(ResultSet r=s.executeQuery()){while(r.next())waiting.merge(r.getObject(1,UUID.class),r.getLong(2),Long::sum);}
     }
    waiting.forEach((facility,n)->out.add(new Finding(facility,"LATE",n)));
    BackgroundTimers.late(now,late).forEach((facility,n)->out.add(new Finding(facility,"TIMER",n)));
    c.commit();
   }catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure counts */}throw e;}
  }
  return out;
 }
 /** Sends one message for a finding, at most one a day of each kind. True only when the message was new. */
 private boolean tell(Finding f){
  // The same facility, kind and day give the same command, which M37 takes once, also after a restart.
  UUID command=UUID.nameUUIDFromBytes(("hand-off-watch|"+f.facility()+"|"+f.kind()+"|"+LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  if(told.contains(command))return false;
  boolean lost="UNDELIVERED".equals(f.kind()),timer="TIMER".equals(f.kind());
  LOG.log(System.Logger.Level.WARNING,timer?f.count()+" timed check(s) of critical values, findings or tasks no longer run":lost?f.count()+" hand-off(s) to another service were refused and wait on the administrator's list":f.count()+" hand-off(s) to another service are late");
  // The title is fixed so that a repeat of the command after a restart is the same request. The numbers stand on the list.
  var fields=Map.<String,Object>of("title",timer?"Critical results or tasks nobody answered are no longer passed on / Les résultats ou tâches critiques sans réponse ne sont plus relancés":lost?"Messages to another service were not delivered":"Messages to another service are late","recipientRef","role:HOSPITAL_MANAGEMENT",
   "templateRef",TEMPLATE,"channel","internal","severity","HIGH","escalationRef","hand-offs:"+f.kind().toLowerCase(Locale.ROOT));
  try{
   var reply=writer.post(new TrustedAccessContext(tenant,f.facility(),SENDER,Set.of(),Set.of()),"/api/v1/operations/M37/items",Map.of("recordType","MESSAGE","commandId",command.toString(),"fields",fields));
   // 409: M37 already has the message of today and it has moved on since.
   if(reply.status()==201||reply.status()==409){told.add(command);return reply.status()==201;}
   LOG.log(System.Logger.Level.WARNING,"M37 refused the message about undelivered hand-offs (HTTP "+reply.status()+"); it is tried again");
  }catch(Exception e){LOG.log(System.Logger.Level.WARNING,"The message about undelivered hand-offs was not sent; it is tried again");}
  return false;
 }
}
