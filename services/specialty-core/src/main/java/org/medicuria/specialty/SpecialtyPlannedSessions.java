package org.medicuria.specialty;

import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.Reply;

/**
 * Clinic sessions that are paid before they take place (V111). The hospital's switch is a setting of billing, off as shipped; off, nothing is written here.
 * On: the patient's arrival is a row that the relay hands to billing at once, and the start of the session waits for the payment. Billing also says who is
 * admitted or an emergency: they never wait, and nobody waits when billing does not answer. Recording what was found is {@link SpecialtyStore#assess} and
 * is never refused because of money; it takes the id of the row, so the session is charged once.
 */
@Component
public class SpecialtyPlannedSessions{
 public record StartRequest(String paymentOverrideReason){}
 public record EndRequest(String reason){}
 /** Billing's answer. {@code waits}: the hospital holds sessions for the payment, null when billing is up but did not say it. */
 public record Answer(Boolean waits,String state,boolean later,boolean laterKnown){}
 /** Asks billing, outside any transaction. Null: billing is down or not connected. */
 @FunctionalInterface public interface Payment{Answer read(UUID facility,UUID session,UUID patient);}
 private static final Set<String> SETTLED=Set.of("PAID","INSURED","EXEMPT"),PRICE=Set.of("NO_PRICE","NOT_CHARGED");
 /** Why a session may start, or {@code refusal}. */
 record Ground(String basis,String state,String reason,String refusal){}
 /**
  * Decides whether a planned session may start as far as payment goes. It may when the hospital does not hold sessions for the payment, when it is paid,
  * when the patient pays later (admitted or emergency), when billing cannot answer, or when a reason to go on is given. Otherwise it waits, and the code
  * says whether the payment or the price is missing.
  */
 static Ground ground(Answer x,String reason){
  if(x==null)return new Ground("BILLING_SILENT",null,null,null);
  if(Boolean.FALSE.equals(x.waits()))return new Ground("NOT_ASKED",null,null,null);
  String state=x.state()==null?"NOT_CHARGED":x.state();
  if(SETTLED.contains(state))return new Ground("SETTLED",state,null,null);
  if(x.later())return new Ground("PAYS_LATER",state,null,null);
  // Billing answers, but nobody could say whether the patient is admitted or an emergency: the patient is treated.
  if(x.waits()!=null&&!x.laterKnown())return new Ground("BILLING_SILENT",state,null,null);
  if(reason!=null)return new Ground("OVERRIDE",state,reason,null);
  return new Ground(null,state,null,PRICE.contains(state)?"payment_price_missing":"payment_required");
 }
 private final SpecialtyStore store;private final JdbcTemplate jdbc;private final Payment payment;
 @org.springframework.beans.factory.annotation.Autowired
 public SpecialtyPlannedSessions(SpecialtyStore store,JdbcTemplate jdbc,ObjectProvider<Payment> payment){this(store,jdbc,payment.getIfAvailable(()->(facility,session,patient)->null));}
 SpecialtyPlannedSessions(SpecialtyStore store,JdbcTemplate jdbc,Payment payment){this.store=store;this.jdbc=jdbc;this.payment=payment;}
 private record Open(UUID id,UUID patient,String state,String episodeStatus){}
 private static void mayPlan(Actor a){if(!a.permissions().contains("m17:followup"))a.require("m17:assess");}
 /** The episode's patient and its open session, if there is one ({@code id} null otherwise). */
 private Open open(Actor a,UUID episode){
  return store.scoped(a,()->{
   var e=store.episodeSeen(a,episode);
   var p=jdbc.queryForList("SELECT id,state FROM medicuria_specialty.planned_sessions WHERE cell_id=? AND facility_id=? AND episode_id=? AND state IN('WAITING','STARTED')",a.cell(),a.facility(),episode);
   return new Open(p.isEmpty()?null:(UUID)p.getFirst().get("id"),(UUID)e.get("patient_ref"),p.isEmpty()?null:(String)p.getFirst().get("state"),(String)e.get("status"));
  });
 }
 /** For the clinic's page: whether sessions wait here, the open session and what billing says of it. */
 public Map<String,Object> view(Actor a,UUID episode){
  a.require("m17:read");
  Open o=open(a,episode);
  // Without a session the question names the episode, which billing does not know: only "waits" is read.
  Answer x=payment.read(a.facility(),o.id()==null?episode:o.id(),o.patient());
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("waits",x!=null&&Boolean.TRUE.equals(x.waits()));
  out.put("sessionId",o.id()==null?null:o.id().toString());out.put("state",o.state());
  boolean waiting="WAITING".equals(o.state());
  out.put("paymentState",!waiting?null:x==null?"UNKNOWN":x.state());out.put("paysLater",waiting&&x!=null&&x.later());
  out.put("paymentHolds",waiting&&ground(x,null).refusal()!=null);
  return out;
 }
 /** The patient is here: the session is on the bill from now on. */
 public Reply plan(Actor a,UUID key,UUID episode){
  mayPlan(a);
  Open o=open(a,episode);
  Answer x=payment.read(a.facility(),o.id()==null?episode:o.id(),o.patient());
  boolean waits=x!=null&&Boolean.TRUE.equals(x.waits());
  return store.command(a,key,"PLAN_SESSION",List.of(episode),()->{
   if(!waits)throw new Problem("payment_first_off");
   var e=store.episode(a,episode);
   if(!Set.of("REGISTERED","ASSESSED","TREATMENT_FOLLOWUP").contains(e.get("status")))throw new Problem("invalid_transition");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_specialty.planned_sessions WHERE cell_id=? AND facility_id=? AND episode_id=? AND state IN('WAITING','STARTED')",a.cell(),a.facility(),episode).isEmpty())throw new Problem("session_already_planned");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.planned_sessions(id,cell_id,facility_id,episode_id,planned_by) VALUES(?,?,?,?,?)",id,a.cell(),a.facility(),episode,a.id());
   store.audit(a,key,id,"SESSION_PLANNED",1,"m17.session.planned",Map.of("id",id.toString(),"episode",episode.toString()));
   return new Reply(201,Map.of("sessionId",id.toString(),"state","WAITING"));
  });
 }
 /** The step that waits for the payment. A person may go on with a reason, which stays on the row. */
 public Reply start(Actor a,UUID key,UUID episode,StartRequest r){
  a.require("m17:assess");
  String reason=r==null||r.paymentOverrideReason()==null||r.paymentOverrideReason().isBlank()?null:r.paymentOverrideReason().strip();
  if(reason!=null&&(reason.length()<3||reason.length()>500||reason.chars().anyMatch(c->c<32&&c!='\n')))throw new Problem("invalid_payment_reason");
  Open o=open(a,episode);
  Ground g="WAITING".equals(o.state())?ground(payment.read(a.facility(),o.id(),o.patient()),reason):null;
  return store.command(a,key,"START_SESSION",Arrays.asList(episode,reason),()->{
   store.episode(a,episode);
   if(o.id()==null)throw new Problem("session_not_planned");
   if(g==null)throw new Problem("invalid_transition");
   if(g.refusal()!=null)throw new Problem(g.refusal());
   int n=jdbc.update("UPDATE medicuria_specialty.planned_sessions SET state='STARTED',payment_basis=?,payment_state=?,payment_reason=?,started_by=?,started_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=? AND state='WAITING'",
    g.basis(),g.state(),g.reason(),a.id(),a.cell(),a.facility(),o.id());
   if(n!=1)throw new Problem("invalid_transition");
   store.audit(a,key,o.id(),"OVERRIDE".equals(g.basis())?"SESSION_STARTED_UNPAID":"SESSION_STARTED",2,"m17.session.started",Map.of("id",o.id().toString(),"paymentBasis",g.basis()));
   return new Reply(200,Map.of("sessionId",o.id().toString(),"state","STARTED"));
  });
 }
 /** It does not take place: the relay tells billing, which takes the charge back or lists a paid one for a person. */
 public Reply cancel(Actor a,UUID key,UUID episode,EndRequest r){
  mayPlan(a);
  String reason=r==null||r.reason()==null?"":r.reason().strip();
  if(reason.length()<3||reason.length()>500||reason.chars().anyMatch(c->c<32&&c!='\n'))throw new Problem("invalid_payment_reason");
  return store.command(a,key,"CANCEL_SESSION",List.of(episode,reason),()->{
   store.episode(a,episode);
   if(!store.endPlanned(a,key,episode,reason))throw new Problem("session_not_planned");
   return new Reply(200,Map.of("state","CANCELLED"));
  });
 }
}
