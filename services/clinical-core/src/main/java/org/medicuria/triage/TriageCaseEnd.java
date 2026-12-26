package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Ends the triage case of a patient who is no longer here, so the triage list shows only people who still wait: the nurse says the patient left, the
 * arrival is cancelled, or the consultation is finished. Each is an audited change of the case.
 * An emergency (marked at arrival, at the first look or by an open escalation) is never ended here: it needs an outcome a clinician records
 * ({@link TriageOutcomeClosure}). A case with a ticket still open stays too.
 * Order of the locks, everywhere: the case, then the arrival, then the patient's tickets.
 */
final class TriageCaseEnd {
 static final String LEFT="PATIENT_LEFT",CLOSED="TRIAGE_CLOSED";
 private static final UUID SYSTEM=UUID.nameUUIDFromBytes("medicuria.system.m03-triage-case-end".getBytes(StandardCharsets.UTF_8));
 /** How many old cases one finished consultation tidies up. */
 private static final int OLD_PER_RUN=10;
 /** Where the tidying of a facility goes on, so cases that must stay open never keep the later ones waiting. */
 private static final Map<UUID,Map.Entry<Instant,UUID>> NEXT=new ConcurrentHashMap<>();
 private TriageCaseEnd(){}

 /** What a closed case looks like: nothing is waited for any more, and why is written down. */
 static void close(TriageMutation.Draft d,String reason){
  d.stage=TriageCase.Stage.CLOSED;d.escalation=null;d.hold=false;d.paused=false;
  d.metadata.remove("reassessmentRequestedAt");d.metadata("closureReason",reason,500);
 }
 /** In the transaction of "Patient left": the case's waiting tickets, its held requests and the arrival end with it. A doctor who has the patient ends that visit. */
 static void left(Connection c,TrustedAccessContext a,TriageCase after,Instant now) throws SQLException {
  ScopedDbTransaction.bind(c,a);
  ConsultationJdbc.lockPatient(c,a,after.patient());
  if(withDoctor(c,after.patient(),after.id()))throw new TriageCommandConflict(false);
  String why="the patient left before being seen";
  leaveQueues(c,a,after.patient(),after.id(),why,now);
  ConsultationArrivals.departed(c,a,after.id(),after.patient(),now,why,now);
 }
 /** Cancels an arrival, and closes in the same transaction the triage case that was opened from it (the case has the arrival's own id). */
 static int cancelArrival(TriagePersistencePort cases,TrustedAccessContext a,UUID arrivalId,int expected,String reason,Instant now){
  return cases.transactionWithConnection((c,unit)->{
   try{
    ScopedDbTransaction.bind(c,a);
    UUID patient=SafetySql.one(c,"SELECT patient_id FROM consultation_arrivals WHERE arrival_id=? AND patient_id IS NOT NULL",r->r.getObject(1,UUID.class),arrivalId).orElse(null);
    var scope=patient==null?null:new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),patient,arrivalId);
    TriageCase open=scope==null?null:unit.loadLocked(scope);
    int revision=ConsultationArrivals.cancelIn(c,a,arrivalId,expected,reason,now);
    if(over(open)||TriageQueueService.emergency(open)||withDoctor(c,patient,arrivalId))return revision;
    String why="the arrival was cancelled";
    leaveQueues(c,a,patient,arrivalId,why,now);
    end(unit,scope,a,open,UUID.nameUUIDFromBytes(("cancelled-arrival-closes-triage|"+arrivalId).getBytes(StandardCharsets.UTF_8)),why,now);
    return revision;
   }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
  });
 }
 /** The consultation {@code entry} of this case is finished. True when the case was closed; a repeat finds it closed and changes nothing. */
 static boolean consultationEnded(TriagePersistencePort cases,TrustedAccessContext a,UUID patient,UUID caseId,UUID entry,Instant now){
  var scope=new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),patient,caseId);
  return cases.transactionWithConnection((c,unit)->{
   try{
    ScopedDbTransaction.bind(c,a);
    var open=unit.loadLocked(scope);
    if(over(open)||TriageQueueService.emergency(open))return false;
    ConsultationJdbc.lockPatient(c,a,patient);
    // Sent on to another point, or a request still held for one: the patient is still waiting for somebody.
    if(SafetySql.one(c,"SELECT 1 WHERE EXISTS (SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state IN ('WAITING','CALLED','IN_CONSULTATION')) "
      +"OR EXISTS (SELECT 1 FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND released_at IS NULL)",r->1,patient,caseId,patient,caseId).isPresent())return false;
    end(unit,scope,a,open,UUID.nameUUIDFromBytes(("consultation-end-closes-triage|"+entry).getBytes(StandardCharsets.UTF_8)),"the consultation was finished",now);
    return true;
   }catch(SQLException e){throw new IllegalStateException("triage case could not be closed",e);}
  });
 }
 /**
  * After a consultation is finished: its case, and a few cases of consultations finished before this rule existed, or whose closing failed. It never
  * fails the finish that called it; what is left open is taken up again at the next one.
  */
 static void afterFinish(TriagePersistencePort cases,ConsultationJdbc tickets,TrustedAccessContext a,ConsultationJdbc.Entry finished,Instant now){
  if(finished.triageCaseId()!=null)attempt(cases,a,finished.patient(),finished.triageCaseId(),finished.entryId(),now);
  try{
   var system=new TrustedAccessContext(a.tenantId(),a.facilityId(),SYSTEM,Set.of(),Set.of());
   var from=NEXT.get(a.facilityId());
   var old=tickets.finishedOfOpenPatients(from==null?Instant.EPOCH:from.getKey(),from==null?new UUID(0,0):from.getValue(),OLD_PER_RUN);
   for(var o:old)attempt(cases,system,o.patient(),o.caseId(),o.entryId(),now);
   if(old.size()<OLD_PER_RUN)NEXT.remove(a.facilityId());
   else NEXT.put(a.facilityId(),Map.entry(old.get(old.size()-1).endedAt(),old.get(old.size()-1).entryId()));
  }catch(RuntimeException e){System.err.println("triage: finished cases not read: "+e.getClass().getSimpleName());}
 }
 private static void attempt(TriagePersistencePort cases,TrustedAccessContext a,UUID patient,UUID caseId,UUID entry,Instant now){
  try{consultationEnded(cases,a,patient,caseId,entry,now);}
  catch(RuntimeException e){System.err.println("triage: a finished case stays open for now: "+e.getClass().getSimpleName());}
 }
 /** Nothing to close: no case, a closed one, or one handed over (the ward answers for it). */
 private static boolean over(TriageCase c){return c==null||c.stage()==TriageCase.Stage.CLOSED||c.stage()==TriageCase.Stage.HANDED_OVER;}
 private static boolean withDoctor(Connection c,UUID patient,UUID caseId) throws SQLException {
  return SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state='IN_CONSULTATION' LIMIT 1",r->1,patient,caseId).isPresent();
 }
 /** The case's held requests and waiting tickets, under the patient's lock. */
 private static void leaveQueues(Connection c,TrustedAccessContext a,UUID patient,UUID caseId,String why,Instant now) throws SQLException {
  for(UUID held:SafetySql.query(c,"SELECT hold_id FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND released_at IS NULL ORDER BY held_at,hold_id",r->r.getObject(1,UUID.class),patient,caseId))
   ConsultationJdbc.closeHold(c,a,held,patient,"NOT_NEEDED",null,"hold.dropped",why,now);
  for(UUID entry:SafetySql.query(c,"SELECT entry_id FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state IN ('WAITING','CALLED') FOR NO KEY UPDATE",r->r.getObject(1,UUID.class),patient,caseId))
   ConsultationJdbc.remove(c,a,entry,patient,why,now);
 }
 /** The audited change with its outbox row and its receipt, as TriageOutcomeClosure writes them. One command id for one event. */
 private static void end(TriagePersistencePort.Unit unit,TriagePersistencePort.Scope scope,TrustedAccessContext a,TriageCase open,UUID command,String reason,Instant now){
  var after=TriageMutation.follow(a,open,new TriageCommand(command,a.actorId(),now,open.revision(),reason),CLOSED,d->close(d,reason));
  var last=after.changes().get(after.changes().size()-1);
  unit.update(open,after);unit.appendAuditAndOutbox(after,last);
  unit.saveReceipt(scope,new TriagePersistencePort.Receipt(command,TriageAudit.hash("triage-case-end|"+command+"|"+reason),after.revision(),last.digest(),last.at()));
 }
}
