package org.medicuria.portal;

import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.portal.PatientPorts.PatientSession;
import org.medicuria.portal.Rules.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * "Ask for a copy of my record" (V561): each request opens one ACCESS case at privacy-core, where the hospital follows its due date.
 * The patient's request commits here with its audit and outbox rows; this class then hands it over with the request id as the idempotency
 * key and keeps trying, with a growing pause, until privacy-core has answered. Nothing is marked opened without the id of the case.
 *
 * Uses the privacy connection of PrivacyReleaseConsent (MEDICURIA_PORTAL_PRIVACY_*), whose client then also needs m32:case_create, and the
 * installation this portal serves: MEDICURIA_PORTAL_PRIVACY_CELL_ID and MEDICURIA_PORTAL_PRIVACY_FACILITY_ID. Without them the portal
 * offers no such request, and the patient writes to the records team as before.
 */
@Component
public class RecordCopyRequests implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(RecordCopyRequests.class);
 /** Opens the case for one request and returns its id; the same request id always gives the same case. */
 @FunctionalInterface public interface Cases{UUID open(UUID cell,UUID facility,UUID subject,UUID requestId)throws Exception;}
 private record Waiting(UUID id,UUID account,UUID subject){}
 private static final int BATCH=20,INTERVAL_SECONDS=10,LONGEST_PAUSE_SECONDS=(int)Duration.ofMinutes(30).toSeconds();
 private final PortalStore store;private final PatientStore patient;private final JdbcTemplate jdbc;
 private final UUID cell,facility;private final Cases cases;
 private ScheduledExecutorService timer;

 @Autowired public RecordCopyRequests(PortalStore store,PatientStore patient,JdbcTemplate jdbc,PatientPorts.ReleaseConsentSource privacy){
  this(store,patient,jdbc,id("CELL_ID"),id("FACILITY_ID"),privacy instanceof PrivacyReleaseConsent p?p::openCopyCase:null);
 }
 RecordCopyRequests(PortalStore store,PatientStore patient,JdbcTemplate jdbc,UUID cell,UUID facility,Cases cases){
  this.store=store;this.patient=patient;this.jdbc=jdbc;this.cell=cell;this.facility=facility;this.cases=cases;
 }
 private static UUID id(String key){
  String v=System.getenv("MEDICURIA_PORTAL_PRIVACY_"+key);
  return v==null||v.isBlank()?null:UUID.fromString(v.strip());
 }
 private boolean serves(PatientSession s){return cases!=null&&s.cell().equals(cell)&&s.facility().equals(facility);}

 /** Whether this hospital takes the request here, and the requests made for this patient. */
 public Map<String,Object> list(PatientSession s,UUID subject){
  List<Object> rows=patient.recordCopies(s,subject);
  return Map.of("available",serves(s),"requests",rows);
 }
 public PortalStore.Reply request(PatientSession s,UUID key,UUID subject){
  if(!serves(s))throw new Problem("record_copy_unavailable");
  return patient.requestRecordCopy(s,key,subject);
 }

 /** Hands over what waits; returns how many cases were opened. The pause is set before the call, so two instances never send one together. */
 int runOnce(){
  if(cases==null||cell==null||facility==null)return 0;
  Actor service=new Actor(facility,cell,facility,Set.of());
  List<Waiting> due=store.scoped(service,()->jdbc.query(
   "UPDATE medicuria_portal.record_copy_requests q SET attempts=attempts+1,next_attempt_at=clock_timestamp()+make_interval(secs=>LEAST(?,30*power(2,LEAST(attempts,10))::int)) "+
   "WHERE q.id IN (SELECT id FROM medicuria_portal.record_copy_requests WHERE cell_id=? AND facility_id=? AND status='WAITING' AND next_attempt_at<=clock_timestamp() "+
   "ORDER BY created_at LIMIT ? FOR UPDATE SKIP LOCKED) RETURNING id,account_id,subject_ref",
   (r,n)->new Waiting(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class)),LONGEST_PAUSE_SECONDS,cell,facility,BATCH));
  int opened=0;
  for(Waiting w:due){
   try{
    UUID caseId=Objects.requireNonNull(cases.open(cell,facility,w.subject(),w.id()));
    Actor asker=new Actor(w.account(),cell,facility,Set.of());
    opened+=store.scoped(asker,()->{
     int n=jdbc.update("UPDATE medicuria_portal.record_copy_requests SET status='OPENED',privacy_case_id=?,opened_at=clock_timestamp(),version=version+1 "+
      "WHERE id=? AND cell_id=? AND facility_id=? AND status='WAITING'",caseId,w.id(),cell,facility);
     if(n==1)store.event(asker,w.id(),"record_copy",w.id(),"OPENED",2);
     return n;
    });
   }catch(InterruptedException e){Thread.currentThread().interrupt();return opened;}
   catch(Exception e){LOG.warn("portal.record_copy waiting: {}",e.getClass().getSimpleName());}
  }
  return opened;
 }

 /** Starts the worker that hands over the record copy requests. It does not run while its connection or its hospital is not configured. */
 @Override public synchronized void start(){
  if(timer!=null||cases==null||cell==null||facility==null)return;
  timer=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"portal-record-copies");t.setDaemon(true);return t;});
  timer.scheduleWithFixedDelay(()->{
   try{runOnce();}catch(RuntimeException e){LOG.warn("portal.record_copy unavailable: {}",e.getClass().getSimpleName());}
  },INTERVAL_SECONDS,INTERVAL_SECONDS,TimeUnit.SECONDS);
 }
 @Override public synchronized void stop(){if(timer!=null){timer.shutdownNow();timer=null;}}
 @Override public synchronized boolean isRunning(){return timer!=null;}
}
