package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.StayReads;
import org.medicuria.facility.api.WardShiftReads;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Coding;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.registration.api.ReceptionTaskDefaults;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M10 inpatient nursing tasks (V082) in the shape of an HL7 FHIR R4 Task. Lifecycle PLANNED -> ASSIGNED (re-assignable) -> PERFORMED ->
 * REVIEWED, with the exits NOT_DONE and CANCELLED. Every command is idempotent by command id, serialised by a row lock and an optimistic
 * version, and writes an append-only ledger row plus an outbox event in one transaction.
 *  - A task can only be created for a category that has an ACTIVE governed policy (V080, empty by default); the policy values are snapshotted
 *    onto the task, so a later policy change never rewrites history.
 *  - Recording an outcome needs the performer to be the assignee. The published shift of the assignee and of the performer (M24 shift-authority
 *    feed contract) is recorded when there is one. Without one, or when the roster cannot be read, the rule nursing.task_without_verified_shift
 *    (on by default) lets the work go on (V1455); off: the command is refused. A person whom HR has stopped is refused in both cases.
 *  - Independent verification (verifier != performer) exists only for categories whose policy marks it; it is also a database constraint.
 *  - Overdue is COMPUTED (stored due instant + snapshotted grace + the database clock), never stored and never taken from client time.
 *  - Overdue CRITICAL tasks are escalated through the transactional outbox (event nursing_task.escalation_required, PHI-free, set once);
 *    M37 consumes the event, there is no direct coupling.
 *  - V496 (directed tasks): the head of department or an administrator assigns a task to a named nurse, for a patient on a stay or for
 *    the ward (no patient), with instructions, a due instant and a priority, optionally in the same command as the creation. Patient
 *    tasks need nursing_task:create / nursing_task:assign; ward tasks may also be created and (re)assigned with nursing_task:ward_assign
 *    (administrators: no patient data). The assignee's published shift is the one now or at the due instant. The assigned nurse
 *    accepts the task (ACCEPTED, set once per assignment; a reassignment to another nurse clears it). The assigner reads the
 *    status of everything they assigned (assignedByMe). Every step is ledgered, outboxed and hash-chain audited.
 */
public final class NursingTaskJdbc {
 public record Result(UUID taskId,String status,long version,boolean replayed){}
 public record Create(UUID encounter,UUID patient,UUID carePlanId,Coding category,String description,String priority,Instant dueAt,UUID ward,String instructions,UUID assignee,String repeatInterval,Integer repeatTotal){
  /** A patient task, unassigned and without instructions (the V082 shape). */
  public Create(UUID encounter,UUID patient,UUID carePlanId,Coding category,String description,String priority,Instant dueAt){this(encounter,patient,carePlanId,category,description,priority,dueAt,null,null,null,null,null);}
  /** A one-off task (no repeating series). */
  public Create(UUID encounter,UUID patient,UUID carePlanId,Coding category,String description,String priority,Instant dueAt,UUID ward,String instructions,UUID assignee){this(encounter,patient,carePlanId,category,description,priority,dueAt,ward,instructions,assignee,null,null);}
  boolean wardLevel(){return patient==null;}
 }
 static final String WARD_ASSIGN="nursing_task:ward_assign";
 /**
  * V1159, the reception desk (Start, Done, Reopen on the drawn Tasks page): reaches department tasks only, see {@link #requireDeskTask}.
  * It never reaches a patient's task, a critical task or one a second person must verify, so it opens no nursing care.
  */
 static final String DESK="nursing_task:desk_perform";
 static final Set<String> PRIORITY=Set.of("ROUTINE","URGENT","ASAP","STAT");
 /** V600 rounds: every 2 / 4 / 8 hours and twice a day (12 hours apart) next to the V519 daily and weekly series. */
 static final Set<String> REPEAT_INTERVALS=Set.of("EVERY_2H","EVERY_4H","EVERY_8H","TWICE_DAILY","DAILY","WEEKLY");
 /** The gap between two rounds of a series (a definition of the interval code, not a hospital choice). */
 static java.time.Duration repeatGap(String code){
  return switch(code){
   case "EVERY_2H"->java.time.Duration.ofHours(2);case "EVERY_4H"->java.time.Duration.ofHours(4);case "EVERY_8H"->java.time.Duration.ofHours(8);
   case "TWICE_DAILY"->java.time.Duration.ofHours(12);case "DAILY"->java.time.Duration.ofDays(1);case "WEEKLY"->java.time.Duration.ofDays(7);
   default->throw new Refused("invalid_task");
  };
 }
 private final BedOccupancyJdbc.Connections connections;private final NursingContext context;private final ShiftAuthority shifts;private final BedOccupancyJdbc beds;private final String authRef;
 public NursingTaskJdbc(BedOccupancyJdbc.Connections connections,NursingContext context,ShiftAuthority shifts,BedOccupancyJdbc beds,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.context=Objects.requireNonNull(context);this.shifts=Objects.requireNonNull(shifts);this.beds=Objects.requireNonNull(beds);this.authRef=NursingDb.authRef(authorizationRef);
 }

 record T(UUID patient,UUID encounter,String status,UUID assignedTo,long version,boolean requiresVerification,UUID outcomeBy,Instant dueAt,UUID ward,UUID acceptedBy,UUID createdBy,String repeatInterval,Integer repeatTotal,int repeatIndex,boolean repeatStopped,UUID seriesId,UUID department){}
 /** A patient's or a ward's task. A department task (V1209) has other rules and is reached only through {@link DepartmentTaskJdbc}. */
 private static T lock(Connection c,UUID id) throws SQLException {
  T t=read(c,id);
  if(t.department()!=null)throw new Refused("not_found");
  return t;
 }
 static T read(Connection c,UUID id) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id,status,assigned_to,version,requires_verification,outcome_by,due_at,ward_id,accepted_by,created_by,repeat_interval_code,repeat_total,repeat_index,repeat_stopped,series_id,department_id FROM nursing_tasks WHERE task_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,id);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("not_found");
    return new T(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getObject(4,UUID.class),r.getLong(5),r.getBoolean(6),r.getObject(7,UUID.class),NursingDb.ts(r,8),r.getObject(9,UUID.class),r.getObject(10,UUID.class),r.getObject(11,UUID.class),r.getString(12),r.getObject(13,Integer.class),r.getInt(14),r.getBoolean(15),r.getObject(16,UUID.class),r.getObject(17,UUID.class));
   }
  }
 }
 static Result now(Connection c,UUID id,boolean replayed) throws SQLException {T t=read(c,id);return new Result(id,t.status(),t.version(),replayed);}
 /** True when this command id already produced the expected kind of event for THIS task; a different task or kind is a reused command id. */
 static boolean replayed(Connection c,UUID command,UUID task,Set<String> kinds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT task_id,event_type FROM nursing_task_events WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return false;
    if(!task.equals(r.getObject(1,UUID.class))||!kinds.contains(r.getString(2)))throw new Refused("command_id_reused");
    return true;
   }
  }
 }
 void event(Connection c,TrustedAccessContext a,UUID task,UUID command,String type,Instant at,UUID shift,UUID target,String reason) throws SQLException {
  eventNote(c,a,task,command,type,at,shift,target,reason,null);
 }
 private void eventNote(Connection c,TrustedAccessContext a,UUID task,UUID command,String type,Instant at,UUID shift,UUID target,String reason,String note) throws SQLException {
  int seq;
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(seq),0)+1 FROM nursing_task_events WHERE task_id=?")){s.setQueryTimeout(5);s.setObject(1,task);try(ResultSet r=s.executeQuery()){r.next();seq=r.getInt(1);}}
  NursingDb.exec(c,"INSERT INTO nursing_task_events (tenant_id,facility_id,task_id,seq,command_id,event_type,actor_id,occurred_at,shift_id,target_actor_id,reason_code,authorization_ref,note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),task,seq,command,type,a.actorId(),at,shift,target,reason,authRef,note);
 }
 /** What the roster and HR say about the caller now. A person whom HR has stopped goes no further, whatever the hospital's rule says. */
 private ShiftAuthority.Standing ownShift(UUID actor,Instant now){
  var s=shifts.standing(actor,now);
  if("WITHHELD".equals(s.check()))throw new Refused("withheld_by_hr");
  return s;
 }
 /** The assignee's published shift now, or else the one covering the due instant (work planned for the coming shift). */
 private ShiftAuthority.Standing assigneeShift(Connection c,TrustedAccessContext a,UUID assignee,Instant now,Instant due) throws SQLException {
  var s=shifts.standing(assignee,now);
  if("NOT_ON_ROSTER".equals(s.check())&&due!=null&&due.isAfter(now))s=shifts.standing(assignee,due);
  // the person who assigns is not told what HR recorded about a colleague
  if("WITHHELD".equals(s.check()))throw new Refused("assignee_not_on_shift");
  allowed(c,a,s,"assignee_not_on_shift");
  return s;
 }
 /** Without a verified shift the step goes on only while the hospital allows it; the database checks the row against the same rule (V1455). */
 private static void allowed(Connection c,TrustedAccessContext a,ShiftAuthority.Standing s,String refusal) throws SQLException {
  if(s.shiftId()!=null||WorkflowRules.on(c,a,WorkflowRule.NURSING_TASK_WITHOUT_VERIFIED_SHIFT))return;
  throw new Refused("ROSTER_UNREADABLE".equals(s.check())?"shift_authority_unavailable":refusal);
 }
 private static boolean has(TrustedAccessContext a,String capability){return a.capabilities().contains(capability);}
 /** The desk works on its own tasks: which ones those are is decided by {@link #requireDeskTask}. */
 private static boolean deskOnly(TrustedAccessContext a){return has(a,DESK)&&!has(a,"nursing_task:perform");}
 /**
  * The rule behind {@link #DESK}, on the locked row: a task of a department (no patient, no stay), neither critical nor marked for
  * independent verification, that is assigned to the caller, or that nobody holds yet and that belongs to reception. Reception's tasks are
  * those of the ward and kind the hospital named (m01.reception.defaultTaskWard and defaultTaskKind); until both are named there is no
  * reception department to go by, and only a task the caller added is theirs to start.
  */
 private static void requireDeskTask(Connection c,TrustedAccessContext a,UUID taskId,T t) throws SQLException {
  if(t.patient()!=null||t.encounter()!=null||t.requiresVerification())throw new Refused("not_desk_task");
  String kind;
  try(PreparedStatement s=c.prepareStatement("SELECT category_code,is_critical FROM nursing_tasks WHERE task_id=?")){
   s.setQueryTimeout(5);s.setObject(1,taskId);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");kind=r.getString(1);if(r.getBoolean(2))throw new Refused("not_desk_task");}
  }
  if(a.actorId().equals(t.assignedTo()))return;
  if(t.assignedTo()!=null)throw new Refused("not_assignee");
  var own=ReceptionTaskDefaults.department(c);
  if(!(own.isPresent()?own.get().holds(t.ward(),kind):a.actorId().equals(t.createdBy())))throw new Refused("not_desk_task");
 }
 /** Ward existence and scope through the M04 read contract (bed:read); M10 never reads the M04 tables itself. */
 private void requireWard(TrustedAccessContext a,UUID ward){
  try{beds.bedsOfWard(a,ward);}
  catch(BedOccupancyJdbc.Refused r){throw new Refused(r.code().equals("permission_denied")?"permission_denied":r.code().equals("not_found")?"invalid_ward":"unavailable");}
 }
 static void bump(Connection c,String setSql,long expectedVersion,UUID id,Object... binds) throws SQLException {
  Object[] all=Arrays.copyOf(binds,binds.length+2);all[binds.length]=id;all[binds.length+1]=expectedVersion;
  if(NursingDb.exec(c,"UPDATE nursing_tasks SET "+setSql+",version=version+1 WHERE task_id=? AND version=?",all)!=1)throw new Refused("version_conflict");
 }

 public Result create(TrustedAccessContext a,UUID command,Create in,Instant now){
  if(in==null)throw new Refused("invalid_task");
  boolean ward=in.wardLevel();
  // a patient task needs the clinical create (and assign) permission; a ward task may instead be directed with nursing_task:ward_assign
  if(ward){if(!has(a,"nursing_task:create")&&!has(a,WARD_ASSIGN)&&!has(a,DESK))throw new Refused("permission_denied");}
  else NursingDb.need(a,"nursing_task:create");
  if(in.assignee()!=null&&!has(a,"nursing_task:assign")&&!(ward&&has(a,WARD_ASSIGN)))throw new Refused("permission_denied");
  if(in.category()==null||in.dueAt()==null||in.description()==null||in.description().isBlank()||in.description().length()>500||!PRIORITY.contains(in.priority()))throw new Refused("invalid_task");
  if(ward?(in.ward()==null||in.encounter()!=null||in.carePlanId()!=null):(in.encounter()==null||in.ward()!=null))throw new Refused("invalid_task");
  if(in.instructions()!=null&&(in.instructions().isBlank()||in.instructions().length()>2000))throw new Refused("invalid_instructions");
  boolean repeating=in.repeatInterval()!=null;
  if(repeating!=((in.repeatTotal()!=null))||(repeating&&(!REPEAT_INTERVALS.contains(in.repeatInterval())||in.repeatTotal()<2||in.repeatTotal()>366)))throw new Refused("invalid_task");
  final String instructions=in.instructions()==null?null:in.instructions().strip();
  final Instant due=in.dueAt().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  // V1159: the desk permission alone adds reception's own tasks only (never assigned to somebody else: refused above)
  final boolean desk=!has(a,"nursing_task:create")&&!has(a,WARD_ASSIGN);
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT task_id,encounter_id,patient_id,category_system,category_code,description,due_at,ward_id,instructions,repeat_interval_code,repeat_total FROM nursing_tasks WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!Objects.equals(in.encounter(),r.getObject(2,UUID.class))||!Objects.equals(in.patient(),r.getObject(3,UUID.class))||!in.category().system().equals(r.getString(4))||!in.category().code().equals(r.getString(5))
        ||!in.description().strip().equals(r.getString(6))||!due.equals(NursingDb.ts(r,7))||!Objects.equals(in.ward(),r.getObject(8,UUID.class))||!Objects.equals(instructions,r.getString(9))||!Objects.equals(repeating?in.repeatInterval():null,r.getString(10))||!Objects.equals(repeating?in.repeatTotal():null,r.getObject(11,Integer.class)))throw new Refused("command_id_reused");
     return now(c,r.getObject(1,UUID.class),true);
    }}
   }
   if(ward){
    var own=desk?ReceptionTaskDefaults.department(c):Optional.<ReceptionTaskDefaults.Department>empty();
    if(own.isPresent()){if(!own.get().holds(in.ward(),in.category().code()))throw new Refused("not_desk_task");} // the named ward needs no bed:read; its foreign key proves it exists
    else requireWard(a,in.ward());
   }
   else{
    context.requireInpatient(a,in.encounter(),in.patient());
    NursingDb.checkPatient(c,a,in.patient());
   }
   NursingPolicyJdbc.Active pol=NursingPolicyJdbc.active(c,in.category().system(),in.category().code()).orElseThrow(()->new Refused("no_active_policy"));
   if(desk&&(pol.critical()||pol.requiresVerification()))throw new Refused("not_desk_task");
   if(in.carePlanId()!=null){
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id,status FROM nursing_care_plans WHERE plan_id=? FOR SHARE")){
     s.setQueryTimeout(5);s.setObject(1,in.carePlanId());
     try(ResultSet r=s.executeQuery()){
      if(!r.next())throw new Refused("invalid_care_plan");
      if(!in.patient().equals(r.getObject(1,UUID.class))||!in.encounter().equals(r.getObject(2,UUID.class))||!Set.of("ACTIVE","REVISED").contains(r.getString(3)))throw new Refused("invalid_care_plan");
     }
    }
   }
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_tasks (tenant_id,facility_id,task_id,command_id,patient_id,encounter_id,care_plan_id,category_system,category_code,category_display,description,priority,status,due_at,policy_id,policy_version,grace_seconds,is_critical,requires_verification,escalate_after_seconds,version,authorization_ref,created_by,created_at,ward_id,instructions,series_id,repeat_interval_code,repeat_total,repeat_index) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'PLANNED',?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,in.patient(),in.encounter(),in.carePlanId(),in.category().system(),in.category().code(),in.category().display().strip(),in.description().strip(),in.priority(),due,
    pol.policyId(),pol.version(),pol.graceSeconds(),pol.critical(),pol.requiresVerification(),pol.escalateAfterSeconds(),authRef,a.actorId(),now,in.ward(),instructions,repeating?id:null,repeating?in.repeatInterval():null,repeating?in.repeatTotal():null,1);
   UUID created=UUID.randomUUID();event(c,a,id,created,"CREATED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",id,1,"nursing_task.created",command,authRef,"\"categoryCode\":"+NursingJson.quote(in.category().code())+(ward?",\"wardLevel\":true":""));
   if(in.assignee()==null)return new Result(id,"PLANNED",1,false);
   // created and assigned in ONE transaction: a refused assignment leaves no half-made task behind
   var shift=assigneeShift(c,a,in.assignee(),now,due);
   bump(c,"status='ASSIGNED',assigned_to=?,assigned_by=?,assigned_at=?,assignment_shift_id=?,assignment_shift_check=?",1,id,in.assignee(),a.actorId(),now,shift.shiftId(),shift.check());
   event(c,a,id,UUID.randomUUID(),"ASSIGNED",now,shift.shiftId(),in.assignee(),null);
   NursingDb.outbox(c,a,"nursing_task",id,2,"nursing_task.assigned",command,authRef,null);
   return new Result(id,"ASSIGNED",2,false);
  });
 }

 public Result assign(TrustedAccessContext a,UUID command,UUID taskId,UUID assignee,long expectedVersion,Instant now){
  if(!has(a,"nursing_task:assign")&&!has(a,WARD_ASSIGN))throw new Refused("permission_denied");
  if(assignee==null)throw new Refused("invalid_task");
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   // nursing_task:ward_assign reaches ward tasks only; a patient task always needs nursing_task:assign
   if(t.patient()!=null&&!has(a,"nursing_task:assign"))throw new Refused("permission_denied");
   if(replayed(c,command,taskId,Set.of("ASSIGNED","REASSIGNED")))return now(c,taskId,true);
   if(!Set.of("PLANNED","ASSIGNED").contains(t.status()))throw new Refused("task_state");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   var shift=assigneeShift(c,a,assignee,now,t.dueAt());
   boolean re="ASSIGNED".equals(t.status());
   // a reassignment to ANOTHER nurse clears the acceptance; the same nurse keeps it
   bump(c,"status='ASSIGNED',assigned_to=?,assigned_by=?,assigned_at=?,assignment_shift_id=?,assignment_shift_check=?,accepted_by=CASE WHEN assigned_to IS NOT DISTINCT FROM ?::uuid THEN accepted_by END,accepted_at=CASE WHEN assigned_to IS NOT DISTINCT FROM ?::uuid THEN accepted_at END",
    expectedVersion,taskId,assignee,a.actorId(),now,shift.shiftId(),shift.check(),assignee,assignee);
   event(c,a,taskId,command,re?"REASSIGNED":"ASSIGNED",now,shift.shiftId(),assignee,null);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,re?"nursing_task.reassigned":"nursing_task.assigned",command,authRef,null);
   return new Result(taskId,"ASSIGNED",expectedVersion+1,false);
  });
 }

 /**
  * The assigned nurse accepts the task (set once per assignment). Acceptance is an acknowledgement, so no shift is needed to give it.
  * V1159: the desk permission starts a reception task nobody holds: it is given to the caller (whose shift is checked like any
  * assignee's) and accepted in one transaction, so the version advances by two.
  */
 public Result accept(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,Instant now){
  if(!has(a,"nursing_task:perform")&&!has(a,DESK))throw new Refused("permission_denied");
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("ACCEPTED")))return now(c,taskId,true);
   boolean claim="PLANNED".equals(t.status())&&has(a,DESK);
   if(claim||deskOnly(a))requireDeskTask(c,a,taskId,t);
   if(claim){
    if(t.version()!=expectedVersion)throw new Refused("version_conflict");
    var shift=ownShift(a.actorId(),now);allowed(c,a,shift,"not_on_shift");
    bump(c,"status='ASSIGNED',assigned_to=?,assigned_by=?,assigned_at=?,assignment_shift_id=?,assignment_shift_check=?",expectedVersion,taskId,a.actorId(),a.actorId(),now,shift.shiftId(),shift.check());
    event(c,a,taskId,UUID.randomUUID(),"ASSIGNED",now,shift.shiftId(),a.actorId(),null);
    NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.assigned",command,authRef,null);
    bump(c,"accepted_by=?,accepted_at=?",expectedVersion+1,taskId,a.actorId(),now);
    event(c,a,taskId,command,"ACCEPTED",now,null,null,null);
    NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+2,"nursing_task.accepted",command,authRef,null);
    return new Result(taskId,"ASSIGNED",expectedVersion+2,false);
   }
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(t.acceptedBy()!=null)throw new Refused("already_accepted");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   bump(c,"accepted_by=?,accepted_at=?",expectedVersion,taskId,a.actorId(),now);
   event(c,a,taskId,command,"ACCEPTED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.accepted",command,authRef,null);
   return new Result(taskId,"ASSIGNED",expectedVersion+1,false);
  });
 }

 /** The open tasks this person holds for one stay, the soonest due first: at most the 50 a handover may name. */
 static List<UUID> openOf(Connection c,UUID holder,UUID encounter,UUID patient) throws SQLException {
  List<UUID> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT task_id FROM nursing_tasks WHERE encounter_id=? AND patient_id=? AND assigned_to=? AND status='ASSIGNED' ORDER BY due_at,task_id LIMIT 50")){
   s.setQueryTimeout(5);s.setObject(1,encounter);s.setObject(2,patient);s.setObject(3,holder);
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
  }
  return out;
 }
 /**
  * Handover transfer (called by NursingHandoverJdbc inside the acknowledging transaction): every listed task still ASSIGNED to the sender
  * moves to the receiving nurse, who is recorded as having accepted it (she acknowledged the handover that names it). Tasks that are no
  * longer open, unassigned or held by somebody else are left as they are. Without a verified shift of the receiver none is recorded: the sender's
  * shift is not theirs, and the handover itself says what the roster answered. Returns the ids that moved.
  */
 static List<UUID> transferOnHandover(Connection c,TrustedAccessContext receiver,UUID handoverId,UUID decisionCommand,UUID sender,UUID patient,List<UUID> taskIds,UUID receiverShift,Instant now,String authRef) throws SQLException {
  List<UUID> moved=new ArrayList<>();
  for(UUID id:taskIds){
   T t;
   try{t=lock(c,id);}catch(Refused r){continue;}
   if(!"ASSIGNED".equals(t.status())||!sender.equals(t.assignedTo())||!patient.equals(t.patient()))continue;
   if(NursingDb.exec(c,"UPDATE nursing_tasks SET assigned_to=?,assigned_at=?,assignment_shift_id=?,assignment_shift_check=NULL,accepted_by=?,accepted_at=?,handover_id=?,version=version+1 WHERE task_id=? AND version=?",
     receiver.actorId(),now,receiverShift,receiver.actorId(),now,handoverId,id,t.version())!=1)throw new Refused("version_conflict");
   UUID cmd=UUID.nameUUIDFromBytes((decisionCommand+":"+id).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   int seq;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(seq),0)+1 FROM nursing_task_events WHERE task_id=?")){s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){r.next();seq=r.getInt(1);}}
   NursingDb.exec(c,"INSERT INTO nursing_task_events (tenant_id,facility_id,task_id,seq,command_id,event_type,actor_id,occurred_at,shift_id,target_actor_id,reason_code,authorization_ref) VALUES (?,?,?,?,?,'HANDED_OVER',?,?,?,?,NULL,?)",
    receiver.tenantId(),receiver.facilityId(),id,seq,cmd,receiver.actorId(),now,receiverShift,receiver.actorId(),authRef);
   NursingDb.outbox(c,receiver,"nursing_task",id,t.version()+1,"nursing_task.handed_over",cmd,authRef,"\"handoverId\":"+NursingJson.quote(handoverId.toString()));
   moved.add(id);
  }
  return moved;
 }

 /** Record that the task was performed. Only the assignee. */
 public Result perform(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,String note,Instant now){
  if(!has(a,"nursing_task:perform")&&!has(a,DESK))throw new Refused("permission_denied");
  if(note!=null&&(note.isBlank()||note.length()>500))throw new Refused("invalid_note");
  var shift=ownShift(a.actorId(),now);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("PERFORMED")))return now(c,taskId,true);
   if(deskOnly(a))requireDeskTask(c,a,taskId,t);
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   allowed(c,a,shift,"not_on_shift");
   bump(c,"status='PERFORMED',outcome_by=?,outcome_at=?,outcome_shift_id=?,outcome_shift_check=?,outcome_note=?",expectedVersion,taskId,a.actorId(),now,shift.shiftId(),shift.check(),note==null?null:note.strip());
   event(c,a,taskId,command,"PERFORMED",now,shift.shiftId(),null,null);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.performed",command,authRef,null);
   spawnNext(c,a,command,t,taskId,shift,now);
   return new Result(taskId,"PERFORMED",expectedVersion+1,false);
  });
 }

 /** Exception path: the assignee records that the task was not done, with a machine reason code (the reason set is configuration, not shipped).
  * One round of a repeating task that could not be done does not end the others: the next round is made, as after a skipped one. "Stop repeating" and cancelling end the series. */
 public Result notDone(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,String reasonCode,String note,Instant now){
  NursingDb.need(a,"nursing_task:perform");NursingDb.reason(reasonCode);
  if(note!=null&&(note.isBlank()||note.length()>500))throw new Refused("invalid_note");
  var shift=ownShift(a.actorId(),now);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("NOT_DONE")))return now(c,taskId,true);
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   allowed(c,a,shift,"not_on_shift");
   bump(c,"status='NOT_DONE',outcome_by=?,outcome_at=?,outcome_shift_id=?,outcome_shift_check=?,outcome_note=?,exception_reason_code=?",expectedVersion,taskId,a.actorId(),now,shift.shiftId(),shift.check(),note==null?null:note.strip(),reasonCode);
   event(c,a,taskId,command,"NOT_DONE",now,shift.shiftId(),null,reasonCode);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.not_done",command,authRef,null);
   spawnNext(c,a,command,t,taskId,shift,now);
   return new Result(taskId,"NOT_DONE",expectedVersion+1,false);
  });
 }

 /** Independent verification, only for tasks whose governed policy marks it; the verifier differs from the performer unless the hospital lets one person do both (V1660). */
 public Result verify(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,Instant now){
  NursingDb.need(a,"nursing_task:verify");
  var shift=ownShift(a.actorId(),now);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("VERIFIED")))return now(c,taskId,true);
   if(!"PERFORMED".equals(t.status()))throw new Refused("task_state");
   if(!t.requiresVerification())throw new Refused("verification_not_required");
   if(a.actorId().equals(t.outcomeBy())&&org.medicuria.workflowrules.WorkflowRules.on(c,a,org.medicuria.workflowrules.WorkflowRule.NURSING_TASK_VERIFICATION_SECOND_PERSON))throw new Refused("independent_verification_required");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   allowed(c,a,shift,"not_on_shift");
   bump(c,"status='REVIEWED',verified_by=?,verified_at=?",expectedVersion,taskId,a.actorId(),now);
   event(c,a,taskId,command,"VERIFIED",now,shift.shiftId(),null,null);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.verified",command,authRef,null);
   return new Result(taskId,"REVIEWED",expectedVersion+1,false);
  });
 }

 /**
  * V1147 reopen: moves a PERFORMED task back to ASSIGNED (same nurse) so it shows as open again, e.g. ticked by mistake.
  * Allowed for the nurse who recorded the outcome (nursing_task:perform) or a supervisor holding nursing_task:cancel.
  * A REVIEWED (independently verified) task, or any other state, is refused with task_state (409). The reason (1-500 chars)
  * is required and goes on the REOPENED ledger event; the earlier PERFORMED event stays on the append-only ledger.
  * Idempotent on commandId like the sibling commands; audit event and outbox row are written in the same transaction.
  * V1159: the desk permission reopens the caller's own reception task under the same setting, and the acceptance is cleared with the
  * outcome, so the task is To do again as drawn. A nurse's reopened task stays accepted, as before.
  */
 public Result reopen(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,String reason,Instant now){
  if(!has(a,"nursing_task:perform")&&!has(a,"nursing_task:cancel")&&!has(a,DESK))throw new Refused("permission_denied");
  if(reason==null||reason.isBlank()||reason.strip().length()>500)throw new Refused("invalid_reason");
  String why=reason.strip();
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("REOPENED")))return now(c,taskId,true);
   boolean desk=deskOnly(a)&&!has(a,"nursing_task:cancel");
   if(desk)requireDeskTask(c,a,taskId,t);
   if(!"PERFORMED".equals(t.status()))throw new Refused("task_state");
   // V1153: facility setting m10.taskReopen.allowedBy decides who may take a recorded outcome back
   String rule=NursingTaskReopenSettings.rule(c,a);
   boolean author=a.actorId().equals(t.outcomeBy()),supervisor=has(a,"nursing_task:cancel");
   boolean allowed=switch(rule){
    case "OUTCOME_AUTHOR_ONLY"->author;
    case "SUPERVISOR_ONLY"->supervisor;
    case "DISABLED"->false;
    default->author||supervisor; // OUTCOME_AUTHOR_OR_SUPERVISOR (install default, the V1147 behaviour)
   };
   if("DISABLED".equals(rule))throw new Refused("reopen_disabled");
   if(!allowed)throw new Refused("permission_denied");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   // the rule applied is stamped on the row; the V1153 database guard refuses a stamp that is not the rule in force
   bump(c,"status='ASSIGNED',outcome_by=NULL,outcome_at=NULL,outcome_shift_id=NULL,outcome_note=NULL,reopen_rule=?"+(desk?",accepted_by=NULL,accepted_at=NULL":""),expectedVersion,taskId,rule);
   eventNote(c,a,taskId,command,"REOPENED",now,null,null,null,why);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.reopened",command,authRef,null);
   return new Result(taskId,"ASSIGNED",expectedVersion+1,false);
  });
 }

 public Result cancel(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_task:cancel");NursingDb.reason(reasonCode);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("CANCELLED")))return now(c,taskId,true);
   if(!Set.of("PLANNED","ASSIGNED").contains(t.status()))throw new Refused("task_state");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   bump(c,"status='CANCELLED',cancelled_by=?,cancelled_at=?,cancel_reason_code=?",expectedVersion,taskId,a.actorId(),now,reasonCode);
   event(c,a,taskId,command,"CANCELLED",now,null,null,reasonCode);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.cancelled",command,authRef,null);
   return new Result(taskId,"CANCELLED",expectedVersion+1,false);
  });
 }

 /** Creates the next occurrence of a repeating task in the performer's transaction (drawn "How often /
  *  Number of times"): same assignee, patient/visit and governed policy snapshot, due one interval after
  *  this occurrence. The deterministic derived command id plus the series+index existence check make a
  *  replayed perform harmless. The assignee shift is not re-checked for a future occurrence: the task
  *  still needs accepting when its shift comes. An occurrence assigned without a verified shift takes the one of the
  *  assignee who has just recorded it (holder; null for a department task), so that a series begun before the hospital
  *  asked for a shift can go on. */
 void spawnNext(Connection c,TrustedAccessContext a,UUID command,T t,UUID taskId,ShiftAuthority.Standing holder,Instant now) throws SQLException {
  if(t.repeatInterval==null||t.repeatStopped||t.repeatTotal==null||t.repeatIndex>=t.repeatTotal)return;
  UUID series=t.seriesId!=null?t.seriesId:taskId;
  try(PreparedStatement s=c.prepareStatement("SELECT task_id FROM nursing_tasks WHERE series_id=? AND repeat_index=?")){
   s.setQueryTimeout(5);s.setObject(1,series);s.setInt(2,t.repeatIndex+1);
   try(ResultSet r=s.executeQuery()){if(r.next())return;}
  }
  java.sql.Timestamp dueTs;UUID patient=null,encounter=null,carePlan=null,policy=null,ward=null,assignedTo=null,assignedBy=null,assignShift=null,assignedStaff=null;
  String catSys=null,catCode=null,catDisp=null,description=null,priority=null,instructions=null;
  Integer polVer=null;long grace=0;Long escAfter=null;boolean critical=false,requiresVerification=false;java.sql.Timestamp assignedAt=null;
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id,care_plan_id,category_system,category_code,category_display,description,priority,policy_id,policy_version,grace_seconds,is_critical,requires_verification,escalate_after_seconds,instructions,ward_id,assigned_to,assigned_by,assigned_at,assignment_shift_id,assigned_staff_id FROM nursing_tasks WHERE task_id=?")){
   s.setQueryTimeout(5);s.setObject(1,taskId);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return;
    patient=r.getObject(1,UUID.class);encounter=r.getObject(2,UUID.class);carePlan=r.getObject(3,UUID.class);
    catSys=r.getString(4);catCode=r.getString(5);catDisp=r.getString(6);description=r.getString(7);priority=r.getString(8);
    policy=r.getObject(9,UUID.class);polVer=r.getObject(10,Integer.class);grace=r.getLong(11);critical=r.getBoolean(12);requiresVerification=r.getBoolean(13);escAfter=r.getObject(14)==null?null:r.getLong(14);
    instructions=r.getString(15);ward=r.getObject(16,UUID.class);assignedTo=r.getObject(17,UUID.class);assignedBy=r.getObject(18,UUID.class);assignedAt=r.getTimestamp(19);assignShift=r.getObject(20,UUID.class);assignedStaff=r.getObject(21,UUID.class);
   }
  }
  UUID nextId=UUID.randomUUID();
  UUID nextCommand=UUID.nameUUIDFromBytes((command+"|repeat|"+(t.repeatIndex+1)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  Instant nextDue=t.dueAt.plus(repeatGap(t.repeatInterval));
  boolean assigned=assignedTo!=null;
  if(assignShift==null&&holder!=null)assignShift=holder.shiftId();
  String assignCheck=assignShift!=null?"VERIFIED":holder==null?null:holder.check();
  NursingDb.exec(c,"INSERT INTO nursing_tasks (tenant_id,facility_id,task_id,command_id,patient_id,encounter_id,care_plan_id,category_system,category_code,category_display,description,priority,status,due_at,policy_id,policy_version,grace_seconds,is_critical,requires_verification,escalate_after_seconds,version,authorization_ref,created_by,created_at,ward_id,instructions,series_id,repeat_interval_code,repeat_total,repeat_index,assigned_to,assigned_by,assigned_at,assignment_shift_id,department_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'PLANNED',?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),nextId,nextCommand,patient,encounter,carePlan,catSys,catCode,catDisp,description,priority,nextDue,
   policy,polVer,grace,critical,requiresVerification,escAfter,authRef,a.actorId(),now,ward,instructions,series,t.repeatInterval,t.repeatTotal,t.repeatIndex+1,null,null,null,null,t.department);
  event(c,a,nextId,nextCommand,"CREATED",now,null,null,null);
  // inserted PLANNED (R082 m10_task_insert admits only PLANNED rows) and assigned in the same transaction, as create() does
  if(assigned)bump(c,"status='ASSIGNED',assigned_to=?,assigned_by=?,assigned_at=?,assignment_shift_id=?,assignment_shift_check=?,assigned_staff_id=?",1,nextId,assignedTo,assignedBy,assignedAt,assignShift,assignCheck,assignedStaff);
  NursingDb.outbox(c,a,"nursing_task",nextId,1,"nursing_task.created",nextCommand,authRef,"\"categoryCode\":"+NursingJson.quote(catCode));
  if(assigned){
   event(c,a,nextId,UUID.randomUUID(),"ASSIGNED",now,assignShift,assignedTo,null);
   NursingDb.outbox(c,a,"nursing_task",nextId,2,"nursing_task.assigned",nextCommand,authRef,null);
  }
 }

 /** V600 "Skip this round": the assignee skips the current round of a repeating series with a reason (and an optional
  *  note). The occurrence ends NOT_DONE with that reason, the ledger keeps a ROUND_SKIPPED event, and the next round is
  *  created in the same transaction, so the series carries on. Same shift and assignee rules as recording an outcome. */
 public Result skipRound(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,String reasonCode,String note,Instant now){
  NursingDb.need(a,"nursing_task:perform");NursingDb.reason(reasonCode);
  if(note!=null&&(note.isBlank()||note.length()>500))throw new Refused("invalid_note");
  var shift=ownShift(a.actorId(),now);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("ROUND_SKIPPED")))return now(c,taskId,true);
   if(t.repeatInterval==null)throw new Refused("not_repeating");
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   String n=note==null?null:note.strip();
   allowed(c,a,shift,"not_on_shift");
   bump(c,"status='NOT_DONE',outcome_by=?,outcome_at=?,outcome_shift_id=?,outcome_shift_check=?,outcome_note=?,exception_reason_code=?",expectedVersion,taskId,a.actorId(),now,shift.shiftId(),shift.check(),n,reasonCode);
   eventNote(c,a,taskId,command,"ROUND_SKIPPED",now,shift.shiftId(),null,reasonCode,n);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.round_skipped",command,authRef,null);
   spawnNext(c,a,command,t,taskId,shift,now);
   return new Result(taskId,"NOT_DONE",expectedVersion+1,false);
  });
 }

 /** V600 "Every round": every occurrence of the task's series, first to last, with who recorded it, when, the result,
  *  the reason and note, and whether it was skipped. A one-off task lists itself. Visibility is the task read's own. */
 public Map<String,Object> rounds(TrustedAccessContext a,UUID taskId){
  get(a,taskId);
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   UUID series=t.seriesId!=null?t.seriesId:taskId;
   List<Object> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT k.task_id,k.repeat_index,k.due_at,k.status,k.outcome_by,k.outcome_at,k.exception_reason_code,k.outcome_note,k.verified_by,k.verified_at,"
     +"EXISTS(SELECT 1 FROM nursing_task_events e WHERE e.task_id=k.task_id AND e.event_type='ROUND_SKIPPED'),k.assigned_to "
     +"FROM nursing_tasks k WHERE (k.series_id=? OR k.task_id=?) ORDER BY k.repeat_index,k.due_at LIMIT 400")){
    s.setQueryTimeout(5);s.setObject(1,series);s.setObject(2,series);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("taskId",r.getString(1));m.put("round",r.getInt(2));m.put("dueAt",NursingDb.iso(r,3));m.put("status",r.getString(4));
     m.put("doneBy",r.getString(5));m.put("doneAt",NursingDb.iso(r,6));m.put("reasonCode",r.getString(7));m.put("note",r.getString(8));
     m.put("verifiedBy",r.getString(9));m.put("verifiedAt",NursingDb.iso(r,10));m.put("skipped",r.getBoolean(11));m.put("assignedTo",r.getString(12));
     items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("seriesId",t.repeatInterval==null?null:series.toString());out.put("repeatInterval",t.repeatInterval);out.put("repeatTotal",t.repeatTotal);out.put("repeatStopped",t.repeatStopped);out.put("rounds",items);
   return out;
  });
 }

 /** Stops a repeating series (drawn "Stop repeating"): future occurrences are no longer created; the current task keeps its state. */
 public Result stopRepeating(TrustedAccessContext a,UUID command,UUID taskId,long expectedVersion,Instant now){
  NursingDb.need(a,"nursing_task:cancel");
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("REPEAT_STOPPED")))return now(c,taskId,true);
   if(t.repeatInterval==null)throw new Refused("not_repeating");
   if(t.version()!=expectedVersion)throw new Refused("version_conflict");
   UUID series=t.seriesId!=null?t.seriesId:taskId;
   bump(c,"repeat_stopped=true",expectedVersion,taskId);
   NursingDb.exec(c,"UPDATE nursing_tasks SET repeat_stopped=true WHERE series_id=? AND task_id<>?",series,taskId);
   event(c,a,taskId,command,"REPEAT_STOPPED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",taskId,expectedVersion+1,"nursing_task.repeat_stopped",command,authRef,null);
   return new Result(taskId,t.status(),expectedVersion+1,false);
  });
 }

 /** Adds a comment to the task's event log (drawn "Comments"): the assignee, the creator, or a ward-task director. */
 public Result addComment(TrustedAccessContext a,UUID command,UUID taskId,String body,Instant now){
  if(body==null||body.isBlank()||body.length()>1000)throw new Refused("invalid_comment");
  String note=body.strip();
  return NursingDb.tx(connections,c->{
   T t=lock(c,taskId);
   if(replayed(c,command,taskId,Set.of("COMMENT")))return now(c,taskId,true);
   boolean allowed=a.actorId().equals(t.assignedTo)||a.actorId().equals(t.createdBy)||has(a,WARD_ASSIGN);
   if(!allowed)throw new Refused("permission_denied");
   UUID shift=null;
   try{shift=shifts.covering(a.actorId(),now).map(s->s.shiftId()).orElse(null);}catch(RuntimeException ignored){shift=null;}
   eventNote(c,a,taskId,command,"COMMENT",now,shift,null,null,note);
   return new Result(taskId,t.status(),t.version(),false);
  });
 }

 /** The task's comments, oldest first (visibility is the task read's own). */
 public Map<String,Object> comments(TrustedAccessContext a,UUID taskId){
  get(a,taskId);
  return NursingDb.tx(connections,c->{
   List<Object> items=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT seq,actor_id,occurred_at,note FROM nursing_task_events WHERE task_id=? AND event_type='COMMENT' ORDER BY seq")){
    s.setQueryTimeout(5);s.setObject(1,taskId);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("seq",r.getInt(1));m.put("actorId",r.getString(2));m.put("at",NursingDb.iso(r,3));m.put("body",r.getString(4));items.add(m);
    }}
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);return out;
  });
 }

 /**
  * Escalation sweep: critical tasks still open past due + grace + escalation delay (all from the snapshotted governed policy, evaluated on the
  * DATABASE clock) get a set-once escalated_at and ONE outbox event, which {@link NursingTaskReminderRelay} brings to the people it names
  * ({@link #toTell}). SKIP LOCKED makes concurrent sweeps disjoint. Returns the task ids.
  * Left out, so that real alerts are not buried: tasks of a stay that has ended (nobody can do them any more; the end of a stay does not cancel them) and
  * tasks whose alert moment passed longer ago than m10.tasks.overdueAlertHours. Both stay on the lists as overdue.
  */
 public List<UUID> escalateOverdue(TrustedAccessContext a,int limit,Instant now){
  NursingDb.need(a,"nursing_task:escalate");
  if(limit<1||limit>200)throw new Refused("invalid_limit");
  Map<UUID,Boolean> working=new HashMap<>();
  return NursingDb.tx(connections,c->{
   int hours=(Integer)NursingTaskReminders.view(c,a).get("overdueAlertHours");
   List<Object[]> due=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT t.task_id,t.category_code,t.due_at,t.version,t.ward_id,t.patient_id,COALESCE(t.assigned_by,t.created_by) FROM nursing_tasks t WHERE t.status IN ('PLANNED','ASSIGNED') AND t.is_critical AND t.escalated_at IS NULL "
     +"AND clock_timestamp() > t.due_at + make_interval(secs => t.grace_seconds + t.escalate_after_seconds) "
     +"AND clock_timestamp() <= t.due_at + make_interval(hours => ?, secs => t.grace_seconds + t.escalate_after_seconds) "
     +"AND NOT "+StayReads.ended("t")+" ORDER BY t.due_at,t.task_id LIMIT ? FOR UPDATE OF t SKIP LOCKED")){
    s.setQueryTimeout(5);s.setInt(1,hours);s.setInt(2,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())due.add(new Object[]{r.getObject(1,UUID.class),r.getString(2),NursingDb.ts(r,3),r.getLong(4),r.getObject(5,UUID.class),r.getObject(6,UUID.class),r.getObject(7,UUID.class)});}
   }
   List<UUID> out=new ArrayList<>();
   for(Object[] d:due){
    UUID id=(UUID)d[0];long v=(Long)d[3];
    String people=toTell(c,a,(UUID)d[4],(UUID)d[5],(UUID)d[6],now,working).stream().map(p->NursingJson.quote(p.toString())).collect(java.util.stream.Collectors.joining(","));
    bump(c,"escalated_at=?",v,id,now);
    event(c,a,id,UUID.randomUUID(),"ESCALATED",now,null,null,null);
    NursingDb.outbox(c,a,"nursing_task",id,v+1,"nursing_task.escalation_required",UUID.randomUUID(),authRef,
     "\"taskId\":"+NursingJson.quote(id.toString())+",\"categoryCode\":"+NursingJson.quote((String)d[1])+",\"dueAt\":"+NursingJson.quote(((Instant)d[2]).toString())+",\"recipientIds\":["+people+"]");
    out.add(id);
   }
   return out;
  });
 }
 /**
  * Who hears that a critical task was not done: the head nurse on duty (who planned a shift running now on the ward and is at work). When there is none, or
  * the roster cannot say so, the nurses of the ward and the person who gave the task: too many people is better than nobody.
  */
 private Set<UUID> toTell(Connection c,TrustedAccessContext a,UUID ward,UUID patient,UUID giver,Instant now,Map<UUID,Boolean> working)throws SQLException{
  var running=WardShiftReads.running(c,a.tenantId(),a.facilityId(),ward,patient,now);
  Set<UUID> nurses=new LinkedHashSet<>(),heads=new LinkedHashSet<>();
  for(var s:running)nurses.add(s.nurse());
  for(var s:running)if(nurses.contains(s.plannedBy())||working.computeIfAbsent(s.plannedBy(),p->"VERIFIED".equals(shifts.standing(p,now).check())))heads.add(s.plannedBy());
  if(!heads.isEmpty())return heads;
  nurses.add(giver);
  return nurses;
 }

 // ---- reads ----
 static Map<String,Object> row(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("taskId",r.getString(1));m.put("resourceType","Task");m.put("encounterId",r.getString(2));m.put("patientId",r.getString(3));m.put("categorySystem",r.getString(4));m.put("categoryCode",r.getString(5));m.put("categoryDisplay",r.getString(6));
  m.put("description",r.getString(7));m.put("priority",r.getString(8));m.put("status",r.getString(9));m.put("dueAt",NursingDb.iso(r,10));m.put("graceSeconds",r.getInt(11));m.put("critical",r.getBoolean(12));m.put("requiresVerification",r.getBoolean(13));
  m.put("assignedTo",r.getString(14));m.put("version",r.getLong(15));m.put("escalatedAt",NursingDb.iso(r,16));
  boolean overdue=r.getBoolean(17);m.put("overdue",overdue);m.put("overdueSeconds",overdue?r.getLong(18):null);
  m.put("verificationPending","PERFORMED".equals(r.getString(9))&&r.getBoolean(13));
  m.put("wardId",r.getString(19));m.put("instructions",r.getString(20));m.put("assignedBy",r.getString(21));m.put("assignedAt",NursingDb.iso(r,22));
  m.put("acceptedBy",r.getString(23));m.put("acceptedAt",NursingDb.iso(r,24));m.put("outcomeBy",r.getString(25));m.put("outcomeAt",NursingDb.iso(r,26));
  m.put("exceptionReasonCode",r.getString(27));m.put("outcomeNote",r.getString(28));m.put("handoverId",r.getString(29));
  m.put("repeatInterval",r.getString(30));m.put("repeatTotal",r.getObject(31,Integer.class));m.put("repeatIndex",r.getInt(32));m.put("repeatStopped",r.getBoolean(33));m.put("seriesId",r.getString(34));
  m.put("remindedAt",NursingDb.iso(r,35)); // V613: when the automatic reminder went to the assignee (null until then)
  return m;
 }
 static final String COLS="task_id,encounter_id,patient_id,category_system,category_code,category_display,description,priority,status,due_at,grace_seconds,is_critical,requires_verification,assigned_to,version,escalated_at,"
  +"(status IN ('PLANNED','ASSIGNED') AND clock_timestamp() > due_at + make_interval(secs => grace_seconds)) AS overdue,"
  +"CASE WHEN status IN ('PLANNED','ASSIGNED') AND clock_timestamp() > due_at + make_interval(secs => grace_seconds) THEN floor(extract(epoch FROM clock_timestamp() - (due_at + make_interval(secs => grace_seconds))))::bigint END AS overdue_seconds,"
  +"ward_id,instructions,assigned_by,assigned_at,accepted_by,accepted_at,outcome_by,outcome_at,exception_reason_code,outcome_note,handover_id,repeat_interval_code,repeat_total,repeat_index,repeat_stopped,series_id,reminded_at";

 /** Ward worklist, assignee list or encounter list (M10-S01/S03): bounded keyset page ordered by due instant; overdue is computed on the database clock. */
 public Map<String,Object> worklist(TrustedAccessContext a,String view,UUID ward,UUID encounter,UUID assignedTo,UUID after,int limit){
  // V1159: the desk permission reads only the caller's own open tasks here, never a ward, stay or verification list
  boolean own=has(a,DESK)&&"open".equals(view)&&ward==null&&encounter==null&&a.actorId().equals(assignedTo);
  if(!own)NursingDb.need(a,"nursing_task:read");
  return list(a,view,ward,encounter,assignedTo,null,after,limit);
 }
 /**
  * The tasks the caller assigned (head of department / administrator view): every status, most recent due first, so the assigner sees who
  * accepted, did or did not do the work. A ward-task director (nursing_task:ward_assign) reads only this list.
  */
 public Map<String,Object> assignedByMe(TrustedAccessContext a,UUID after,int limit){
  if(!has(a,"nursing_task:read")&&!has(a,WARD_ASSIGN)&&!has(a,DESK))throw new Refused("permission_denied");
  return list(a,"assigned",null,null,null,a.actorId(),after,limit);
 }
 /**
  * V519: the tasks the caller completed (they recorded the outcome: status PERFORMED or REVIEWED
  * and outcome_by is the caller), most recent due first. Read only; the caller never names another actor.
  */
 public Map<String,Object> completedByMe(TrustedAccessContext a,UUID after,int limit){
  if(!has(a,DESK))NursingDb.need(a,"nursing_task:read");
  return list(a,"completed",null,null,null,null,after,limit,a.actorId());
 }
 /**
  * V1158: the tasks the caller created, whether or not somebody was named (a task added for a department has no assigner), every status,
  * most recent due first. Read only; the caller never names another actor.
  */
 public Map<String,Object> createdByMe(TrustedAccessContext a,UUID after,int limit){
  if(!has(a,DESK))NursingDb.need(a,"nursing_task:read");
  if(limit<1||limit>100)throw new Refused("invalid_filter");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> rows=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_tasks WHERE created_by=? AND department_id IS NULL"
     +(after==null?"":" AND (due_at,task_id) < (SELECT due_at,task_id FROM nursing_tasks WHERE task_id=?)")+" ORDER BY due_at DESC,task_id DESC LIMIT ?")){
    s.setQueryTimeout(5);int i=1;s.setObject(i++,a.actorId());if(after!=null)s.setObject(i++,after);s.setInt(i,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())rows.add(row(r));}
   }
   return page(rows,limit);
  });
 }
 /**
  * V1159: reception's own tasks that nobody has started, whoever added them, earliest due first: the ward and kind the hospital named for
  * reception, never a patient's, critical or verified task. Empty until the hospital has named both.
  */
 public Map<String,Object> deskTasks(TrustedAccessContext a,UUID after,int limit){
  if(!has(a,DESK))NursingDb.need(a,"nursing_task:read");
  if(limit<1||limit>100)throw new Refused("invalid_filter");
  return NursingDb.tx(connections,c->{
   var own=ReceptionTaskDefaults.department(c);
   if(own.isEmpty())return page(List.of(),limit);
   List<Map<String,Object>> rows=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_tasks WHERE status='PLANNED' AND patient_id IS NULL AND NOT is_critical AND NOT requires_verification AND ward_id=? AND category_code=?"
     +(after==null?"":" AND (due_at,task_id) > (SELECT due_at,task_id FROM nursing_tasks WHERE task_id=?)")+" ORDER BY due_at,task_id LIMIT ?")){
    s.setQueryTimeout(5);int i=1;s.setObject(i++,own.get().ward());s.setString(i++,own.get().kind());if(after!=null)s.setObject(i++,after);s.setInt(i,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())rows.add(row(r));}
   }
   return page(rows,limit);
  });
 }
 private Map<String,Object> list(TrustedAccessContext a,String view,UUID ward,UUID encounter,UUID assignedTo,UUID assignedBy,UUID after,int limit){
  return list(a,view,ward,encounter,assignedTo,assignedBy,after,limit,null);
 }
 private Map<String,Object> list(TrustedAccessContext a,String view,UUID ward,UUID encounter,UUID assignedTo,UUID assignedBy,UUID after,int limit,UUID outcomeBy){
  if(!Set.of("open","verify","all","assigned","completed").contains(view)||limit<1||limit>100)throw new Refused("invalid_filter");
  if("completed".equals(view)&&outcomeBy==null)throw new Refused("filter_required");
  if("assigned".equals(view)&&assignedBy==null)throw new Refused("filter_required");
  if("all".equals(view)&&encounter==null)throw new Refused("filter_required");
  List<UUID> encounters=null;
  if(ward!=null){
   encounters=new ArrayList<>();
   try{for(Map<String,Object> b:beds.bedsOfWard(a,ward))if(b.get("encounterId")!=null)encounters.add(UUID.fromString(String.valueOf(b.get("encounterId"))));}
   catch(BedOccupancyJdbc.Refused r){throw new Refused(r.code().equals("permission_denied")?"permission_denied":r.code().equals("not_found")?"not_found":"unavailable");}
   if(encounter!=null){encounters.retainAll(List.of(encounter));}
  }else if(encounter!=null)encounters=List.of(encounter);
  final List<UUID> enc=encounters;final UUID wardTasks=encounter==null?ward:null;
  final boolean desc="assigned".equals(view)||"completed".equals(view);
  return NursingDb.tx(connections,c->{
   StringBuilder sql=new StringBuilder("SELECT "+COLS+" FROM nursing_tasks WHERE department_id IS NULL AND ");
   sql.append(switch(view){case "open"->"status IN ('PLANNED','ASSIGNED')";case "verify"->"status='PERFORMED' AND requires_verification";case "completed"->"status IN ('PERFORMED','REVIEWED')";default->"TRUE";});
   List<Object> binds=new ArrayList<>();
   // a ward list holds the tasks of the stays in its beds AND the ward-level tasks of that ward (V496)
   if(enc!=null&&wardTasks!=null){sql.append(" AND (encounter_id = ANY(?) OR ward_id=?)");binds.add(c.createArrayOf("uuid",enc.toArray()));binds.add(wardTasks);}
   else if(enc!=null){sql.append(" AND encounter_id = ANY(?)");binds.add(c.createArrayOf("uuid",enc.toArray()));}
   if(assignedTo!=null){sql.append(" AND assigned_to=?");binds.add(assignedTo);}
   if(assignedBy!=null){sql.append(" AND assigned_by=?");binds.add(assignedBy);}
   if(outcomeBy!=null){sql.append(" AND outcome_by=?");binds.add(outcomeBy);}
   if(after!=null){sql.append(desc?" AND (due_at,task_id) < (SELECT due_at,task_id FROM nursing_tasks WHERE task_id=?)":" AND (due_at,task_id) > (SELECT due_at,task_id FROM nursing_tasks WHERE task_id=?)");binds.add(after);}
   sql.append(desc?" ORDER BY due_at DESC,task_id DESC LIMIT ?":" ORDER BY due_at,task_id LIMIT ?");binds.add(limit);
   List<Map<String,Object>> rows=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(sql.toString())){
    s.setQueryTimeout(5);for(int i=0;i<binds.size();i++)s.setObject(i+1,binds.get(i));
    try(ResultSet r=s.executeQuery()){while(r.next())rows.add(row(r));}
   }
   wardLate(c,a,rows);
   // The nursing work of one stay is part of the patient's record: opening it is written like opening the chart. A worklist of many patients is not.
   if(encounter!=null&&!rows.isEmpty()&&rows.getFirst().get("patientId") instanceof String patient)org.medicuria.persistence.RecordReadAudit.write(c,a,UUID.fromString(patient),"nursing:read");
   return page(rows,limit);
  });
 }
 /**
  * Handoff 14-H10: the ward's approved "a task is late after N minutes" (Ward settings, M04) also marks an open task late on the list when it
  * is shorter than the task's own policy grace. It only makes the late flag show sooner: the snapshotted policy and the critical-task
  * escalation are unchanged. No approved value: the policy grace alone decides, as before. Database clock, same transaction.
  */
 private static void wardLate(Connection c,TrustedAccessContext a,List<Map<String,Object>> rows)throws SQLException{
  if(rows.isEmpty())return;
  Integer minutes=org.medicuria.facility.api.WardRuleReads.approvedTaskLateMinutes(c,a);
  if(minutes==null)return;
  Instant now;
  try(PreparedStatement s=c.prepareStatement("SELECT clock_timestamp()")){s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){r.next();now=r.getTimestamp(1).toInstant();}}
  for(Map<String,Object> m:rows){
   if(!"PLANNED".equals(m.get("status"))&&!"ASSIGNED".equals(m.get("status")))continue;
   if(Boolean.TRUE.equals(m.get("overdue"))||m.get("dueAt")==null)continue;
   long grace=Math.min(((Number)m.get("graceSeconds")).longValue(),minutes*60L);
   Instant late=Instant.parse(String.valueOf(m.get("dueAt"))).plusSeconds(grace);
   if(now.isAfter(late)){m.put("overdue",true);m.put("overdueSeconds",java.time.Duration.between(late,now).getSeconds());}
  }
  markWardLimit(rows,minutes);
 }
 /** Tells the screen which ward limit was applied, so the nurse sees why a task is shown late. */
 private static void markWardLimit(List<Map<String,Object>> rows,int minutes){for(Map<String,Object> m:rows)m.put("wardLateMinutes",minutes);}
 private static Map<String,Object> page(List<Map<String,Object>> rows,int limit){
  Map<String,Object> m=new LinkedHashMap<>();m.put("tasks",rows);m.put("nextAfter",rows.size()==limit?rows.get(rows.size()-1).get("taskId"):null);return m;
 }

 public Map<String,Object> get(TrustedAccessContext a,UUID taskId){
  NursingDb.need(a,"nursing_task:read");
  return NursingDb.tx(connections,c->{
   Map<String,Object> m;
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_tasks WHERE task_id=? AND department_id IS NULL")){
    s.setQueryTimeout(5);s.setObject(1,taskId);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");m=row(r);}
   }
   wardLate(c,a,List.of(m));   // the same ward limit as on the list, so an opened task never contradicts it
   List<Object> events=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT seq,event_type,actor_id,occurred_at,shift_id,target_actor_id,reason_code FROM nursing_task_events WHERE task_id=? ORDER BY seq")){
    s.setQueryTimeout(5);s.setObject(1,taskId);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> e=new LinkedHashMap<>();e.put("seq",r.getInt(1));e.put("type",r.getString(2));e.put("actorId",r.getString(3));e.put("at",NursingDb.iso(r,4));e.put("shiftId",r.getString(5));e.put("targetActorId",r.getString(6));e.put("reasonCode",r.getString(7));events.add(e);
    }}
   }
   m.put("events",events);return m;
  });
 }
}
