package org.medicuria.triage;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Patient arrivals at consultation points and the facility's intake questions (V484 + R484). The connections are already scoped to the actor's
 * tenant and facility. Every arrival gets the next number of the facility's service day in the same transaction; a repeated command returns the
 * same ticket. Capability and patient-scope checks belong to ConsultationArrivalHttpHandler; this class keeps the data rules.
 */
public final class ConsultationArrivals {
 /** The admission of an arrival whose patient left or died before a doctor's ticket existed. It is read as a removed ticket, so no list waits for the person. */
 static final String DEPARTED="DEPARTED";
 public record Choice(String en,String fr){}
 public record Question(UUID questionId,UUID pointId,int position,String promptEn,String promptFr,String kind,List<Choice> choices,boolean required,boolean active,int revision){}
 /** What was asked and answered, copied at the time of arrival so a later edit of the question never changes a recorded answer. */
 public record Answer(UUID questionId,String promptEn,String promptFr,String value,String valueEn,String valueFr){}
 /**
  * appointment and expectedPatient (V1157): set together, for channel APPOINTMENT only; patient stays null until reception confirms who the person is.
  * bookingReason (V1160): the reason given when booking, when no written question of the point holds it; APPOINTMENT only.
  */
 public record NewArrival(UUID command,UUID pointId,String channel,UUID patient,String declaredName,String declaredPhone,String language,List<Answer> answers,UUID appointment,UUID expectedPatient,String bookingReason){
  public NewArrival(UUID command,UUID pointId,String channel,UUID patient,String declaredName,String declaredPhone,String language,List<Answer> answers){
   this(command,pointId,channel,patient,declaredName,declaredPhone,language,answers,null,null,null);
  }
 }
 public record Recorded(UUID arrivalId,int queueNumber,boolean created,UUID patient,UUID pointId,String state,int revision){}
 public record Arrival(UUID arrivalId,UUID pointId,String pointCode,String pointNameEn,String pointNameFr,boolean pointActive,LocalDate serviceDay,int queueNumber,String channel,
   UUID patient,String declaredName,String declaredPhone,String language,List<Map<String,Object>> answers,String state,String admission,UUID entryId,String queueState,
   int revision,Instant recordedAt,String visitType,String paymentIntent,String payLaterReason,
   // V1152: paymentState follows the eligibility hold (AWAITING_PAYMENT while held for the cashier, then the ticket's payment state);
   // paymentDeferred: the stamped emergency deferral of payment (setting reception.emergency_visit_bypasses_payment).
   String paymentState,boolean paymentDeferred,
   // V1157: the M02 appointment this arrival came from and the patient it was booked for (null for the other channels); removalReason: what was
   // written when the arrival was cancelled or its queue ticket removed, as stored; block and floor of the point as the administrator typed them (V506).
   UUID appointmentId,UUID expectedPatient,String removalReason,String block,String floor,
   // V1160: the reason given when the appointment was booked; null when an answer holds it.
   String bookingReason){}
 public static final Set<String> CHANNELS=Set.of("SELF","GATE","TRIAGE","APPOINTMENT"),KINDS=Set.of("TEXT","YES_NO","CHOICE");
 public static final String AGGREGATE="consultation_arrival";
 private final BedOccupancyJdbc.Connections connections;
 public ConsultationArrivals(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }
 private static void audit(Connection c,TrustedAccessContext a,UUID subject,UUID patient,String action,String reason,Instant now) throws SQLException {
  SafetySql.exec(c,"INSERT INTO consultation_audit (tenant_id,facility_id,audit_id,subject_id,patient_id,action,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),subject,patient,action,a.actorId(),reason,now);
 }
 /** Identifiers and the number only: no name, phone or answer leaves through the outbox. */
 private static void outbox(Connection c,TrustedAccessContext a,UUID arrival,int revision,String event,Map<String,Object> payload) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,arrival,(long)revision,event,arrival,ContentJson.canonical(payload));
 }

 // ---- questions (hospital configuration; starts empty)
 static String choicesJson(List<Choice> choices){
  List<Object> out=new ArrayList<>();
  for(Choice ch:choices){var m=new LinkedHashMap<String,Object>();m.put("en",ch.en());m.put("fr",ch.fr());out.add(m);}
  return ContentJson.canonical(out);
 }
 static List<Choice> choices(String json){
  if(json==null)return List.of();
  List<Choice> out=new ArrayList<>();
  for(var m:ContentJson.objects(ContentJson.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8))))out.add(new Choice(String.valueOf(m.get("en")),String.valueOf(m.get("fr"))));
  return List.copyOf(out);
 }
 private static Question question(ResultSet r) throws SQLException {
  return new Question(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getInt(3),r.getString(4),r.getString(5),r.getString(6),choices(r.getString(7)),r.getBoolean(8),r.getBoolean(9),r.getInt(10));
 }
 private static final String QUESTION="SELECT question_id,point_id,position,prompt_en,prompt_fr,answer_kind,choices::text,required,active,revision FROM consultation_intake_questions ";
 /** All questions, or only the active ones that apply at a point (facility-wide questions and that point's own). */
 public List<Question> questions(boolean activeOnly,UUID point){
  return tx(c->activeOnly
   ?SafetySql.query(c,QUESTION+"WHERE active AND (point_id IS NULL OR point_id=?::uuid) ORDER BY position,prompt_en,question_id",ConsultationArrivals::question,point==null?null:point.toString())
   :SafetySql.query(c,QUESTION+"ORDER BY active DESC,position,prompt_en,question_id",ConsultationArrivals::question));
 }
 /** Adds an intake question, with its audit row. Only a choice question has choices, and it must have some. */
 public Question createQuestion(TrustedAccessContext a,UUID command,UUID point,int position,String en,String fr,String kind,List<Choice> choices,boolean required,Instant now){
  if(!KINDS.contains(kind)||kind.equals("CHOICE")==choices.isEmpty())throw new ConsultationJdbc.Refused("invalid_request");
  return tx(c->{
   var prior=SafetySql.one(c,QUESTION+"WHERE command_id=?",ConsultationArrivals::question,command);
   if(prior.isPresent()){
    if(!prior.get().promptEn().equals(en)||!Objects.equals(prior.get().pointId(),point))throw new ConsultationJdbc.Refused("command_id_reused");
    return prior.get();
   }
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO consultation_intake_questions (tenant_id,facility_id,question_id,command_id,point_id,position,prompt_en,prompt_fr,answer_kind,choices,required,created_by,created_at,updated_by,updated_at) "
     +"VALUES (?,?,?,?,?::uuid,?,?,?,?,?::jsonb,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,point==null?null:point.toString(),position,en,fr,kind,choicesJson(choices),required,a.actorId(),now,a.actorId(),now);
   audit(c,a,id,null,"question.created",null,now);
   return SafetySql.one(c,QUESTION+"WHERE question_id=?",ConsultationArrivals::question,id).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  });
 }
 /** Changes a question or switches it off. Questions are never deleted, because old answers point to them. */
 public int updateQuestion(TrustedAccessContext a,UUID id,int expected,int position,String en,String fr,String kind,List<Choice> choices,boolean required,boolean active,Instant now){
  if(!KINDS.contains(kind)||kind.equals("CHOICE")==choices.isEmpty())throw new ConsultationJdbc.Refused("invalid_request");
  return tx(c->{
   int revision=SafetySql.one(c,"SELECT revision FROM consultation_intake_questions WHERE question_id=? FOR NO KEY UPDATE",r->r.getInt(1),id).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(revision!=expected)throw new ConsultationJdbc.Refused("stale_revision");
   SafetySql.exec(c,"UPDATE consultation_intake_questions SET position=?,prompt_en=?,prompt_fr=?,answer_kind=?,choices=?::jsonb,required=?,active=?,revision=revision+1,updated_by=?,updated_at=? WHERE question_id=?",
    position,en,fr,kind,choicesJson(choices),required,active,a.actorId(),now,id);
   audit(c,a,id,null,"question.updated",active?null:"inactive",now);
   return expected+1;
  });
 }

 // ---- arrivals
 static String answersJson(List<Answer> answers){
  List<Object> out=new ArrayList<>();
  for(Answer x:answers){
   var m=new LinkedHashMap<String,Object>();
   m.put("questionId",x.questionId().toString());m.put("promptEn",x.promptEn());m.put("promptFr",x.promptFr());m.put("value",x.value());
   if(x.valueEn()!=null)m.put("valueEn",x.valueEn());
   if(x.valueFr()!=null)m.put("valueFr",x.valueFr());
   out.add(m);
  }
  return ContentJson.canonical(out);
 }
 /**
  * When ticket {@code t} was placed at its point. A patient moved to another point keeps the time they have waited since (queued_at), so a moved ticket
  * can carry a time before the arrival it now belongs to; the moment of the move, read from the ticket it replaced, is when it was placed.
  */
 private static String placed(String t){
  return ("COALESCE((SELECT max(k.ended_at) FROM consultation_queue_entries k WHERE k.tenant_id=@.tenant_id AND k.facility_id=@.facility_id AND k.patient_id=@.patient_id "
   +"AND k.entry_id<>@.entry_id AND k.queued_at=@.queued_at AND k.end_reason='"+ConsultationJdbc.MOVED+"' AND k.ended_at<=COALESCE(@.ended_at,'infinity'::timestamptz)),@.queued_at)").replace("@",t);
 }
 /**
  * Whether ticket {@code e} belongs to the visit that arrival {@code arrival} started: a ticket at the arrival's own point, or, when the nurse sent the
  * patient on to another point (REG-06), the ticket there. A ticket elsewhere is never taken when it could belong to another arrival of the same patient:
  * one at that point, or one that also has no ticket at its own point yet. Then the arrival simply stays open.
  */
 private static String ofVisit(String arrival){
  return ("(e.point_id=@.point_id OR (NOT EXISTS (SELECT 1 FROM consultation_queue_entries o WHERE o.tenant_id=@.tenant_id AND o.facility_id=@.facility_id AND o.patient_id=@.patient_id "
   +"AND o.point_id=@.point_id AND "+placed("o")+">=@.recorded_at) AND NOT EXISTS (SELECT 1 FROM consultation_arrivals m WHERE m.tenant_id=@.tenant_id AND m.facility_id=@.facility_id "
   +"AND m.patient_id=@.patient_id AND m.arrival_id<>@.arrival_id AND m.state<>'CANCELLED' AND m.recorded_at<="+placed("e")+" AND m.service_day=@.service_day AND (m.point_id=e.point_id OR m.point_id<>@.point_id "
   +"AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries mo WHERE mo.tenant_id=m.tenant_id AND mo.facility_id=m.facility_id AND mo.patient_id=m.patient_id AND mo.point_id=m.point_id "
   +"AND "+placed("mo")+">=m.recorded_at))))) ").replace("@",arrival);
 }
 /** The live queue state of arrival a (ticket q). */
 private static final String STATE="COALESCE(q.state,CASE WHEN a.admission='"+DEPARTED+"' THEN 'REMOVED' END)";
 private static final String ARRIVAL="SELECT a.arrival_id,a.point_id,p.code,p.name_en,p.name_fr,p.active,a.service_day,a.queue_number,a.channel,a.patient_id,a.declared_name,a.declared_phone,a.language,"
  +"a.answers::text,a.state,"
  // The stage follows the gate: queued once a ticket exists, else the open hold's waiting reason (AWAITING_PAYMENT = at the cashier), else what
  // the gate answered at identification. The stored admission is not rewritten; it is read through the live queue and hold.
  +"CASE WHEN q.state IS NOT NULL THEN 'QUEUED' WHEN h.waiting_reason IS NOT NULL THEN h.waiting_reason WHEN x.expired_at IS NOT NULL THEN 'HOLD_EXPIRED' ELSE a.admission END,"
  // The ticket this visit has now: one placed after triage or after paying is found by the visit, not only the one placed at the desk.
  +"COALESCE(q.entry_id,a.entry_id),"+STATE+",a.revision,a.recorded_at,a.visit_type,a.payment_intent,a.pay_later_reason,"
  +"CASE WHEN q.state IS NOT NULL THEN q.payment_state WHEN h.waiting_reason='AWAITING_PAYMENT' THEN 'AWAITING_PAYMENT' "
  +"WHEN a.payment_deferred THEN 'EMERGENCY_PAYMENT_DEFERRED' END,a.payment_deferred,"
  +"a.appointment_id,a.expected_patient_id,CASE WHEN a.state='CANCELLED' THEN a.cancel_reason WHEN q.state='REMOVED' THEN q.end_reason END,p.block_label,p.floor_label,a.booking_reason "
  +"FROM consultation_arrivals a JOIN consultation_points p ON p.tenant_id=a.tenant_id AND p.facility_id=a.facility_id AND p.point_id=a.point_id "
  // The queue state of the visit this arrival started: the patient's latest entry at the point since the arrival.
  +"LEFT JOIN LATERAL (SELECT e.entry_id,e.state,e.payment_state,e.end_reason FROM consultation_queue_entries e WHERE a.patient_id IS NOT NULL AND e.tenant_id=a.tenant_id AND e.facility_id=a.facility_id "
  +"AND e.patient_id=a.patient_id AND "+placed("e")+">=a.recorded_at AND "+ofVisit("a")
  // A ticket placed after the patient came back belongs to the later arrival.
  +"AND NOT EXISTS (SELECT 1 FROM consultation_arrivals n WHERE n.tenant_id=a.tenant_id AND n.facility_id=a.facility_id AND n.patient_id=a.patient_id AND n.point_id=a.point_id "
  +"AND n.state<>'CANCELLED' AND n.recorded_at>a.recorded_at AND n.recorded_at<="+placed("e")+") ORDER BY (e.point_id=a.point_id) DESC,"+placed("e")+" DESC,e.entry_id DESC LIMIT 1) q ON true "
  // The open held request for the patient at the point since the arrival (one at most: V488 unique open index).
  +"LEFT JOIN LATERAL (SELECT hr.waiting_reason FROM consultation_held_requests hr WHERE a.patient_id IS NOT NULL AND hr.tenant_id=a.tenant_id "
  +"AND hr.facility_id=a.facility_id AND hr.patient_id=a.patient_id AND hr.point_id=a.point_id AND hr.released_at IS NULL AND hr.held_at>=a.recorded_at LIMIT 1) h ON true "
  // The latest request since the arrival, when it ran out while the patient was still not eligible (V1237): reception may send the patient again.
  +"LEFT JOIN LATERAL (SELECT lr.expired_at FROM (SELECT hx.expired_at FROM consultation_held_requests hx WHERE a.patient_id IS NOT NULL AND hx.tenant_id=a.tenant_id "
  +"AND hx.facility_id=a.facility_id AND hx.patient_id=a.patient_id AND hx.point_id=a.point_id AND hx.held_at>=a.recorded_at ORDER BY hx.held_at DESC LIMIT 1) lr WHERE lr.expired_at IS NOT NULL) x ON true ";
 /** True when the visit an arrival {@code v} started has ended: its latest ticket (see ofVisit) was completed or removed. The person may arrive again. */
 private static final String ENDED="COALESCE((SELECT e.state FROM consultation_queue_entries e WHERE e.tenant_id=v.tenant_id AND e.facility_id=v.facility_id AND e.patient_id=v.patient_id "
  +"AND "+placed("e")+">=v.recorded_at AND "+ofVisit("v")+"ORDER BY (e.point_id=v.point_id) DESC,"+placed("e")+" DESC,e.entry_id DESC LIMIT 1),CASE WHEN v.admission='"+DEPARTED+"' THEN 'REMOVED' ELSE 'WAITING' END) IN ('COMPLETED','REMOVED')";
 private static Arrival arrival(ResultSet r) throws SQLException {
  var answers=ContentJson.objects(ContentJson.parse(r.getString(14).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  return new Arrival(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getString(5),r.getBoolean(6),r.getObject(7,LocalDate.class),r.getInt(8),
   r.getString(9),r.getObject(10,UUID.class),r.getString(11),r.getString(12),r.getString(13),answers,r.getString(15),r.getString(16),r.getObject(17,UUID.class),r.getString(18),
   r.getInt(19),r.getTimestamp(20).toInstant(),r.getString(21),r.getString(22),r.getString(23),r.getString(24),r.getBoolean(25),
   r.getObject(26,UUID.class),r.getObject(27,UUID.class),r.getString(28),r.getString(29),r.getString(30),r.getString(31));
 }
 /**
  * Records an arrival and gives it the next number of the service day. The same command returns the same ticket; a patient already holding a
  * live ticket at the point today gets that ticket back, never a second number. One whose visit there has ended gets a new number.
  */
 public Recorded record(TrustedAccessContext a,NewArrival n,LocalDate serviceDay,Instant now){
  if(n==null||n.command()==null||n.pointId()==null||!CHANNELS.contains(n.channel())||(n.patient()==null&&n.declaredName()==null)||serviceDay==null
    // An appointment arrival names its appointment and booked patient, and nobody is identified yet; no other channel names them.
    ||"APPOINTMENT".equals(n.channel())!=(n.appointment()!=null)||(n.appointment()==null)!=(n.expectedPatient()==null)||n.appointment()!=null&&n.patient()!=null
    ||n.bookingReason()!=null&&n.appointment()==null)
   throw new ConsultationJdbc.Refused("invalid_request");
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT arrival_id,queue_number,point_id,patient_id,state,revision FROM consultation_arrivals WHERE command_id=?",
    r->new Recorded(r.getObject(1,UUID.class),r.getInt(2),false,r.getObject(4,UUID.class),r.getObject(3,UUID.class),r.getString(5),r.getInt(6)),n.command());
   if(prior.isPresent()){
    if(!prior.get().pointId().equals(n.pointId())||!Objects.equals(prior.get().patient(),n.patient()))throw new ConsultationJdbc.Refused("command_id_reused");
    return prior.get();
   }
   boolean active=SafetySql.one(c,"SELECT active FROM consultation_points WHERE point_id=? FOR KEY SHARE",r->r.getBoolean(1),n.pointId()).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(!active)throw new ConsultationJdbc.Refused("point_inactive");
   if(n.appointment()!=null){
    // One live arrival per appointment: a second press or a retry waits here and gets the first ticket back (the V1157 unique index backs it).
    SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"arrival-appointment|"+a.tenantId()+"|"+a.facilityId()+"|"+n.appointment());
    var first=liveForAppointment(c,n.appointment());
    if(first.isPresent())return first.get();
   }
   // The person: identified, or the one the appointment was booked for. Someone already holding a ticket at the point today keeps that number.
   UUID person=n.patient()!=null?n.patient():n.expectedPatient();
   if(person!=null){
    lockPerson(c,a,person,n.pointId(),serviceDay);
    var live=SafetySql.one(c,"SELECT v.arrival_id,v.queue_number,v.state,v.revision FROM consultation_arrivals v WHERE v.patient_id=? AND v.point_id=? AND v.service_day=? AND v.state<>'CANCELLED' AND NOT ("+ENDED+") ORDER BY v.recorded_at DESC LIMIT 1",
     r->new Recorded(r.getObject(1,UUID.class),r.getInt(2),false,person,n.pointId(),r.getString(3),r.getInt(4)),person,n.pointId(),serviceDay);
    if(live.isPresent())return live.get();
   }
   int number=SafetySql.one(c,"INSERT INTO consultation_arrival_counters (tenant_id,facility_id,service_day,last_number) VALUES (?,?,?,1) "
     +"ON CONFLICT (tenant_id,facility_id,service_day) DO UPDATE SET last_number=consultation_arrival_counters.last_number+1 RETURNING last_number",
    r->r.getInt(1),a.tenantId(),a.facilityId(),serviceDay).orElseThrow(()->new ConsultationJdbc.Refused("unavailable"));
   UUID id=UUID.randomUUID();
   String state=n.patient()==null?"AWAITING_IDENTITY":"REGISTERED";
   SafetySql.exec(c,"INSERT INTO consultation_arrivals (tenant_id,facility_id,arrival_id,command_id,point_id,service_day,queue_number,channel,patient_id,declared_name,declared_phone,language,answers,state,"
     +"recorded_by,recorded_at,updated_by,updated_at,appointment_id,expected_patient_id,booking_reason) VALUES (?,?,?,?,?,?,?,?,?::uuid,?,?,?,?::jsonb,?,?,?,?,?,?::uuid,?::uuid,?)",
    a.tenantId(),a.facilityId(),id,n.command(),n.pointId(),serviceDay,number,n.channel(),n.patient()==null?null:n.patient().toString(),n.declaredName(),n.declaredPhone(),
    n.language()==null?"en":n.language(),answersJson(n.answers()==null?List.of():n.answers()),state,a.actorId(),now,a.actorId(),now,
    n.appointment()==null?null:n.appointment().toString(),n.expectedPatient()==null?null:n.expectedPatient().toString(),n.bookingReason());
   // Nobody is identified yet on an appointment arrival: the audit names the appointment, never the booked patient as if confirmed.
   audit(c,a,id,n.patient(),"arrival.recorded",n.channel()+" #"+number+(n.appointment()==null?"":" appointment "+n.appointment()),now);
   var payload=new LinkedHashMap<String,Object>();
   payload.put("arrivalId",id.toString());payload.put("pointId",n.pointId().toString());payload.put("serviceDay",serviceDay.toString());payload.put("queueNumber",number);
   payload.put("channel",n.channel());payload.put("state",state);
   if(n.patient()!=null)payload.put("patientId",n.patient().toString());
   if(n.appointment()!=null)payload.put("appointmentId",n.appointment().toString());
   outbox(c,a,id,1,"consultation.arrival.recorded",payload);
   return new Recorded(id,number,true,n.patient(),n.pointId(),state,1);
  });
 }
 private static Optional<Recorded> liveForAppointment(Connection c,UUID appointment) throws SQLException {
  return SafetySql.one(c,"SELECT arrival_id,queue_number,patient_id,point_id,state,revision FROM consultation_arrivals WHERE appointment_id=? AND state<>'CANCELLED'",
   r->new Recorded(r.getObject(1,UUID.class),r.getInt(2),false,r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getString(5),r.getInt(6)),appointment);
 }
 /** The live arrival of an M02 appointment, if it already has one (V1157). */
 public Optional<Recorded> forAppointment(UUID appointment){return tx(c->liveForAppointment(c,appointment));}

 // ---- arrival settings (V1157)
 /** Setting keys (registers/facility-settings.d/reception-arrivals.json). */
 public static final String APPOINTMENT_POINTS_KEY="m03.reception.appointmentPoints",STAFF_ON_DUTY_KEY="m03.checkInPoints.staffOnDutyOnly";
 private static final java.util.regex.Pattern RESOURCE=java.util.regex.Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$"),POINT_CODE=java.util.regex.Pattern.compile("^[A-Z][A-Z0-9_]{1,39}$"),
  REASON=java.util.regex.Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 /** Most services one hospital can map: a bound on the stored value, not a hospital choice. */
 private static final int MAX_MAPPED=100;
 /**
  * The settings in force; version 0 (no author) while the facility uses the install defaults.
  * appointmentPoints: M02 service code to check-in point code, default empty (reception is asked for the point).
  * staffOnDutyOnly: the doctor and nurse lists of a point hold only staff on duty today when a roster exists, default true as drawn.
  */
 public record ArrivalSettings(Map<String,String> appointmentPoints,boolean staffOnDutyOnly,long version,Instant changedAt,UUID changedBy,String reasonCode,
   // V1237: the further settings by name (ArrivalOption), each with its default when the hospital has not chosen.
   Map<String,Object> options){}
 static final ArrivalSettings DEFAULTS=new ArrivalSettings(Map.of(),true,0,null,null,null,ArrivalOption.withDefaults(Map.of()));
 private static ArrivalSettings settingsRow(ResultSet r) throws SQLException {
  var points=new TreeMap<String,String>();
  ContentJson.object(ContentJson.parse(r.getString(1).getBytes(java.nio.charset.StandardCharsets.UTF_8))).forEach((k,v)->points.put(k,String.valueOf(v)));
  return new ArrivalSettings(Collections.unmodifiableMap(points),r.getBoolean(2),r.getLong(3),r.getTimestamp(4).toInstant(),r.getObject(5,UUID.class),r.getString(6),ArrivalOption.withDefaults(ArrivalOption.SafetySqlText.parse(r.getString(7))));
 }
 private static final String SETTINGS="SELECT appointment_points::text,staff_on_duty_only,version,changed_at,changed_by,reason_code,options::text FROM consultation_arrival_settings ";
 private static ArrivalSettings settingsIn(Connection c) throws SQLException {
  return SafetySql.one(c,SETTINGS+"ORDER BY version DESC LIMIT 1",ConsultationArrivals::settingsRow).orElse(DEFAULTS);
 }
 public ArrivalSettings settings(){return tx(ConsultationArrivals::settingsIn);}
 /** The active check-in point the hospital mapped to this M02 service; empty when there is no mapping or its point is closed (the desk is then asked). */
 public Optional<UUID> pointForService(String resourceCode){
  return tx(c->{
   String code=resourceCode==null?null:settingsIn(c).appointmentPoints().get(resourceCode);
   return code==null?Optional.<UUID>empty():SafetySql.one(c,"SELECT point_id FROM consultation_points WHERE code=? AND active",r->r.getObject(1,UUID.class),code);
  });
 }
 /**
  * A new version of the arrival settings (consultation:manage at the caller). Exactly one of the two values is given; the other keeps the value in
  * force. {@code seenVersion} is the version the administrator saw (0 = the defaults); another one in force is stale_revision. The same command with
  * the same change answers as before. The version row and its audit row are written in one transaction.
  */
 public ArrivalSettings changeSettings(TrustedAccessContext a,UUID command,long seenVersion,Map<String,String> points,Boolean onDutyOnly,String reasonCode,Instant now){
  return changeSettings(a,command,seenVersion,points,onDutyOnly,null,null,reasonCode,now);
 }
 /** One of the further settings (V1237) in a new version, under the same rules; {@code value} is checked against what the setting takes. */
 public ArrivalSettings changeOption(TrustedAccessContext a,UUID command,long seenVersion,ArrivalOption option,Object value,String reasonCode,Instant now){
  Objects.requireNonNull(option);
  return changeSettings(a,command,seenVersion,null,null,option,option.checked(value),reasonCode,now);
 }
 /**
  * Saves one new version of the arrival settings; exactly one setting may change at a time.
  * A retry answers the stored version. A version changed by somebody else in between is refused.
  */
 private ArrivalSettings changeSettings(TrustedAccessContext a,UUID command,long seenVersion,Map<String,String> points,Boolean onDutyOnly,ArrivalOption option,Object value,String reasonCode,Instant now){
  if(command==null||seenVersion<0||(points==null?0:1)+(onDutyOnly==null?0:1)+(option==null?0:1)!=1||reasonCode==null||!REASON.matcher(reasonCode).matches()
     ||points!=null&&(points.size()>MAX_MAPPED||points.entrySet().stream().anyMatch(e->!RESOURCE.matcher(e.getKey()).matches()||!POINT_CODE.matcher(e.getValue()).matches())))throw new IllegalArgumentException("settings");
  return tx(c->{
   // One writer per facility at a time, so versions stay gap-free.
   SafetySql.one(c,"SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(?,0))) l",r->1,"m03-arrival-settings|"+a.tenantId()+"|"+a.facilityId());
   var replay=SafetySql.one(c,SETTINGS+"WHERE command_id=?",ConsultationArrivals::settingsRow,command);
   if(replay.isPresent()){
    var o=replay.get();
    if(o.version()!=seenVersion+1||!a.actorId().equals(o.changedBy())||!reasonCode.equals(o.reasonCode())||points!=null&&!points.equals(o.appointmentPoints())
       ||onDutyOnly!=null&&onDutyOnly!=o.staffOnDutyOnly()
       ||option!=null&&!value.equals(o.options().get(option.field)))throw new ConsultationJdbc.Refused("conflict");
    return o;
   }
   var current=settingsIn(c);
   if(current.version()!=seenVersion)throw new ConsultationJdbc.Refused("stale_revision");
   Map<String,String> mapped=points==null?current.appointmentPoints():points;
   boolean duty=onDutyOnly==null?current.staffOnDutyOnly():onDutyOnly;
   // A code that names no check-in point of the hospital is refused here in words; the V1157 trigger refuses it too.
   if(points!=null){
    var known=new HashSet<>(SafetySql.query(c,"SELECT code FROM consultation_points",r->r.getString(1)));
    if(!known.containsAll(points.values()))throw new ConsultationJdbc.Refused("invalid_request");
   }
   // Only what the hospital chose is stored; the rest keeps following its default.
   var chosen=new TreeMap<String,Object>(ArrivalOption.SafetySqlText.latestOptions(c));
   if(option!=null)chosen.put(option.field,value);
   SafetySql.exec(c,"INSERT INTO consultation_arrival_settings (tenant_id,facility_id,version,command_id,appointment_points,staff_on_duty_only,reason_code,changed_by,changed_at,options) VALUES (?,?,?,?,?::jsonb,?,?,?,?,?::jsonb)",
    a.tenantId(),a.facilityId(),seenVersion+1,command,ContentJson.canonical(new TreeMap<String,Object>(mapped)),duty,reasonCode,a.actorId(),now,ContentJson.canonical(chosen));
   audit(c,a,a.facilityId(),null,"arrival.settings_changed",reasonCode+"; "+(points!=null?"appointmentPoints="+points.size():option!=null?option.field:"staffOnDutyOnly="+duty),now);
   return new ArrivalSettings(mapped,duty,seenVersion+1,now,a.actorId(),reasonCode,ArrivalOption.withDefaults(chosen));
  });
 }
 public Arrival find(UUID arrivalId){
  return tx(c->SafetySql.one(c,ARRIVAL+"WHERE a.arrival_id=?",ConsultationArrivals::arrival,arrivalId)).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
 }
 /** A self-registered ticket read back by the command id the person's own device generated (the receipt). */
 public Optional<Arrival> bySelfReceipt(UUID command){
  return tx(c->SafetySql.one(c,ARRIVAL+"WHERE a.command_id=? AND a.channel='SELF'",ConsultationArrivals::arrival,command));
 }
 /** The day's arrivals in number order, optionally for one point. Bounded: the caller says when the bound was reached. */
 /** Arrivals (not cancelled) per service day for the seven days ending on the given day, oldest first; a day with none counts 0. Counts only. */
 public List<java.util.Map<String,Object>> week(LocalDate lastDay,UUID point){
  var counts=tx(c->SafetySql.query(c,"SELECT service_day,count(*) FROM consultation_arrivals WHERE service_day BETWEEN ? AND ? AND state<>'CANCELLED' AND (?::uuid IS NULL OR point_id=?::uuid) GROUP BY service_day",
   r->java.util.Map.entry(r.getObject(1,LocalDate.class),r.getLong(2)),lastDay.minusDays(6),lastDay,point==null?null:point.toString(),point==null?null:point.toString()));
  var byDay=new java.util.HashMap<LocalDate,Long>();for(var e:counts)byDay.put(e.getKey(),e.getValue());
  var out=new java.util.ArrayList<java.util.Map<String,Object>>();
  for(int i=6;i>=0;i--){LocalDate d=lastDay.minusDays(i);out.add(java.util.Map.of("serviceDay",d.toString(),"arrivals",byDay.getOrDefault(d,0L)));}
  return out;
 }
 /**
  * The reception step of one arrival, mirroring the web's stepOf (ReceptionPages.tsx) over receptionStage and arrivalStage (reception-kit.tsx,
  * lib/consultation/arrivals.mjs): cancelled first, then identity, then the live queue state, then the gate's admission. An arrival held for
  * the cashier is AT_CASHIER unless it is still unidentified, removed or already seen. Anything else (REGISTERED, QUEUED, WAITING,
  * AWAITING_TRIAGE, AWAITING_VITALS...) is WAITING. Package-visible so the rule is unit-tested beside the web one.
  */
 static String stepOf(String state,String admission,String queueState,String paymentState){
  String base="CANCELLED".equals(state)?"CANCELLED":"AWAITING_IDENTITY".equals(state)?"IDENTITY":queueState!=null?queueState
   :admission!=null&&!"QUEUED".equals(admission)?admission:"REGISTERED";
  boolean held="AWAITING_PAYMENT".equals(paymentState)||"AWAITING_PAYMENT".equals(admission);
  if(held&&!Set.of("IDENTITY","CANCELLED","REMOVED","COMPLETED","IN_CONSULTATION").contains(base))base="AWAITING_PAYMENT";
  return switch(base){
   case "IDENTITY"->"TO_CONFIRM";
   case "AWAITING_PAYMENT"->"AT_CASHIER";
   case "CALLED"->"CALLED";
   case "COMPLETED","IN_CONSULTATION"->"SEEN";
   case "CANCELLED","REMOVED"->"REMOVED";
   default->"WAITING";
  };
 }
 public static final List<String> STEPS=List.of("TO_CONFIRM","AT_CASHIER","WAITING","CALLED","SEEN","REMOVED");
 /**
  * Reception charge point (M19 setting consultation_fee_charge_point = RECEPTION, owned by operations): M19 opens the consultation fee on the
  * arrival id at identification, so the arrival is "At cashier" until that fee clears, before any triage hold exists. M03 cannot read the
  * setting across the module boundary; it reads M19's clearance by arrival id instead. Only an identified, live arrival with no queue ticket,
  * no payment answer yet and no emergency deferral is asked about (see {@link #needsReceptionClearance}).
  */
 static boolean needsReceptionClearance(String state,UUID patient,String queueState,String paymentState,boolean deferred){
  return "REGISTERED".equals(state)&&patient!=null&&queueState==null&&paymentState==null&&!deferred;
 }
 /**
  * True when M19's answer for the arrival id says the fee charged at reception is still owed. NO_ACCOUNT is not "owed": it is what M19 answers
  * for an arrival id when the facility charges at TRIAGE (no account is ever opened on the arrival), so the behaviour of TRIAGE is
  * unchanged; it is also the short moment before the pricing worker opens the reception account. UNAVAILABLE and POLICY_NOT_CONFIGURED are
  * never read as owed either: an outage must not move every arrival to the cashier. FEE_NOT_CONFIGURED is owed only when
  * M19 does not clear it (the hospital chose to hold such patients); by default it is cleared and the patient goes on.
  */
 static boolean owedAtReception(TriagePaymentClearance.Answer answer){
  if(answer==null||answer.cleared())return false;
  return TriagePaymentClearance.Answer.M19_STATES.contains(answer.state())&&!"NO_ACCOUNT".equals(answer.state());
 }
 /**
  * True when the answer for the triage case says the triage desk holds the patient for the cashier: every billing answer that does not clear,
  * NO_ACCOUNT included, because the case exists and its call is refused. An outage or a missing policy sends nobody to the cashier.
  */
 static boolean owedAtTriage(TriagePaymentClearance.Answer answer){
  return answer!=null&&!answer.cleared()&&TriagePaymentClearance.Answer.M19_STATES.contains(answer.state());
 }
 /** Whether the triage desk holds this patient for the cashier now ({@link ConsultationEligibility#heldAtTriage}). */
 @FunctionalInterface public interface TriageHold{boolean held(TrustedAccessContext actor,UUID patient);TriageHold NONE=(a,p)->false;}
 /** Asks whether an identified arrival (arrival id, patient) still owes the consultation fee, charged at reception or at triage; never throws. */
 @FunctionalInterface public interface ReceptionFee{boolean owed(UUID arrival,UUID patient);
  ReceptionFee NONE=(arrival,patient)->false;
  /** The state to show: AWAITING_PAYMENT, FEE_NOT_CONFIGURED for a patient who goes on because the hospital has set no consultation fee,
   *  NOT_REQUIRED where nothing is asked before the consultation (hospital rule, or billing says so), or null. */
  default String shown(UUID arrival,UUID patient){return owed(arrival,patient)?"AWAITING_PAYMENT":null;}
  /**
   * Over the M03 view of M19 clearance, read by arrival id; any failure is "not owed". NO_ACCOUNT means that nothing is charged on the arrival
   * itself (charge point TRIAGE): then the triage desk's own answer for the patient's open case decides, so reception and triage say the same.
   */
  static ReceptionFee over(TriagePaymentClearance clearance,TriageHold triage,TrustedAccessContext actor){
   if(clearance==null)return NONE;
   return new ReceptionFee(){
    @Override public boolean owed(UUID arrival,UUID patient){return "AWAITING_PAYMENT".equals(shown(arrival,patient));}
    @Override public String shown(UUID arrival,UUID patient){
     try{
      var answer=clearance.current(actor,patient,arrival);
      if(answer!=null&&answer.cleared()&&"FEE_NOT_CONFIGURED".equals(answer.state()))return "FEE_NOT_CONFIGURED";
      if(answer!=null&&answer.cleared()&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(answer.state()))return TriageQueueService.PAYMENT_NOT_REQUIRED;
      return (answer!=null&&"NO_ACCOUNT".equals(answer.state())?triage.held(actor,patient):owedAtReception(answer))?"AWAITING_PAYMENT":null;
     }catch(RuntimeException unreadable){return null;}
    }
   };
  }
 }
 /** The payment state to show: the stored/gate one, or what the consultation fee of this visit says ({@link ReceptionFee#shown}). */
 static String paymentState(String state,UUID arrival,UUID patient,String queueState,String paymentState,boolean deferred,ReceptionFee fee){
  if(fee!=null&&needsReceptionClearance(state,patient,queueState,paymentState,deferred)){String said=fee.shown(arrival,patient);if(said!=null)return said;}
  return paymentState;
 }
 /** The arrival with its payment state completed by the reception charge point (see {@link #paymentState}). */
 static Arrival withReceptionFee(Arrival r,ReceptionFee fee){
  String ps=paymentState(r.state(),r.arrivalId(),r.patient(),r.queueState(),r.paymentState(),r.paymentDeferred(),fee);
  if(Objects.equals(ps,r.paymentState()))return r;
  return new Arrival(r.arrivalId(),r.pointId(),r.pointCode(),r.pointNameEn(),r.pointNameFr(),r.pointActive(),r.serviceDay(),r.queueNumber(),r.channel(),r.patient(),
   r.declaredName(),r.declaredPhone(),r.language(),r.answers(),r.state(),r.admission(),r.entryId(),r.queueState(),r.revision(),r.recordedAt(),r.visitType(),
   r.paymentIntent(),r.payLaterReason(),ps,r.paymentDeferred(),r.appointmentId(),r.expectedPatient(),r.removalReason(),r.block(),r.floor(),r.bookingReason());
 }
 /**
  * Uncapped day totals for the reception reports (the item list stays bounded). Reads codes, points and times only: no name, phone or answer.
  * total, byHour, byChannel and byPoint leave out CANCELLED arrivals; byStage counts every arrival of the day, cancelled ones under REMOVED,
  * exactly as the web donut over the item list does. byHour is the hour of recordedAt in the facility's zone ("00".."23", every hour present).
  * byPoint: arrivals per point, with queued = WAITING or CALLED (so AWAITING_TRIAGE and AWAITING_VITALS count as queued) and seen = SEEN.
  */
 public Map<String,Object> dayCounts(LocalDate serviceDay,UUID point,java.time.ZoneId zone){return dayCounts(serviceDay,point,zone,ReceptionFee.NONE);}
 /** As above; {@code fee} completes the stage of arrivals charged at reception (AT_CASHIER until paid), exactly as the item list does. */
 public Map<String,Object> dayCounts(LocalDate serviceDay,UUID point,java.time.ZoneId zone,ReceptionFee fee){
  // Same joins as ARRIVAL (stage via the live queue and open hold), reduced to the columns the counts need.
  record Row(String state,String admission,String queueState,String paymentState,String channel,UUID pointId,String nameEn,String nameFr,Instant at,UUID arrival,UUID patient,boolean deferred){}
  String sql="SELECT a.state,CASE WHEN q.state IS NOT NULL THEN 'QUEUED' WHEN h.waiting_reason IS NOT NULL THEN h.waiting_reason WHEN x.expired_at IS NOT NULL THEN 'HOLD_EXPIRED' ELSE a.admission END,"+STATE+","
   +"CASE WHEN q.state IS NOT NULL THEN q.payment_state WHEN h.waiting_reason='AWAITING_PAYMENT' THEN 'AWAITING_PAYMENT' END,a.channel,a.point_id,p.name_en,p.name_fr,a.recorded_at,"
   +"a.arrival_id,a.patient_id,a.payment_deferred "
   +ARRIVAL.substring(ARRIVAL.indexOf("FROM consultation_arrivals a"))
   +"WHERE a.service_day=? AND (?::uuid IS NULL OR a.point_id=?::uuid)";
  var rows=tx(c->SafetySql.query(c,sql,r->new Row(r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getObject(6,UUID.class),
   r.getString(7),r.getString(8),r.getTimestamp(9).toInstant(),r.getObject(10,UUID.class),r.getObject(11,UUID.class),r.getBoolean(12)),serviceDay,point==null?null:point.toString(),point==null?null:point.toString()));
  var byStage=new LinkedHashMap<String,Long>();for(String s:STEPS)byStage.put(s,0L);
  var byHour=new LinkedHashMap<String,Long>();for(int h=0;h<24;h++)byHour.put(String.format("%02d",h),0L);
  var byChannel=new TreeMap<String,Long>();
  var byPoint=new LinkedHashMap<UUID,Map<String,Object>>();
  long total=0;
  for(Row r:rows){
   // The reception-charge answer is asked outside the transaction above (an HTTPS read of M19), only for rows that could need it.
   String step=stepOf(r.state(),r.admission(),r.queueState(),paymentState(r.state(),r.arrival(),r.patient(),r.queueState(),r.paymentState(),r.deferred(),fee));
   byStage.merge(step,1L,Long::sum);
   if("CANCELLED".equals(r.state()))continue;
   total++;
   byHour.merge(String.format("%02d",r.at().atZone(zone).getHour()),1L,Long::sum);
   byChannel.merge(r.channel(),1L,Long::sum);
   var p=byPoint.computeIfAbsent(r.pointId(),id->{var m=new LinkedHashMap<String,Object>();m.put("pointId",id);m.put("nameEn",r.nameEn());m.put("nameFr",r.nameFr());
    m.put("arrivals",0L);m.put("queued",0L);m.put("seen",0L);return m;});
   p.merge("arrivals",1L,(x,y)->(Long)x+(Long)y);
   if(step.equals("WAITING")||step.equals("CALLED"))p.merge("queued",1L,(x,y)->(Long)x+(Long)y);
   if(step.equals("SEEN"))p.merge("seen",1L,(x,y)->(Long)x+(Long)y);
  }
  var out=new LinkedHashMap<String,Object>();
  out.put("total",total);out.put("byStage",byStage);out.put("byHour",byHour);out.put("byChannel",byChannel);out.put("byPoint",List.copyOf(byPoint.values()));
  return out;
 }
 public List<Arrival> day(LocalDate serviceDay,UUID point,int limit){
  return tx(c->SafetySql.query(c,ARRIVAL+"WHERE a.service_day=? AND (?::uuid IS NULL OR a.point_id=?::uuid) ORDER BY a.queue_number LIMIT ?",ConsultationArrivals::arrival,
   serviceDay,point==null?null:point.toString(),point==null?null:point.toString(),limit));
 }
 /** The later of the arrival and the moment its request ran out; {@code since} is compared with it. Four values: day, day, since, then the point twice. */
 private static final String DAY_OR_OPEN="WHERE (a.service_day=? OR (a.service_day<? AND GREATEST(a.recorded_at,COALESCE(x.expired_at,a.recorded_at))>=? AND a.state<>'CANCELLED' "
  +"AND COALESCE("+STATE+",'WAITING') NOT IN ('COMPLETED','REMOVED') "
  +"AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries d WHERE d.tenant_id=a.tenant_id AND d.facility_id=a.facility_id AND d.patient_id=a.patient_id AND "+placed("d")+">=a.recorded_at "
  +"AND d.state IN ('IN_CONSULTATION','COMPLETED') AND d.point_id<>a.point_id))) AND (?::uuid IS NULL OR a.point_id=?::uuid) ";
 /** The day's arrivals, after the ones of earlier days since {@code since} whose visit has not ended (setting openArrivalHours): midnight empties no list. */
 public List<Arrival> dayAndOpen(LocalDate serviceDay,Instant since,UUID point,int limit){
  return tx(c->SafetySql.query(c,ARRIVAL+DAY_OR_OPEN+"ORDER BY a.service_day,a.queue_number LIMIT ?",ConsultationArrivals::arrival,
   serviceDay,serviceDay,since,point==null?null:point.toString(),point==null?null:point.toString(),limit));
 }
 /** From when an unfinished arrival is still listed; a moment after {@code now} when the hospital lists only today's (0 hours). */
 public Instant openSince(Instant now){
  int hours=(Integer)tx(ArrivalOption.OPEN_ARRIVAL_HOURS::in);
  return hours==0?now.plusMillis(1):now.minus(java.time.Duration.ofHours(hours));
 }
 /** The request of this arrival that ran out, as it was asked, so reception can ask it again; empty when none ran out or a newer one is open. */
 public Optional<ConsultationJdbc.NewEntry> expiredRequest(UUID arrivalId){
  return tx(c->SafetySql.one(c,"SELECT x.patient_id,x.point_id,x.source,x.triage_case_id,x.encounter_id,x.expired_at FROM consultation_arrivals a "
   +"JOIN consultation_held_requests x ON x.tenant_id=a.tenant_id AND x.facility_id=a.facility_id AND x.patient_id=a.patient_id AND x.point_id=a.point_id AND x.held_at>=a.recorded_at "
   +"WHERE a.arrival_id=? AND a.state='REGISTERED' ORDER BY x.held_at DESC LIMIT 1",
   r->r.getTimestamp(6)==null?Optional.<ConsultationJdbc.NewEntry>empty():Optional.of(new ConsultationJdbc.NewEntry(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),
    r.getObject(4,UUID.class),r.getObject(5,UUID.class),null,false,null)),arrivalId).orElse(Optional.empty()));
 }
 /**
  * The day's arrivals that still need a triage case: identified, held by the gate for triage (or never answered by it), and nobody has worked on a
  * triage of the patient since the arrival. The triage queue lists cases only, so without this answer such a patient is in no nurse's list.
  * The stored admission alone is not enough: it stays AWAITING_TRIAGE when the nurse signs and sends the patient to another point than the
  * arrival's, so a ticket at any point, or a hold that names a triage case, since the arrival also ends the wait. A case left open from an
  * earlier visit does not hide the new arrival: only work since the arrival counts (V451 index, facility scope, no clinical content).
  */
 public Set<UUID> awaitingTriage(LocalDate serviceDay,UUID point){return awaitingTriage(serviceDay,Instant.parse("9999-01-01T00:00:00Z"),point);}
 /** As above, with the unfinished arrivals of earlier days since {@code since} ({@link #openSince}). */
 public Set<UUID> awaitingTriage(LocalDate serviceDay,Instant since,UUID point){
  return new HashSet<>(tx(c->SafetySql.query(c,"SELECT a.arrival_id "+ARRIVAL.substring(ARRIVAL.indexOf("FROM consultation_arrivals a"))
    +DAY_OR_OPEN+"AND a.state='REGISTERED' AND a.patient_id IS NOT NULL AND q.state IS NULL "
    +"AND COALESCE(h.waiting_reason,a.admission,'AWAITING_TRIAGE')='AWAITING_TRIAGE' "
    +"AND NOT EXISTS (SELECT 1 FROM medicuria_triage_open_patients o WHERE o.tenant_id=a.tenant_id AND o.facility_id=a.facility_id AND o.patient_id=a.patient_id AND o.updated_at>=a.recorded_at) "
    +"AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries e WHERE e.tenant_id=a.tenant_id AND e.facility_id=a.facility_id AND e.patient_id=a.patient_id AND "+placed("e")+">=a.recorded_at) "
    +"AND NOT EXISTS (SELECT 1 FROM consultation_held_requests t WHERE t.tenant_id=a.tenant_id AND t.facility_id=a.facility_id AND t.patient_id=a.patient_id AND t.triage_case_id IS NOT NULL AND t.held_at>=a.recorded_at)",
   r->r.getObject(1,UUID.class),serviceDay,serviceDay,since,point==null?null:point.toString(),point==null?null:point.toString())));
 }
 /** One person, one point, one day at a time: a colleague who registers the same person at the same moment waits here and then sees the first ticket. */
 private static void lockPerson(Connection c,TrustedAccessContext a,UUID person,UUID point,LocalDate serviceDay) throws SQLException {
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"arrival|"+a.tenantId()+"|"+a.facilityId()+"|"+person+"|"+point+"|"+serviceDay);
 }
 /** Staff confirm who a self-registered or gate-registered person is: the arrival now names the M01 patient. The desk also records
  *  this visit's type and payment intent (V521; the handler has already closed the codes and the pay-later pairing). */
 public int identify(TrustedAccessContext a,UUID arrivalId,int expected,UUID patient,String visitType,String paymentIntent,String payLaterReason,Instant now){
  return identify(a,arrivalId,expected,patient,visitType,paymentIntent,payLaterReason,null,now);
 }
 /** As above; a non-null pointId other than the declared one sends the arrival to that active point of the facility (V842). */
 public int identify(TrustedAccessContext a,UUID arrivalId,int expected,UUID patient,String visitType,String paymentIntent,String payLaterReason,UUID pointId,Instant now){
  return tx(c->{
   var row=SafetySql.one(c,"SELECT state,revision,point_id,service_day,queue_number FROM consultation_arrivals WHERE arrival_id=? FOR NO KEY UPDATE",
    r->new Object[]{r.getString(1),r.getInt(2),r.getObject(3,UUID.class),r.getObject(4,LocalDate.class),r.getInt(5)},arrivalId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if((int)row[1]!=expected)throw new ConsultationJdbc.Refused("stale_revision");
   if(!"AWAITING_IDENTITY".equals(row[0]))throw new ConsultationJdbc.Refused("state_conflict");
   UUID declared=(UUID)row[2];
   if(pointId!=null&&!pointId.equals(declared)){
    boolean active=SafetySql.one(c,"SELECT active FROM consultation_points WHERE point_id=? FOR KEY SHARE",r->r.getBoolean(1),pointId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
    if(!active)throw new ConsultationJdbc.Refused("point_inactive");
    SafetySql.exec(c,"UPDATE consultation_arrivals SET point_id=?,point_changed_from=? WHERE arrival_id=?",pointId,declared,arrivalId);
    row[2]=pointId;
   }
   // Two arrivals of one person confirmed at the same moment: the second waits for the first and is then refused, never both kept.
   lockPerson(c,a,patient,(UUID)row[2],(LocalDate)row[3]);
   if(SafetySql.one(c,"SELECT 1 FROM consultation_arrivals v WHERE v.patient_id=? AND v.point_id=? AND v.service_day=? AND v.state<>'CANCELLED' AND v.arrival_id<>? AND NOT ("+ENDED+")",r->1,patient,row[2],row[3],arrivalId).isPresent())
    throw new ConsultationJdbc.Refused("already_arrived");
   // The V1152 trigger stamps the facility's emergency payment rule on the row in this statement; RETURNING reads what it decided.
   boolean deferred=SafetySql.one(c,"UPDATE consultation_arrivals SET patient_id=?,state='REGISTERED',visit_type=?,payment_intent=?,pay_later_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=? RETURNING payment_deferred",
    r->r.getBoolean(1),patient,visitType,paymentIntent,payLaterReason,a.actorId(),now,arrivalId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   audit(c,a,arrivalId,patient,"arrival.identified",null,now);
   // A deferred payment is its own audited decision (author = the identifying actor), with the reason given at the desk.
   if(deferred)audit(c,a,arrivalId,patient,"arrival.payment_deferred",payLaterReason!=null?payLaterReason:"EMERGENCY",now);
   var payload=new LinkedHashMap<String,Object>();
   payload.put("arrivalId",arrivalId.toString());payload.put("pointId",row[2].toString());payload.put("queueNumber",row[4]);payload.put("patientId",patient.toString());
   // What the desk recorded for this visit, so consumers (cashier, triage) need not read the arrival back.
   // Codes only (this outbox carries no free text): the pay-later reason itself stays on the arrival and in its audit; the event says one was given.
   if(visitType!=null)payload.put("visitType",visitType);
   if(paymentIntent!=null)payload.put("paymentIntent",paymentIntent);
   payload.put("payLaterReasonRecorded",payLaterReason!=null);payload.put("paymentDeferred",deferred);
   payload.put("identifiedBy",a.actorId().toString()); // equals identified_by, stamped by the V1152 trigger
   outbox(c,a,arrivalId,expected+1,"consultation.arrival.identified",payload);
   // The desk says this is an emergency: the doctor is told at once, as when the emergency desk registers the person, and once for one coming.
   if("EMERGENCY".equals(visitType)&&!emergencyDeskHas(c,patient,now))TriageEscalationRelay.raiseArrival(c,a,arrivalId,patient,UUID.randomUUID());
   return expected+1;
  });
 }
 /** What the queue gate answered when the arrival was handed to it: the entry, or the reason it waits (AWAITING_TRIAGE, AWAITING_PAYMENT...). */
 public void admitted(TrustedAccessContext a,UUID arrivalId,String admission,UUID entryId,Instant now){
  tx(c->{
   var changed=SafetySql.query(c,"UPDATE consultation_arrivals SET admission=?,entry_id=COALESCE(?::uuid,entry_id),revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=? AND state='REGISTERED' RETURNING patient_id",
    r->r.getObject(1,UUID.class),admission,entryId==null?null:entryId.toString(),a.actorId(),now,arrivalId);
   if(!changed.isEmpty())audit(c,a,arrivalId,changed.get(0),"arrival.admission",admission,now);
   return null;
  });
 }
 /** How far apart the emergency desk's case and reception's registration of one coming may lie, as on the triage screen (sameComing). */
 private static final int SAME_COMING_HOURS=12;
 /** The emergency desk registered this coming already (its alert has gone out); a case whose outcome is recorded was an earlier coming. */
 private static boolean emergencyDeskHas(Connection c,UUID patient,Instant now) throws SQLException {
  return SafetySql.one(c,"SELECT 1 FROM (SELECT case_id,created_at AS at FROM m03_emergency_intakes WHERE patient_id=? UNION ALL SELECT case_id,recorded_at FROM m03_emergency_known_arrivals WHERE patient_id=?) d "
   +"WHERE d.at>=? AND NOT EXISTS (SELECT 1 FROM emergency_case_events e WHERE e.case_id=d.case_id AND e.kind='OUTCOME') LIMIT 1",r->1,patient,patient,Timestamp.from(now.minus(SAME_COMING_HOURS,java.time.temporal.ChronoUnit.HOURS))).isPresent();
 }
 /** Reception saved this coming as an emergency already, and it is not over: the doctor has been told. */
 static boolean emergencyAtReception(Connection c,UUID patient,Instant now) throws SQLException {
  return SafetySql.one(c,"SELECT 1 FROM consultation_arrivals v WHERE v.patient_id=? AND v.state='REGISTERED' AND v.visit_type='EMERGENCY' AND v.admission IS DISTINCT FROM '"+DEPARTED+"' "
   +"AND v.recorded_at>=? AND NOT ("+ENDED+") LIMIT 1",r->1,patient,Timestamp.from(now.minus(SAME_COMING_HOURS,java.time.temporal.ChronoUnit.HOURS))).isPresent();
 }
 /**
  * The patient of a triage case left or died ({@code left}: when the outcome was recorded). The arrival that started the visit ends with it, and so do its
  * requests and waiting tickets that name no case yet; otherwise the lists show the person as awaiting triage again. The case opened from an arrival has the
  * arrival's id; a case of the emergency desk is matched by the time. An arrival after {@code left} is a new visit and stays. Runs under the patient's lock.
  */
 static void departed(Connection c,TrustedAccessContext a,UUID caseId,UUID patient,Instant left,String why,Instant now) throws SQLException {
  for(var v:SafetySql.query(c,"SELECT v.arrival_id,v.point_id,v.recorded_at FROM consultation_arrivals v WHERE v.patient_id=? AND v.state='REGISTERED' AND v.admission IS DISTINCT FROM '"+DEPARTED+"' "
     +"AND v.recorded_at<=? AND (v.arrival_id=? OR EXISTS (SELECT 1 FROM (SELECT i.created_at AS at FROM m03_emergency_intakes i WHERE i.patient_id=? AND i.case_id=? "
     +"UNION ALL SELECT k.recorded_at FROM m03_emergency_known_arrivals k WHERE k.patient_id=? AND k.case_id=?) d "
     +"WHERE v.recorded_at BETWEEN d.at-make_interval(hours=>"+SAME_COMING_HOURS+") AND d.at+make_interval(hours=>"+SAME_COMING_HOURS+"))) FOR NO KEY UPDATE OF v",
     r->new Object[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getTimestamp(3)},patient,Timestamp.from(left),caseId,patient,caseId,patient,caseId)){
   Object[] visit={patient,v[1],v[2],Timestamp.from(left)};
   for(UUID held:SafetySql.query(c,"SELECT hold_id FROM consultation_held_requests WHERE patient_id=? AND point_id=? AND triage_case_id IS NULL AND released_at IS NULL AND held_at BETWEEN ? AND ?",
      r->r.getObject(1,UUID.class),visit))
    ConsultationJdbc.closeHold(c,a,held,patient,"NOT_NEEDED",null,"hold.dropped",why,now);
   for(UUID entry:SafetySql.query(c,"SELECT entry_id FROM consultation_queue_entries WHERE patient_id=? AND point_id=? AND triage_case_id IS NULL AND state IN ('WAITING','CALLED') AND queued_at BETWEEN ? AND ? FOR NO KEY UPDATE",
      r->r.getObject(1,UUID.class),visit))
    ConsultationJdbc.remove(c,a,entry,patient,why,now);
   SafetySql.exec(c,"UPDATE consultation_arrivals SET admission=?,revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=?",DEPARTED,a.actorId(),now,v[0]);
   audit(c,a,(UUID)v[0],patient,"arrival.departed",why,now);
  }
 }
 /** Cancels an arrival with its reason and audit row, and closes the queue request it was holding. */
 public int cancel(TrustedAccessContext a,UUID arrivalId,int expected,String reason,Instant now){
  return tx(c->cancelIn(c,a,arrivalId,expected,reason,now));
 }
 /** The same on the caller's transaction (TriageCaseEnd closes the triage case with it). */
 static int cancelIn(Connection c,TrustedAccessContext a,UUID arrivalId,int expected,String reason,Instant now) throws SQLException {
  var row=SafetySql.one(c,"SELECT state,revision,patient_id,point_id,recorded_at FROM consultation_arrivals WHERE arrival_id=? FOR NO KEY UPDATE",
   r->new Object[]{r.getString(1),r.getInt(2),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getTimestamp(5).toInstant()},arrivalId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  if((int)row[1]!=expected)throw new ConsultationJdbc.Refused("stale_revision");
  if("CANCELLED".equals(row[0]))throw new ConsultationJdbc.Refused("state_conflict");
  SafetySql.exec(c,"UPDATE consultation_arrivals SET state='CANCELLED',cancel_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=?",reason,a.actorId(),now,arrivalId);
  audit(c,a,arrivalId,(UUID)row[2],"arrival.cancelled",reason,now);
  // The person has left: a request this visit held for the point is closed with it, so paying later or signing triage places no ticket.
  if(row[2]!=null){
   ConsultationJdbc.lockPatient(c,a,(UUID)row[2]);
   // Triage may have sent the patient on to another point: that request names the case, which takes the arrival's own id.
   for(UUID hold:SafetySql.query(c,"SELECT hold_id FROM consultation_held_requests WHERE patient_id=? AND (point_id=? OR triage_case_id=?) AND released_at IS NULL AND held_at>=?",
      r->r.getObject(1,UUID.class),row[2],row[3],arrivalId,row[4]))
    ConsultationJdbc.closeHold(c,a,hold,(UUID)row[2],"NOT_NEEDED",null,"hold.dropped","the arrival was cancelled",now);
  }
  var payload=new LinkedHashMap<String,Object>();payload.put("arrivalId",arrivalId.toString());
  outbox(c,a,arrivalId,expected+1,"consultation.arrival.cancelled",payload);
  return expected+1;
 }
}
