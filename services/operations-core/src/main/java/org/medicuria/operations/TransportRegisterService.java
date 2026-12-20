package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25 drawn transport registers (V920): Transport requests, Dispatch assignment, Trips and handover, Delays and exceptions as recorded cases.
 * The drawn steps, their permissions, the second person and the reason come from transport_register_transitions, the table the database also
 * checks. Each change writes the step row, an audit event and an outbox row in one transaction; a retry with the same commandId returns the
 * first result. Whether one person may take a second-person step is the hospital setting register_single_person_allowed (default: no).
 */
@Service
public final class TransportRegisterService {
 public record CreateRequest(UUID commandId,String screen,Map<String,String> fields,UUID patientRef){}
 public record StepRequest(UUID commandId,long expectedVersion,String step,String note){}
 private static final String S="medicuria_operations.transport_register_";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final boolean singlePersonAllowed;
 public TransportRegisterService(OperationsStore store,JdbcTemplate jdbc,
   @Value("${medicuria.operations.transport.register.single-person-allowed:false}")boolean singlePersonAllowed){
  this.store=store;this.jdbc=jdbc;this.json=JsonMapper.builder().build();this.singlePersonAllowed=singlePersonAllowed;
 }
 private static String screen(String s){if(s==null||!s.matches("[a-z]{3,24}"))throw new WorkflowViolation("not_found");return s;}
 private void audit(OperationWorkflow.Actor a,String action,UUID commandId,String digest){
  UUID subject=UUID.nameUUIDFromBytes((a.cell()+":"+a.facility()+":M25:transport-register-cases").getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
   +" VALUES (?,?,?,'M25','TRANSPORT_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Transport register cases (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
   subject,a.cell(),a.facility(),a.actor(),a.actor());
  Long ver=jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,subject);
  UUID ev=UUID.randomUUID();String sha=StockOfficeService.sha(digest);
  jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)"
   +" VALUES(?,?,?,?,'M25',?,NULL,'RECORDED',?,?,?,?)",ev,a.cell(),a.facility(),subject,action,ver==null?1:ver,a.actor(),commandId,sha);
  jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M25',?,?,?::jsonb)",
   ev,a.cell(),a.facility(),subject,"M25_"+action,ver==null?1:ver,"{\"digest\":\""+sha+"\"}");
 }
 private static final String COLS="id::text AS id,screen,status,fields::text AS fields,patient_ref::text AS patient_ref,version,"
  +"created_by::text AS created_by,last_actor::text AS last_actor,created_at::text AS created_at,updated_at::text AS updated_at";
 @SuppressWarnings("unchecked")
 private Map<String,Object> shape(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);m.put("fields",json.readValue((String)r.get("fields"),Map.class));m.put("source","REGISTER");return m;
 }
 private Map<String,Object> one(OperationWorkflow.Actor a,UUID id){
  var l=jdbc.queryForList("SELECT "+COLS+" FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return shape(l.getFirst());
 }
 public List<Map<String,Object>> list(OperationWorkflow.Actor a,String screen,int limit){
  a.require("m25:read");String sc=screen(screen);
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(a,()->jdbc.queryForList("SELECT "+COLS+" FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND screen=? ORDER BY updated_at DESC LIMIT ?",
   a.cell(),a.facility(),sc,limit).stream().map(this::shape).toList());
 }
 public List<Map<String,Object>> steps(OperationWorkflow.Actor a,UUID id){
  a.require("m25:read");
  return store.scoped(a,()->jdbc.queryForList("SELECT step,from_status,to_status,actor_id::text AS actor_id,note,second_person,version,occurred_at::text AS occurred_at FROM "+S+
   "steps WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY version",a.cell(),a.facility(),id));
 }
 public Map<String,Object> create(OperationWorkflow.Actor a,CreateRequest r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(r.fields()==null)throw new WorkflowViolation("invalid_request");
  String sc=screen(r.screen());
  Map<String,String> f=new TreeMap<>();
  for(var e:r.fields().entrySet()){
   String k=e.getKey(),v=e.getValue()==null?"":e.getValue().strip();
   if(k==null||!k.matches("f[0-9]")||v.length()>2000||v.chars().anyMatch(c->c<32&&c!='\n'&&c!='\t'))throw new WorkflowViolation("invalid_field");
   if(!v.isEmpty())f.put(k,v);
  }
  return store.scoped(a,()->{
   var d=jdbc.queryForList("SELECT start_status,create_permission,required_fields::text AS required FROM "+S+"screens WHERE screen=?",sc);
   if(d.isEmpty())throw new WorkflowViolation("not_found");
   a.require((String)d.getFirst().get("create_permission"));
   var prior=jdbc.queryForList("SELECT id FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND created_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return one(a,(UUID)prior.getFirst().get("id"));
   for(String k:String.valueOf(d.getFirst().get("required")).replaceAll("[{}]","").split(","))
    if(!k.isBlank()&&!f.containsKey(k.strip()))throw new WorkflowViolation("field_required_"+k.strip());
   UUID id=UUID.randomUUID();String start=(String)d.getFirst().get("start_status");
   jdbc.update("INSERT INTO "+S+"cases(id,cell_id,facility_id,screen,status,fields,patient_ref,created_by,command_id,last_actor) VALUES(?,?,?,?,?,?::jsonb,?,?,?,?)",
    id,a.cell(),a.facility(),sc,start,json.writeValueAsString(f),r.patientRef(),a.actor(),r.commandId(),a.actor());
   audit(a,"REGISTER_"+sc.toUpperCase(Locale.ROOT)+"_CREATED",r.commandId(),"case|"+id);
   return one(a,id);
  });
 }
 public Map<String,Object> step(OperationWorkflow.Actor a,UUID id,StepRequest r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(r.step()==null||!r.step().matches("a[0-9]"))throw new WorkflowViolation("invalid_transition");
  String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(note!=null&&(note.length()>500||note.chars().anyMatch(c->c<32&&c!='\n')))throw new WorkflowViolation("reason_required");
  return store.scoped(a,()->{
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND module_id='M25'",
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!replay.isEmpty())return one(a,id);
   var cl=jdbc.queryForList("SELECT * FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(cl.isEmpty())throw new WorkflowViolation("not_found");
   var c=cl.getFirst();
   if(((Number)c.get("version")).longValue()!=r.expectedVersion())throw new WorkflowViolation("stale_version");
   String sc=(String)c.get("screen"),from=(String)c.get("status");
   var t=jdbc.queryForList("SELECT to_status,second_person,reason_required,permission FROM "+S+"transitions WHERE screen=? AND step=? AND from_status=?",sc,r.step(),from);
   if(t.isEmpty())throw new WorkflowViolation("invalid_transition");
   var tr=t.getFirst();
   a.require((String)tr.get("permission"));
   boolean second=Boolean.TRUE.equals(tr.get("second_person"));
   if(Boolean.TRUE.equals(tr.get("reason_required"))&&note==null)throw new WorkflowViolation("reason_required");
   UUID creator=(UUID)c.get("created_by"),previous=(UUID)c.get("last_actor");
   boolean single=singlePersonAllowed||FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","register_single_person_allowed")==1;
   if(second&&!single&&(a.actor().equals(creator)||a.actor().equals(previous)))throw new WorkflowViolation("decider_must_be_independent");
   boolean check=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","vehicle_check_before_dispatch")==1;
   if(check&&"assign".equals(sc)&&"a1".equals(r.step())&&(note==null||note.length()<3))throw new WorkflowViolation("vehicle_check_required");
   String to=(String)tr.get("to_status");long v=r.expectedVersion()+1;
   jdbc.update("UPDATE "+S+"cases SET status=?,version=?,last_actor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",to,v,a.actor(),a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO "+S+"steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,vehicle_check_required)"
    +" VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,sc,r.step(),from,to,a.actor(),creator,previous,second,single,note,v,check);
   audit(a,"REGISTER_"+sc.toUpperCase(Locale.ROOT)+"_"+r.step().toUpperCase(Locale.ROOT),r.commandId(),"case|"+id+"|"+v+"|"+to);
   return one(a,id);
  });
 }
}
