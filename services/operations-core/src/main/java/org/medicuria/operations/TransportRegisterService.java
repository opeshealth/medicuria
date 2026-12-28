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
 /** {@code paymentOverrideReason}: Dispatch only (V1336), why the vehicle leaves although the patient has not paid. */
 public record StepRequest(UUID commandId,long expectedVersion,String step,String note,String paymentOverrideReason,String vehicleOverrideReason){
  public StepRequest(UUID commandId,long expectedVersion,String step,String note){this(commandId,expectedVersion,step,note,null,null);}
 }
 private static final String S="medicuria_operations.transport_register_";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final boolean singlePersonAllowed;
 public TransportRegisterService(OperationsStore store,JdbcTemplate jdbc,
   @Value("${medicuria.operations.transport.register.single-person-allowed:false}")boolean singlePersonAllowed){
  this.store=store;this.jdbc=jdbc;this.json=JsonMapper.builder().build();this.singlePersonAllowed=singlePersonAllowed;
 }
 /** The hospital's time zone (M29 profile), for the departure time of a dispatched trip. Not wired in a unit test: the time is then left empty. */
 private FacilityZones zones;
 @org.springframework.beans.factory.annotation.Autowired
 void facilityZone(@Value("${medicuria.ops.facility-zone:}")String zone){this.zones=FacilityZones.operations(zone);}
 /** Billing's word on payment before the service (V1336). Not wired in a unit test: nothing waits. */
 private org.medicuria.operations.api.ServicePaymentGate payments=org.medicuria.operations.api.ServicePaymentGate.UNCONNECTED;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void payments(org.medicuria.operations.api.ServicePaymentGate gate){this.payments=gate;}
 /** M37, to tell the crew of an emergency request. Not wired in a unit test: nobody is told. */
 private org.medicuria.operations.api.SystemMessages messages;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void messages(org.medicuria.operations.api.SystemMessages m){this.messages=m;}
 /** Transport request, "Emergency": Yes or No. Left open, or no request at all, counts as an emergency: nobody waits for an ambulance because of a form. */
 private static final String EMERGENCY="f6",PLANNED="No";
 private boolean planned(OperationWorkflow.Actor a,UUID request){
  return request!=null&&!jdbc.queryForList("SELECT 1 FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND id=? AND screen='trequest' AND fields->>'"+EMERGENCY+"'=?",a.cell(),a.facility(),request,PLANNED).isEmpty();
 }
 private static String screen(String s){if(s==null||!s.matches("[a-z]{3,24}"))throw new WorkflowViolation("not_found");return s;}
 /** Audit row and outbox event of a register case. Cases are not items of their own, so their audit hangs on one fixed item per facility. */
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
 private static final String COLS="id::text AS id,screen,status,fields::text AS fields,patient_ref::text AS patient_ref,"
  +"medicuria_operations.patient_is_deceased(cell_id,facility_id,patient_ref::text) AS patient_deceased,source_case::text AS source_case,version,"
  +"created_by::text AS created_by,last_actor::text AS last_actor,created_at::text AS created_at,updated_at::text AS updated_at,"
  // What the crew wrote at "Arrived" and "Hand over patient" lives on those steps: the list shows it instead of an empty arrival. Trips only.
  +tripStep("a1","to_char(s.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')")+" AS arrived_at,"+tripStep("a2","s.note")+" AS handover_note";
 private static String tripStep(String step,String what){
  return "(SELECT "+what+" FROM "+S+"steps s WHERE transport_register_cases.screen='trips' AND s.cell_id=transport_register_cases.cell_id AND s.facility_id=transport_register_cases.facility_id "
   +"AND s.case_id=transport_register_cases.id AND s.step='"+step+"' ORDER BY s.version DESC LIMIT 1)";
 }
 @SuppressWarnings("unchecked")
 private Map<String,Object> shape(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);m.put("fields",json.readValue((String)r.get("fields"),Map.class));m.put("source","REGISTER");return m;
 }
 private Map<String,Object> one(OperationWorkflow.Actor a,UUID id){
  var l=jdbc.queryForList("SELECT "+COLS+" FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return shape(l.getFirst());
 }
 private static final String READ="m25:read",ASK="m25:request",REQUESTS="trequest";
 /** The transport desk and crew read every case. A ward that may only ask (m25:request) reads the requests it made itself: true for that person. */
 private static boolean ownOnly(OperationWorkflow.Actor a){
  if(a.permissions().contains(READ))return false;
  a.require(ASK);return true;
 }
 private Map<String,Object> readable(OperationWorkflow.Actor a,UUID id){
  boolean own=ownOnly(a);var c=one(a,id);
  if(own&&!(REQUESTS.equals(c.get("screen"))&&a.actor().toString().equals(c.get("created_by"))))throw new WorkflowViolation("not_found");
  return c;
 }
 /** One case. */
 public Map<String,Object> get(OperationWorkflow.Actor a,UUID id){return store.scoped(a,()->readable(a,id));}
 /** The cases of one register, latest change first. */
 public List<Map<String,Object>> list(OperationWorkflow.Actor a,String screen,int limit){
  String sc=screen(screen);boolean own=ownOnly(a);
  if(own&&!REQUESTS.equals(sc))a.require(READ);
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(a,()->jdbc.queryForList("SELECT "+COLS+" FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND screen=? AND (?::uuid IS NULL OR created_by=?) ORDER BY updated_at DESC LIMIT ?",
   a.cell(),a.facility(),sc,own?a.actor():null,own?a.actor():null,limit).stream().map(this::shape).toList());
 }
 /** Every step of one case, in order. */
 public List<Map<String,Object>> steps(OperationWorkflow.Actor a,UUID id){
  return store.scoped(a,()->{readable(a,id);return jdbc.queryForList("SELECT step,from_status,to_status,actor_id::text AS actor_id,note,vehicle_refusal,vehicle_override_reason,second_person,"
   // A step a person took on their own work, as the hospital allows, is told apart in the history.
   +"(second_person AND (actor_id=case_creator OR actor_id=previous_actor)) AS self_approved,version,occurred_at::text AS occurred_at FROM "+S+
   "steps WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY version",a.cell(),a.facility(),id);});
 }
 private static final java.util.regex.Pattern NUMBER=java.util.regex.Pattern.compile("\\b([0-9a-fA-F]{8})(?:-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})?\\b");
 /** The record of a screen that a typed number names (its first 8 characters, as the lists show it). Null unless exactly one matches. */
 private static Map<String,Object> named(JdbcTemplate jdbc,OperationWorkflow.Actor a,String screen,String typed){
  var m=NUMBER.matcher(typed==null?"":typed);
  if(!m.find())return null;
  var l=jdbc.queryForList("SELECT id,patient_ref FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND screen=? AND left(id::text,8)=? LIMIT 2",
   a.cell(),a.facility(),screen,m.group(1).toLowerCase(Locale.ROOT));
  return l.size()==1?l.getFirst():null;
 }
 /** A key of its own for a record that a step makes on the next page, so a retry of the step never makes a second one. */
 private static UUID derived(UUID commandId,String what){return UUID.nameUUIDFromBytes((commandId+"|"+what).getBytes(StandardCharsets.UTF_8));}
 /**
  * A vehicle was reported faulty: every assignment not yet dispatched and every trip still under way with that vehicle gets one open line on
  * Delays and exceptions, where the dispatcher acts. Same transaction as the fault; TransportFleetService calls it and audits each line
  * returned (new record, its key).
  */
 static Map<UUID,UUID> vehicleFault(JdbcTemplate jdbc,OperationWorkflow.Actor a,UUID commandId,String registration,String note){
  JsonMapper json=JsonMapper.builder().build();
  var open=jdbc.queryForList("SELECT c.id FROM "+S+"cases c LEFT JOIN "+S+"cases s ON s.cell_id=c.cell_id AND s.facility_id=c.facility_id AND s.id=c.source_case "
   +"WHERE c.cell_id=? AND c.facility_id=? AND ((c.screen='assign' AND c.status IN('NEW','OK') AND "+plate("c.fields->>'f1'")+"="+plate("?")+") "
   +"OR (c.screen='trips' AND c.status IN('SENT','PROGRESS') AND "+plate("s.fields->>'f1'")+"="+plate("?")+")) ORDER BY c.created_at",
   UUID.class,a.cell(),a.facility(),registration,registration);
  Map<UUID,UUID> made=new LinkedHashMap<>();
  for(UUID target:open){
   UUID id=UUID.randomUUID(),key=derived(commandId,"fault|"+target);
   Map<String,String> f=new TreeMap<>();
   f.put("f0",(target.toString().substring(0,8).toUpperCase(Locale.ROOT)+" "+registration).strip());
   f.put("f1","Vehicle fault / Panne du v\u00e9hicule: "+note);
   jdbc.update("INSERT INTO "+S+"cases(id,cell_id,facility_id,screen,status,fields,created_by,command_id,last_actor,source_case) "
    +"SELECT ?,?,?,'exceptions',start_status,?::jsonb,?,?,?,? FROM "+S+"screens WHERE screen='exceptions'",
    id,a.cell(),a.facility(),json.writeValueAsString(f),a.actor(),key,a.actor(),target);
   made.put(id,key);
  }
  return made;
 }
 /** Registration as compared everywhere: upper case, one space. A typed plate is matched, never changed. */
 static String plate(String sql){return "upper(regexp_replace(btrim("+sql+"),'\\s+',' ','g'))";}
 /**
  * Creates a case of a register. The right, the first state and the required fields come from the register's own table. An assignment is joined
  * to its request and a trip to its assignment by the number typed; one assignment starts one trip.
  */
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
   if(!(REQUESTS.equals(sc)&&a.permissions().contains(ASK)))a.require((String)d.getFirst().get("create_permission"));
   var prior=jdbc.queryForList("SELECT id FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND created_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return one(a,(UUID)prior.getFirst().get("id"));
   if("trequest".equals(sc)&&f.containsKey(EMERGENCY)&&!Set.of("Yes",PLANNED).contains(f.get(EMERGENCY)))throw new WorkflowViolation("invalid_field");
   for(String k:String.valueOf(d.getFirst().get("required")).replaceAll("[{}]","").split(","))
    if(!k.isBlank()&&!f.containsKey(k.strip()))throw new WorkflowViolation("field_required_"+k.strip());
   // The number typed in the first field joins the record to the one before it: assignment to request, trip to assignment. The patient follows.
   var source="assign".equals(sc)?named(jdbc,a,"trequest",f.get("f0")):"trips".equals(sc)?named(jdbc,a,"assign",f.get("f0")):null;
   if("trips".equals(sc)&&source!=null&&!jdbc.queryForList("SELECT 1 FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND screen='trips' AND source_case=?",
     a.cell(),a.facility(),source.get("id")).isEmpty())throw new WorkflowViolation("trip_already_started");
   if("trips".equals(sc)&&source!=null)noOtherTrip(a,(UUID)source.get("id"));
   UUID patient=r.patientRef()!=null||source==null?r.patientRef():(UUID)source.get("patient_ref");
   UUID id=UUID.randomUUID();String start=(String)d.getFirst().get("start_status");
   jdbc.update("INSERT INTO "+S+"cases(id,cell_id,facility_id,screen,status,fields,patient_ref,created_by,command_id,last_actor,source_case) VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?)",
    id,a.cell(),a.facility(),sc,start,json.writeValueAsString(f),patient,a.actor(),r.commandId(),a.actor(),source==null?null:source.get("id"));
   audit(a,"REGISTER_"+sc.toUpperCase(Locale.ROOT)+"_CREATED",r.commandId(),"case|"+id);
   if("trips".equals(sc))proofSubject(a,id);
   // The crew hears of an emergency at once, in this transaction; a repeated request was answered above and rings nobody twice. No patient in the message.
   if("trequest".equals(sc)&&!PLANNED.equals(f.get(EMERGENCY))&&messages!=null)
    messages.alertRole(a,derived(r.commandId(),"emergency-alert"),"TRANSPORT_TEAM","Emergency ambulance request / Demande d’ambulance en urgence",
     "Open the transport requests: an ambulance is needed now. / Ouvrez les demandes de transport : une ambulance est demandée maintenant.","/workforce/transport/transport-requests");
   return one(a,id);
  });
 }
 /**
  * Takes one step of a case. The table of transitions decides the right, the next state, the reason and the second person. Sending a vehicle
  * also asks for the vehicle check and the payment when the facility wants them, refuses a vehicle or a crew member still on another trip, and starts
  * the trip. Handing a patient over follows transport_handover_check, as on the dispatch board.
  */
 public Map<String,Object> step(OperationWorkflow.Actor a,UUID id,StepRequest r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(r.step()==null||!r.step().matches("a[0-9]"))throw new WorkflowViolation("invalid_transition");
  String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(note!=null&&(note.length()>500||note.chars().anyMatch(c->c<32&&c!='\n')))throw new WorkflowViolation("reason_required");
  // The zone may be asked from the scheduling service: do it here, so no call runs inside the transaction (the answer is kept).
  if(zones!=null&&"a1".equals(r.step()))zones.read(a.cell(),a.facility());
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
   // An escalated delay follows its own setting: off by default, or a hospital with one dispatcher could never close what that person escalated.
   boolean escalated="exceptions".equals(sc)&&"a1".equals(r.step())&&"ALERT".equals(from);
   boolean single=escalated?FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","escalated_delay_second_person")!=1
    :singlePersonAllowed||FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","register_single_person_allowed")==1;
   if(second&&!single&&(a.actor().equals(creator)||a.actor().equals(previous)))throw new WorkflowViolation("decider_must_be_independent");
   boolean check=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","vehicle_check_before_dispatch")==1;
   boolean leaves="assign".equals(sc)&&"a1".equals(r.step());
   // The vehicle itself: the same check as a trip of the working screen or the phone.
   var vehicle=leaves?TransportVehicleDeparture.ask(jdbc,a.cell(),a.facility(),registration(c),!planned(a,(UUID)c.get("source_case")),note,r.vehicleOverrideReason())
    :new TransportVehicleDeparture.Ground(null,null,null);
   if(leaves)noOtherTrip(a,id);
   if("trips".equals(sc)&&"a2".equals(r.step()))handoverProofs(a,id,creator);
   else if("trips".equals(sc))proofSubject(a,id);
   String stepNote=vehicle.reference()==null?note:vehicle.reference();
   // Only a trip somebody said is not an emergency waits. Paid before the vehicle leaves (V1336). The charge belongs to the request, or to the assignment when nobody wrote a request.
   var paid="assign".equals(sc)&&"a1".equals(r.step())?payments.ask(a,org.medicuria.operations.api.ServicePaymentGate.AMBULANCE,
    c.get("source_case")==null?id:(UUID)c.get("source_case"),(UUID)c.get("patient_ref"),!planned(a,(UUID)c.get("source_case")),r.paymentOverrideReason()):new org.medicuria.operations.api.ServicePaymentGate.Ground(null,null,null);
   String to=(String)tr.get("to_status");long v=r.expectedVersion()+1;
   jdbc.update("UPDATE "+S+"cases SET status=?,version=?,last_actor=?,payment_basis=COALESCE(?,payment_basis),payment_state=COALESCE(?,payment_state),payment_reason=COALESCE(?,payment_reason),updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",to,v,a.actor(),paid.basis(),paid.state(),paid.reason(),a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO "+S+"steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,vehicle_check_required,vehicle_refusal,vehicle_override_reason)"
    +" VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,sc,r.step(),from,to,a.actor(),creator,previous,second,single,stepNote,v,check,vehicle.refusal(),vehicle.reason());
   if("assign".equals(sc)&&"a1".equals(r.step()))startTrip(a,r.commandId(),id,c);
   audit(a,"REGISTER_"+sc.toUpperCase(Locale.ROOT)+"_"+r.step().toUpperCase(Locale.ROOT),r.commandId(),"case|"+id+"|"+v+"|"+to+(paid.reason()==null?"":"|without payment|"+paid.reason())+(vehicle.reason()==null?"":"|"+vehicle.refusal()+"|"+vehicle.reason()));
   return one(a,id);
  });
 }
 /**
  * One vehicle and one crew member, one open trip (V1850; the dispatch board keeps the same for its vehicles, without a way out). The refusal ends with the
  * number of the other trip. PostgreSQL holds the rule and repeats it when the trip is written; its lock makes a second dispatcher wait for the first.
  */
 private void noOtherTrip(OperationWorkflow.Actor a,UUID assignment){
  String refusal=jdbc.queryForObject("SELECT medicuria_operations.m25_other_open_trip(?,?,?)",String.class,a.cell(),a.facility(),assignment);
  if(refusal!=null)throw new WorkflowViolation(refusal);
 }
 /** While the hospital asks for it (transport_handover_check): the patient's consent and the receiving hospital's acceptance. PostgreSQL repeats and stamps it (V1850). */
 private void handoverProofs(OperationWorkflow.Actor a,UUID trip,UUID creator){
  String refusal=jdbc.queryForObject("SELECT medicuria_operations.m25_register_handover_refusal(?,?,?,?,?)",String.class,a.cell(),a.facility(),trip,creator,a.actor());
  if(refusal!=null)throw new WorkflowViolation(refusal);
 }
 /** The outside system writes its two proofs against an item (V035). While the hospital asks for them, a trip of the pages gets one with its own id, once. */
 private void proofSubject(OperationWorkflow.Actor a,UUID trip){
  if(FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25",TransportHandoverGuard.SETTING)!=1)return;
  jdbc.update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
   +" VALUES(?,?,?,'M25','TRANSPORT_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Drawn trip (handover proofs)\"}'::jsonb) ON CONFLICT DO NOTHING",trip,a.cell(),a.facility(),a.actor(),a.actor());
 }
 /** The registration written on the assignment. */
 private String registration(Map<String,Object> c){
  @SuppressWarnings("unchecked") Map<String,Object> f=json.readValue(String.valueOf(c.get("fields")),Map.class);
  return String.valueOf(f.getOrDefault("f1",""));
 }
 /** Dispatch opens the trip on the crew's Trips page, joined to its assignment and patient, leaving now. Same transaction as the dispatch. */
 private void startTrip(OperationWorkflow.Actor a,UUID commandId,UUID assignment,Map<String,Object> c){
  // A trip the crew already started for this assignment stays the only one.
  if(!jdbc.queryForList("SELECT 1 FROM "+S+"cases WHERE cell_id=? AND facility_id=? AND screen='trips' AND source_case=?",a.cell(),a.facility(),assignment).isEmpty())return;
  @SuppressWarnings("unchecked") Map<String,Object> f=json.readValue(String.valueOf(c.get("fields")),Map.class);
  Map<String,String> t=new TreeMap<>();
  t.put("f0",assignment.toString().substring(0,8).toUpperCase(Locale.ROOT));
  var zone=zones==null?Optional.<java.time.ZoneId>empty():zones.read(a.cell(),a.facility());
  zone.ifPresent(z->t.put("f1",java.time.LocalTime.now(z).truncatedTo(java.time.temporal.ChronoUnit.MINUTES).toString()));
  if(f.get("f4")!=null)t.put("f4",String.valueOf(f.get("f4")));
  UUID id=UUID.randomUUID(),key=derived(commandId,"trip");
  jdbc.update("INSERT INTO "+S+"cases(id,cell_id,facility_id,screen,status,fields,patient_ref,created_by,command_id,last_actor,source_case) "
   +"SELECT ?,?,?,'trips',start_status,?::jsonb,?,?,?,?,? FROM "+S+"screens WHERE screen='trips'",
   id,a.cell(),a.facility(),json.writeValueAsString(t),c.get("patient_ref"),a.actor(),key,a.actor(),assignment);
  audit(a,"REGISTER_TRIPS_CREATED",key,"case|"+id);
  proofSubject(a,id);
 }
}
