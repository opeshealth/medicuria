package org.medicuria.scheduling;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * Database side of appointments. Every query runs with the cell and facility of the signed-in person set for the row rules. A change, its audit record
 * and its outbox event are written in one transaction, and the same idempotency key returns the first answer instead of doing the work twice.
 */
@Component
public class SchedulingStore {
 public record Reply(int status,Object body){}
 /** location (V563) is optional: where the clinic, room or provider sits; shown as "Where" on appointment reads.
  *  nameEn and nameFr (V567) are optional: the name people read instead of the code, one per language. */
 public record Resource(String resourceCode,String resourceType,Boolean rosterRequired,String requiredQualification,String location,String nameEn,String nameFr){
  public Resource(String resourceCode,String resourceType){this(resourceCode,resourceType,null,null,null,null,null);}
  public Resource(String resourceCode,String resourceType,Boolean rosterRequired,String requiredQualification){this(resourceCode,resourceType,rosterRequired,requiredQualification,null,null,null);}
  public Resource(String resourceCode,String resourceType,Boolean rosterRequired,String requiredQualification,String location){this(resourceCode,resourceType,rosterRequired,requiredQualification,location,null,null);}
 }
 /** Changes the two names of an existing resource (V567); a blank name is removed and the code is shown again. */
 public record ResourceNames(long expectedVersion,String nameEn,String nameFr){}
 /**
  * A clinic time to publish. visitMinutes (launch test R13): the length of each visit; the window is then cut into visits of that length, one slot
  * each, so a four-hour clinic of 15-minute visits is one entry and not sixteen. Absent: one slot for the whole window, as before.
  */
 public record Slot(UUID resourceId,Instant startsAt,Instant endsAt,Integer visitMinutes){
  public Slot(UUID resourceId,Instant startsAt,Instant endsAt){this(resourceId,startsAt,endsAt,null);}
 }
 /** reason (V563) is optional free text told to reception (not a diagnosis); returned only to m02:read_patient holders. */
 public record Booking(UUID patientRef,UUID proofId,UUID slotId,List<UUID> additionalSlotIds,UUID proxyRef,String reason,String visitType){
  public Booking(UUID patientRef,UUID proofId,UUID slotId,List<UUID> additionalSlotIds,UUID proxyRef,String reason){this(patientRef,proofId,slotId,additionalSlotIds,proxyRef,reason,null);}
  public Booking(UUID patientRef,UUID proofId,UUID slotId){this(patientRef,proofId,slotId,null,null,null);}
  public Booking(UUID patientRef,UUID proofId,UUID slotId,List<UUID> additionalSlotIds,UUID proxyRef){this(patientRef,proofId,slotId,additionalSlotIds,proxyRef,null);}
 }
 /** What a visit is for (V568), as drawn for the doctor. Optional: an appointment without one is shown as "Not recorded". */
 static final Set<String> VISIT_TYPES=Set.of("CONSULTATION","FOLLOW_UP","RESULTS_REVIEW","PROCEDURE");
 /** Trims optional free text; blank becomes null; outside [min,max] characters is refused with the given code (the database checks the same bounds). */
 static String optionalText(String v,int min,int max,String code){
  if(v==null)return null;
  String t=v.strip();
  if(t.isEmpty())return null;
  if(t.length()<min||t.length()>max)throw new Denied(code);
  return t;
 }
 /** Derived reminder state of an appointment: REQUESTED once a reminder was handed to the channel (audited), else NONE. No new column. */
 static final String REMINDER_STATE="CASE WHEN EXISTS(SELECT 1 FROM medicuria_schedule.audit_events ae WHERE ae.cell_id=p.cell_id AND ae.facility_id=p.facility_id "+
  "AND ae.aggregate_type='appointment' AND ae.aggregate_id=p.id AND ae.action='REMINDER_REQUESTED') THEN 'REQUESTED' ELSE 'NONE' END AS \"reminderState\"";
 /** Practitioner of a slot: the staff on an unrevoked roster shift covering the slot, else the active staff mapped to its resource (lowest ref). */
 static final String SLOT_PRACTITIONER="COALESCE((SELECT rs.staff_ref FROM medicuria_schedule.roster_shifts rs WHERE rs.cell_id=p.cell_id AND rs.facility_id=p.facility_id "+
  "AND rs.resource_id=p.resource_id AND rs.revoked_at IS NULL AND rs.starts_at<=p.starts_at AND rs.ends_at>=p.ends_at ORDER BY rs.starts_at,rs.staff_ref LIMIT 1),"+
  "(SELECT m.staff_ref FROM medicuria_schedule.staff_resource_map m WHERE m.cell_id=p.cell_id AND m.facility_id=p.facility_id AND m.resource_id=p.resource_id "+
  "AND m.active ORDER BY m.staff_ref LIMIT 1)) AS \"practitionerId\"";
 /** The resource columns every joined read returns: the code and the two names (V567, null when not named). r is the resource. */
 static final String RESOURCE_NAMES="r.resource_code,r.name_en AS resource_name_en,r.name_fr AS resource_name_fr";
 /** The resource of a slot or waitlist row p. */
 static final String RESOURCE_JOIN=" JOIN medicuria_schedule.resources r ON r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.id=p.resource_id";
 private static void putNames(Map<String,Object> out,Map<String,Object> row){
  out.put("resourceNameEn",row.get("resource_name_en"));out.put("resourceNameFr",row.get("resource_name_fr"));
 }
 public record FacilitySettings(String timeZone,Long expectedVersion){}
 /** Setting m02.reception.mayPublishSlots: mode OFF|ON, reasonCode from the fixed list, expectedVersion 0 (or null) creates it. */
 public record ReceptionPublishSettings(String mode,String reasonCode,Long expectedVersion){}
 /** visitMinutes: the length of each visit; every day's window of durationMinutes is cut into visits of that length (see {@link Slot}). */
 public record Recurrence(UUID resourceId,String localStart,int durationMinutes,List<Integer> daysOfWeek,java.time.LocalDate validFrom,java.time.LocalDate validUntil,Integer visitMinutes){
  public Recurrence(UUID resourceId,String localStart,int durationMinutes,List<Integer> daysOfWeek,java.time.LocalDate validFrom,java.time.LocalDate validUntil){this(resourceId,localStart,durationMinutes,daysOfWeek,validFrom,validUntil,null);}
 }
 /** The shortest and the longest visit a clinic time may be cut into, in minutes, and the most slots one entry may make. */
 static final int VISIT_MIN=5,VISIT_MAX=240,SLOTS_PER_ENTRY=3000;
 /**
  * A window cut into visits: [from, from+visit), [from+visit, from+2*visit) ... A rest shorter than one visit at the end is left out, never published
  * as a shorter visit. The whole window when no visit length is given.
  */
 static List<Instant[]> visits(Instant from,Instant to,Integer visitMinutes){
  if(visitMinutes==null)return List.<Instant[]>of(new Instant[]{from,to});
  if(visitMinutes<VISIT_MIN||visitMinutes>VISIT_MAX)throw new Denied("invalid_visit_minutes");
  Duration visit=Duration.ofMinutes(visitMinutes);List<Instant[]> out=new ArrayList<>();
  for(Instant at=from;!at.plus(visit).isAfter(to);at=at.plus(visit))out.add(new Instant[]{at,at.plus(visit)});
  if(out.isEmpty())throw new Denied("invalid_visit_minutes");   // the window is shorter than one visit
  return out;
 }
 /** M01 changed who a patient is (merge or merge reversal): every proof of that identity stops counting. sourceEventId is the M01 outbox event. */
 public record ProofRevocation(UUID patientRef,String reason,UUID sourceEventId){}
 /** Facility setting: the resource an M24 staff member staffs. expectedVersion 0 creates the entry. */
 public record StaffResource(UUID staffRef,UUID resourceId,Boolean active,Long expectedVersion){}
 /** What one roster sync changed. */
 public record RosterSync(int ingested,int alreadyKnown,int unmapped,int refused,int revoked){}
 public record RosterShift(UUID resourceId,UUID staffRef,Instant startsAt,Instant endsAt,List<String> qualifications,String source,UUID sourceEventId){}
 public record OverrideRequest(String reasonCode,long expectedVersion){}
 public record Wait(UUID patientRef,UUID proofId,UUID resourceId,Integer priority,Instant preferredFrom,Instant preferredUntil){
  public Wait(UUID patientRef,UUID proofId,UUID resourceId){this(patientRef,proofId,resourceId,null,null,null);}
 }
 public record Offer(long expectedVersion,UUID slotId,Instant expiresAt){
  public Offer(long expectedVersion,UUID slotId){this(expectedVersion,slotId,null);}
 }
 public record Block(long expectedVersion,String reasonCode){}
 /** reasonCode is optional: the coded reason for moving, kept on the RESCHEDULE audit row (V567). */
 public record Move(long expectedVersion,UUID slotId,String reasonCode){
  public Move(long expectedVersion,UUID slotId){this(expectedVersion,slotId,null);}
 }
 /** method PHONE: staff reminded the patient by phone and record it. Absent: the request goes to the notification channel. */
 public record Reminder(String method){}
 public record Version(long expectedVersion){}
 /** Cancel / no-show request: the coded reason is optional and, when given, retained (V010). */
 public record Closure(long expectedVersion,String reasonCode){}
 private final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final Clock clock;
 private final TransactionTemplate transaction;
 private final String role;
 private final SchedulingPorts.OverrideGovernance override;
 private final SchedulingPorts.ReminderChannel reminders;
 private final SchedulingPorts.ConsentPort consent;
 /** Production constructor: optional integration beans; any that are absent stay fail-closed. */
 @org.springframework.beans.factory.annotation.Autowired
 public SchedulingStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
       Clock clock,@Value("${medicuria.scheduling.db-role}")String role,
       org.springframework.beans.factory.ObjectProvider<SchedulingPorts.OverrideGovernance> override,
       org.springframework.beans.factory.ObjectProvider<SchedulingPorts.ReminderChannel> reminders,
       org.springframework.beans.factory.ObjectProvider<SchedulingPorts.ConsentPort> consent){
  this(jdbc,json,manager,clock,role,override.getIfAvailable(()->SchedulingPorts.DENY_OVERRIDE),
   reminders.getIfAvailable(()->SchedulingPorts.NO_REMINDER_CHANNEL),consent.getIfAvailable(()->SchedulingPorts.DENY_PROXY));
 }
 public SchedulingStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,String role){
  this(jdbc,json,manager,clock,role,SchedulingPorts.DENY_OVERRIDE,SchedulingPorts.NO_REMINDER_CHANNEL,SchedulingPorts.DENY_PROXY);
 }
 public SchedulingStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,Clock clock,String role,
       SchedulingPorts.OverrideGovernance override,SchedulingPorts.ReminderChannel reminders,SchedulingPorts.ConsentPort consent){
  if(!"medicuria_schedule_runtime".equals(role))throw new IllegalStateException("m02_restricted_role_required");
  this.jdbc=jdbc;this.json=json;this.clock=clock;this.role=role;
  this.override=Objects.requireNonNull(override);this.reminders=Objects.requireNonNull(reminders);this.consent=Objects.requireNonNull(consent);
  transaction=new TransactionTemplate(manager);
 }
 public static String sha(String value){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
   .digest(value.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private String encode(Object o){return json.writeValueAsString(o);}
 private Object decode(String t){return json.readValue(t,Object.class);}
 /** Runs the work in one transaction limited to the actor's cell and facility. A database role that could get round row-level security is refused. */
 public <T>T scoped(Actor actor,Supplier<T> work){
  return Objects.requireNonNull(transaction.execute(tx->{
   String current=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
    "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication "+
    "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!role.equals(current)||!Boolean.TRUE.equals(restricted))throw new Denied("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return work.get();
  }));
 }
 /**
  * Runs a change once per command id, in one transaction with its audit and outbox rows. A repeat gets the first answer; the same id with other
  * content is refused.
  */
 private Reply command(Actor a,UUID key,String name,Object req,Supplier<Reply> op){
  if(key==null)throw new Denied("idempotency_key_required");
  String hash=sha(name+"|"+encode(req));
  return scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_schedule.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),a.id(),key,hash);
   var last=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_schedule.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.id(),key);
   if(!hash.equals(last.get("request_hash")))throw new Denied("idempotency_collision");
   if(last.get("http_status")!=null)return new Reply(((Number)last.get("http_status")).intValue(),
    decode((String)last.get("response")));
   Reply result=op.get();
   jdbc.update("UPDATE medicuria_schedule.commands SET response=?::jsonb,http_status=? WHERE "+
    "cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(result.body()),result.status(),a.cell(),a.facility(),a.id(),key);
   return result;
  });
 }
 private static String code(String value){
  if(value==null||!value.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Denied("invalid_code");
  return value;
 }
 void audit(Actor a,UUID command,String type,UUID id,String action,long version){audit(a,command,type,id,action,version,null);}
 /** Same audit and outbox pair, with the coded reason kept on the restricted audit row only (V567), never in the event. */
 private void audit(Actor a,UUID command,String type,UUID id,String action,long version,String reasonCode){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,"+
   "aggregate_id,action,version,actor_id,command_id,reason_code) VALUES(?,?,?,?,?,?,?,?,?,?)",
   event,a.cell(),a.facility(),type,id,action,version,a.id(),command,reasonCode);
  jdbc.update("INSERT INTO medicuria_schedule.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) "+
   "VALUES(?,?,?,?,?,?::jsonb)",event,a.cell(),a.facility(),id,"m02."+type+"."+action,
   encode(Map.of("id",id.toString(),"version",version,"action",action)));
 }
 /** One row of this hospital, locked until the transaction ends. */
 private Map<String,Object> row(Actor a,String table,UUID id){
  if(!Set.of("resources","slots","appointments","waitlist").contains(table))throw new Denied("invalid_collection");
  try{
   return jdbc.queryForMap("SELECT * FROM medicuria_schedule."+table+" WHERE cell_id=? AND facility_id=? "+
    "AND id=? FOR UPDATE",a.cell(),a.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Denied("not_found");}
 }
 /** The same resource for a page that only shows it: not locked, so a list never waits for a booking and a booking never waits for a list. */
 private Map<String,Object> shownResource(Actor a,UUID id){
  try{
   return jdbc.queryForMap("SELECT * FROM medicuria_schedule.resources WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Denied("not_found");}
 }
 private void v(Map<String,Object> r,long expected){
  if(expected<1||((Number)r.get("version")).longValue()!=expected)throw new Denied("stale_version");
 }
 private static String str(Object o){return String.valueOf(o);}
 private Reply result(int status,UUID id,String state,long version){
  return new Reply(status,Map.of("id",id.toString(),"status",state,"version",version));
 }
 /** First use of a proof for a booking or waitlist entry (V013 proof_intake). */
 private UUID verifiedPatient(Actor a,UUID proof,String purpose){
  if(proof==null)throw new Denied("evidence_unavailable");
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,2))",proof.toString());
  UUID patient=jdbc.queryForObject("SELECT medicuria_schedule.proof_intake(?,?,?,?,?)",UUID.class,a.cell(),a.facility(),proof,a.id(),purpose);
  if(patient==null)throw new Denied("evidence_unavailable");
  return patient;
 }
 private void intake(Actor a,UUID proof,UUID ref,String purpose){
  if(ref==null||!verifiedPatient(a,proof,purpose).equals(ref))throw new Denied("evidence_unavailable");
 }
 /** A later step on an existing appointment or waitlist entry (V013 proof_holds). */
 private void patient(Actor a,UUID proof,UUID ref){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,2))",String.valueOf(proof));
  if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_schedule.proof_holds(?,?,?,?,?)",Boolean.class,a.cell(),a.facility(),proof,ref,a.id())))throw new Denied("evidence_unavailable");
 }
 /** Stores a proof whose M01 signature was already checked. It is accepted once; a retry with the same idempotency key returns the first answer. */
 public Reply redeem(Actor a,UUID key,IdentityProofVerifier.Verified p){
  a.require("m02:read_patient");
  a.require(switch(p.purpose()){case "BOOK"->"m02:book";case "WAITLIST"->"m02:waitlist";case "ARRIVAL"->"m02:arrive";default->throw new Denied("invalid_purpose");});
  return command(a,key,"redeem_patient_proof",p,()->{
   int stored=jdbc.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,co_approved_by,valid_from,valid_until,purpose,presented_by,assurance,intake_until,registrar_alone) "+
    "VALUES(?,?,?,?,'medicuria-m01-local',?,?,now(),?,?,?,?,now()+make_interval(mins=>?),?) ON CONFLICT DO NOTHING",
    p.proofId(),a.cell(),a.facility(),p.patient(),p.approvedBy(),p.coApprovedBy(),Timestamp.from(p.validUntil()),p.purpose(),a.id(),p.assurance(),p.intakeMinutes(),p.registrarAlone());
   if(stored!=1)throw new Denied("identity_proof_replayed");
   // As for a patient selection, the proof reference stays in the restricted audit. M01 already published the issue event.
   jdbc.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,'patient_proof',?,?,1,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),p.proofId(),"REDEEM_"+p.purpose(),a.id(),key);
   return new Reply(201,Map.of("proofId",p.proofId().toString(),"patientRef",p.patient().toString(),"purpose",p.purpose(),"assurance",p.assurance(),"validUntil",p.validUntil().toString()));
  });
 }
 public record PatientSelection(UUID proofId,String purpose){}
 /** Names the patient behind a verified proof, for booking or the waiting list only. The look-up is audited. */
 public Map<String,UUID> selectPatient(Actor a,PatientSelection request){
  a.require("m02:read_patient");
  if(request==null||request.purpose()==null)throw new Denied("invalid_purpose");
  a.require(switch(request.purpose()){
   case "BOOK"->"m02:book";
   case "WAITLIST"->"m02:waitlist";
   default->throw new Denied("invalid_purpose");
  });
  return scoped(a,()->{
   UUID patient=verifiedPatient(a,request.proofId(),request.purpose());
   // Keep the proof reference within the restricted access audit. It does not belong in an integration event.
   jdbc.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,'patient_selection',?,?,1,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),request.proofId(),request.purpose(),a.id(),UUID.randomUUID());
   return Map.of("patientRef",patient);
  });
 }
 private Map<String,Object> checkSlot(Actor a,UUID id){return checkSlot(a,id,null);}
 /**
  * A slot can be taken when it is open, still to come, its resource is active, no other appointment holds it, and the roster covers it where that is
  * required.
  */
 private Map<String,Object> checkSlot(Actor a,UUID id,UUID ownAppointment){
  var slot=row(a,"slots",id);
  if(!"OPEN".equals(slot.get("status")))throw new Denied("slot_not_open");
  if(!((Timestamp)slot.get("starts_at")).toInstant().isAfter(clock.instant()))
   throw new Denied("slot_not_open");
  var resource=row(a,"resources",(UUID)slot.get("resource_id"));
  if(!"ACTIVE".equals(resource.get("status")))throw new Denied("resource_not_active");
  if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointment_extra_slots WHERE cell_id=? AND facility_id=? AND slot_id=? AND released_at IS NULL AND appointment_id IS DISTINCT FROM ?::uuid",
    a.cell(),a.facility(),id,ownAppointment).isEmpty())throw new Denied("slot_not_open");
  rosterCover(a,slot,resource);
  return slot;
 }
 /** Fail closed: a roster_required resource is only bookable while an unrevoked, qualified shift from the roster feed covers the whole slot. */
 private void rosterCover(Actor a,Map<String,Object> slot,Map<String,Object> resource){
  if(!Boolean.TRUE.equals(resource.get("roster_required")))return;
  String qualification=resource.get("required_qualification")==null?null:str(resource.get("required_qualification"));
  var covering=jdbc.queryForList("SELECT 1 FROM medicuria_schedule.roster_shifts WHERE cell_id=? AND facility_id=? AND resource_id=? AND revoked_at IS NULL "+
   "AND starts_at<=? AND ends_at>=? AND (?::text IS NULL OR ?::text=ANY(qualifications)) LIMIT 1",
   a.cell(),a.facility(),resource.get("id"),slot.get("starts_at"),slot.get("ends_at"),qualification,qualification);
  if(covering.isEmpty())throw new Denied("roster_unavailable");
 }
 private static final Set<String> RESTRICTED=Set.of("patient_ref","reason","visit_type","consultation_started_by","proof_id","creator_id","last_actor","created_by","updated_by");
 /** Minimum-necessary projection: patient linkage and staff identifiers are returned only to holders of m02:read_patient. */
 static Map<String,Object> project(Actor a,Map<String,Object> row){
  if(a.grants().contains("m02:read_patient"))return row;
  Map<String,Object> out=new LinkedHashMap<>(row);
  RESTRICTED.forEach(out::remove);
  return out;
 }
 private static List<Map<String,Object>> project(Actor a,List<Map<String,Object>> rows){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:rows)out.add(project(a,r));
  return out;
 }
 /** Locks every slot of a multi-resource booking in one global order so concurrent bookings cannot deadlock. */
 private void lockSlots(Actor a,Collection<UUID> slots){
  var resources=new TreeSet<UUID>();
  for(UUID id:new TreeSet<>(slots))resources.add((UUID)row(a,"slots",id).get("resource_id"));
  for(UUID resource:resources)row(a,"resources",resource);
 }
 /** The newest rows of one collection. Table names come from a fixed set, never from input. */
 public List<Map<String,Object>> list(Actor a,String table,int limit){
  a.require("m02:read");
  if(!Set.of("resources","slots","appointments","waitlist").contains(table)||limit<1||limit>100)
   throw new Denied("invalid_collection");
  String order=table.equals("slots")?"starts_at":"created_at";
  return scoped(a,()->project(a,jdbc.queryForList("SELECT * FROM medicuria_schedule."+table+
   " WHERE cell_id=? AND facility_id=? ORDER BY "+order+" DESC,id LIMIT ?",
   a.cell(),a.facility(),limit)));
 }
 /** One slot, waitlist entry or resource by id, in the caller's cell and facility; patient fields are shown only with m02:read_patient. */
 public Map<String,Object> record(Actor a,String table,UUID id){
  a.require("m02:read");
  if(!Set.of("resources","slots","waitlist").contains(table)||id==null)throw new Denied("invalid_collection");
  return scoped(a,()->{
   // A slot and a waitlist entry carry their resource's code and names, as on the pages.
   var rows=jdbc.queryForList("SELECT "+("resources".equals(table)?"p.* FROM medicuria_schedule.resources p":"p.*,"+RESOURCE_NAMES+" FROM medicuria_schedule."+table+" p"+RESOURCE_JOIN)+
    " WHERE p.cell_id=? AND p.facility_id=? AND p.id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Denied("not_found");
   return project(a,rows.get(0));
  });
 }
 /** Appointment rows joined to their slot (starts_at, ends_at) and resource (resource_id, resource_code); same cell and facility on every join. */
 static final String APPOINTMENT_PAGE_FROM="p.*,s.starts_at,s.ends_at,r.id AS resource_id,"+RESOURCE_NAMES+",r.location,"+REMINDER_STATE+" FROM medicuria_schedule.appointments p "+
  "JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
  "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id";
 /** Bind values for page(): cell, facility, then the patient filter pair when present, then the rest. */
 private static Object[] args(Actor a,UUID patient,Object... rest){
  List<Object> out=new ArrayList<>(List.of(a.cell(),a.facility()));
  if(patient!=null){out.add(patient);out.add(patient);}
  out.addAll(Arrays.asList(rest));
  return out.toArray();
 }
 /** Bind values for appointmentRange(): cell, facility, window, then the patient filter pair when present, then the rest. */
 private static Object[] rangeArgs(Actor a,Timestamp f,Timestamp t,UUID patient,Object... rest){
  List<Object> out=new ArrayList<>(List.of(a.cell(),a.facility(),f,t));
  if(patient!=null){out.add(patient);out.add(patient);}
  out.addAll(Arrays.asList(rest));
  return out.toArray();
 }
 /** Keyset (cursor) page over the same scoped collections; ordered like list(): newest first, id ascending as the tie-break. */
 public Map<String,Object> page(Actor a,String table,int limit,String cursor){return page(a,table,limit,cursor,null);}
 /** Same page; with patient (appointments only, needs m02:read_patient) only that patient's appointments, past and future. */
 public Map<String,Object> page(Actor a,String table,int limit,String cursor,UUID patient){
  a.require("m02:read");
  if(patient!=null){a.require("m02:read_patient");if(!"appointments".equals(table))throw new Denied("invalid_collection");}
  if(!Set.of("resources","slots","appointments","waitlist").contains(table)||limit<1||limit>100)throw new Denied("invalid_collection");
  String order=table.equals("slots")?"starts_at":"created_at";
  final Timestamp after;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){after=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Denied("invalid_cursor");
   try{
    String[] parts=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(parts.length!=3||!parts[0].equals(table))throw new Denied("invalid_cursor");
    after=Timestamp.from(Instant.parse(parts[1]));afterId=UUID.fromString(parts[2]);
   }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){throw new Denied("invalid_cursor");}
  }
  // Appointments carry their slot's start and end and the booked resource (service), so a list can show When and Service without a second read.
  // Slots carry practitionerId (roster shift, else staff-resource map) so the clinic-slots list can show the Doctor.
  final String from=table.equals("appointments")?APPOINTMENT_PAGE_FROM
   :table.equals("slots")?"p.*,"+RESOURCE_NAMES+","+SLOT_PRACTITIONER+" FROM medicuria_schedule.slots p"+RESOURCE_JOIN
   :table.equals("waitlist")?"p.*,"+RESOURCE_NAMES+" FROM medicuria_schedule.waitlist p"+RESOURCE_JOIN
   :"* FROM medicuria_schedule."+table+" p";
  // Optional patient filter: a bound parameter, never concatenated; ?::uuid IS NULL keeps one statement for both cases.
  final String who=" AND (?::uuid IS NULL OR p.patient_ref=?::uuid)";
  final String pf=patient==null?"":who;
  return scoped(a,()->{
   List<Map<String,Object>> rows=after==null
    ?jdbc.queryForList("SELECT "+from+" WHERE p.cell_id=? AND p.facility_id=?"+pf+" ORDER BY p."+order+" DESC,p.id LIMIT ?",
      args(a,patient,limit+1))
    :jdbc.queryForList("SELECT "+from+" WHERE p.cell_id=? AND p.facility_id=?"+pf+" AND (p."+order+"<? OR (p."+order+"=? AND p.id>?)) ORDER BY p."+order+" DESC,p.id LIMIT ?",
      args(a,patient,after,after,afterId,limit+1));
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",project(a,items));
   if(more){
    var last=items.get(items.size()-1);
    String raw=table+"|"+((Timestamp)last.get(order)).toInstant()+"|"+last.get("id");
    out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   }
   return out;
  });
 }

 /**
  * Clinic slots that start inside [from,to) (at most 31 days), earliest first, with the total of the whole window. Same columns as page(), which
  * lists the furthest slot first and so hides today's behind months of published ones. Keyset cursor on (start, id), refused by any other list.
  */
 public Map<String,Object> slotRange(Actor a,Instant from,Instant to,int limit,String cursor){
  a.require("m02:read");
  if(limit<1||limit>100)throw new Denied("invalid_collection");
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toDays()>31)throw new Denied("invalid_window");
  final Timestamp after;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){after=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Denied("invalid_cursor");
   try{
    String[] parts=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(parts.length!=3||!parts[0].equals("slots-range"))throw new Denied("invalid_cursor");
    after=Timestamp.from(Instant.parse(parts[1]));afterId=UUID.fromString(parts[2]);
   }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){throw new Denied("invalid_cursor");}
  }
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to);
  final String in=" WHERE p.cell_id=? AND p.facility_id=? AND p.starts_at>=? AND p.starts_at<?";
  final String rowsOf="SELECT p.*,"+RESOURCE_NAMES+","+SLOT_PRACTITIONER+" FROM medicuria_schedule.slots p"+RESOURCE_JOIN+in;
  return scoped(a,()->{
   Long total=jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule.slots p"+in,Long.class,a.cell(),a.facility(),f,t);
   List<Map<String,Object>> rows=after==null
    ?jdbc.queryForList(rowsOf+" ORDER BY p.starts_at,p.id LIMIT ?",a.cell(),a.facility(),f,t,limit+1)
    :jdbc.queryForList(rowsOf+" AND (p.starts_at>? OR (p.starts_at=? AND p.id>?)) ORDER BY p.starts_at,p.id LIMIT ?",
      a.cell(),a.facility(),f,t,after,after,afterId,limit+1);
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",project(a,items));
   out.put("total",total==null?0L:total);
   if(more){
    var last=items.get(items.size()-1);
    String raw="slots-range|"+((Timestamp)last.get("starts_at")).toInstant()+"|"+last.get("id");
    out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   }
   return out;
  });
 }
 /**
  * Appointments whose slot starts inside [from,to) (at most 31 days), earliest first, with the scoped total of the whole window.
  * Keyset cursor on (slot start, id); the same minimum-necessary projection as page(). Only appointments take a date range.
  */
 public Map<String,Object> appointmentRange(Actor a,String table,Instant from,Instant to,int limit,String cursor){return appointmentRange(a,table,from,to,limit,cursor,null);}
 /** Same window; with patient (needs m02:read_patient) only that patient's appointments. */
 public Map<String,Object> appointmentRange(Actor a,String table,Instant from,Instant to,int limit,String cursor,UUID patient){
  a.require("m02:read");
  if(patient!=null)a.require("m02:read_patient");
  if(!"appointments".equals(table))throw new Denied("invalid_collection");
  if(limit<1||limit>100)throw new Denied("invalid_collection");
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toDays()>31)throw new Denied("invalid_window");
  final Timestamp after;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){after=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Denied("invalid_cursor");
   try{
    String[] parts=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(parts.length!=3||!parts[0].equals("appointments-range"))throw new Denied("invalid_cursor");
    after=Timestamp.from(Instant.parse(parts[1]));afterId=UUID.fromString(parts[2]);
   }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){throw new Denied("invalid_cursor");}
  }
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to);
  String base="FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
   "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND s.starts_at>=? AND s.starts_at<? "+(patient==null?"":"AND (?::uuid IS NULL OR p.patient_ref=?::uuid) ");
  // Same columns as page(): slot times, resource, location and the derived reminderState.
  final String cols="SELECT p.*,s.starts_at,s.ends_at,r.id AS resource_id,"+RESOURCE_NAMES+",r.location,"+REMINDER_STATE+" ";
  return scoped(a,()->{
   Long total=jdbc.queryForObject("SELECT count(*) "+base,Long.class,rangeArgs(a,f,t,patient));
   List<Map<String,Object>> rows=after==null
    ?jdbc.queryForList(cols+base+"ORDER BY s.starts_at,p.id LIMIT ?",rangeArgs(a,f,t,patient,limit+1))
    :jdbc.queryForList(cols+base+"AND (s.starts_at>? OR (s.starts_at=? AND p.id>?)) ORDER BY s.starts_at,p.id LIMIT ?",
      rangeArgs(a,f,t,patient,after,after,afterId,limit+1));
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",project(a,items));
   out.put("total",total==null?0L:total);
   if(more){
    var last=items.get(items.size()-1);
    String raw="appointments-range|"+((Timestamp)last.get("starts_at")).toInstant()+"|"+last.get("id");
    out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   }
   return out;
  });
 }

 /**
  * Single-appointment read (additive, read-only, no row lock). Out-of-scope and unknown ids are indistinguishable (not_found), so it is not an existence oracle.
  * Patient linkage is returned only to holders of m02:read_patient. Carries no clinical data; whether the appointment is still usable is the caller's decision from status.
  */
 public Map<String,Object> appointment(Actor a,UUID id){
  a.require("m02:read");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT p.id,p.status,p.version,p.patient_ref,p.slot_id,p.reason,p.visit_type,p.consultation_started_at,s.starts_at,s.ends_at,r.id AS resource_id,"+RESOURCE_NAMES+",r.resource_type,r.location,"+REMINDER_STATE+" "+
    "FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Denied("not_found");
   var m=rows.get(0);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("appointmentId",str(m.get("id")));out.put("status",str(m.get("status")));out.put("version",((Number)m.get("version")).longValue());
   if(a.grants().contains("m02:read_patient"))out.put("patientRef",str(m.get("patient_ref")));
   out.put("slotId",str(m.get("slot_id")));
   out.put("startsAt",((Timestamp)m.get("starts_at")).toInstant().toString());out.put("endsAt",((Timestamp)m.get("ends_at")).toInstant().toString());
   out.put("resourceId",str(m.get("resource_id")));out.put("resourceCode",str(m.get("resource_code")));out.put("resourceType",str(m.get("resource_type")));
   putNames(out,m);
   // Where / Reason / Reminders for the reception panel; reason is patient-told text, so only with m02:read_patient.
   out.put("location",m.get("location")==null?null:str(m.get("location")));
   if(a.grants().contains("m02:read_patient")){
    out.put("reason",m.get("reason")==null?null:str(m.get("reason")));out.put("visitType",m.get("visit_type"));
   }
   out.put("consultationStartedAt",instant(m.get("consultation_started_at")));
   out.put("reminderState",str(m.get("reminderState")));
   var closed=jdbc.queryForList("SELECT reason_code FROM medicuria_schedule.appointment_closure_reasons WHERE cell_id=? AND facility_id=? AND appointment_id=?",a.cell(),a.facility(),id);
   if(!closed.isEmpty())out.put("closureReasonCode",str(closed.get(0).get("reason_code")));
   return out;
  });
 }

 /**
  * Reception day list (read only, no row lock): appointments whose primary slot starts in [from,to) — at most 36 hours — earliest first,
  * with the status totals of the whole window. Patient linkage only for m02:read_patient; no clinical data.
  */
 /** One patient's appointments in this facility (all states, newest slot first), read only. Needs m02:read_patient: the
  * patient reference is only ever answered to a caller allowed to see patient-linked rows. Used by the patient portal history. */
 public Map<String,Object> patientAppointments(Actor a,UUID patientRef,int limit){
  a.require("m02:read_patient");
  if(patientRef==null||limit<1||limit>100)throw new Denied("invalid_request");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT p.id,p.status,p.version,s.starts_at,s.ends_at,"+RESOURCE_NAMES+",r.resource_type FROM medicuria_schedule.appointments p "+
    "JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.patient_ref=? ORDER BY s.starts_at DESC,p.id LIMIT ?",
    a.cell(),a.facility(),patientRef,limit+1);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var m:rows.subList(0,Math.min(limit,rows.size()))){
    Map<String,Object> out=new LinkedHashMap<>();
    out.put("appointmentId",str(m.get("id")));out.put("status",str(m.get("status")));out.put("version",((Number)m.get("version")).longValue());
    out.put("startsAt",((Timestamp)m.get("starts_at")).toInstant().toString());out.put("endsAt",((Timestamp)m.get("ends_at")).toInstant().toString());
    out.put("resourceCode",str(m.get("resource_code")));out.put("resourceType",str(m.get("resource_type")));putNames(out,m);
    items.add(out);
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("patientRef",patientRef.toString());out.put("items",items);out.put("hasMore",rows.size()>limit);
   return out;
  });
 }
 /**
  * The bookings moved or cancelled in the last 7 days, read from the outbox: the newest change of each, with the booking's present state and time, so a reader
  * that repeats it or missed some still ends with what is true now. Ordered by booking; "after" is the last booking of the page before.
  */
 public Map<String,Object> appointmentChanges(Actor a,UUID after,int limit){
  a.require("m02:read_patient");
  if(limit<1||limit>200)throw new Denied("invalid_limit");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT DISTINCT ON (p.id) p.id,p.patient_ref,p.status,p.version,s.starts_at,o.id AS change_id,o.created_at FROM medicuria_schedule.outbox o "+
    "JOIN medicuria_schedule.appointments p ON p.cell_id=o.cell_id AND p.facility_id=o.facility_id AND p.id=o.aggregate_id "+
    "JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "WHERE o.cell_id=? AND o.facility_id=? AND o.event_type IN('m02.appointment.RESCHEDULE','m02.appointment.CANCELLED') "+
    "AND o.created_at>clock_timestamp()-interval '7 days' AND (?::uuid IS NULL OR p.id>?::uuid) ORDER BY p.id,o.created_at DESC,o.id LIMIT ?",
    a.cell(),a.facility(),after,after,limit+1);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var m:rows.subList(0,Math.min(limit,rows.size()))){
    Map<String,Object> out=new LinkedHashMap<>();
    out.put("changeId",str(m.get("change_id")));out.put("appointmentId",str(m.get("id")));out.put("patientRef",str(m.get("patient_ref")));
    out.put("status",str(m.get("status")));out.put("version",((Number)m.get("version")).longValue());
    out.put("startsAt",((Timestamp)m.get("starts_at")).toInstant().toString());out.put("changedAt",((Timestamp)m.get("created_at")).toInstant().toString());
    items.add(out);
   }
   return Map.<String,Object>of("items",items,"hasMore",rows.size()>limit);
  });
 }
 /** Appointments of a window of at most 36 hours. The patient reference is included only with m02:read_patient. */
 public Map<String,Object> day(Actor a,Instant from,Instant to,int limit){
  a.require("m02:read");
  if(from==null||to==null||!to.isAfter(from)||Duration.between(from,to).compareTo(Duration.ofHours(36))>0||limit<1||limit>100)throw new Denied("invalid_window");
  boolean patient=a.grants().contains("m02:read_patient");
  return scoped(a,()->{
   String join=" FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND s.starts_at>=? AND s.starts_at<?";
   var rows=jdbc.queryForList("SELECT p.id,p.status,p.version,p.patient_ref,p.reason,p.visit_type,p.consultation_started_at,s.starts_at,s.ends_at,"+RESOURCE_NAMES+",r.resource_type"+join+" ORDER BY s.starts_at,p.id LIMIT ?",
    a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),limit+1);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var m:rows.subList(0,Math.min(limit,rows.size()))){
    Map<String,Object> out=new LinkedHashMap<>();
    out.put("appointmentId",str(m.get("id")));out.put("status",str(m.get("status")));out.put("version",((Number)m.get("version")).longValue());
    if(patient)out.put("patientRef",str(m.get("patient_ref")));
    out.put("startsAt",((Timestamp)m.get("starts_at")).toInstant().toString());out.put("endsAt",((Timestamp)m.get("ends_at")).toInstant().toString());
    out.put("resourceCode",str(m.get("resource_code")));out.put("resourceType",str(m.get("resource_type")));putNames(out,m);
    // What the patient told reception: only to a caller who may read patients, as on the other appointment reads.
    if(patient){out.put("reason",m.get("reason"));out.put("visitType",m.get("visit_type"));}
    out.put("consultationStartedAt",instant(m.get("consultation_started_at")));
    items.add(out);
   }
   Map<String,Object> counts=new TreeMap<>();long total=0;
   for(var c:jdbc.queryForList("SELECT p.status,count(*) AS n"+join+" GROUP BY p.status",a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to))){
    long n=((Number)c.get("n")).longValue();counts.put(str(c.get("status")),n);total+=n;
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("from",from.toString());out.put("to",to.toString());out.put("items",items);out.put("hasMore",rows.size()>limit);out.put("truncated",rows.size()>limit);
   out.put("total",total);out.put("statusCounts",counts);
   // Bookings by service, all dates from the window start on: open appointments (REQUESTED, CONFIRMED) per resource code. Counts only.
   // Every service with an open booking is returned (no top-N cut, so a report total equals the sum); bookedByServiceLimited says so.
   Map<String,Object> byService=new TreeMap<>(),serviceNames=new TreeMap<>();
   for(var c:jdbc.queryForList("SELECT "+RESOURCE_NAMES+",count(*) AS n FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
     "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id "+
     "WHERE p.cell_id=? AND p.facility_id=? AND s.starts_at>=? AND p.status IN ('REQUESTED','CONFIRMED') GROUP BY r.resource_code,r.name_en,r.name_fr ORDER BY r.resource_code",
     a.cell(),a.facility(),Timestamp.from(from))){
    String service=str(c.get("resource_code"));
    byService.put(service,((Number)c.get("n")).longValue());
    Map<String,Object> named=new LinkedHashMap<>();named.put("en",c.get("resource_name_en"));named.put("fr",c.get("resource_name_fr"));
    serviceNames.put(service,named);
   }
   out.put("bookedByService",byService);
   out.put("bookedByServiceNames",serviceNames);
   out.put("bookedByServiceLimited",false);
   return out;
  });
 }

 private static String instant(Object at){return at==null?null:((Timestamp)at).toInstant().toString();}
 /** Most appointments, and most free slots, one diary answers. Past it the reply says truncated: a list is never cut without saying so. */
 private static final int DIARY_ROWS=1000;
 /**
  * The doctor's clinic diary (read only): the appointments and the free slots of a window of at most 8 days, earliest first.
  * Whose diary: the resource asked for; else every active resource the caller staffs (staff-resource map, or an unrevoked roster shift in
  * the window). A caller linked to none gets the whole facility's appointments with scope FACILITY and no free slots, so that the page can
  * ask for a clinic. Free means what availability() means: open, still to come, not booked, not held, and covered by a shift when required.
  * viewerMay names the appointment commands this caller's own permissions allow; every command checks again.
  */
 public Map<String,Object> diary(Actor a,Instant from,Instant to,UUID resourceId){
  a.require("m02:read");
  if(from==null||to==null||!to.isAfter(from)||Duration.between(from,to).compareTo(Duration.ofDays(8))>0)throw new Denied("invalid_window");
  boolean patient=a.grants().contains("m02:read_patient");
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to);
  return scoped(a,()->{
   String pick="SELECT r.id,"+RESOURCE_NAMES+",r.resource_type,r.location FROM medicuria_schedule.resources r WHERE r.cell_id=? AND r.facility_id=? AND r.status='ACTIVE' AND ";
   List<Map<String,Object>> clinics=resourceId!=null
    ?jdbc.queryForList(pick+"r.id=?",a.cell(),a.facility(),resourceId)
    :jdbc.queryForList(pick+"(EXISTS(SELECT 1 FROM medicuria_schedule.staff_resource_map m WHERE m.cell_id=r.cell_id AND m.facility_id=r.facility_id AND m.resource_id=r.id AND m.staff_ref=? AND m.active) "+
      "OR EXISTS(SELECT 1 FROM medicuria_schedule.roster_shifts x WHERE x.cell_id=r.cell_id AND x.facility_id=r.facility_id AND x.resource_id=r.id AND x.staff_ref=? AND x.revoked_at IS NULL "+
      "AND x.starts_at<? AND x.ends_at>?)) ORDER BY r.resource_code",a.cell(),a.facility(),a.id(),a.id(),t,f);
   if(resourceId!=null&&clinics.isEmpty())throw new Denied("not_found");
   String ids=clinics.isEmpty()?null:"{"+String.join(",",clinics.stream().map(c->str(c.get("id"))).toList())+"}";
   var rows=jdbc.queryForList("SELECT ap.id,ap.status,ap.version,ap.patient_ref,ap.reason,ap.visit_type,ap.consultation_started_at,p.id AS slot_id,p.starts_at,p.ends_at,p.resource_id,"+
    RESOURCE_NAMES+",r.location,"+SLOT_PRACTITIONER+" FROM medicuria_schedule.slots p"+RESOURCE_JOIN+
    " JOIN medicuria_schedule.appointments ap ON ap.cell_id=p.cell_id AND ap.facility_id=p.facility_id AND ap.slot_id=p.id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.starts_at>=? AND p.starts_at<? AND (?::uuid[] IS NULL OR p.resource_id=ANY(?::uuid[])) ORDER BY p.starts_at,ap.id LIMIT ?",
    a.cell(),a.facility(),f,t,ids,ids,DIARY_ROWS+1);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var m:rows.subList(0,Math.min(DIARY_ROWS,rows.size()))){
    Map<String,Object> one=new LinkedHashMap<>();
    one.put("appointmentId",str(m.get("id")));one.put("status",str(m.get("status")));one.put("version",((Number)m.get("version")).longValue());
    one.put("slotId",str(m.get("slot_id")));one.put("startsAt",instant(m.get("starts_at")));one.put("endsAt",instant(m.get("ends_at")));
    one.put("consultationStartedAt",instant(m.get("consultation_started_at")));
    one.put("resourceId",str(m.get("resource_id")));one.put("resourceCode",str(m.get("resource_code")));putNames(one,m);one.put("location",m.get("location"));
    // The same minimum-necessary rule as the other reads: who the patient is, why they come and who sees them only with m02:read_patient.
    if(patient){
     one.put("patientRef",str(m.get("patient_ref")));one.put("reason",m.get("reason"));one.put("visitType",m.get("visit_type"));
     one.put("practitionerId",m.get("practitionerId")==null?null:str(m.get("practitionerId")));
    }
    items.add(one);
   }
   List<Map<String,Object>> open=new ArrayList<>();
   if(ids!=null)open.addAll(jdbc.queryForList("SELECT p.id,p.starts_at,p.ends_at,p.resource_id FROM medicuria_schedule.slots p"+RESOURCE_JOIN+
    " WHERE p.cell_id=? AND p.facility_id=? AND p.resource_id=ANY(?::uuid[]) AND p.status='OPEN' AND p.starts_at>clock_timestamp() AND p.starts_at>=? AND p.starts_at<? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointments x WHERE x.cell_id=p.cell_id AND x.facility_id=p.facility_id AND x.slot_id=p.id AND x.status IN('REQUESTED','CONFIRMED','ARRIVED')) "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointment_extra_slots x WHERE x.cell_id=p.cell_id AND x.facility_id=p.facility_id AND x.slot_id=p.id AND x.released_at IS NULL) "+
    "AND (NOT r.roster_required OR EXISTS(SELECT 1 FROM medicuria_schedule.roster_shifts x WHERE x.cell_id=p.cell_id AND x.facility_id=p.facility_id AND x.resource_id=p.resource_id AND x.revoked_at IS NULL "+
    "AND x.starts_at<=p.starts_at AND x.ends_at>=p.ends_at AND (r.required_qualification IS NULL OR r.required_qualification=ANY(x.qualifications)))) "+
    "ORDER BY p.starts_at,p.id LIMIT ?",a.cell(),a.facility(),ids,f,t,DIARY_ROWS+1));
   List<Map<String,Object>> free=new ArrayList<>();
   for(var m:open.subList(0,Math.min(DIARY_ROWS,open.size()))){
    Map<String,Object> one=new LinkedHashMap<>();
    one.put("slotId",str(m.get("id")));one.put("startsAt",instant(m.get("starts_at")));one.put("endsAt",instant(m.get("ends_at")));one.put("resourceId",str(m.get("resource_id")));
    free.add(one);
   }
   List<Map<String,Object>> named=new ArrayList<>();
   for(var c:clinics){
    Map<String,Object> one=new LinkedHashMap<>();
    one.put("resourceId",str(c.get("id")));one.put("resourceCode",str(c.get("resource_code")));one.put("resourceType",str(c.get("resource_type")));putNames(one,c);one.put("location",c.get("location"));
    named.add(one);
   }
   List<String> may=new ArrayList<>();
   for(var c:List.of(Map.entry("m02:book","book"),Map.entry("m02:confirm","confirm"),Map.entry("m02:arrive","arrive"),Map.entry("m02:no_show","no-show"),
     Map.entry("m02:cancel","cancel"),Map.entry("m02:fulfil","start")))if(a.grants().contains(c.getKey()))may.add(c.getValue());
   // m02.doctor.mayManageAppointments OFF (V570): a doctor's confirm, no-show, cancel and start buttons are shown switched off, matching the refusal.
   if(!frontDesk(a)){
    var doctor=jdbc.queryForList("SELECT mode FROM medicuria_schedule.doctor_appointment_settings WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
    if(!doctor.isEmpty()&&!"ON".equals(str(doctor.get(0).get("mode"))))may.removeAll(List.of("confirm","no-show","cancel","start"));
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("from",from.toString());out.put("to",to.toString());
   out.put("scope",resourceId!=null?"RESOURCE":clinics.isEmpty()?"FACILITY":"OWN");
   out.put("resources",named);out.put("items",items);out.put("free",free);
   out.put("truncated",rows.size()>DIARY_ROWS||open.size()>DIARY_ROWS);out.put("viewerMay",may);
   return out;
  });
 }

 public record LinkRequest(UUID encounterRef,UUID referralRef){}
 /** Open, future, unbooked slots of one ACTIVE resource inside a bounded window, earliest first. */
 public Map<String,Object> availability(Actor a,UUID resourceId,Instant from,Instant to,int limit){
  a.require("m02:read");
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toDays()>31||limit<1||limit>100)throw new Denied("invalid_window");
  return scoped(a,()->{
   var resource=shownResource(a,resourceId); // booking locks and checks the slot again
   if(!"ACTIVE".equals(resource.get("status")))throw new Denied("resource_not_active");
   boolean rosterRequired=Boolean.TRUE.equals(resource.get("roster_required"));
   String qualification=resource.get("required_qualification")==null?null:str(resource.get("required_qualification"));
   String extraClause="AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointment_extra_slots x WHERE x.cell_id=s.cell_id AND x.facility_id=s.facility_id AND x.slot_id=s.id AND x.released_at IS NULL) "+
    (rosterRequired?"AND EXISTS(SELECT 1 FROM medicuria_schedule.roster_shifts r WHERE r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.resource_id=s.resource_id AND r.revoked_at IS NULL "+
     "AND r.starts_at<=s.starts_at AND r.ends_at>=s.ends_at AND (?::text IS NULL OR ?::text=ANY(r.qualifications))) ":"");
   List<Object> args=new ArrayList<>(List.of(a.cell(),a.facility(),resourceId,java.sql.Timestamp.from(from),java.sql.Timestamp.from(to)));
   if(rosterRequired){args.add(qualification);args.add(qualification);}
   args.add(limit);
   var slots=jdbc.queryForList("SELECT s.id,s.starts_at,s.ends_at FROM medicuria_schedule.slots s WHERE s.cell_id=? AND s.facility_id=? AND s.resource_id=? "+
    "AND s.status='OPEN' AND s.starts_at>clock_timestamp() AND s.starts_at>=? AND s.starts_at<? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointments p WHERE p.cell_id=s.cell_id AND p.facility_id=s.facility_id AND p.slot_id=s.id AND p.status IN('REQUESTED','CONFIRMED','ARRIVED')) "+
    extraClause+"ORDER BY s.starts_at,s.id LIMIT ?",args.toArray());
   List<Map<String,Object>> items=new ArrayList<>();
   for(var s:slots){Map<String,Object> m=new LinkedHashMap<>();m.put("slotId",str(s.get("id")));m.put("startsAt",((Timestamp)s.get("starts_at")).toInstant().toString());m.put("endsAt",((Timestamp)s.get("ends_at")).toInstant().toString());items.add(m);}
   Map<String,Object> out=new LinkedHashMap<>();out.put("resourceId",resourceId.toString());out.put("resourceCode",str(resource.get("resource_code")));
   out.put("resourceNameEn",resource.get("name_en"));out.put("resourceNameFr",resource.get("name_fr"));out.put("slots",items);
   return out;
  });
 }
 /** Binds the appointment once to the encounter created at check-in and/or the originating referral (opaque ids). */
 public Reply link(Actor a,UUID key,UUID id,LinkRequest req){
  a.require("m02:link");
  if(req==null||(req.encounterRef()==null&&req.referralRef()==null))throw new Denied("invalid_link");
  return command(a,key,"LINK",List.of(id,req),()->{
   var appointment=row(a,"appointments",id);
   if(Set.of("CANCELLED","NO_SHOW").contains(str(appointment.get("status"))))throw new Denied("appointment_closed");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointment_links WHERE cell_id=? AND facility_id=? AND appointment_id=?",a.cell(),a.facility(),id).isEmpty())
    throw new Denied("already_linked");
   if(req.encounterRef()!=null&&!Set.of("ARRIVED","FULFILLED").contains(str(appointment.get("status"))))throw new Denied("encounter_requires_arrival");
   jdbc.update("INSERT INTO medicuria_schedule.appointment_links(cell_id,facility_id,appointment_id,encounter_ref,referral_ref,linked_by) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),id,req.encounterRef(),req.referralRef(),a.id());
   audit(a,key,"APPOINTMENT",id,"LINKED",((Number)appointment.get("version")).longValue());
   return new Reply(201,Map.of("id",id.toString(),"linked",true));
  });
 }
 /** The visit and referral linked to an appointment. */
 public Map<String,Object> links(Actor a,UUID id){
  a.require("m02:read");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT encounter_ref,referral_ref,linked_at FROM medicuria_schedule.appointment_links WHERE cell_id=? AND facility_id=? AND appointment_id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Denied("not_found");
   var m=rows.get(0);Map<String,Object> out=new LinkedHashMap<>();
   out.put("encounterRef",m.get("encounter_ref")==null?null:str(m.get("encounter_ref")));
   out.put("referralRef",m.get("referral_ref")==null?null:str(m.get("referral_ref")));
   out.put("linkedAt",str(m.get("linked_at")));
   return out;
  });
 }
 /** Adds something that can be booked: a clinic, room, provider or device. A required qualification always means that a roster is required too. */
 public Reply resource(Actor a,UUID key,Resource req){
  a.require("m02:resource_write");
  if(req==null)throw new Denied("invalid_resource");
  return command(a,key,"RESOURCE",req,()->{
   String type=code(req.resourceType()),resource=code(req.resourceCode());
   if(!Set.of("CLINIC","ROOM","PROVIDER","EQUIPMENT","IMAGING").contains(type))throw new Denied("invalid_resource");
   UUID uuid=UUID.randomUUID();
   String qualification=req.requiredQualification();
   if(qualification!=null&&!qualification.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Denied("invalid_resource");
   boolean roster=Boolean.TRUE.equals(req.rosterRequired())||qualification!=null;
   String location=optionalText(req.location(),1,120,"invalid_resource");
   String nameEn=optionalText(req.nameEn(),1,120,"invalid_resource"),nameFr=optionalText(req.nameFr(),1,120,"invalid_resource");
   jdbc.update("INSERT INTO medicuria_schedule.resources(id,cell_id,facility_id,resource_code,resource_type,created_by,roster_required,required_qualification,location,name_en,name_fr) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?)",uuid,a.cell(),a.facility(),resource,type,a.id(),roster,qualification,location,nameEn,nameFr);
   audit(a,key,"resource",uuid,"CREATE",1);
   return result(201,uuid,"ACTIVE",1);
  });
 }
 /** Names an existing resource in English and French. Optimistic version and audit in the same transaction; the code never changes. */
 public Reply nameResource(Actor a,UUID key,UUID id,ResourceNames req){
  a.require("m02:resource_write");
  if(req==null)throw new Denied("invalid_resource");
  return command(a,key,"RESOURCE_NAMES",List.of(id,req),()->{
   var r=row(a,"resources",id);v(r,req.expectedVersion());
   String nameEn=optionalText(req.nameEn(),1,120,"invalid_resource"),nameFr=optionalText(req.nameFr(),1,120,"invalid_resource");
   jdbc.update("UPDATE medicuria_schedule.resources SET name_en=?,name_fr=?,version=version+1 WHERE cell_id=? AND facility_id=? AND id=?",
    nameEn,nameFr,a.cell(),a.facility(),id);
   audit(a,key,"resource",id,"RENAME",req.expectedVersion()+1);
   return result(200,id,str(r.get("status")),req.expectedVersion()+1);
  });
 }
 /**
  * Publishes a slot of at most 24 hours in the future. Reception may do so where the hospital allows it; the version of that setting is kept on the
  * slot.
  */
 public Reply slot(Actor a,UUID key,Slot req){
  requirePublisher(a);
  if(req==null||req.resourceId()==null||req.startsAt()==null||req.endsAt()==null)
   throw new Denied("invalid_slot");
  return command(a,key,"SLOT",req,()->{
   if(!req.endsAt().isAfter(req.startsAt())||
     !req.startsAt().isAfter(clock.instant())||
     req.endsAt().isAfter(req.startsAt().plusSeconds(86400)))
    throw new Denied("invalid_slot");
   if(!"ACTIVE".equals(row(a,"resources",req.resourceId()).get("status")))
    throw new Denied("resource_not_active");
   Long stamp=publishStamp(a);   // null = scheduler publish; a version = reception publish under the ON setting
   if(req.visitMinutes()!=null){
    // One entry, every visit of the clinic: a time that overlaps a slot already there is skipped and counted (the database refuses the overlap),
    // as a weekly rule does, so a clinic published twice makes nothing twice.
    int created=0,skipped=0;UUID first=null;
    for(Instant[] w:visits(req.startsAt(),req.endsAt(),req.visitMinutes())){
     UUID id=UUID.randomUUID();
     int n=jdbc.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,starts_at,ends_at,created_by,published_by_reception,reception_setting_version) "+
      "VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",id,a.cell(),a.facility(),req.resourceId(),Timestamp.from(w[0]),Timestamp.from(w[1]),a.id(),stamp!=null,stamp);
     if(n==0){skipped++;continue;}
     if(first==null)first=id;
     created++;audit(a,key,"slot",id,"PUBLISH",1);
    }
    Map<String,Object> out=new LinkedHashMap<>();
    if(first!=null)out.put("id",first.toString());
    out.put("status","OPEN");out.put("version",1);out.put("slotsCreated",created);out.put("slotsSkipped",skipped);
    return new Reply(201,out);
   }
   UUID uuid=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,"+
    "starts_at,ends_at,created_by,published_by_reception,reception_setting_version) VALUES(?,?,?,?,?,?,?,?,?)",
    uuid,a.cell(),a.facility(),req.resourceId(),Timestamp.from(req.startsAt()),
    Timestamp.from(req.endsAt()),a.id(),stamp!=null,stamp);
   audit(a,key,"slot",uuid,"PUBLISH",1);
   return result(201,uuid,"OPEN",1);
  });
 }
 /** Books a slot, with up to four more slots of other resources for the same time. All slots are locked first, so two people cannot take the same one. */
 public Reply book(Actor a,UUID key,Booking req){
  a.require("m02:book");
  if(req==null||req.slotId()==null)throw new Denied("invalid_booking");
  return command(a,key,"BOOK",req,()->{
   intake(a,req.proofId(),req.patientRef(),"BOOK");
   if(req.proxyRef()!=null)consent.requireProxyConsent(a,req.patientRef(),req.proxyRef());
   List<UUID> extra=req.additionalSlotIds()==null?List.of():req.additionalSlotIds();
   for(UUID e:extra)if(e==null)throw new Denied("invalid_booking");
   if(extra.size()>4||new HashSet<>(extra).size()!=extra.size()||extra.contains(req.slotId()))throw new Denied("invalid_booking");
   List<UUID> slots=new ArrayList<>(extra);slots.add(req.slotId());
   lockSlots(a,slots);
   var primary=checkSlot(a,req.slotId());
   Set<Object> resources=new HashSet<>();resources.add(primary.get("resource_id"));
   for(UUID e:extra){
    var held=checkSlot(a,e);
    if(!resources.add(held.get("resource_id")))throw new Denied("invalid_booking");
    if(((Timestamp)held.get("starts_at")).after((Timestamp)primary.get("starts_at"))||((Timestamp)held.get("ends_at")).before((Timestamp)primary.get("ends_at")))
     throw new Denied("invalid_booking");
    if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",
      a.cell(),a.facility(),e).isEmpty())throw new Denied("slot_not_open");
   }
   UUID uuid=UUID.randomUUID();
   String reason=optionalText(req.reason(),2,500,"invalid_booking");
   if(req.visitType()!=null&&!VISIT_TYPES.contains(req.visitType()))throw new Denied("invalid_booking");
   jdbc.update("INSERT INTO medicuria_schedule.appointments(id,cell_id,facility_id,patient_ref,proof_id,"+
    "slot_id,creator_id,last_actor,reason,visit_type) VALUES(?,?,?,?,?,?,?,?,?,?)",
    uuid,a.cell(),a.facility(),req.patientRef(),req.proofId(),req.slotId(),a.id(),a.id(),reason,req.visitType());
   for(UUID e:extra)jdbc.update("INSERT INTO medicuria_schedule.appointment_extra_slots(cell_id,facility_id,appointment_id,slot_id,held_by) VALUES(?,?,?,?,?)",
    a.cell(),a.facility(),uuid,e,a.id());
   audit(a,key,"appointment",uuid,"REQUEST",1);
   return result(201,uuid,"REQUESTED",1);
  });
 }
 /** Same step without a reason code. */
 public Reply appointmentAction(Actor a,UUID key,UUID id,String action,Version request){
  String permission=switch(action){
   case "confirm"->"m02:confirm";case "arrive"->"m02:arrive";
   case "fulfil"->"m02:fulfil";case "cancel"->"m02:cancel";
   case "no-show"->"m02:no_show";default->throw new Denied("invalid_action");
  };
  a.require(permission);
  if(request==null)throw new Denied("invalid_version");
  return appointmentAction(a,key,id,action,new Closure(request.expectedVersion(),null));
 }
 /** Confirms, receives, completes or cancels an appointment, or marks it as missed. Each step has its own right and its allowed earlier states. */
 public Reply appointmentAction(Actor a,UUID key,UUID id,String action,Closure request){
  String permission=switch(action){
   case "confirm"->"m02:confirm";case "arrive"->"m02:arrive";
   case "fulfil"->"m02:fulfil";case "cancel"->"m02:cancel";
   case "no-show"->"m02:no_show";default->throw new Denied("invalid_action");
  };
  a.require(permission);
  if(request==null)throw new Denied("invalid_version");
  if(request.reasonCode()!=null){
   code(request.reasonCode());
   if(!Set.of("cancel","no-show").contains(action))throw new Denied("invalid_code");
  }
  return command(a,key,"APPOINTMENT_"+action,List.of(id,request.reasonCode()==null?(Object)new Version(request.expectedVersion()):request),()->{
   // Doctors (no front-desk Arrived) act here only while m02.doctor.mayManageAppointments is ON; "arrive" stays front desk only.
   if(!"arrive".equals(action)&&!patientGivesUp(a,action,request))requireDoctorAppointments(a);
   var row=row(a,"appointments",id);v(row,request.expectedVersion());
   String previous=str(row.get("status")),next=switch(action){
    case "confirm"->"CONFIRMED";case "arrive"->"ARRIVED";case "fulfil"->"FULFILLED";
    case "cancel"->"CANCELLED";case "no-show"->"NO_SHOW";default->throw new Denied("invalid_action");
   };
   if(!((previous.equals("REQUESTED")&&Set.of("CONFIRMED","CANCELLED").contains(next))||
       (previous.equals("CONFIRMED")&&Set.of("ARRIVED","CANCELLED","NO_SHOW").contains(next))||
       (previous.equals("ARRIVED")&&Set.of("FULFILLED","CANCELLED").contains(next))||
       (previous.equals("NO_SHOW")&&next.equals("ARRIVED"))))
    throw new Denied("invalid_transition");
   // Marked as not come, then here after all: allowed while it is still the day of the appointment and nobody else has its time (V571).
   if(previous.equals("NO_SHOW")&&(jdbc.queryForList("SELECT 1 FROM medicuria_schedule.slots WHERE cell_id=? AND facility_id=? AND id=? AND starts_at>clock_timestamp()-interval '24 hours'",
      a.cell(),a.facility(),row.get("slot_id")).isEmpty()||
     !jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND slot_id=? AND id<>? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",
      a.cell(),a.facility(),row.get("slot_id"),id).isEmpty()))
    throw new Denied("invalid_transition");
   if(Set.of("CONFIRMED","ARRIVED","FULFILLED").contains(next))
    patient(a,(UUID)row.get("proof_id"),(UUID)row.get("patient_ref"));
   jdbc.update("UPDATE medicuria_schedule.appointments SET status=?,version=version+1,"+
    "last_actor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    next,a.id(),a.cell(),a.facility(),id);
   if(request.reasonCode()!=null)
    jdbc.update("INSERT INTO medicuria_schedule.appointment_closure_reasons(cell_id,facility_id,appointment_id,status,reason_code,recorded_by) VALUES(?,?,?,?,?,?)",
     a.cell(),a.facility(),id,next,request.reasonCode(),a.id());
   if(Set.of("CANCELLED","NO_SHOW","FULFILLED").contains(next))
    jdbc.update("UPDATE medicuria_schedule.appointment_extra_slots SET released_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND appointment_id=? AND released_at IS NULL",
     a.cell(),a.facility(),id);
   audit(a,key,"appointment",id,next,request.expectedVersion()+1,request.reasonCode());
   return result(200,id,next,request.expectedVersion()+1);
  });
 }
 /**
  * The drawn step "With doctor" (V568): the consultation of an arrived patient begins. The appointment stays ARRIVED; the time and the
  * person are stamped once. Needs m02:fulfil, the permission of whoever completes the visit, and a proof that still holds (V013).
  */
 public Reply startConsultation(Actor a,UUID key,UUID id,Version req){
  a.require("m02:fulfil");
  if(req==null)throw new Denied("invalid_version");
  return command(a,key,"CONSULTATION_START",List.of(id,req),()->{
   requireDoctorAppointments(a); // "With doctor" is the doctor's own diary step under the same setting.
   var appt=row(a,"appointments",id);v(appt,req.expectedVersion());
   if(!"ARRIVED".equals(appt.get("status"))||appt.get("consultation_started_at")!=null)throw new Denied("invalid_transition");
   patient(a,(UUID)appt.get("proof_id"),(UUID)appt.get("patient_ref"));
   jdbc.update("UPDATE medicuria_schedule.appointments SET consultation_started_at=clock_timestamp(),consultation_started_by=?,version=version+1,"+
    "last_actor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",a.id(),a.id(),a.cell(),a.facility(),id);
   audit(a,key,"appointment",id,"CONSULTATION_STARTED",req.expectedVersion()+1);
   return result(200,id,"ARRIVED",req.expectedVersion()+1);
  });
 }
 private record HoldMove(UUID previous,UUID replacement){}
 /** For each extra slot of the appointment, the slot of the same resource that covers the new time, or null when there is none. */
 private List<HoldMove> companionSlots(Actor a,UUID appointment,UUID target){
  // Slots of a resource cannot overlap (V001). Exactly one slot can cover the new primary window.
  return jdbc.query("""
   SELECT held.slot_id, replacement.id
   FROM medicuria_schedule.appointment_extra_slots held
   JOIN medicuria_schedule.slots old ON (old.cell_id,old.facility_id,old.id)=(held.cell_id,held.facility_id,held.slot_id)
   JOIN medicuria_schedule.slots target ON (target.cell_id,target.facility_id,target.id)=(held.cell_id,held.facility_id,?)
   LEFT JOIN medicuria_schedule.slots replacement ON (replacement.cell_id,replacement.facility_id,replacement.resource_id)=(old.cell_id,old.facility_id,old.resource_id)
    AND replacement.resource_id<>target.resource_id AND replacement.starts_at<=target.starts_at AND replacement.ends_at>=target.ends_at
   WHERE held.cell_id=? AND held.facility_id=? AND held.appointment_id=? AND held.released_at IS NULL
   ORDER BY held.slot_id
   """,(rs,n)->new HoldMove(rs.getObject(1,UUID.class),rs.getObject(2,UUID.class)),target,a.cell(),a.facility(),appointment);
 }
 /** Moves an appointment with its extra slots. Refused as a whole when one of them has no free slot at the new time. The slots are locked first. */
 public Reply reschedule(Actor a,UUID key,UUID id,Move move){
  a.require("m02:book");
  if(move==null||move.slotId()==null)throw new Denied("invalid_slot");
  if(move.reasonCode()!=null)code(move.reasonCode());
  return command(a,key,"RESCHEDULE",List.of(id,move),()->{
   var appt=row(a,"appointments",id);v(appt,move.expectedVersion());
   if(!Set.of("REQUESTED","CONFIRMED").contains(str(appt.get("status"))))
    throw new Denied("invalid_transition");
   if(move.slotId().equals(appt.get("slot_id")))throw new Denied("invalid_slot");
   patient(a,(UUID)appt.get("proof_id"),(UUID)appt.get("patient_ref"));
   var companions=companionSlots(a,id,move.slotId());
   var slots=new ArrayList<UUID>(List.of((UUID)appt.get("slot_id"),move.slotId()));
   for(var hold:companions){
    if(hold.replacement()==null)throw new Denied("companion_slot_unavailable");
    slots.add(hold.previous());slots.add(hold.replacement());
   }
   lockSlots(a,slots);
   checkSlot(a,move.slotId());
   for(var hold:companions){
    checkSlot(a,hold.replacement(),id);
    if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",
      a.cell(),a.facility(),hold.replacement()).isEmpty())throw new Denied("companion_slot_unavailable");
   }
   for(var hold:companions){
    if(hold.previous().equals(hold.replacement()))continue;
    jdbc.update("UPDATE medicuria_schedule.appointment_extra_slots SET released_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND appointment_id=? AND slot_id=? AND released_at IS NULL",
     a.cell(),a.facility(),id,hold.previous());
    jdbc.update("INSERT INTO medicuria_schedule.appointment_extra_slots(cell_id,facility_id,appointment_id,slot_id,held_by) VALUES(?,?,?,?,?)",
     a.cell(),a.facility(),id,hold.replacement(),a.id());
   }
   jdbc.update("UPDATE medicuria_schedule.appointments SET slot_id=?,version=version+1,"+
    "last_actor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    move.slotId(),a.id(),a.cell(),a.facility(),id);
   audit(a,key,"appointment",id,"RESCHEDULE",move.expectedVersion()+1,move.reasonCode());
   return result(200,id,str(appt.get("status")),move.expectedVersion()+1);
  });
 }
 /** Puts a patient on the waiting list of a resource, with a priority from 1 to 9 and an optional wished period. */
 public Reply waitlist(Actor a,UUID key,Wait req){
  a.require("m02:waitlist");
  if(req==null||req.resourceId()==null)throw new Denied("invalid_waitlist");
  return command(a,key,"WAITLIST",req,()->{
   intake(a,req.proofId(),req.patientRef(),"WAITLIST");
   if(!"ACTIVE".equals(row(a,"resources",req.resourceId()).get("status")))
    throw new Denied("resource_not_active");
   UUID uid=UUID.randomUUID();
   int priority=req.priority()==null?5:req.priority();
   if(priority<1||priority>9)throw new Denied("invalid_waitlist");
   if(req.preferredFrom()!=null&&req.preferredUntil()!=null&&!req.preferredUntil().isAfter(req.preferredFrom()))
    throw new Denied("invalid_waitlist");
   jdbc.update("INSERT INTO medicuria_schedule.waitlist(id,cell_id,facility_id,patient_ref,"+
    "proof_id,resource_id,created_by,updated_by,priority,preferred_from,preferred_until) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    uid,a.cell(),a.facility(),req.patientRef(),req.proofId(),req.resourceId(),a.id(),a.id(),priority,
    req.preferredFrom()==null?null:Timestamp.from(req.preferredFrom()),
    req.preferredUntil()==null?null:Timestamp.from(req.preferredUntil()));
   audit(a,key,"waitlist",uid,"CREATE",1);
   return result(201,uid,"WAITING",1);
  });
 }
 /** Offers a free slot of the same resource, inside the wished period. The offer does not book it: the slot is checked again when it is accepted. */
 public Reply offer(Actor a,UUID key,UUID id,Offer req){
  a.require("m02:offer");
  if(req==null||req.slotId()==null)throw new Denied("invalid_offer");
  return command(a,key,"OFFER",List.of(id,req),()->{
   var w=row(a,"waitlist",id);v(w,req.expectedVersion());
   if(!"WAITING".equals(w.get("status")))throw new Denied("invalid_transition");
   var slot=checkSlot(a,req.slotId());
   if(!slot.get("resource_id").equals(w.get("resource_id")))throw new Denied("invalid_resource");
   Instant begins=((Timestamp)slot.get("starts_at")).toInstant();
   if(w.get("preferred_from")!=null&&begins.isBefore(((Timestamp)w.get("preferred_from")).toInstant())
     ||w.get("preferred_until")!=null&&!begins.isBefore(((Timestamp)w.get("preferred_until")).toInstant()))
    throw new Denied("outside_preferred_window");
   Instant now=clock.instant();
   if(req.expiresAt()!=null&&(!req.expiresAt().isAfter(now)||req.expiresAt().isAfter(now.plusSeconds(30L*86400))))
    throw new Denied("invalid_offer_expiry");
   jdbc.update("UPDATE medicuria_schedule.waitlist SET status='OFFERED',offered_slot_id=?,offer_expires_at=?,"+
    "updated_by=?,version=version+1,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND id=?",req.slotId(),
    req.expiresAt()==null?null:Timestamp.from(req.expiresAt()),a.id(),a.cell(),a.facility(),id);
   audit(a,key,"waitlist",id,"OFFER",req.expectedVersion()+1);
   return result(200,id,"OFFERED",req.expectedVersion()+1);
  });
 }
 /** Turns an offer into an appointment. Refused when the offer has ended or the slot was taken meanwhile. An open follow-up of the entry is linked to it. */
 public Reply accept(Actor a,UUID key,UUID id,Version request){
  a.require("m02:waitlist_accept");
  if(request==null)throw new Denied("invalid_version");
  return command(a,key,"ACCEPT_OFFER",List.of(id,request),()->{
   var w=row(a,"waitlist",id);v(w,request.expectedVersion());
   if(!"OFFERED".equals(w.get("status")))throw new Denied("invalid_transition");
   if(w.get("offer_expires_at")!=null&&!((Timestamp)w.get("offer_expires_at")).toInstant().isAfter(clock.instant()))
    throw new Denied("offer_expired");
   patient(a,(UUID)w.get("proof_id"),(UUID)w.get("patient_ref"));
   checkSlot(a,(UUID)w.get("offered_slot_id"));
   UUID appt=UUID.randomUUID();
   // The follow-up a doctor asked for with this entry (V569): its reason goes with the appointment, and it is linked below.
   var asked=jdbc.queryForList("SELECT id,version,reason FROM medicuria_schedule.follow_ups WHERE cell_id=? AND facility_id=? AND waitlist_id=? AND status='OPEN' AND appointment_id IS NULL FOR UPDATE",
    a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO medicuria_schedule.appointments(id,cell_id,facility_id,patient_ref,proof_id,"+
    "slot_id,creator_id,last_actor,reason,visit_type) VALUES(?,?,?,?,?,?,?,?,?,?)",
    appt,a.cell(),a.facility(),w.get("patient_ref"),w.get("proof_id"),
    w.get("offered_slot_id"),a.id(),a.id(),asked.isEmpty()?null:asked.get(0).get("reason"),asked.isEmpty()?null:"FOLLOW_UP");
   jdbc.update("UPDATE medicuria_schedule.waitlist SET status='BOOKED',appointment_id=?,"+
    "updated_by=?,version=version+1,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND id=?",appt,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"appointment",appt,"REQUEST",1);
   audit(a,key,"waitlist",id,"BOOKED",request.expectedVersion()+1);
   // The doctor then reads "Booked", and later "Came" or "Did not come", from the appointment itself.
   if(!asked.isEmpty()){
    UUID follow=(UUID)asked.get(0).get("id");long next=((Number)asked.get(0).get("version")).longValue()+1;
    jdbc.update("UPDATE medicuria_schedule.follow_ups SET appointment_id=?,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",
     appt,next,a.id(),a.cell(),a.facility(),follow);
    audit(a,key,"follow_up",follow,"link",next);
   }
   return result(200,id,"BOOKED",request.expectedVersion()+1);
  });
 }

 /**
  * Ends an open offer as EXPIRED, as drawn: staff press "Offer expired" when the patient will not answer, before or after the answer date.
  * EXPIRED is final and keeps what was offered (V567); the slot is free again, because only an OFFERED entry holds it.
  */
 public Reply expireOffer(Actor a,UUID key,UUID id,Version req){
  a.require("m02:offer");
  if(req==null)throw new Denied("invalid_version");
  return command(a,key,"EXPIRE_OFFER",List.of(id,req),()->{
   var w=row(a,"waitlist",id);v(w,req.expectedVersion());
   if(!"OFFERED".equals(w.get("status")))throw new Denied("invalid_transition");
   jdbc.update("UPDATE medicuria_schedule.waitlist SET status='EXPIRED',updated_by=?,version=version+1,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    a.id(),a.cell(),a.facility(),id);
   audit(a,key,"waitlist",id,"OFFER_EXPIRED",req.expectedVersion()+1);
   return result(200,id,"EXPIRED",req.expectedVersion()+1);
  });
 }
 /** Takes a patient off the waitlist with a coded reason. A WAITING or OFFERED entry may be cancelled; an open offer is withdrawn with it. */
 public Reply cancelWaitlist(Actor a,UUID key,UUID id,Closure req){
  a.require("m02:waitlist");
  if(req==null||req.reasonCode()==null)throw new Denied("reason_required");
  code(req.reasonCode());
  return command(a,key,"CANCEL_WAITLIST",List.of(id,req),()->{
   var w=row(a,"waitlist",id);v(w,req.expectedVersion());
   if(!Set.of("WAITING","OFFERED").contains(str(w.get("status"))))throw new Denied("invalid_transition");
   jdbc.update("UPDATE medicuria_schedule.waitlist SET status='CANCELLED',cancel_reason=?,offered_slot_id=NULL,offer_expires_at=NULL,"+
    "updated_by=?,version=version+1,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    req.reasonCode(),a.id(),a.cell(),a.facility(),id);
   audit(a,key,"waitlist",id,"CANCELLED",req.expectedVersion()+1);
   return result(200,id,"CANCELLED",req.expectedVersion()+1);
  });
 }
 /**
  * Availability exception: a coded reason blocks an unbooked, unoffered slot; unblock reopens it. Allowed with m02:slot_block, or with
  * m02:book while the hospital setting m02.reception.mayPublishSlots is ON (the rule publishing follows); the V567 trigger re-checks the stamp.
  */
 public Reply blockSlot(Actor a,UUID key,UUID id,Block req){
  requireBlocker(a);
  if(req==null)throw new Denied("invalid_block");
  code(req.reasonCode());
  return command(a,key,"BLOCK_SLOT",List.of(id,req),()->{
   Long stamp=receptionStamp(a,"m02:slot_block");
   var s=row(a,"slots",id);v(s,req.expectedVersion());
   if(!"OPEN".equals(s.get("status")))throw new Denied("invalid_transition");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",
     a.cell(),a.facility(),id).isEmpty()
    ||!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointment_extra_slots WHERE cell_id=? AND facility_id=? AND slot_id=? AND released_at IS NULL",
     a.cell(),a.facility(),id).isEmpty())throw new Denied("slot_in_use");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_schedule.waitlist WHERE cell_id=? AND facility_id=? AND offered_slot_id=? AND status='OFFERED'",
     a.cell(),a.facility(),id).isEmpty())throw new Denied("slot_in_use");
   jdbc.update("UPDATE medicuria_schedule.slots SET status='BLOCKED',block_reason=?,reception_block_setting_version=?,reception_block_slot_version=?,version=version+1 WHERE cell_id=? AND facility_id=? AND id=?",
    req.reasonCode(),stamp,stamp==null?null:req.expectedVersion()+1,a.cell(),a.facility(),id);
   audit(a,key,"slot",id,"BLOCK",req.expectedVersion()+1);
   return result(200,id,"BLOCKED",req.expectedVersion()+1);
  });
 }
 /** Opens a blocked slot again. */
 public Reply unblockSlot(Actor a,UUID key,UUID id,Version req){
  requireBlocker(a);
  if(req==null)throw new Denied("invalid_version");
  return command(a,key,"UNBLOCK_SLOT",List.of(id,req),()->{
   Long stamp=receptionStamp(a,"m02:slot_block");
   var s=row(a,"slots",id);v(s,req.expectedVersion());
   if(!"BLOCKED".equals(s.get("status")))throw new Denied("invalid_transition");
   jdbc.update("UPDATE medicuria_schedule.slots SET status='OPEN',block_reason=NULL,reception_block_setting_version=?,reception_block_slot_version=?,version=version+1 WHERE cell_id=? AND facility_id=? AND id=?",
    stamp,stamp==null?null:req.expectedVersion()+1,a.cell(),a.facility(),id);
   audit(a,key,"slot",id,"UNBLOCK",req.expectedVersion()+1);
   return result(200,id,"OPEN",req.expectedVersion()+1);
  });
 }
 /** Appointment history from the immutable audit trail; the staff identifier is returned only to m02:read_patient holders. */
 public Map<String,Object> history(Actor a,UUID id,int limit){
  a.require("m02:read");
  if(limit<1||limit>100)throw new Denied("invalid_limit");
  return scoped(a,()->{
   if(jdbc.queryForList("SELECT 1 FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND id=?",
     a.cell(),a.facility(),id).isEmpty())throw new Denied("not_found");
   boolean identified=a.grants().contains("m02:read_patient");
   var rows=jdbc.queryForList("SELECT action,version,created_at,reason_code"+(identified?",actor_id":"")+
    " FROM medicuria_schedule.audit_events WHERE cell_id=? AND facility_id=? AND aggregate_id=? "+
    "ORDER BY created_at,id LIMIT ?",a.cell(),a.facility(),id,limit);
   return Map.<String,Object>of("appointmentId",id.toString(),"events",rows);
  });
 }

 private static String zone(String tz){
  if(tz==null||!ZoneId.getAvailableZoneIds().contains(tz))throw new Denied("invalid_time_zone");
  return tz;
 }
 /**
  * The settings of this service: whoever reads appointments, or whoever may only change the settings. That second right opens no appointment and no follow-up.
  */
 private static void settingsReader(Actor a){if(!a.grants().contains("m02:facility_settings"))a.require("m02:read");}
 /** The zone in use until the hospital saves its own: the one given at installation, else the shipped default. */
 private ZoneId installZone=ZoneId.of("Africa/Douala");
 /** Reads the zone given at installation. A name that is not a time zone stops the start, so no day is ever counted in a wrong zone unseen. */
 @org.springframework.beans.factory.annotation.Autowired
 void installZone(@Value("${medicuria.scheduling.facility-zone:}")String given){if(!given.isBlank())installZone=ZoneId.of(zone(given.strip()));}
 /** The zone of this service while no hospital has saved one. */
 ZoneId installZone(){return installZone;}
 /** The hospital's time zone, read in the caller's own transaction. */
 ZoneId zoneOf(Actor a){
  var saved=jdbc.queryForList("SELECT time_zone FROM medicuria_schedule.facility_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return saved.isEmpty()||saved.get(0)==null?installZone:ZoneId.of(saved.get(0));
 }
 /** The hospital's time zone. Other services read it here; "configured" is false while none is saved, and "defaultTimeZone" is then the one in use. */
 public Map<String,Object> facility(Actor a){
  settingsReader(a);
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT time_zone,version FROM medicuria_schedule.facility_settings WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
   Map<String,Object> out=new LinkedHashMap<>();
   if(rows.isEmpty()){out.put("configured",false);out.put("defaultTimeZone",installZone.getId());return out;}
   out.put("configured",true);out.put("timeZone",str(rows.get(0).get("time_zone")));
   out.put("version",((Number)rows.get(0).get("version")).longValue());
   return out;
  });
 }
 /** Sets the facility IANA zone (rule expansion and display only; all instants stay UTC). Optimistic: expectedVersion must match once configured. */
 public Reply setFacility(Actor a,UUID key,FacilitySettings req){
  a.require("m02:facility_settings");
  if(req==null)throw new Denied("invalid_time_zone");
  return command(a,key,"FACILITY_SETTINGS",req,()->{
   String tz=zone(req.timeZone());
   var rows=jdbc.queryForList("SELECT version FROM medicuria_schedule.facility_settings WHERE cell_id=? AND facility_id=? FOR UPDATE",a.cell(),a.facility());
   if(rows.isEmpty()){
    if(req.expectedVersion()!=null&&req.expectedVersion()!=0)throw new Denied("stale_version");
    if(jdbc.update("INSERT INTO medicuria_schedule.facility_settings(cell_id,facility_id,time_zone,updated_by) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),tz,a.id())!=1)throw new Denied("stale_version");
    audit(a,key,"facility",a.facility(),"TIME_ZONE_SET",1);
    return result(201,a.facility(),"CONFIGURED",1);
   }
   long version=((Number)rows.get(0).get("version")).longValue();
   if(req.expectedVersion()==null||req.expectedVersion()!=version)throw new Denied("stale_version");
   jdbc.update("UPDATE medicuria_schedule.facility_settings SET time_zone=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=?",
    tz,a.id(),a.cell(),a.facility());
   audit(a,key,"facility",a.facility(),"TIME_ZONE_SET",version+1);
   return result(200,a.facility(),"CONFIGURED",version+1);
  });
 }
 /** Reception booking capability that the setting m02.reception.mayPublishSlots may extend to slot publishing. */
 static final String RECEPTION_BOOK="m02:book";
 /** Doctors book too (m02:book); only the front desk also marks people Arrived, so both together mean reception for this setting. */
 static final String RECEPTION_ARRIVE="m02:arrive";
 private static boolean frontDesk(Actor a){return a.grants().contains(RECEPTION_BOOK)&&a.grants().contains(RECEPTION_ARRIVE);}
 /** Marks a patient as not come: the desk's daily work, which the appointment planner does not hold. */
 static final String RECEPTION_NO_SHOW="m02:no_show";
 /**
  * The receptionist's job also holds the planner's m02:slot_publish, so that right alone must not pass by the setting: whoever does the desk's daily
  * work follows it. Not concerned: the planner (no m02:no_show) and the head of reception (m02:slot_block, the supervisor's right), so that
  * somebody can still open slots while it is OFF.
  */
 private static boolean followsReceptionSetting(Actor a){
  return frontDesk(a)&&a.grants().contains(RECEPTION_NO_SHOW)&&!a.grants().contains("m02:slot_block");
 }
 /** True when the command's own right counts whatever the setting says. */
 private static boolean ownSlotRight(Actor a,String permission){return a.grants().contains(permission)&&!followsReceptionSetting(a);}
 /** Stamp for a reception publish while the hospital has never set m02.reception.mayPublishSlots (default ON, V566). */
 private static final Long RECEPTION_DEFAULT_VERSION=0L;
 /** Cheap pre-check outside the transaction: only a scheduler or a reception booker can ever publish; the setting is checked in publishStamp. */
 private static void requirePublisher(Actor a){
  if(!a.grants().contains("m02:slot_publish")&&!frontDesk(a))throw new Denied("permission_denied");
 }
 /**
  * Who may publish (owner decision 20 Dec 2026): a scheduler with m02:slot_publish always (returns null, no stamp; see followsReceptionSetting);
  * otherwise a reception user with m02:book and m02:arrive only while this hospital's setting is ON (returns the setting version to stamp
  * on the slot; the V564/V566 trigger re-checks that stamped version, so the database refuses a bypass). Default ON as drawn:
  * a hospital with no settings row stamps version 0, "installation default".
  * Must run inside the command transaction; FOR SHARE keeps the setting from flipping between the check and the insert.
  */
 private Long publishStamp(Actor a){return receptionStamp(a,"m02:slot_publish");}
 /** Same cheap pre-check for blocking and reopening a slot. */
 private static void requireBlocker(Actor a){
  if(!a.grants().contains("m02:slot_block")&&!frontDesk(a))throw new Denied("permission_denied");
 }
 /** The rule above for one slot command: null with that command's own permission, else the setting version reception relies on. */
 private Long receptionStamp(Actor a,String permission){
  if(ownSlotRight(a,permission))return null;
  a.require(RECEPTION_BOOK);a.require(RECEPTION_ARRIVE);
  var rows=jdbc.queryForList("SELECT mode,version FROM medicuria_schedule.reception_publish_settings WHERE cell_id=? AND facility_id=? FOR SHARE",a.cell(),a.facility());
  if(rows.isEmpty())return RECEPTION_DEFAULT_VERSION;
  if(!"ON".equals(str(rows.get(0).get("mode"))))throw new Denied("permission_denied");
  return ((Number)rows.get(0).get("version")).longValue();
 }
 /** Reads m02.reception.mayPublishSlots (ON when never set) and whether the viewer may publish slots now (drives the Publish slot button). */
 public Map<String,Object> receptionPublish(Actor a){
  settingsReader(a);
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT mode,version,reason_code,updated_at FROM medicuria_schedule.reception_publish_settings WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
   String mode=rows.isEmpty()?"ON":str(rows.get(0).get("mode"));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("configured",!rows.isEmpty());out.put("mode",mode);
   out.put("version",rows.isEmpty()?0L:((Number)rows.get(0).get("version")).longValue());
   if(!rows.isEmpty())out.put("reasonCode",str(rows.get(0).get("reason_code")));
   boolean reception="ON".equals(mode)&&frontDesk(a);
   out.put("viewerMayPublish",ownSlotRight(a,"m02:slot_publish")||reception);
   out.put("viewerMayBlock",ownSlotRight(a,"m02:slot_block")||reception);
   // The waiting list page offers only the steps this viewer's own permissions allow; every command checks again.
   out.put("viewerMayOffer",a.grants().contains("m02:offer"));
   out.put("viewerMayAccept",a.grants().contains("m02:waitlist_accept"));
   out.put("viewerMayWaitlist",a.grants().contains("m02:waitlist"));
   return out;
  });
 }
 private static final Set<String> SETTING_REASONS=Set.of("HOSPITAL_POLICY","STAFFING","SAFETY_REVIEW","CORRECTION");
 /** Changes m02.reception.mayPublishSlots. Optimistic (expectedVersion), audited and sent through the outbox in the same transaction; V564 keeps the version history. */
 public Reply setReceptionPublish(Actor a,UUID key,ReceptionPublishSettings req){
  a.require("m02:facility_settings");
  if(req==null||!Set.of("OFF","ON").contains(req.mode())||!SETTING_REASONS.contains(req.reasonCode()))throw new Denied("invalid_setting");
  return command(a,key,"RECEPTION_PUBLISH_SETTINGS",req,()->{
   var rows=jdbc.queryForList("SELECT version FROM medicuria_schedule.reception_publish_settings WHERE cell_id=? AND facility_id=? FOR UPDATE",a.cell(),a.facility());
   if(rows.isEmpty()){
    if(req.expectedVersion()!=null&&req.expectedVersion()!=0)throw new Denied("stale_version");
    if(jdbc.update("INSERT INTO medicuria_schedule.reception_publish_settings(cell_id,facility_id,mode,reason_code,updated_by) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),req.mode(),req.reasonCode(),a.id())!=1)throw new Denied("stale_version");
    audit(a,key,"facility",a.facility(),"RECEPTION_PUBLISH_"+req.mode(),1);
    return result(201,a.facility(),req.mode(),1);
   }
   long version=((Number)rows.get(0).get("version")).longValue();
   if(req.expectedVersion()==null||req.expectedVersion()!=version)throw new Denied("stale_version");
   jdbc.update("UPDATE medicuria_schedule.reception_publish_settings SET mode=?,reason_code=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=?",
    req.mode(),req.reasonCode(),a.id(),a.cell(),a.facility());
   audit(a,key,"facility",a.facility(),"RECEPTION_PUBLISH_"+req.mode(),version+1);
   return result(200,a.facility(),req.mode(),version+1);
  });
 }
 /** The other steps of an appointment. Whoever holds one of them works with appointments as staff. */
 private static final Set<String> STAFF_STEPS=Set.of("m02:book","m02:confirm","m02:arrive","m02:no_show","m02:fulfil");
 /**
  * A patient gives up their own booking in the patient portal. The portal's connection may read a patient's appointments and cancel, nothing else, and
  * names the reason PATIENT_REQUEST; it checks that the booking is the patient's own. The setting for doctors does not concern it. A doctor always
  * holds other steps too, so writing this reason does not open the setting for a doctor.
  */
 private static boolean patientGivesUp(Actor a,String action,Closure request){
  return "cancel".equals(action)&&"PATIENT_REQUEST".equals(request.reasonCode())&&Collections.disjoint(a.grants(),STAFF_STEPS);
 }
 /**
  * Hospital setting m02.doctor.mayManageAppointments (owner decision 21 Dec 2026, default ON as drawn). A doctor is a person holding the
  * appointment rights without the front-desk pair (m02:book with m02:arrive); front desk staff are never affected. When the hospital
  * switched it OFF, a doctor is refused with doctor_appointments_off even though the job holds the right. Runs inside the command
  * transaction; FOR SHARE keeps the setting from flipping between this check and the update.
  */
 private void requireDoctorAppointments(Actor a){
  if(frontDesk(a))return;
  var rows=jdbc.queryForList("SELECT mode FROM medicuria_schedule.doctor_appointment_settings WHERE cell_id=? AND facility_id=? FOR SHARE",a.cell(),a.facility());
  if(!rows.isEmpty()&&!"ON".equals(str(rows.get(0).get("mode"))))throw new Denied("doctor_appointments_off");
 }
 /** Reads m02.doctor.mayManageAppointments (ON when never set) and whether this viewer, as a doctor, may act on appointments now. */
 public Map<String,Object> doctorAppointments(Actor a){
  settingsReader(a);
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT mode,version,reason_code FROM medicuria_schedule.doctor_appointment_settings WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
   String mode=rows.isEmpty()?"ON":str(rows.get(0).get("mode"));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("configured",!rows.isEmpty());out.put("mode",mode);
   out.put("version",rows.isEmpty()?0L:((Number)rows.get(0).get("version")).longValue());
   if(!rows.isEmpty())out.put("reasonCode",str(rows.get(0).get("reason_code")));
   out.put("viewerMayManage",frontDesk(a)||"ON".equals(mode));
   return out;
  });
 }
 /** Changes m02.doctor.mayManageAppointments. Optimistic (expectedVersion), audited and sent through the outbox in the same transaction; V570 keeps the version history. */
 public Reply setDoctorAppointments(Actor a,UUID key,ReceptionPublishSettings req){
  a.require("m02:facility_settings");
  if(req==null||!Set.of("OFF","ON").contains(req.mode())||!SETTING_REASONS.contains(req.reasonCode()))throw new Denied("invalid_setting");
  return command(a,key,"DOCTOR_APPOINTMENT_SETTINGS",req,()->{
   var rows=jdbc.queryForList("SELECT version FROM medicuria_schedule.doctor_appointment_settings WHERE cell_id=? AND facility_id=? FOR UPDATE",a.cell(),a.facility());
   if(rows.isEmpty()){
    if(req.expectedVersion()!=null&&req.expectedVersion()!=0)throw new Denied("stale_version");
    if(jdbc.update("INSERT INTO medicuria_schedule.doctor_appointment_settings(cell_id,facility_id,mode,reason_code,updated_by) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),req.mode(),req.reasonCode(),a.id())!=1)throw new Denied("stale_version");
    audit(a,key,"facility",a.facility(),"DOCTOR_APPOINTMENTS_"+req.mode(),1);
    return result(201,a.facility(),req.mode(),1);
   }
   long version=((Number)rows.get(0).get("version")).longValue();
   if(req.expectedVersion()==null||req.expectedVersion()!=version)throw new Denied("stale_version");
   jdbc.update("UPDATE medicuria_schedule.doctor_appointment_settings SET mode=?,reason_code=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=?",
    req.mode(),req.reasonCode(),a.id(),a.cell(),a.facility());
   audit(a,key,"facility",a.facility(),"DOCTOR_APPOINTMENTS_"+req.mode(),version+1);
   return result(200,a.facility(),req.mode(),version+1);
  });
 }
 /** Expands a weekly rule (local wall-clock time in the facility zone, DST-correct) into UTC slots. Slots in the past or overlapping existing ones are skipped and counted. */
 public Reply recurrence(Actor a,UUID key,Recurrence req){
  requirePublisher(a);
  if(req==null||req.resourceId()==null||req.validFrom()==null||req.validUntil()==null||req.daysOfWeek()==null||req.localStart()==null)
   throw new Denied("invalid_recurrence");
  return command(a,key,"RECURRENCE",req,()->{
   final LocalTime start;
   try{start=LocalTime.parse(req.localStart());}catch(java.time.format.DateTimeParseException e){throw new Denied("invalid_recurrence");}
   long span=java.time.temporal.ChronoUnit.DAYS.between(req.validFrom(),req.validUntil());
   Set<Integer> days=new TreeSet<>();
   for(Integer d:req.daysOfWeek()){if(d==null||d<1||d>7)throw new Denied("invalid_recurrence");days.add(d);}
   if(span<0||span>92||req.durationMinutes()<5||req.durationMinutes()>1440||days.isEmpty()||days.size()!=req.daysOfWeek().size())
    throw new Denied("invalid_recurrence");
   ZoneId zoneId=zoneOf(a);
   if(!"ACTIVE".equals(row(a,"resources",req.resourceId()).get("status")))throw new Denied("resource_not_active");
   List<Instant[]> windows=new ArrayList<>();
   for(java.time.LocalDate d=req.validFrom();!d.isAfter(req.validUntil());d=d.plusDays(1)){
    if(!days.contains(d.getDayOfWeek().getValue()))continue;
    Instant startsAt=ZonedDateTime.of(d,start,zoneId).toInstant();
    // With a visit length, each day's window is cut into its visits; without one it is one slot, as before.
    windows.addAll(visits(startsAt,startsAt.plus(Duration.ofMinutes(req.durationMinutes())),req.visitMinutes()));
   }
   if(windows.size()>(req.visitMinutes()==null?200:SLOTS_PER_ENTRY))throw new Denied("invalid_recurrence");
   Long stamp=publishStamp(a);   // same rule as a single slot: every expanded slot carries the stamp
   UUID rule=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_schedule.recurrence_rules(id,cell_id,facility_id,resource_id,time_zone,local_start,duration_minutes,days_of_week,valid_from,valid_until,created_by) "+
    "VALUES(?,?,?,?,?,?::time,?,?::smallint[],?::date,?::date,?)",rule,a.cell(),a.facility(),req.resourceId(),zoneId.getId(),start.toString(),
    req.durationMinutes(),"{"+String.join(",",days.stream().map(String::valueOf).toList())+"}",req.validFrom().toString(),req.validUntil().toString(),a.id());
   int created=0,skipped=0;
   for(Instant[] w:windows){
    if(!w[0].isAfter(clock.instant())){skipped++;continue;}
    UUID slot=UUID.randomUUID();
    int n=jdbc.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,starts_at,ends_at,created_by,recurrence_rule_id,published_by_reception,reception_setting_version) "+
     "VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",slot,a.cell(),a.facility(),req.resourceId(),Timestamp.from(w[0]),Timestamp.from(w[1]),a.id(),rule,stamp!=null,stamp);
    if(n==0){skipped++;continue;}
    created++;audit(a,key,"slot",slot,"PUBLISH",1);
   }
   audit(a,key,"rule",rule,"EXPAND",1);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("id",rule.toString());out.put("status","ACTIVE");out.put("version",1);
   out.put("timeZone",zoneId.getId());out.put("slotsCreated",created);out.put("slotsSkipped",skipped);
   return new Reply(201,out);
  });
 }
 private static final java.util.regex.Pattern QUALIFICATION=java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{1,63}");
 private static final java.util.regex.Pattern SOURCE=java.util.regex.Pattern.compile("[a-z][a-z0-9_.-]{1,39}");
 /** Roster feed contract (inbox): idempotent on (source,sourceEventId). The feed owns the truth; nothing here invents a shift. */
 public Reply ingestShift(Actor a,UUID key,RosterShift req){
  a.require("m02:roster_ingest");
  if(req==null||req.resourceId()==null||req.staffRef()==null||req.startsAt()==null||req.endsAt()==null||req.sourceEventId()==null||req.source()==null
    ||!SOURCE.matcher(req.source()).matches()||!req.endsAt().isAfter(req.startsAt())||req.endsAt().isAfter(req.startsAt().plusSeconds(86400)))
   throw new Denied("invalid_shift");
  List<String> qualifications=req.qualifications()==null?List.of():req.qualifications();
  if(qualifications.size()>16)throw new Denied("invalid_shift");
  for(String q:qualifications)if(q==null||!QUALIFICATION.matcher(q).matches())throw new Denied("invalid_shift");
  return command(a,key,"ROSTER_SHIFT",req,()->{
   row(a,"resources",req.resourceId());
   if(jdbc.update("INSERT INTO medicuria_schedule.inbox_messages(cell_id,facility_id,source,message_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
     a.cell(),a.facility(),req.source(),req.sourceEventId())==0){
    var existing=jdbc.queryForList("SELECT id FROM medicuria_schedule.roster_shifts WHERE cell_id=? AND facility_id=? AND source=? AND source_event_id=?",
     a.cell(),a.facility(),req.source(),req.sourceEventId());
    UUID known=existing.isEmpty()?req.sourceEventId():(UUID)existing.get(0).get("id");
    return result(200,known,"DUPLICATE",1);
   }
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_schedule.roster_shifts(id,cell_id,facility_id,resource_id,staff_ref,starts_at,ends_at,qualifications,source,source_event_id,ingested_by) "+
    "VALUES(?,?,?,?,?,?,?,?::text[],?,?,?)",id,a.cell(),a.facility(),req.resourceId(),req.staffRef(),Timestamp.from(req.startsAt()),Timestamp.from(req.endsAt()),
    "{"+String.join(",",qualifications)+"}",req.source(),req.sourceEventId(),a.id());
   audit(a,key,"roster",id,"INGEST",1);
   return result(201,id,"ACTIVE",1);
  });
 }
 /**
  * Inbox for M01 identity changes: revokes every unrevoked proof that names the patient, in this facility, in one transaction with the audit row.
  * Idempotent twice over: the command key replays its answer, and the M01 event id is recorded once, so a redelivery with a new key revokes nothing more.
  * Bookings made with a revoked proof keep their history; the next step on them needs a new proof (V013 current_proof).
  */
 public Reply revokePatientProofs(Actor a,UUID key,ProofRevocation req){
  a.require("m02:proof_revoke");
  if(req==null||req.patientRef()==null||req.sourceEventId()==null||!Set.of("PATIENT_MERGED","MERGE_REVERSED","IDENTITY_CHANGED",DECEASED,DEATH_CORRECTED).contains(req.reason()))throw new Denied("invalid_revocation");
  return command(a,key,"PROOF_REVOKE",req,()->{
   if(jdbc.update("INSERT INTO medicuria_schedule.inbox_messages(cell_id,facility_id,source,message_id) VALUES(?,?,'medicuria-m01',?) ON CONFLICT DO NOTHING",
     a.cell(),a.facility(),req.sourceEventId())==0)return new Reply(200,Map.of("status","DUPLICATE","revoked",0));
   // A death marked by mistake is taken back: the proofs that still stand stay, and reception books the lost appointments again.
   if(DEATH_CORRECTED.equals(req.reason())){
    audit(a,key,"patient_proof",req.sourceEventId(),DEATH_CORRECTED,1);
    return new Reply(200,Map.of("status","CORRECTED","revoked",0,"toRebook",askToRebook(a,key,req.patientRef())));
   }
   int revoked=jdbc.update("UPDATE medicuria_schedule.patient_proofs SET revoked_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND patient_ref=? AND revoked_at IS NULL",
    a.cell(),a.facility(),req.patientRef());
   audit(a,key,"patient_proof",req.sourceEventId(),"REVOKE_"+req.reason(),1);
   if(DECEASED.equals(req.reason()))return new Reply(200,Map.of("status","REVOKED","revoked",revoked,"cancelled",cancelForDeath(a,key,req.patientRef())));
   return new Reply(200,Map.of("status","REVOKED","revoked",revoked));
  });
 }
 private static final String DECEASED="DECEASED",DEATH_CORRECTED="DEATH_CORRECTED",PATIENT_DECEASED="PATIENT_DECEASED";
 /**
  * The patient died: the appointments still to come and the open waiting list entries are cancelled, so no reminder goes out for them. Appointments of
  * the past keep their state. Taking a wrong mark back in M01 does not book them again: see askToRebook.
  */
 private int cancelForDeath(Actor a,UUID key,UUID patient){
  int n=0;
  for(var p:jdbc.queryForList("SELECT p.id,p.version FROM medicuria_schedule.appointments p JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.patient_ref=? AND p.status IN ('REQUESTED','CONFIRMED') AND s.ends_at>clock_timestamp() ORDER BY p.id FOR UPDATE OF p",a.cell(),a.facility(),patient)){
   UUID id=(UUID)p.get("id");long version=((Number)p.get("version")).longValue()+1;
   jdbc.update("UPDATE medicuria_schedule.appointments SET status='CANCELLED',version=version+1,last_actor=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",a.id(),a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO medicuria_schedule.appointment_closure_reasons(cell_id,facility_id,appointment_id,status,reason_code,recorded_by) VALUES(?,?,?,'CANCELLED',?,?)",a.cell(),a.facility(),id,PATIENT_DECEASED,a.id());
   jdbc.update("UPDATE medicuria_schedule.appointment_extra_slots SET released_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND appointment_id=? AND released_at IS NULL",a.cell(),a.facility(),id);
   audit(a,key,"appointment",id,"CANCELLED",version,PATIENT_DECEASED);n++;
  }
  for(var w:jdbc.queryForList("SELECT id,version FROM medicuria_schedule.waitlist WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status IN ('WAITING','OFFERED') ORDER BY id FOR UPDATE",a.cell(),a.facility(),patient)){
   UUID id=(UUID)w.get("id");
   jdbc.update("UPDATE medicuria_schedule.waitlist SET status='CANCELLED',cancel_reason=?,offered_slot_id=NULL,offer_expires_at=NULL,updated_by=?,version=version+1,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    PATIENT_DECEASED,a.id(),a.cell(),a.facility(),id);
   audit(a,key,"waitlist",id,"CANCELLED",((Number)w.get("version")).longValue()+1);n++;
  }
  return n;
 }
 /**
  * One follow-up for reception for each appointment and waiting-list place that a wrong death mark cancelled: they stand on the list "to book" the
  * desk already works from. The slots may be taken by now, so nothing is booked by itself. The follow-up's id comes from the cancelled row, so a second
  * correction asks for nothing twice. The words do not mention the death: the list is read at an open desk.
  */
 private int askToRebook(Actor a,UUID key,UUID patient){
  ZoneId zone=zoneOf(a);
  LocalDate today=LocalDate.now(clock.withZone(zone));int n=0;
  for(var p:jdbc.queryForList("SELECT p.id,s.starts_at,"+RESOURCE_NAMES+" FROM medicuria_schedule.appointments p JOIN medicuria_schedule.appointment_closure_reasons c ON c.cell_id=p.cell_id AND c.facility_id=p.facility_id "+
    "AND c.appointment_id=p.id AND c.status='CANCELLED' AND c.reason_code=? JOIN medicuria_schedule.slots s ON s.cell_id=p.cell_id AND s.facility_id=p.facility_id AND s.id=p.slot_id "+
    "JOIN medicuria_schedule.resources r ON r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.id=s.resource_id WHERE p.cell_id=? AND p.facility_id=? AND p.patient_ref=? AND p.status='CANCELLED' ORDER BY s.starts_at,p.id",
    PATIENT_DECEASED,a.cell(),a.facility(),patient)){
   var at=((Timestamp)p.get("starts_at")).toInstant().atZone(zone);
   String when=java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").format(at);
   n+=rebook(a,key,patient,(UUID)p.get("id"),at.toLocalDate().isBefore(today)?today:at.toLocalDate(),
    "Rendez-vous du "+when+" ("+named(p,"resource_name_fr")+") annulé par erreur, à reprendre / Appointment of "+when+" ("+named(p,"resource_name_en")+") cancelled by mistake, book again");
  }
  // A place that a doctor's follow-up put on the list needs no second one: that follow-up is still open.
  for(var w:jdbc.queryForList("SELECT p.id,"+RESOURCE_NAMES+" FROM medicuria_schedule.waitlist p"+RESOURCE_JOIN+" WHERE p.cell_id=? AND p.facility_id=? AND p.patient_ref=? AND p.status='CANCELLED' AND p.cancel_reason=? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.follow_ups f WHERE f.cell_id=p.cell_id AND f.facility_id=p.facility_id AND f.waitlist_id=p.id) ORDER BY p.id",a.cell(),a.facility(),patient,PATIENT_DECEASED))
   n+=rebook(a,key,patient,(UUID)w.get("id"),today,
    "Place en liste d’attente ("+named(w,"resource_name_fr")+") retirée par erreur, à reprendre / Waiting-list place ("+named(w,"resource_name_en")+") removed by mistake, take up again");
  return n;
 }
 private static String named(Map<String,Object> row,String name){return String.valueOf(row.get(name)==null?row.get("resource_code"):row.get(name));}
 private int rebook(Actor a,UUID key,UUID patient,UUID cancelled,LocalDate due,String reason){
  UUID id=UUID.nameUUIDFromBytes(("rebook|"+cancelled).getBytes(StandardCharsets.UTF_8));
  if(jdbc.update("INSERT INTO medicuria_schedule.follow_ups(id,cell_id,facility_id,patient_ref,due_on,reason,requested_by,last_actor) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    id,a.cell(),a.facility(),patient,java.sql.Date.valueOf(due),reason.length()>500?reason.substring(0,500):reason,a.id(),a.id())==0)return 0;
  audit(a,key,"follow_up",id,"requested",1);
  return 1;
 }
 /** Which staff member stands for which bookable resource. Needs m02:read or m02:facility_settings. */
 public List<Map<String,Object>> staffResources(Actor a){
  settingsReader(a);
  return scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT staff_ref,resource_id,active,version,updated_by,updated_at FROM medicuria_schedule.staff_resource_map WHERE cell_id=? AND facility_id=? ORDER BY staff_ref LIMIT 2000",a.cell(),a.facility())){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("staffRef",str(r.get("staff_ref")));m.put("resourceId",str(r.get("resource_id")));m.put("active",r.get("active"));
    m.put("version",((Number)r.get("version")).longValue());m.put("updatedBy",str(r.get("updated_by")));m.put("updatedAt",((Timestamp)r.get("updated_at")).toInstant().toString());
    out.add(m);
   }
   return out;
  });
 }
 /** Maps (or remaps, or switches off) one M24 staff member to a resource of this facility. Optimistic lock and audit in the same transaction. */
 public Reply setStaffResource(Actor a,UUID key,StaffResource req){
  a.require("m02:facility_settings");
  if(req==null||req.staffRef()==null||req.resourceId()==null||req.expectedVersion()==null||req.expectedVersion()<0)throw new Denied("invalid_staff_mapping");
  boolean active=req.active()==null||req.active();
  return command(a,key,"STAFF_RESOURCE",req,()->{
   row(a,"resources",req.resourceId());
   var rows=jdbc.queryForList("SELECT version FROM medicuria_schedule.staff_resource_map WHERE cell_id=? AND facility_id=? AND staff_ref=? FOR UPDATE",a.cell(),a.facility(),req.staffRef());
   if(rows.isEmpty()){
    if(req.expectedVersion()!=0)throw new Denied("stale_version");
    if(jdbc.update("INSERT INTO medicuria_schedule.staff_resource_map(cell_id,facility_id,staff_ref,resource_id,active,updated_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),req.staffRef(),req.resourceId(),active,a.id())!=1)throw new Denied("stale_version");
    audit(a,key,"staff_map",req.staffRef(),active?"MAPPED":"UNMAPPED",1);
    return result(201,req.staffRef(),active?"ACTIVE":"INACTIVE",1);
   }
   long version=((Number)rows.get(0).get("version")).longValue();
   if(req.expectedVersion()!=version)throw new Denied("stale_version");
   jdbc.update("UPDATE medicuria_schedule.staff_resource_map SET resource_id=?,active=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND staff_ref=?",
    req.resourceId(),active,a.id(),a.cell(),a.facility(),req.staffRef());
   audit(a,key,"staff_map",req.staffRef(),active?"MAPPED":"UNMAPPED",version+1);
   return result(200,req.staffRef(),active?"ACTIVE":"INACTIVE",version+1);
  });
 }
 static final String M24_SOURCE="m24-roster";
 /** The longest window of HR's feed, in minutes: 31 days, the same window the appointments pages read. An API limit, not a hospital choice. */
 static final int MAX_HORIZON=31*1440;
 /**
  * One pass of the M24 published roster (GET /api/v1/hr/shift-authority) into roster_shifts. Fail closed: a feed that is not the published M24 roster,
  * carries permissions or is older than it says it is valid for changes nothing. A shift reaches a resource only through an active mapping; the
  * source event id is derived from the M24 shift and the resource, so a repeat pass ingests nothing twice and a remapping gives a new row. A shift
  * that was taken back and is given again (leave ended early, a suspension lifted), or whose hours changed, gets the next number and a new row.
  * A row this worker ingested earlier inside the feed's window that the feed no longer authorises (withheld, removed, unmapped or remapped) is revoked.
  */
 public RosterSync syncPublishedRoster(Actor a,Map<String,Object> feed){
  a.require("m02:roster_ingest");
  Instant generated;int horizon,valid;
  try{
   if(!"M24_PUBLISHED_ROSTER".equals(feed.get("source"))||!Boolean.FALSE.equals(feed.get("carriesPermissions")))throw new Denied("roster_feed_invalid");
   generated=Instant.parse((String)feed.get("generatedAt"));horizon=((Number)feed.get("horizonMinutes")).intValue();valid=((Number)feed.get("validForSeconds")).intValue();
  }catch(RuntimeException e){if(e instanceof Denied d)throw d;throw new Denied("roster_feed_invalid");}
  Instant now=clock.instant();
  if(horizon<1||horizon>MAX_HORIZON||valid<1||valid>900||generated.isAfter(now.plusSeconds(30))||generated.plusSeconds(valid).isBefore(now))throw new Denied("roster_feed_invalid");
  Map<UUID,UUID> mapped=new HashMap<>();
  scoped(a,()->{for(var r:jdbc.queryForList("SELECT staff_ref,resource_id FROM medicuria_schedule.staff_resource_map WHERE cell_id=? AND facility_id=? AND active",a.cell(),a.facility()))
   mapped.put((UUID)r.get("staff_ref"),(UUID)r.get("resource_id"));return 0;});
  int ingested=0,known=0,unmapped=0,refused=0,revoked=0;
  // Everything already ingested that has not ended, read once: a month of shifts is too many to ask for one by one every minute.
  Map<UUID,Map<String,Object>> have=new HashMap<>();
  scoped(a,()->{for(var r:jdbc.queryForList("SELECT source_event_id,starts_at,ends_at,revoked_at FROM medicuria_schedule.roster_shifts WHERE cell_id=? AND facility_id=? AND source=? AND ends_at>?",
    a.cell(),a.facility(),M24_SOURCE,Timestamp.from(generated.minusSeconds(2*86400))))have.put((UUID)r.get("source_event_id"),r);return 0;});
  Set<UUID> expected=new HashSet<>();
  if(!(feed.get("shifts") instanceof List<?> shifts))throw new Denied("roster_feed_invalid");
  for(Object o:shifts){
   if(!(o instanceof Map<?,?> s)){refused++;continue;}
   UUID staff,shift;Instant start,end;
   try{staff=UUID.fromString((String)s.get("actor_id"));shift=UUID.fromString((String)s.get("shift_id"));start=stored((String)s.get("starts_at"));end=stored((String)s.get("ends_at"));}
   catch(RuntimeException e){refused++;continue;}
   UUID resource=mapped.get(staff);
   if(resource==null){unmapped++;continue;}
   String name="m24-shift|"+shift+"|"+resource;UUID event=UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
   for(int next=2;have.get(event) instanceof Map<String,Object> old&&(old.get("revoked_at")!=null||!start.equals(((Timestamp)old.get("starts_at")).toInstant())||!end.equals(((Timestamp)old.get("ends_at")).toInstant()));next++)
    event=UUID.nameUUIDFromBytes((name+"|"+next).getBytes(StandardCharsets.UTF_8));
   expected.add(event);
   if(have.containsKey(event)){known++;continue;}
   try{
    var reply=ingestShift(a,UUID.nameUUIDFromBytes(("m24-ingest|"+event).getBytes(StandardCharsets.UTF_8)),new RosterShift(resource,staff,start,end,List.of(),M24_SOURCE,event));
    if(reply.status()==201)ingested++;else known++;
   }catch(Denied e){refused++;}
  }
  Timestamp lo=Timestamp.from(generated),hi=Timestamp.from(generated.plusSeconds(horizon*60L));
  List<UUID> stale=scoped(a,()->{
   List<UUID> out=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT id,source_event_id FROM medicuria_schedule.roster_shifts WHERE cell_id=? AND facility_id=? AND source=? AND revoked_at IS NULL AND ends_at>? AND starts_at<?",
     a.cell(),a.facility(),M24_SOURCE,lo,hi))if(!expected.contains((UUID)r.get("source_event_id")))out.add((UUID)r.get("id"));
   return out;
  });
  for(UUID id:stale){
   try{revokeShift(a,UUID.nameUUIDFromBytes(("m24-revoke|"+id).getBytes(StandardCharsets.UTF_8)),id);revoked++;}
   catch(Denied e){if(!"invalid_transition".equals(e.code))throw e;}
  }
  return new RosterSync(ingested,known,unmapped,refused,revoked);
 }
 /** A time as PostgreSQL keeps it (whole microseconds, rounded): finer digits in the feed would make every pass see other hours. */
 private static Instant stored(String time){return Instant.parse(time).plusNanos(500).truncatedTo(java.time.temporal.ChronoUnit.MICROS);}
 /** Takes back a shift of the roster. It stays recorded but no longer covers a slot. */
 public Reply revokeShift(Actor a,UUID key,UUID id){
  a.require("m02:roster_ingest");
  return command(a,key,"ROSTER_REVOKE",id,()->{
   var rows=jdbc.queryForList("SELECT revoked_at FROM medicuria_schedule.roster_shifts WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Denied("not_found");
   if(rows.get(0).get("revoked_at")!=null)throw new Denied("invalid_transition");
   jdbc.update("UPDATE medicuria_schedule.roster_shifts SET revoked_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
   audit(a,key,"roster",id,"REVOKE",1);
   return result(200,id,"REVOKED",1);
  });
 }
 /** The shifts of one resource in a window of at most 31 days, without the revoked ones. */
 public Map<String,Object> shifts(Actor a,UUID resourceId,Instant from,Instant to,int limit){
  a.require("m02:read");
  if(from==null||to==null||!to.isAfter(from)||Duration.between(from,to).toDays()>31||limit<1||limit>100)throw new Denied("invalid_window");
  return scoped(a,()->{
   shownResource(a,resourceId);
   var rows=jdbc.queryForList("SELECT id,staff_ref,starts_at,ends_at,array_to_string(qualifications,',') AS quals,source FROM medicuria_schedule.roster_shifts "+
    "WHERE cell_id=? AND facility_id=? AND resource_id=? AND revoked_at IS NULL AND starts_at<? AND ends_at>? ORDER BY starts_at,id LIMIT ?",
    a.cell(),a.facility(),resourceId,Timestamp.from(to),Timestamp.from(from),limit);
   List<Map<String,Object>> items=new ArrayList<>();
   for(var r:rows){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("id",str(r.get("id")));m.put("staffRef",str(r.get("staff_ref")));
    m.put("startsAt",((Timestamp)r.get("starts_at")).toInstant().toString());m.put("endsAt",((Timestamp)r.get("ends_at")).toInstant().toString());
    String q=str(r.get("quals"));m.put("qualifications",q.isEmpty()||q.equals("null")?List.of():List.of(q.split(",")));
    m.put("source",str(r.get("source")));items.add(m);
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("resourceId",resourceId.toString());out.put("shifts",items);
   return out;
  });
 }
 /** Appointment override: a clinical-governance decision. Without a configured OverrideGovernance bean every request is refused (fail closed). */
 public Reply override(Actor a,UUID key,UUID id,OverrideRequest req){
  a.require("m02:override_request");
  if(req==null||req.reasonCode()==null||!req.reasonCode().matches("[A-Z][A-Z0-9_]{1,63}"))throw new Denied("invalid_override");
  return command(a,key,"OVERRIDE",List.of(id,req),()->{
   var appt=row(a,"appointments",id);v(appt,req.expectedVersion());
   override.authorize(a,id,req.reasonCode());
   audit(a,key,"appointment",id,"OVERRIDE_AUTHORIZED",req.expectedVersion());
   return result(200,id,str(appt.get("status")),req.expectedVersion());
  });
 }
 public Reply reminder(Actor a,UUID key,UUID id){return reminder(a,key,id,null);}
 /**
  * A reminder for a REQUESTED or CONFIRMED appointment; the appointment keeps its state and version.
  * method PHONE records a reminder staff already gave by phone: nothing is sent, so no channel is needed. Without a method the M37 reminder
  * contract applies: a minimum-necessary request (no patient identity) goes to the ReminderChannel, refused until a channel is connected.
  */
 public Reply reminder(Actor a,UUID key,UUID id,Reminder req){
  a.require("m02:remind");
  String method=req==null?null:req.method();
  if(method!=null&&!"PHONE".equals(method))throw new Denied("invalid_reminder");
  return command(a,key,"REMINDER",method==null?id:List.of(id,method),()->{
   var appt=row(a,"appointments",id);
   if(!Set.of("REQUESTED","CONFIRMED").contains(str(appt.get("status"))))throw new Denied("invalid_transition");
   String status=str(appt.get("status"));long version=((Number)appt.get("version")).longValue();
   if(method!=null){
    audit(a,key,"appointment",id,"REMINDER_REQUESTED",version,method);
    return result(200,id,status,version);
   }
   var slot=row(a,"slots",(UUID)appt.get("slot_id"));
   reminders.request(a,new SchedulingPorts.ReminderRequest(id,((Timestamp)slot.get("starts_at")).toInstant(),
    zoneOf(a).getId(),a.cell(),a.facility()));
   audit(a,key,"appointment",id,"REMINDER_REQUESTED",version);
   return result(200,id,status,version);
  });
 }
}
