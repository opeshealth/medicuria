package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * M13-S05. Human reconciliation of uncertain outcomes (H03). Proposal and resolution are by different people; the database enforces it. Time only opens and escalates an
 * exception, under governed timers. Nothing resolves one, and nothing repeats a dispense, by the passage of time.
 */
@Service
public class ExceptionService {
 public record Open(UUID dispenseId,String evidence){}
 public record Propose(String outcome,String evidence){}
 private static final Set<String> OUTCOMES=Set.of("HANDED_OVER","NOT_HANDED_OVER","NO_STOCK_EFFECT");
 private static final Set<String> UNSETTLED=Set.of("CONSUME_PENDING","AUTHORIZED");
 private final Db db;
 private final DispenseService dispenses;
 private final SecondPersonService people;
 public ExceptionService(Db db,DispenseService dispenses,SecondPersonService people){this.people=people;this.db=db;this.dispenses=dispenses;}

 /** Reports a stock difference on a dispense, with evidence. It is closed by a proposal and a decision, never by the report itself. */
 public Reply openDiscrepancy(Actor a,UUID key,Open b){
  a.require(Perm.EXCEPTION_RESOLVE);
  if(b.dispenseId()==null)throw new Violation("malformed_request");
  Domain.text(b.evidence(),3,1000,"invalid_text");
  return db.command(a,key,"exception.open",b,()->{
   db.one("SELECT dispense_id FROM "+S+"dispenses WHERE dispense_id=? FOR UPDATE",b.dispenseId());
   dispenses.openException(a,key,b.dispenseId(),"STOCK_DISCREPANCY",m("evidence",b.evidence()));
   return new Reply(201,m("dispenseId",b.dispenseId(),"kind","STOCK_DISCREPANCY"));
  });
 }

 /** Proposes how an open exception ends, with evidence. It is not resolved by this step. */
 public Reply propose(Actor a,UUID key,UUID id,Propose b){
  a.require(Perm.EXCEPTION_RESOLVE);
  if(b.outcome()==null||!OUTCOMES.contains(b.outcome()))throw new Violation("invalid_code");
  Domain.text(b.evidence(),3,1000,"invalid_text");
  return db.command(a,key,"exception.propose",List.of(id,b),()->{
   Map<String,Object> e=db.one("SELECT status FROM "+S+"dispense_exceptions WHERE exception_id=? FOR UPDATE",id);
   if(!"OPEN".equals(e.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"dispense_exceptions SET status='PROPOSED',proposed_outcome=?,proposed_evidence=?,proposed_by=?,proposed_at=?,row_version=row_version+1 WHERE exception_id=?",b.outcome(),b.evidence(),a.id(),db.ts(db.now()),id);
   db.audit(a,key,"EXCEPTION",id,"PROPOSED","OPEN","PROPOSED",m("outcome",b.outcome()));
   return new Reply(200,m("exceptionId",id,"status","PROPOSED"));
  });
 }

 /** Applies the reconciled physical outcome. HANDED_OVER records what really happened; it can never produce a second handover or ledger entry. */
 public Reply resolve(Actor a,UUID key,UUID id){
  people.mayDecide(a,SecondPersonService.PROBLEMS,Perm.EXCEPTION_RESOLVE);
  var ask=people.ask(a,SecondPersonService.PROBLEMS);
  Reply reply=db.command(a,key,"exception.resolve",id,()->{
   // The prescription first, as at the counter: its "supplied" mark may be written below.
   UUID order=Db.uuid(db.one("SELECT d.order_ref FROM "+S+"dispense_exceptions e JOIN "+S+"dispenses d ON d.cell_id=e.cell_id AND d.facility_id=e.facility_id AND d.dispense_id=e.dispense_id WHERE e.exception_id=?",id).get("orderRef"));
   db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",order);
   Map<String,Object> e=db.one("SELECT status,dispense_id,kind,lifted_at,proposed_outcome,proposed_by FROM "+S+"dispense_exceptions WHERE exception_id=? FOR UPDATE",id);
   if("RESOLVED".equals(e.get("status"))&&"STOP_REQUESTED".equals(e.get("kind"))&&e.get("liftedAt")==null)
    return new Reply(200,m("exceptionId",id,"status","RESOLVED","dispenseId",e.get("dispenseId"),"stopOutcome",true));
   if(!"PROPOSED".equals(e.get("status")))throw new Violation("invalid_transition");
   boolean both=people.check(a,ask,e.get("proposedBy"),"resolver_must_be_independent",()->dispenses.batchForOnePerson(Db.uuid(e.get("dispenseId"))));
   UUID did=Db.uuid(e.get("dispenseId"));
   Map<String,Object> d=db.one("SELECT * FROM "+S+"dispenses WHERE dispense_id=? FOR UPDATE",did);
   String status=(String)d.get("status"),outcome=(String)e.get("proposedOutcome");
   boolean unsettled=UNSETTLED.contains(status);
   // Without a stop from the doctor, the prescribing service is told here that nothing was given; after a stop, its own answer does that.
   boolean stop="STOP_REQUESTED".equals(e.get("kind")),notGiven="NOT_HANDED_OVER".equals(outcome)&&!Boolean.TRUE.equals(d.get("stopRequested"));
   BigDecimal q=new BigDecimal(d.get("quantity").toString());
   switch(outcome){
    case "HANDED_OVER"->{
     if(!unsettled)throw new Violation("outcome_not_applicable");
     db.jdbc.update("INSERT INTO "+S+"handovers(cell_id,facility_id,dispense_id,source,exception_id,quantity,actor_id,occurred_at) VALUES (?,?,?,'RECONCILIATION',?,?,?,?)",
      a.cell(),a.facility(),did,id,q,a.id(),db.ts(db.now()));
     dispenses.ledger(a,Db.uuid(d.get("batchId")),(String)d.get("locationCode"),"DISPENSE",q.negate(),q.negate(),did);
     db.jdbc.update("UPDATE "+S+"dispenses SET status='RECONCILED',reconciled_by=?,row_version=row_version+1 WHERE dispense_id=?",a.id(),did);
     dispenses.settleSupplied(order);
    }
    case "NOT_HANDED_OVER"->{
     if(!unsettled)throw new Violation("outcome_not_applicable");
     dispenses.unreserve(a,d);
     db.jdbc.update("UPDATE "+S+"dispenses SET status='RESERVATION_RELEASED',not_given_by=?,row_version=row_version+1 WHERE dispense_id=?",notGiven?a.id():null,did);
    }
    default->{if(unsettled)throw new Violation("physical_outcome_required");}
   }
   db.jdbc.update("UPDATE "+S+"dispense_exceptions SET status='RESOLVED',resolved_by=?,resolved_at=?,row_version=row_version+1 WHERE exception_id=?",a.id(),db.ts(db.now()),id);
   db.audit(a,key,"EXCEPTION",id,"RESOLVED","PROPOSED","RESOLVED",SecondPersonService.alone(both,m("outcome",outcome,"dispenseId",did.toString())));
   return new Reply(200,m("exceptionId",id,"status","RESOLVED","dispenseId",did,"stopOutcome",stop?true:null,"notGiven",notGiven?true:null));
  });
  Map<String,Object> out=new LinkedHashMap<>(db.map(reply.body()));
  if(out.remove("notGiven")!=null)out.put("m08Told",dispenses.notGivenAtM08(a,key,Db.uuid(out.get("dispenseId"))));
  if(out.remove("stopOutcome")!=null){
   boolean confirmed=dispenses.resolveStopAtM08(a,key,Db.uuid(out.get("dispenseId")));
   out.put("m08StopResolved",confirmed);
   out.put("stopConfirmationStatus",confirmed?"CONFIRMED":"PENDING");
  }
  return new Reply(reply.status(),out);
 }

 /**
  * Drawn "Retry stop": sends the settled outcome of a stop to the prescribing service again when it did not confirm it. Only after two people settled the
  * stop (status RESOLVED): before that there is no outcome to send. It never moves stock, and the peer keeps one answer for each dispense.
  */
 public Reply retryStop(Actor a,UUID key,UUID id){
  a.require(Perm.EXCEPTION_RESOLVE);
  Reply reply=db.command(a,key,"exception.retry_stop",id,()->{
   Map<String,Object> e=db.one("SELECT status,dispense_id,kind,lifted_at FROM "+S+"dispense_exceptions WHERE exception_id=? FOR UPDATE",id);
   if(!"STOP_REQUESTED".equals(e.get("kind"))||!"RESOLVED".equals(e.get("status"))||e.get("liftedAt")!=null)throw new Violation("invalid_transition");
   db.audit(a,key,"EXCEPTION",id,"STOP_RETRY","RESOLVED","RESOLVED",m("dispenseId",e.get("dispenseId").toString()));
   return new Reply(200,m("exceptionId",id,"dispenseId",e.get("dispenseId")));
  });
  Map<String,Object> out=new LinkedHashMap<>(db.map(reply.body()));
  boolean confirmed=dispenses.resolveStopAtM08(a,key,Db.uuid(out.get("dispenseId")));
  out.put("stopConfirmationStatus",confirmed?"CONFIRMED":"PENDING");
  return new Reply(reply.status(),out);
 }

 /** Runs the governed timers and retries already reconciled stops. Elapsed time never resolves a physical outcome. */
 public Reply sweep(Actor a,UUID key){
  a.require(Perm.EXCEPTION_RESOLVE);
  Reply reply=db.command(a,key,"exception.sweep",m(),()->{
   Map<String,Object> result=sweepTimers(a,key);
   // A retried sweep must not select a different batch under the same idempotency key.
   var pending=db.rows("SELECT d.dispense_id FROM "+S+"dispenses d WHERE d.stop_requested AND d.m08_stop_confirmed_at IS NULL AND EXISTS "+
    "(SELECT 1 FROM "+S+"dispense_exceptions e WHERE e.cell_id=d.cell_id AND e.facility_id=d.facility_id AND e.dispense_id=d.dispense_id AND e.kind='STOP_REQUESTED' AND e.status='RESOLVED' AND e.lifted_at IS NULL) "+
    "ORDER BY d.m08_stop_attempted_at NULLS FIRST,d.dispense_id LIMIT 5");
   result.put("stopConfirmationIds",pending.stream().map(d->d.get("dispenseId").toString()).toList());
   var untold=db.rows("SELECT dispense_id FROM "+S+"dispenses WHERE not_given_by IS NOT NULL AND m08_not_given_confirmed_at IS NULL ORDER BY m08_not_given_attempted_at NULLS FIRST,dispense_id LIMIT 5");
   result.put("notGivenIds",untold.stream().map(d->d.get("dispenseId").toString()).toList());
   // W6-04: the run itself is on the audit chain, so the exceptions screen can show when the sweep last ran and who ran it.
   db.audit(a,key,"EXCEPTION_SWEEP",a.facility(),"RUN",null,null,m("configured",result.get("configured"),"opened",result.get("opened"),"escalated",result.get("escalated")));
   return new Reply(200,result);
  });
  // Only completed human decisions may be retried. M08 independently authorizes this caller.
  Map<String,Object> result=new LinkedHashMap<>(db.map(reply.body()));
  List<?> selected=(List<?>)result.remove("stopConfirmationIds");
  List<?> untold=result.remove("notGivenIds") instanceof List<?> l?l:List.of();
  for(Object id:untold)dispenses.notGivenAtM08(a,key,Db.uuid(id));
  int confirmed=0;
  for(Object id:selected)if(dispenses.resolveStopAtM08(a,key,Db.uuid(id)))confirmed++;
  result.put("stopConfirmationsAttempted",selected.size());
  result.put("stopConfirmationsConfirmed",confirmed);
  return new Reply(reply.status(),result);
 }

 /**
  * Opens an exception for every release without an answer and every handover without confirmation after the hospital's time, then escalates old
  * ones. Does nothing while no times are configured.
  */
 private Map<String,Object> sweepTimers(Actor a,UUID key){
  var cfg=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind='RELEASE_TIMING' AND config_key='DEFAULT' AND status='ACTIVE'");
  if(cfg.isEmpty())return m("configured",false,"opened",0,"escalated",0);
  Map<String,Object> body=db.map(cfg.getFirst().get("body"));
  Instant now=db.now();
  Instant openBefore=now.minusSeconds(((Number)body.get("unconfirmedExceptionSeconds")).longValue());
  Instant escalateBefore=now.minusSeconds(((Number)body.get("escalationSeconds")).longValue());
  int opened=0;
  for(var d:db.rows("SELECT dispense_id,status FROM "+S+"dispenses WHERE status IN ('CONSUME_PENDING','AUTHORIZED') AND status_changed_at<=? ORDER BY dispense_id LIMIT 200 FOR UPDATE",db.ts(openBefore))){
   String kind="CONSUME_PENDING".equals(d.get("status"))?"OUTCOME_UNKNOWN":"UNCONFIRMED_HANDOVER";
   UUID did=Db.uuid(d.get("dispenseId"));
   if(db.rows("SELECT 1 FROM "+S+"dispense_exceptions WHERE dispense_id=? AND kind=? AND status<>'RESOLVED'",did,kind).isEmpty()){
    dispenses.openException(a,key,did,kind,m("note","timer elapsed without confirmation"));opened++;
   }
  }
  int escalated=0;
  for(var e:db.rows("SELECT exception_id,status FROM "+S+"dispense_exceptions WHERE status<>'RESOLVED' AND escalated_at IS NULL AND opened_at<=? ORDER BY exception_id LIMIT 200 FOR UPDATE",db.ts(escalateBefore))){
   UUID ex=Db.uuid(e.get("exceptionId"));
   db.jdbc.update("UPDATE "+S+"dispense_exceptions SET escalated_at=?,row_version=row_version+1 WHERE exception_id=?",db.ts(now),ex);
   db.audit(a,key,"EXCEPTION",ex,"ESCALATED",(String)e.get("status"),(String)e.get("status"),m());escalated++;
  }
  return m("configured",true,"opened",opened,"escalated",escalated);
 }

 /** When the exceptions sweep last ran in this facility (from the audit chain), or ran=false. Read-only. */
 public Map<String,Object> lastSweep(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   var rows=db.rows("SELECT recorded_at,actor_id,details FROM "+S+"audit_events WHERE cell_id=? AND facility_id=? AND aggregate_type='EXCEPTION_SWEEP' AND action='RUN' ORDER BY seq DESC LIMIT 1",a.cell(),a.facility());
   if(rows.isEmpty())return m("ran",false);
   Map<String,Object> r=rows.getFirst();Map<String,Object> out=new LinkedHashMap<>();
   out.put("ran",true);out.put("lastRunAt",r.get("recordedAt"));out.put("ranBy",r.get("actorId"));
   Map<String,Object> d=db.map(r.get("details"));out.put("configured",d.get("configured"));out.put("opened",d.get("opened"));out.put("escalated",d.get("escalated"));
   return out;
  });
 }

 public List<Map<String,Object>> list(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->dispenses.disclosed(a,"EXCEPTIONS",db.rows("SELECT e.exception_id,e.dispense_id,e.kind,e.status,e.evidence,e.opened_at,e.escalated_at,e.proposed_outcome,e.proposed_evidence,e.proposed_by,e.resolved_by,e.resolved_at,e.lifted_at,d.status AS dispense_status,d.order_ref,d.patient_ref,o.patient_label,d.product_code,d.quantity,d.unit, CASE WHEN e.kind='STOP_REQUESTED' AND e.status='RESOLVED' AND e.lifted_at IS NULL THEN CASE WHEN d.m08_stop_confirmed_at IS NULL THEN 'PENDING' ELSE 'CONFIRMED' END END AS stop_confirmation_status FROM "+S+"dispense_exceptions e JOIN "+S+"dispenses d ON d.cell_id=e.cell_id AND d.facility_id=e.facility_id AND d.dispense_id=e.dispense_id JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref ORDER BY (e.status='RESOLVED' AND (e.kind<>'STOP_REQUESTED' OR d.m08_stop_confirmed_at IS NOT NULL OR e.lifted_at IS NOT NULL)),e.opened_at DESC LIMIT 200")));
 }
}
