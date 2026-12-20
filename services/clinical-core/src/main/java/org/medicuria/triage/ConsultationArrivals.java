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
 public record Choice(String en,String fr){}
 public record Question(UUID questionId,UUID pointId,int position,String promptEn,String promptFr,String kind,List<Choice> choices,boolean required,boolean active,int revision){}
 /** What was asked and answered, copied at the time of arrival so a later edit of the question never changes a recorded answer. */
 public record Answer(UUID questionId,String promptEn,String promptFr,String value,String valueEn,String valueFr){}
 public record NewArrival(UUID command,UUID pointId,String channel,UUID patient,String declaredName,String declaredPhone,String language,List<Answer> answers){}
 public record Recorded(UUID arrivalId,int queueNumber,boolean created,UUID patient,UUID pointId,String state,int revision){}
 public record Arrival(UUID arrivalId,UUID pointId,String pointCode,String pointNameEn,String pointNameFr,boolean pointActive,LocalDate serviceDay,int queueNumber,String channel,
   UUID patient,String declaredName,String declaredPhone,String language,List<Map<String,Object>> answers,String state,String admission,UUID entryId,String queueState,
   int revision,Instant recordedAt,String visitType,String paymentIntent,String payLaterReason){}
 public static final Set<String> CHANNELS=Set.of("SELF","GATE","TRIAGE"),KINDS=Set.of("TEXT","YES_NO","CHOICE");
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
 private static final String ARRIVAL="SELECT a.arrival_id,a.point_id,p.code,p.name_en,p.name_fr,p.active,a.service_day,a.queue_number,a.channel,a.patient_id,a.declared_name,a.declared_phone,a.language,"
  +"a.answers::text,a.state,a.admission,a.entry_id,q.state,a.revision,a.recorded_at,a.visit_type,a.payment_intent,a.pay_later_reason "
  +"FROM consultation_arrivals a JOIN consultation_points p ON p.tenant_id=a.tenant_id AND p.facility_id=a.facility_id AND p.point_id=a.point_id "
  // The queue state of the visit this arrival started: the patient's latest entry at the point since the arrival.
  +"LEFT JOIN LATERAL (SELECT e.state FROM consultation_queue_entries e WHERE a.patient_id IS NOT NULL AND e.tenant_id=a.tenant_id AND e.facility_id=a.facility_id "
  +"AND e.patient_id=a.patient_id AND e.point_id=a.point_id AND e.queued_at>=a.recorded_at ORDER BY e.queued_at DESC,e.entry_id DESC LIMIT 1) q ON true ";
 private static Arrival arrival(ResultSet r) throws SQLException {
  var answers=ContentJson.objects(ContentJson.parse(r.getString(14).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  return new Arrival(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getString(5),r.getBoolean(6),r.getObject(7,LocalDate.class),r.getInt(8),
   r.getString(9),r.getObject(10,UUID.class),r.getString(11),r.getString(12),r.getString(13),answers,r.getString(15),r.getString(16),r.getObject(17,UUID.class),r.getString(18),
   r.getInt(19),r.getTimestamp(20).toInstant(),r.getString(21),r.getString(22),r.getString(23));
 }
 /**
  * Records an arrival and gives it the next number of the service day. The same command returns the same ticket; a patient already holding a
  * live ticket at the point today gets that ticket back, never a second number.
  */
 public Recorded record(TrustedAccessContext a,NewArrival n,LocalDate serviceDay,Instant now){
  if(n==null||n.command()==null||n.pointId()==null||!CHANNELS.contains(n.channel())||(n.patient()==null&&n.declaredName()==null)||serviceDay==null)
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
   if(n.patient()!=null){
    SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"arrival|"+a.tenantId()+"|"+a.facilityId()+"|"+n.patient()+"|"+n.pointId()+"|"+serviceDay);
    var live=SafetySql.one(c,"SELECT arrival_id,queue_number,state,revision FROM consultation_arrivals WHERE patient_id=? AND point_id=? AND service_day=? AND state<>'CANCELLED' ORDER BY recorded_at DESC LIMIT 1",
     r->new Recorded(r.getObject(1,UUID.class),r.getInt(2),false,n.patient(),n.pointId(),r.getString(3),r.getInt(4)),n.patient(),n.pointId(),serviceDay);
    if(live.isPresent())return live.get();
   }
   int number=SafetySql.one(c,"INSERT INTO consultation_arrival_counters (tenant_id,facility_id,service_day,last_number) VALUES (?,?,?,1) "
     +"ON CONFLICT (tenant_id,facility_id,service_day) DO UPDATE SET last_number=consultation_arrival_counters.last_number+1 RETURNING last_number",
    r->r.getInt(1),a.tenantId(),a.facilityId(),serviceDay).orElseThrow(()->new ConsultationJdbc.Refused("unavailable"));
   UUID id=UUID.randomUUID();
   String state=n.patient()==null?"AWAITING_IDENTITY":"REGISTERED";
   SafetySql.exec(c,"INSERT INTO consultation_arrivals (tenant_id,facility_id,arrival_id,command_id,point_id,service_day,queue_number,channel,patient_id,declared_name,declared_phone,language,answers,state,"
     +"recorded_by,recorded_at,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?::uuid,?,?,?,?::jsonb,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,n.command(),n.pointId(),serviceDay,number,n.channel(),n.patient()==null?null:n.patient().toString(),n.declaredName(),n.declaredPhone(),
    n.language()==null?"en":n.language(),answersJson(n.answers()==null?List.of():n.answers()),state,a.actorId(),now,a.actorId(),now);
   audit(c,a,id,n.patient(),"arrival.recorded",n.channel()+" #"+number,now);
   var payload=new LinkedHashMap<String,Object>();
   payload.put("arrivalId",id.toString());payload.put("pointId",n.pointId().toString());payload.put("serviceDay",serviceDay.toString());payload.put("queueNumber",number);
   payload.put("channel",n.channel());payload.put("state",state);
   if(n.patient()!=null)payload.put("patientId",n.patient().toString());
   outbox(c,a,id,1,"consultation.arrival.recorded",payload);
   return new Recorded(id,number,true,n.patient(),n.pointId(),state,1);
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
 public List<Arrival> day(LocalDate serviceDay,UUID point,int limit){
  return tx(c->SafetySql.query(c,ARRIVAL+"WHERE a.service_day=? AND (?::uuid IS NULL OR a.point_id=?::uuid) ORDER BY a.queue_number LIMIT ?",ConsultationArrivals::arrival,
   serviceDay,point==null?null:point.toString(),point==null?null:point.toString(),limit));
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
   if(SafetySql.one(c,"SELECT 1 FROM consultation_arrivals WHERE patient_id=? AND point_id=? AND service_day=? AND state<>'CANCELLED' AND arrival_id<>?",r->1,patient,row[2],row[3],arrivalId).isPresent())
    throw new ConsultationJdbc.Refused("already_arrived");
   SafetySql.exec(c,"UPDATE consultation_arrivals SET patient_id=?,state='REGISTERED',visit_type=?,payment_intent=?,pay_later_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=?",patient,visitType,paymentIntent,payLaterReason,a.actorId(),now,arrivalId);
   audit(c,a,arrivalId,patient,"arrival.identified",null,now);
   var payload=new LinkedHashMap<String,Object>();
   payload.put("arrivalId",arrivalId.toString());payload.put("pointId",row[2].toString());payload.put("queueNumber",row[4]);payload.put("patientId",patient.toString());
   outbox(c,a,arrivalId,expected+1,"consultation.arrival.identified",payload);
   return expected+1;
  });
 }
 /** What the queue gate answered when the arrival was handed to it: the entry, or the reason it waits (AWAITING_TRIAGE, AWAITING_PAYMENT...). */
 public void admitted(TrustedAccessContext a,UUID arrivalId,String admission,UUID entryId,Instant now){
  tx(c->SafetySql.exec(c,"UPDATE consultation_arrivals SET admission=?,entry_id=COALESCE(?::uuid,entry_id),revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=? AND state='REGISTERED'",
   admission,entryId==null?null:entryId.toString(),a.actorId(),now,arrivalId));
 }
 public int cancel(TrustedAccessContext a,UUID arrivalId,int expected,String reason,Instant now){
  return tx(c->{
   var row=SafetySql.one(c,"SELECT state,revision,patient_id FROM consultation_arrivals WHERE arrival_id=? FOR NO KEY UPDATE",
    r->new Object[]{r.getString(1),r.getInt(2),r.getObject(3,UUID.class)},arrivalId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if((int)row[1]!=expected)throw new ConsultationJdbc.Refused("stale_revision");
   if("CANCELLED".equals(row[0]))throw new ConsultationJdbc.Refused("state_conflict");
   SafetySql.exec(c,"UPDATE consultation_arrivals SET state='CANCELLED',cancel_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE arrival_id=?",reason,a.actorId(),now,arrivalId);
   audit(c,a,arrivalId,(UUID)row[2],"arrival.cancelled",reason,now);
   var payload=new LinkedHashMap<String,Object>();payload.put("arrivalId",arrivalId.toString());
   outbox(c,a,arrivalId,expected+1,"consultation.arrival.cancelled",payload);
   return expected+1;
  });
 }
}
