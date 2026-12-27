package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25 fleet register, pre-shift vehicle checks and trip cost decisions (V622), behind the drawn transport registers Fleet, Vehicle checks
 * and Trip costs. Fleet and fault fixing: m25:dispatch. Checks are recorded, signed or reported faulty by crew (m25:respond). Trip costs
 * are listed (m25:read) and approved or refused (m25:cost) by someone other than the person who recorded them. Each change writes an
 * audit event and an outbox row in the same transaction; retries with the same commandId return the first result.
 */
@Service
public final class TransportFleetService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public TransportFleetService(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 public record VehicleRequest(UUID commandId,String registration,String kind,String insuranceUntil,String nextServiceOn){}
 public record CheckRequest(UUID commandId,UUID vehicleId,String fuel,String oxygen,Boolean kitComplete,String faults){}
 public record Step(UUID commandId,long expectedVersion,String action,String note){}
 public record CostDecision(UUID commandId,String decision,String note){}

 private static void limit(int l){if(l<1||l>200)throw new WorkflowViolation("invalid_limit");}
 private static String note(String v,boolean required){
  String s=v==null?"":v.strip();
  if(s.isEmpty()){if(required)throw new WorkflowViolation("reason_required");return null;}
  if(s.length()<3||s.length()>500||s.chars().anyMatch(c->c<32))throw new WorkflowViolation("reason_required");
  return s;
 }
 private static LocalDate date(String v){
  try{return LocalDate.parse(v==null?"":v.strip());}catch(RuntimeException e){throw new WorkflowViolation("invalid_date");}
 }
 /** Audit row and outbox event of a register change. Registers are not items of their own, so their audit hangs on one fixed item per facility. */
 /** The one record of a facility that the audit rows of the transport registers point at; made at its first use. */
 static UUID auditSubject(JdbcTemplate jdbc,OperationWorkflow.Actor a){
  UUID subject=UUID.nameUUIDFromBytes((a.cell()+":"+a.facility()+":M25:transport-registers").getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
   +" VALUES (?,?,?,'M25','TRANSPORT_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Transport registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
   subject,a.cell(),a.facility(),a.actor(),a.actor());
  return subject;
 }
 private void audit(OperationWorkflow.Actor a,String action,UUID commandId,String digest){
  UUID subject=auditSubject(jdbc,a);
  Long ver=jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,subject);
  UUID ev=UUID.randomUUID();String sha=StockOfficeService.sha(digest);
  jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)"
   +" VALUES(?,?,?,?,'M25',?,NULL,'RECORDED',?,?,?,?)",ev,a.cell(),a.facility(),subject,action,ver==null?1:ver,a.actor(),commandId,sha);
  jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M25',?,?,?::jsonb)",
   ev,a.cell(),a.facility(),subject,"M25_"+action,ver==null?1:ver,"{\"digest\":\""+sha+"\"}");
 }

 // ---------------------------------------------------------------- fleet
 private static final String VCOLS="vehicle_id::text AS \"vehicleId\",registration,kind,insurance_until::text AS \"insuranceUntil\","
  +"next_service_on::text AS \"nextServiceOn\",status,status_note AS \"statusNote\",version,created_at::text AS \"createdAt\"";
 /** The vehicles of the facility. Needs m25:read. */
 public List<Map<String,Object>> vehicles(OperationWorkflow.Actor a,int limit){
  a.require("m25:read");limit(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT "+VCOLS+" FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? ORDER BY registration LIMIT ?",
   a.cell(),a.facility(),limit));
 }
 /** Registers an ambulance or utility vehicle. Needs m25:dispatch. A registration number exists once per facility. */
 public Map<String,Object> addVehicle(OperationWorkflow.Actor a,VehicleRequest r){
  a.require("m25:dispatch");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reg=r.registration()==null?"":r.registration().strip().toUpperCase(Locale.ROOT);
  if(!reg.matches("[A-Z0-9 -]{2,20}"))throw new WorkflowViolation("invalid_vehicle");
  String kind=r.kind()==null?"":r.kind().strip().toUpperCase(Locale.ROOT);
  if(!Set.of("AMBULANCE","UTILITY").contains(kind))throw new WorkflowViolation("invalid_vehicle");
  LocalDate ins=date(r.insuranceUntil()),svc=date(r.nextServiceOn());
  return store.scoped(a,()->{
   var prior=jdbc.queryForList("SELECT vehicle_id FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? AND created_by=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),r.commandId());
   UUID id=prior.isEmpty()?UUID.randomUUID():(UUID)prior.getFirst().get("vehicle_id");
   if(prior.isEmpty()){
    if(!jdbc.queryForList("SELECT 1 FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? AND registration=?",a.cell(),a.facility(),reg).isEmpty())
     throw new WorkflowViolation("vehicle_already_registered");
    jdbc.update("INSERT INTO medicuria_operations.transport_vehicles(vehicle_id,cell_id,facility_id,registration,kind,insurance_until,next_service_on,created_by,command_id)"
     +" VALUES(?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),reg,kind,ins,svc,a.actor(),r.commandId());
    audit(a,"VEHICLE_REGISTERED",r.commandId(),"vehicle|"+id);
   }
   return jdbc.queryForMap("SELECT "+VCOLS+" FROM medicuria_operations.transport_vehicles WHERE vehicle_id=?",id);
  });
 }
 /** OUT (send for service) or BACK (back from service), each with a note. */
 public Map<String,Object> vehicleStep(OperationWorkflow.Actor a,UUID id,Step s){
  a.require("m25:dispatch");
  if(s==null||s.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String act=s.action()==null?"":s.action().strip().toUpperCase(Locale.ROOT);
  String from=switch(act){case "OUT"->"IN_SERVICE";case "BACK"->"OUT_OF_SERVICE";default->throw new WorkflowViolation("invalid_action");};
  String to="OUT".equals(act)?"OUT_OF_SERVICE":"IN_SERVICE";
  String n=note(s.note(),true);
  return store.scoped(a,()->{
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND module_id='M25'",
    a.cell(),a.facility(),a.actor(),s.commandId());
   if(replay.isEmpty()){
    int n1=jdbc.update("UPDATE medicuria_operations.transport_vehicles SET status=?,status_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND vehicle_id=? AND status=? AND version=?",
     to,n,a.cell(),a.facility(),id,from,s.expectedVersion());
    if(n1!=1)throw new WorkflowViolation("stale_version");
    audit(a,"VEHICLE_"+to,s.commandId(),"vehicle|"+id+"|"+to);
   }
   var l=jdbc.queryForList("SELECT "+VCOLS+" FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? AND vehicle_id=?",a.cell(),a.facility(),id);
   if(l.isEmpty())throw new WorkflowViolation("not_found");
   return l.getFirst();
  });
 }

 // ---------------------------------------------------------------- vehicle checks
 private static final String CCOLS="c.check_id::text AS \"checkId\",c.vehicle_id::text AS \"vehicleId\",v.registration,c.fuel,c.oxygen,c.kit_complete AS \"kitComplete\","
  +"c.faults,c.status,c.status_note AS \"statusNote\",c.version,c.recorded_by::text AS \"recordedBy\",c.created_at::text AS \"createdAt\"";
 private static final String CFROM=" FROM medicuria_operations.transport_vehicle_checks c JOIN medicuria_operations.transport_vehicles v"
  +" ON v.cell_id=c.cell_id AND v.facility_id=c.facility_id AND v.vehicle_id=c.vehicle_id";
 /** The vehicle checks, newest first. Needs m25:read. */
 public List<Map<String,Object>> checks(OperationWorkflow.Actor a,int limit){
  a.require("m25:read");limit(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT "+CCOLS+CFROM+" WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.created_at DESC LIMIT ?",a.cell(),a.facility(),limit));
 }
 /** Records the check before a shift: fuel, oxygen, kit and faults. Needs m25:respond. */
 public Map<String,Object> recordCheck(OperationWorkflow.Actor a,CheckRequest r){
  a.require("m25:respond");
  if(r==null||r.commandId()==null||r.vehicleId()==null||r.kitComplete()==null)throw new WorkflowViolation("invalid_check");
  String fuel=r.fuel()==null?"":r.fuel().strip().toUpperCase(Locale.ROOT),oxy=r.oxygen()==null?"":r.oxygen().strip().toUpperCase(Locale.ROOT);
  if(!Set.of("FULL","HALF","LOW").contains(fuel)||!Set.of("FULL","LOW").contains(oxy))throw new WorkflowViolation("invalid_check");
  String faults=r.faults()==null||r.faults().isBlank()?null:r.faults().strip();
  if(faults!=null&&faults.length()>1000)throw new WorkflowViolation("invalid_check");
  return store.scoped(a,()->{
   var prior=jdbc.queryForList("SELECT check_id FROM medicuria_operations.transport_vehicle_checks WHERE cell_id=? AND facility_id=? AND recorded_by=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),r.commandId());
   UUID id=prior.isEmpty()?UUID.randomUUID():(UUID)prior.getFirst().get("check_id");
   if(prior.isEmpty()){
    if(jdbc.queryForList("SELECT 1 FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? AND vehicle_id=?",a.cell(),a.facility(),r.vehicleId()).isEmpty())
     throw new WorkflowViolation("not_found");
    jdbc.update("INSERT INTO medicuria_operations.transport_vehicle_checks(check_id,cell_id,facility_id,vehicle_id,fuel,oxygen,kit_complete,faults,recorded_by,command_id)"
     +" VALUES(?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),r.vehicleId(),fuel,oxy,r.kitComplete(),faults,a.actor(),r.commandId());
    audit(a,"VEHICLE_CHECK_RECORDED",r.commandId(),"check|"+id);
   }
   return jdbc.queryForMap("SELECT "+CCOLS+CFROM+" WHERE c.check_id=?",id);
  });
 }
 /** SIGN or FAULT (crew, m25:respond) on a new check; FIXED (m25:dispatch) on a faulty one, with a note. */
 public Map<String,Object> checkStep(OperationWorkflow.Actor a,UUID id,Step s){
  if(s==null||s.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String act=s.action()==null?"":s.action().strip().toUpperCase(Locale.ROOT);
  String from,to;String n;
  switch(act){
   case "SIGN"->{a.require("m25:respond");from="NEW";to="SIGNED";n=note(s.note(),false);}
   case "FAULT"->{a.require("m25:respond");from="NEW";to="FAULT";n=note(s.note(),true);}
   case "FIXED"->{a.require("m25:dispatch");from="FAULT";to="FIXED";n=note(s.note(),true);}
   default->throw new WorkflowViolation("invalid_action");
  }
  return store.scoped(a,()->{
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND module_id='M25'",
    a.cell(),a.facility(),a.actor(),s.commandId());
   if(replay.isEmpty()){
    int n1=jdbc.update("UPDATE medicuria_operations.transport_vehicle_checks SET status=?,status_note=COALESCE(?,status_note),version=version+1,decided_by=?,decided_at=clock_timestamp()"
     +" WHERE cell_id=? AND facility_id=? AND check_id=? AND status=? AND version=?",to,n,a.actor(),a.cell(),a.facility(),id,from,s.expectedVersion());
    if(n1!=1)throw new WorkflowViolation("stale_version");
    audit(a,"VEHICLE_CHECK_"+to,s.commandId(),"check|"+id+"|"+to);
    // A fault reaches the dispatcher: the board shows the vehicle as not in use, and each open assignment or trip with it gets an exception.
    if("FAULT".equals(to))for(var made:TransportRegisterService.vehicleFault(jdbc,a,s.commandId(),
     jdbc.queryForObject("SELECT v.registration"+CFROM+" WHERE c.cell_id=? AND c.facility_id=? AND c.check_id=?",String.class,a.cell(),a.facility(),id),n).entrySet())
     audit(a,"REGISTER_EXCEPTIONS_CREATED",made.getValue(),"case|"+made.getKey());
   }
   var l=jdbc.queryForList("SELECT "+CCOLS+CFROM+" WHERE c.cell_id=? AND c.facility_id=? AND c.check_id=?",a.cell(),a.facility(),id);
   if(l.isEmpty())throw new WorkflowViolation("not_found");
   return l.getFirst();
  });
 }

 // ---------------------------------------------------------------- trip costs
 private static final String KCOLS="k.cost_id::text AS \"costId\",k.trip_ref::text AS \"tripId\",k.amount_minor AS \"amountMinor\",k.currency,"
  +"k.cost_centre_ref AS \"costCentreRef\",k.note_ref AS \"noteRef\",k.recorded_by::text AS \"recordedBy\",k.recorded_at::text AS \"recordedAt\","
  +"COALESCE(d.decision,'PENDING') AS decision,d.note AS \"decisionNote\",d.decided_at::text AS \"decidedAt\"";
 private static final String KFROM=" FROM medicuria_operations.transport_cost_references k LEFT JOIN medicuria_operations.transport_cost_decisions d ON d.cost_id=k.cost_id";
 /** The trip costs with their decisions, newest first. Needs m25:read. */
 public List<Map<String,Object>> costs(OperationWorkflow.Actor a,int limit){
  a.require("m25:read");limit(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT "+KCOLS+KFROM+" WHERE k.cell_id=? AND k.facility_id=? ORDER BY k.recorded_at DESC LIMIT ?",a.cell(),a.facility(),limit));
 }
 /** Approves or refuses a trip cost. Needs m25:cost and a person other than the one who recorded it, unless the hospital lets one person do both (trip_cost_needs_second_person). Decided once; a refusal needs a note. */
 public Map<String,Object> decideCost(OperationWorkflow.Actor a,UUID costId,CostDecision r){
  a.require("m25:cost");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String dec=r.decision()==null?"":r.decision().strip().toUpperCase(Locale.ROOT);
  if(!Set.of("APPROVED","REFUSED").contains(dec))throw new WorkflowViolation("invalid_action");
  String n=note(r.note(),"REFUSED".equals(dec));
  return store.scoped(a,()->{
   var cur=jdbc.queryForList("SELECT k.recorded_by,d.decided_by,d.command_id FROM medicuria_operations.transport_cost_references k"
    +" LEFT JOIN medicuria_operations.transport_cost_decisions d ON d.cost_id=k.cost_id WHERE k.cell_id=? AND k.facility_id=? AND k.cost_id=?",a.cell(),a.facility(),costId);
   if(cur.isEmpty())throw new WorkflowViolation("not_found");
   var c=cur.getFirst();
   if(c.get("decided_by")!=null){
    if(a.actor().equals(c.get("decided_by"))&&r.commandId().equals(c.get("command_id")))
     return jdbc.queryForMap("SELECT "+KCOLS+KFROM+" WHERE k.cost_id=?",costId);
    throw new WorkflowViolation("cost_already_decided");
   }
   boolean own=a.actor().equals(c.get("recorded_by"));
   if(own&&FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","trip_cost_needs_second_person")!=0)throw new WorkflowViolation("decider_must_be_independent");
   try{jdbc.update("INSERT INTO medicuria_operations.transport_cost_decisions(cost_id,cell_id,facility_id,decision,note,decided_by,command_id) VALUES(?,?,?,?,?,?,?)",
    costId,a.cell(),a.facility(),dec,n,a.actor(),r.commandId());}
   catch(DataIntegrityViolationException e){throw new WorkflowViolation("cost_already_decided");}
   audit(a,"TRIP_COST_"+dec,r.commandId(),"cost|"+costId+"|"+dec);
   if(own)audit(a,"TRIP_COST_WITHOUT_SECOND_PERSON",r.commandId(),"cost|"+costId+"|"+dec);
   return jdbc.queryForMap("SELECT "+KCOLS+KFROM+" WHERE k.cost_id=?",costId);
  });
 }
}
