package org.medicuria.nursing;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.nursing.MaternityJdbc.Result;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * Antenatal visits and planned births that are paid before they take place (V1396). Two hospital rules, both off as shipped; off, nothing is written here.
 * On: the arrival (or the planned birth) is a row that billing charges at once, and starting the care waits for the payment, by the same question as the
 * laboratory ({@link ServicePayment}). The visit or birth recorded for it takes the id of the row, so billing never charges it twice.
 * Never held: an admitted woman, an emergency, a woman in labour. Recording a visit or a birth is never refused because of money, with or without a start.
 */
public final class MaternityPlannedCare {
 public static final String ANTENATAL="ANTENATAL",BIRTH="BIRTH";
 /** Written on a planned birth that ended in another way of birth: its charge is taken back and the real one is charged. */
 static final String OTHER_MODE="Another way of birth was recorded";
 private final NursingHttpHandler.ScopedConnections connections;
 private final String authRef;
 private final ServicePayment.Billing billing;
 public MaternityPlannedCare(NursingHttpHandler.ScopedConnections connections,String authorizationRef,ServicePayment.Billing billing){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);this.billing=Objects.requireNonNull(billing);
 }
 private static WorkflowRule rule(String kind){return BIRTH.equals(kind)?WorkflowRule.MATERNITY_PAYMENT_BEFORE_PLANNED_BIRTH:WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT;}
 private static final String ROW="SELECT plan_id AS \"planId\",kind,pregnancy_id AS \"pregnancyId\",patient_id AS \"patientId\",birth_mode AS \"birthMode\",planned_at AS \"plannedAt\",state,"
  +"payment_basis AS \"paymentBasis\",started_at AS \"startedAt\",ended_at AS \"endedAt\" FROM maternity_planned_care ";
 /** In a bed, an emergency now or when the care was planned, or in labour: treated before paying. */
 private static final String LATER="patient_pays_later(tenant_id,facility_id,patient_id,planned_at) OR EXISTS(SELECT 1 FROM maternity_labours l WHERE l.patient_id=maternity_planned_care.patient_id AND l.state='ACTIVE')";
 private static void event(Connection c,TrustedAccessContext a,UUID plan,long revision,String event,UUID command,String authRef)throws SQLException{
  NursingDb.outbox(c,a,"maternity_planned_care",plan,revision,"nursing_maternity."+event,command,authRef,null);
 }

 /** The two rules in force and the care that is waiting or started, each with what billing says of it. */
 public Map<String,Object> open(TrustedAccessContext a){
  MaternityJdbc.read(a);
  Map<String,Object> out=new LinkedHashMap<>();Set<UUID> later=new HashSet<>();boolean[] asked=new boolean[2];
  List<Map<String,Object>> items=NursingDb.tx(connections.forActor(a),c->{
   asked[0]=WorkflowRules.on(c,a,rule(ANTENATAL));asked[1]=WorkflowRules.on(c,a,rule(BIRTH));
   ServicePayment.inHospitalDay(c,a);
   try(PreparedStatement s=MaternityJdbc.ps(c,"SELECT plan_id FROM maternity_planned_care WHERE state='WAITING' AND ("+LATER+")");ResultSet r=s.executeQuery()){while(r.next())later.add(r.getObject(1,UUID.class));}
   return MaternityJdbc.rows(c,ROW+"WHERE state IN('WAITING','STARTED') ORDER BY planned_at,plan_id LIMIT 200");
  });
  // Billing is asked outside the transaction.
  for(String kind:List.of(ANTENATAL,BIRTH)){
   List<Map<String,Object>> own=items.stream().filter(x->kind.equals(x.get("kind"))&&"WAITING".equals(x.get("state"))).toList();
   if(own.isEmpty())continue;
   var answer=billing.read(a,kind,own.stream().map(x->id(x,"planId")).toList(),own.stream().map(x->id(x,"patientId")).toList());
   for(var x:own)ServicePayment.tag(x,asked[BIRTH.equals(kind)?1:0],later.contains(id(x,"planId")),answer,id(x,"patientId"),List.of(id(x,"planId")));
  }
  out.put("visitPaidFirst",asked[0]);out.put("birthPaidFirst",asked[1]);out.put("items",items);
  return out;
 }
 private static UUID id(Map<String,Object> row,String key){return UUID.fromString(String.valueOf(row.get(key)));}

 /** The woman has arrived for her antenatal visit, or her birth is planned: from now on it is on the bill. */
 public Result plan(TrustedAccessContext a,UUID command,UUID pregnancy,String kind,String birthMode,Instant now){
  NursingDb.need(a,"maternity:write");
  String k=MaternityRules.oneOf(kind,List.of(ANTENATAL,BIRTH),"invalid_plan");
  if(BIRTH.equals(k)==(birthMode==null))throw new Refused("invalid_plan");
  String mode=birthMode==null?null:MaternityRules.oneOf(birthMode,MaternityRules.MODES,"invalid_plan");
  return NursingDb.tx(connections.forActor(a),c->{
   var prior=MaternityJdbc.rows(c,ROW+"WHERE command_id=?",command);
   if(!prior.isEmpty())return new Result(prior.getFirst(),true);
   if(!WorkflowRules.on(c,a,rule(k)))throw new Refused("payment_first_off");
   UUID patient=id(MaternityJdbc.one(c,"SELECT patient_id AS \"patientId\" FROM maternity_pregnancies WHERE pregnancy_id=?",pregnancy),"patientId");
   NursingDb.checkPatient(c,a,patient);
   MaternityJdbc.openPregnancy(c,pregnancy);
   if(!MaternityJdbc.rows(c,ROW+"WHERE pregnancy_id=? AND kind=? AND state IN('WAITING','STARTED')",pregnancy,k).isEmpty())throw new Refused("already_planned");
   UUID id=UUID.randomUUID();
   try(PreparedStatement s=MaternityJdbc.ps(c,"INSERT INTO maternity_planned_care (tenant_id,facility_id,plan_id,command_id,kind,pregnancy_id,patient_id,birth_mode,planned_by,planned_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,command,k,pregnancy,patient,mode,a.actorId(),now)){s.executeUpdate();}
   event(c,a,id,1,"care_planned",command,authRef);
   return new Result(MaternityJdbc.one(c,ROW+"WHERE plan_id=?",id),false);
  });
 }

 /** The step that waits for the payment. A person may go on with a reason, which is kept on the row. */
 public Result start(TrustedAccessContext a,UUID command,UUID plan,String unpaidReason,Instant now){
  NursingDb.need(a,"maternity:write");
  String reason=ServicePayment.reason(unpaidReason);
  if(!ServicePayment.validReason(reason))throw new Refused("invalid_payment_override");
  record Facts(Result replay,String kind,boolean asked,boolean later,UUID patient){}
  Facts f=NursingDb.tx(connections.forActor(a),c->{
   Result done=replayed(c,plan,"start_command_id",command);
   if(done!=null)return new Facts(done,null,false,false,null);
   ServicePayment.inHospitalDay(c,a);
   var row=waiting(MaternityJdbc.one(c,"SELECT kind,state,patient_id AS \"patientId\",("+LATER+") AS later FROM maternity_planned_care WHERE plan_id=?",plan));
   String kind=(String)row.get("kind");
   return new Facts(null,kind,WorkflowRules.on(c,a,rule(kind)),Boolean.TRUE.equals(row.get("later")),id(row,"patientId"));
  });
  if(f.replay()!=null)return f.replay();
  ServicePayment.Ground g=ServicePayment.decide(billing,a,f.kind(),f.asked(),f.later(),f.patient(),List.of(plan),reason);
  if(g.refusal()!=null)throw new Refused(g.refusal());
  return NursingDb.tx(connections.forActor(a),c->{
   lock(c,plan);
   Result done=replayed(c,plan,"start_command_id",command);
   if(done!=null)return done;
   waiting(MaternityJdbc.one(c,ROW+"WHERE plan_id=?",plan));
   try(PreparedStatement s=MaternityJdbc.ps(c,"UPDATE maternity_planned_care SET state='STARTED',payment_basis=?,payment_state=?,payment_reason=?,start_command_id=?,started_by=?,started_at=? WHERE plan_id=? AND state='WAITING'",
     g.basis()==null?"NOT_ASKED":g.basis(),g.state(),g.reason(),command,a.actorId(),now,plan)){if(s.executeUpdate()!=1)throw new Refused("conflict");}
   event(c,a,plan,2,"OVERRIDE".equals(g.basis())?"care_started_unpaid":"care_started",command,authRef);
   return new Result(MaternityJdbc.one(c,ROW+"WHERE plan_id=?",plan),false);
  });
 }
 /** It does not take place: billing takes the charge back, or lists a paid one for a person. */
 public Result cancel(TrustedAccessContext a,UUID command,UUID plan,String reason,Instant now){
  NursingDb.need(a,"maternity:write");
  String why=MaternityRules.requiredNote(reason,500);
  if(why.length()<3)throw new Refused("invalid_note");
  return NursingDb.tx(connections.forActor(a),c->{
   lock(c,plan);
   Result done=replayed(c,plan,"end_command_id",command);
   if(done!=null)return done;
   if(!Set.of("WAITING","STARTED").contains(MaternityJdbc.one(c,ROW+"WHERE plan_id=?",plan).get("state")))throw new Refused("plan_ended");
   end(c,a,plan,"CANCELLED",why,command,now,authRef);
   return new Result(MaternityJdbc.one(c,ROW+"WHERE plan_id=?",plan),false);
  });
 }
 private static void lock(Connection c,UUID plan)throws SQLException{
  try(PreparedStatement s=MaternityJdbc.ps(c,"SELECT 1 FROM maternity_planned_care WHERE plan_id=? FOR UPDATE",plan);ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");}
 }
 private static Result replayed(Connection c,UUID plan,String column,UUID command)throws SQLException{
  var found=MaternityJdbc.rows(c,ROW+"WHERE plan_id=? AND "+column+"=?",plan,command);
  return found.isEmpty()?null:new Result(found.getFirst(),true);
 }
 private static Map<String,Object> waiting(Map<String,Object> row){
  if("STARTED".equals(row.get("state")))throw new Refused("already_started");
  if(!"WAITING".equals(row.get("state")))throw new Refused("plan_ended");
  return row;
 }
 private static void end(Connection c,TrustedAccessContext a,UUID plan,String state,String reason,UUID command,Instant now,String authRef)throws SQLException{
  try(PreparedStatement s=MaternityJdbc.ps(c,"UPDATE maternity_planned_care SET state=?,end_reason=?,end_command_id=?,ended_by=?,ended_at=? WHERE plan_id=? AND state IN('WAITING','STARTED')",
    state,reason,command,a.actorId(),now,plan)){if(s.executeUpdate()!=1)throw new Refused("conflict");}
  event(c,a,plan,3,"RECORDED".equals(state)?"care_recorded":"care_cancelled",command,authRef);
 }

 /**
  * The id of the visit or birth being recorded, in the caller's transaction: that of the open plan, which is then done, or a new one. Paid or not does not
  * matter here. A birth in another way than planned gets its own id and price, and the planned one is cancelled.
  */
 static UUID take(Connection c,TrustedAccessContext a,UUID pregnancy,String kind,String birthMode,UUID command,Instant now,String authRef)throws SQLException{
  UUID plan;String mode;
  try(PreparedStatement s=MaternityJdbc.ps(c,"SELECT plan_id,birth_mode FROM maternity_planned_care WHERE pregnancy_id=? AND kind=? AND state IN('WAITING','STARTED') FOR UPDATE",pregnancy,kind);ResultSet r=s.executeQuery()){
   if(!r.next())return UUID.randomUUID();
   plan=r.getObject(1,UUID.class);mode=r.getString(2);
  }
  boolean same=Objects.equals(mode,birthMode);
  end(c,a,plan,same?"RECORDED":"CANCELLED",same?null:OTHER_MODE,command,now,authRef);
  return same?plan:UUID.randomUUID();
 }
}
