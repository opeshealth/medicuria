package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drawn steps of drawing 15 registers that no module service records (V1241). Contract:
 * contracts/openapi/medicuria-operations-admin-records-v1.yaml (/admin-registers/...).
 * The catalogue is the drawing's own (admin-register-catalogue.json): each step's register, the states it starts from, the state it leads to, whether a reason is
 * required, the drawn fields it keeps, whether the person whose record it is may not do it (self-review), and whether it confirms an earlier
 * step by a second person (a facility setting, off by default). One transaction writes the step (append-only) and its outbox row.
 * A record's drawn state is the state of its latest step; before any step here, the caller states the state its own module shows, and that
 * state must be one the step starts from. A step that is only a note (NOTES) may always start from the
 * state its own module shows. Reading needs m31:read (the access reviews: m31:read or m33:read, the right that shows who has access);
 * recording a step is for those who keep the registers (AdminRecordStore.requireKeeper), or needs m33:access_review in the access reviews.
 */
@Service
public final class AdminStepStore {
 private static final String ROLE="medicuria_operations_runtime";
 /** One drawn step. confirms: a second person confirms it (facility setting). approval: never by the record's creator. */
 record Step(Set<String> from,String to,boolean reason,List<String> fields,boolean notSelf,boolean second,boolean approval,boolean create){}
 /** Steps where the person whose access or record it is may never act (self-review), never a setting. */
 private static final Set<String> NOT_SELF=Set.of("reviews.keep","reviews.revoke","emergency.just","emergency.mis","emergency.close","privileges.ok","competency.ok");
 /**
  * Steps that change nothing in the service that owns the record: they only note what was asked, found or done. That service still shows the record's
  * true state afterwards, so the same note may be written again (a device repaired twice). Never an approval, a refusal, a second-person or a
  * self-review step, and never a step whose decision is kept only here. The web marks the same steps in admin-it/bindings/with-steps.ts.
  */
 static final Set<String> NOTES=Set.of("devices.fix","devices.diag","fleet.qual","incidents.log","audit.flag","audit.clear","sync.send","conflicts.solve","integration.hold",
  "health.inc","rollout.start","publications.rollback","onboarding.verify","accounts.send","roles.send","enrolments.send","enrolments.end","partners.send","partners.off",
  "apps.revoke","mappings.test","mappings.new","replay.plan","recovery.send","provisioning.send","messages.send");
 /** The drawing's catalogue (admin-register-catalogue.json, built by tools/build_admin_register_catalogue.py). */
 static final Map<String,Map<String,Step>> CATALOGUE=load();
 /**
  * Reads the catalogue once at start-up. A missing or unreadable file stops the service, so no register runs with unknown steps. The approval
  * step ("ok") is never also a second-person confirmation: the approval rule already keeps the creator out.
  */
 @SuppressWarnings("unchecked")
 private static Map<String,Map<String,Step>> load(){
  try(var in=AdminStepStore.class.getResourceAsStream("/admin-register-catalogue.json")){
   if(in==null)throw new IllegalStateException("admin_register_catalogue_missing");
   Map<String,Object> raw=JsonMapper.builder().build().readValue(in,Map.class);
   Map<String,Map<String,Step>> out=new LinkedHashMap<>();
   for(var reg:raw.entrySet()){
    var d=(Map<String,Object>)reg.getValue();
    Map<String,Step> steps=new LinkedHashMap<>();
    if(d.get("create") instanceof List<?> f)steps.put("start",new Step(Set.of(),String.valueOf(d.get("start")),false,(List<String>)f,false,false,false,true));
    for(var st:((Map<String,Object>)d.get("steps")).entrySet()){
     var x=(Map<String,Object>)st.getValue();
     String key=reg.getKey()+"."+st.getKey();
     boolean approval="ok".equals(st.getKey());
     steps.put(st.getKey(),new Step(Set.copyOf((List<String>)x.get("from")),String.valueOf(x.get("to")),Boolean.TRUE.equals(x.get("reason")),
      (List<String>)x.get("fields"),NOT_SELF.contains(key),Boolean.TRUE.equals(x.get("second"))&&!approval,approval,false));
    }
    out.put(reg.getKey(),Map.copyOf(steps));
   }
   return Map.copyOf(out);
  }catch(java.io.IOException e){throw new IllegalStateException("admin_register_catalogue_unreadable",e);}
 }

 public record NewStep(UUID commandId,String step,String currentState,Map<String,String> values,String reason,UUID subjectActorId){}
 public record StepView(UUID stepId,String recordRef,String step,String fromState,String toState,Map<String,Object> values,String reason,UUID actorId,
  Instant recordedAt,boolean replayed){}

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 public AdminStepStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("admin_step_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
 }
 private <T> T scoped(UUID cell,UUID facility,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   return op.get();
  }));
 }
 private static final String COLS="step_id,record_ref,step_code,from_state,to_state,step_values::text AS v,reason,actor_id,recorded_at,request_hash";
 @SuppressWarnings("unchecked")
 private StepView view(java.sql.ResultSet rs,boolean replayed)throws java.sql.SQLException{
  return new StepView(rs.getObject("step_id",UUID.class),rs.getString("record_ref"),rs.getString("step_code"),rs.getString("from_state"),rs.getString("to_state"),
   json.readValue(rs.getString("v"),Map.class),rs.getString("reason"),rs.getObject("actor_id",UUID.class),rs.getTimestamp("recorded_at").toInstant(),replayed);
 }

 /** Every step of a register, newest first (at most 500): the page overlays each record's latest state and adds started records. */
 public List<StepView> steps(OperationWorkflow.Actor a,String register){
  if(!("reviews".equals(register)&&a.permissions().contains("m33:read")))a.require("m31:read");
  if(!CATALOGUE.containsKey(register))throw new WorkflowViolation("not_found");
  return scoped(a.cell(),a.facility(),()->jdbc.query("SELECT "+COLS+" FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? "+
   "AND register_code=? ORDER BY recorded_at DESC,step_id LIMIT 500",(rs,n)->view(rs,false),a.cell(),a.facility(),register));
 }

 /** The state the steps recorded here leave a record in. A step that leads nowhere is passed over, so a note on a site on hold does not take it off hold. */
 private String stateKept(OperationWorkflow.Actor a,String register,String ref,String latest){
  String[] still=CATALOGUE.get(register).entrySet().stream().filter(e->e.getValue().to().isEmpty()).map(Map.Entry::getKey).toArray(String[]::new);
  var kept=jdbc.queryForList("SELECT to_state FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? AND register_code=? AND record_ref=? "+
   "AND NOT step_code=ANY(?::text[]) ORDER BY recorded_at DESC,step_id LIMIT 1",String.class,a.cell(),a.facility(),register,ref,still);
  return kept.isEmpty()?latest:kept.getFirst();
 }
 /**
  * Records one drawn step on a register record. For those who keep the registers, or m33:access_review for an access review. Refuses a step that does not start from the record's present state, a missing
  * reason, a self-review, an approval by the creator, and a missing second person when the facility asks for one. Writes the step and its
  * outbox row in one transaction.
  */
 public StepView record(OperationWorkflow.Actor a,String register,String ref,NewStep r){
  if(!("reviews".equals(register)&&a.permissions().contains("m33:access_review")))AdminRecordStore.requireKeeper(a);
  AdminRecordStore.checkKey(register,ref);
  Step step=Optional.ofNullable(CATALOGUE.get(register)).map(m->m.get(r==null?null:r.step())).orElseThrow(()->new WorkflowViolation("not_found"));
  if(r.commandId()==null)throw new WorkflowViolation("invalid_admin_record");
  String reason=r.reason()==null||r.reason().isBlank()?null:r.reason().strip();
  if(reason!=null&&(reason.length()>500||reason.chars().anyMatch(c->c<32)))throw new WorkflowViolation("invalid_admin_record");
  if(step.reason()&&(reason==null||reason.length()<5))throw new WorkflowViolation("reason_required");
  var values=new TreeMap<String,String>();
  for(String f:step.fields()){
   String v=r.values()==null?null:r.values().get(f);
   if(v==null||v.isBlank())continue;
   v=v.strip();
   if(v.length()>1000||v.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation("invalid_admin_record");
   values.put(f,v);
  }
  // The access of a person is filed under that person, so the record itself also tells whose it is.
  if(step.notSelf()&&(a.actor().equals(r.subjectActorId())||ref.equalsIgnoreCase(a.actor().toString())))throw new WorkflowViolation("self_review_denied");
  String body=json.writeValueAsString(values);
  String hash=AdminRecordStore.sha256(String.join("\u001f",register,ref,r.step(),Objects.toString(r.currentState(),""),body,Objects.toString(reason,""),
   Objects.toString(r.subjectActorId(),"")).getBytes(StandardCharsets.UTF_8));
  return scoped(a.cell(),a.facility(),()->{
   var prior=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    (rs,n)->{if(!hash.equals(rs.getString("request_hash")))throw new WorkflowViolation("idempotency_collision");return view(rs,true);},
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   // One step at a time per record: the present state is read after this lock, so two people cannot both leave the same state.
   jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",String.class,"admin-step:"+a.cell()+":"+a.facility()+":"+register+":"+ref);
   var latest=jdbc.query("SELECT step_id,step_code,to_state,actor_id FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? "+
    "AND register_code=? AND record_ref=? ORDER BY recorded_at DESC,step_id LIMIT 1",(rs,n)->new Object[]{rs.getObject(1,UUID.class),rs.getString(2),rs.getString(3),rs.getObject(4,UUID.class)},
    a.cell(),a.facility(),register,ref);
   // The record's creator: its start step here, else the author its own module reports (subjectActorId).
   var started=jdbc.query("SELECT actor_id FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? AND register_code=? "+
    "AND record_ref=? AND step_code='start'",(rs,n)->rs.getObject(1,UUID.class),a.cell(),a.facility(),register,ref);
   // Whose record it is must be said. A review started here names the person in words only.
   if(step.notSelf()&&r.subjectActorId()==null&&started.isEmpty())throw new WorkflowViolation("invalid_admin_record");
   // A record started here has no other state than that of its steps, so even a note on it starts from there.
   boolean note=NOTES.contains(register+"."+r.step())&&started.isEmpty();
   String current;
   if(step.create()){
    if(!latest.isEmpty())throw new WorkflowViolation("invalid_transition");
    current=null;
   }else{
    String sent=r.currentState()==null?"":r.currentState().strip();
    current=latest.isEmpty()||note&&step.from().contains(sent)?sent:stateKept(a,register,ref,(String)latest.getFirst()[2]);
    if(!step.from().contains(current))throw new WorkflowViolation("invalid_transition");
   }
   UUID confirmsStep=null,confirmsActor=null;boolean second=false;
   if(step.second()){
    second=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","admin_step_second_person")==1;
    if(!latest.isEmpty()){confirmsStep=(UUID)latest.getFirst()[0];confirmsActor=(UUID)latest.getFirst()[3];}
    if(second&&(confirmsActor==null||confirmsActor.equals(a.actor())))throw new WorkflowViolation("second_person_required");
   }
   UUID creator=started.isEmpty()?r.subjectActorId():started.getFirst();
   if(step.approval()&&creator!=null&&creator.equals(a.actor()))throw new WorkflowViolation("self_approval_denied");
   String to=step.to().isEmpty()?(current==null?"OPEN":current):step.to();
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.admin_register_steps(step_id,cell_id,facility_id,register_code,record_ref,step_code,from_state,to_state,"+
    "step_values,reason,subject_actor_id,creator_actor_id,approval,confirms_step_id,confirms_actor_id,second_person_required,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),register,ref,r.step(),current==null||current.isEmpty()?null:current,to,body,reason,
    step.notSelf()?r.subjectActorId():null,step.approval()?creator:null,step.approval(),confirmsStep,confirmsActor,second,a.actor(),r.commandId(),hash);
   String payload=json.writeValueAsString(Map.of("stepId",id.toString(),"register",register,"step",r.step(),"toState",to));
   jdbc.update("INSERT INTO medicuria_operations.admin_register_step_outbox(event_id,cell_id,facility_id,step_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
    UUID.randomUUID(),a.cell(),a.facility(),id,"ADMIN_REGISTER_STEP_RECORDED",payload);
   return jdbc.query("SELECT "+COLS+" FROM medicuria_operations.admin_register_steps WHERE cell_id=? AND facility_id=? AND step_id=?",
    (rs,n)->view(rs,false),a.cell(),a.facility(),id).getFirst();
  });
 }
}
