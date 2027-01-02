package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.FacilityZone;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.registration.api.PatientPhoneReads;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * Patient arrivals at consultation points (owner flow step 1) and the facility's intake questions (step 7). V484 + R484.
 * Public, through the point's QR code (no sign-in; served by the configured self check-in identity, fail-closed when it is not configured):
 *   GET  /api/v1/triage/consultation-arrivals/self/point?token=T        the point's name and the facility's active questions (no patient data)
 *   POST /api/v1/triage/consultation-arrivals/self                      {commandId,pointToken,name,phone?,language,answers[]} -> queue number
 *   GET  /api/v1/triage/consultation-arrivals/self/status?receipt=UUID  the ticket read back by the command id the person's own device generated
 * Staff (verified bearer):
 *   GET  /api/v1/triage/consultation-arrivals[?pointId=]                today's arrivals in number order (consultation:arrival, triage:intake, triage:queue, consultation:manage)
 *   POST /api/v1/triage/consultation-arrivals                           manual registration by the gate (consultation:arrival) or triage (triage:intake)
 *   POST /api/v1/triage/consultation-arrivals/{id}/identify             link the arrival to the M01 patient and record this visit's
 *                                                                      type and payment intent (V521) (triage:intake or patient:register, patient in care scope)
 *   POST /api/v1/triage/consultation-arrivals/{id}/cancel               {expectedRevision,reason}
 *   POST /api/v1/triage/consultation-arrivals/from-appointment          {commandId,appointmentId,pointId?,language?} an M02 appointment marked Arrived becomes an
 *                                                                      arrival waiting for identity (V1157) (consultation:arrival or triage:intake, patient in care scope)
 *   GET/POST /api/v1/triage/consultation-arrivals/settings              which check-in point each M02 service uses; staff lists on duty only (V1157) (consultation:manage or consultation:settings_manage)
 *   GET/POST /api/v1/triage/consultation-arrivals/questions[/{id}]      the facility's intake questions (read: arrival staff; write: consultation:manage)
 * A registered arrival is handed to the existing consultation queue gate (ConsultationEligibility), so self-registered and staff-registered patients
 * join the same queue under the same vital-sign, payment and emergency rules.
 */
public final class ConsultationArrivalHttpHandler implements HttpHandler {
 public static final String ARRIVAL="consultation:arrival",MANAGE=ConsultationHttpHandler.MANAGE;
 public static final String SELF_ACTOR="MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID",SELF_FACILITY="MEDICURIA_M03_SELF_CHECKIN_FACILITY_ID",SELF_TENANT="MEDICURIA_M03_SELF_CHECKIN_TENANT_ID",ZONE="MEDICURIA_M03_SERVICE_DAY_ZONE";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/consultation-arrivals(?:/(self)(?:/(point|status))?|/(questions)(?:/("+U+"))?|/("+U+")/(identify|cancel|send-again)|/(settings|from-appointment))?$");
 private static final int SELF_PER_MINUTE=240,MAX_LIST=2000,FEE_READS=8;
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}

 private final BearerAdmission bearer;
 private final Function<TrustedAccessContext,ConsultationArrivals> arrivals;
 private final Function<TrustedAccessContext,QueueCalls> calls;
 private final Function<TrustedAccessContext,ConsultationJdbc> queue;
 private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final TriageCommandCoordinator.PatientGate patients;
 private final TrustedAccessContext selfIdentity;
 private final FacilityZone zone;
 /** M19 clearance read by arrival id (charge point RECEPTION shows "At cashier" until paid); null = not wired, the shipped TRIAGE stage. */
 private volatile TriagePaymentClearance receptionClearance;
 private volatile TriagePersistencePort triageCases;
 /** Closes the triage case opened from an arrival when that arrival is cancelled; without it only the arrival is cancelled. */
 public ConsultationArrivalHttpHandler closingTriage(TriagePersistencePort cases){this.triageCases=Objects.requireNonNull(cases);return this;}
 /** Wires the same M19 clearance reader the queue gate uses, so an arrival charged at reception shows AT_CASHIER until its fee clears. */
 public ConsultationArrivalHttpHandler withPaymentClearance(TriagePaymentClearance clearance){this.receptionClearance=clearance;return this;}
 /** Whether triage holds the patient for the cashier (charge point TRIAGE), so the arrival says "At cashier" while the triage board does. */
 private volatile ConsultationArrivals.TriageHold triageHold=ConsultationArrivals.TriageHold.NONE;
 public ConsultationArrivalHttpHandler withTriageHold(ConsultationArrivals.TriageHold hold){this.triageHold=Objects.requireNonNull(hold);return this;}
 /** Reads one M02 appointment through the M02 API (V1157); without the connection an appointment cannot become an arrival. */
 private volatile AppointmentReads appointments=AppointmentReads.UNCONFIGURED;
 public ConsultationArrivalHttpHandler withAppointments(AppointmentReads reads){this.appointments=Objects.requireNonNull(reads);return this;}
 /**
  * The reception settings answer {settings:[{key,value:[{code,en,fr}]}]} (M01, read in the composition root), from which the patient phone gets the
  * floor's English and French names. Without it, or while it cannot be read, the floor is shown as its stored code.
  */
 private volatile Function<TrustedAccessContext,Map<String,Object>> receptionSettings;
 public ConsultationArrivalHttpHandler withReceptionSettings(Function<TrustedAccessContext,Map<String,Object>> read){this.receptionSettings=read;return this;}
 /**
  * The registered phone of people who came for an appointment (M01 api package): read for the person looking at the list, never copied to the arrival,
  * whose own phone column is visible to every arrival role. Without the connection no phone is shown.
  */
 private volatile PatientPhoneReads registeredPhones=PatientPhoneReads.NONE;
 public ConsultationArrivalHttpHandler withRegisteredPhones(PatientPhoneReads reads){this.registeredPhones=Objects.requireNonNull(reads);return this;}
 private static final String BLOCKS="m01.reception.pointBlocks",FLOORS="m01.reception.pointFloors";
 private final Function<TrustedAccessContext,BedOccupancyJdbc.Connections> scoped;
 private final Clock clock;
 private final Map<String,int[]> buckets=new ConcurrentHashMap<>();

 /** One fixed zone for every facility. */
 public ConsultationArrivalHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,Function<TrustedAccessContext,ConsultationJdbc> queue,
   LongitudinalHttpHandler.ClinicalEvidenceSource evidence,TriageCommandCoordinator.PatientGate patients,TrustedAccessContext selfIdentity,ZoneId zone,Clock clock){
  this(bearer,connections,queue,evidence,patients,selfIdentity,FacilityZone.fixed(zone),clock);
 }
 /**
  * @param selfIdentity the configured self check-in identity (tenant, facility, actor; no capability, no patient scope), or null: public
  *        self-registration then answers 503 self_check_in_not_configured and staff registration still works.
  * @param zone the hospital's time zone: it decides which day an arrival belongs to, so when the queue numbers start again at 1.
  */
 public ConsultationArrivalHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,Function<TrustedAccessContext,ConsultationJdbc> queue,
   LongitudinalHttpHandler.ClinicalEvidenceSource evidence,TriageCommandCoordinator.PatientGate patients,TrustedAccessContext selfIdentity,FacilityZone zone,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);Objects.requireNonNull(connections);this.arrivals=a->new ConsultationArrivals(connections.apply(a));
  this.calls=a->new QueueCalls(connections.apply(a));this.scoped=connections;
  this.queue=Objects.requireNonNull(queue);this.evidence=Objects.requireNonNull(evidence);this.patients=Objects.requireNonNull(patients);
  this.selfIdentity=selfIdentity;this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }

 /** The self check-in identity from the environment, or null (with a warning) when either value is missing or invalid. */
 public static TrustedAccessContext selfIdentity(Function<String,String> env,UUID tenant,List<String> warnings){
  String actor=env.apply(SELF_ACTOR),facility=env.apply(SELF_FACILITY);
  // A deployment without a configured tenant (the synthetic cell) names it explicitly.
  if(tenant==null&&env.apply(SELF_TENANT)!=null&&env.apply(SELF_TENANT).matches(U))tenant=UUID.fromString(env.apply(SELF_TENANT));
  if(actor==null||facility==null||!actor.matches(U)||!facility.matches(U)||tenant==null){
   warnings.add(SELF_ACTOR+" and "+SELF_FACILITY+" are not set: patients cannot register themselves by scanning a consultation point; staff registration still works.");
   return null;
  }
  return new TrustedAccessContext(tenant,UUID.fromString(facility),UUID.fromString(actor),Set.of(),Set.of());
 }
 /** The deployment's time zone, as {@link FacilityZone#deployment} reads it; {@link #ZONE} is its former name. UTC (with a warning) when not set; an unknown zone is refused. */
 public static ZoneId zone(Function<String,String> env,List<String> warnings){return FacilityZone.deployment(env,warnings);}

 // ---- helpers
 private static boolean any(TrustedAccessContext a,String... caps){for(String c:caps)if(a.capabilities().contains(c))return true;return false;}
 private static void need(TrustedAccessContext a,String... caps){if(!any(a,caps))throw new ConsultationJdbc.Refused("permission_denied");}
 /**
  * The permission the patient-access proof is asked for: triage:read for clinical staff, else the front-desk permission the caller is using
  * (triage:intake, then patient:register), as emergency intake does. A receptionist links a patient without clinical read access.
  */
 static String accessCapability(TrustedAccessContext a){
  for(String c:List.of("triage:read","triage:intake","patient:register"))if(a.capabilities().contains(c))return c;
  return null;
 }
 /** Care scope and a current consent or legal-basis proof are both still required; only the permission named in the proof follows the caller's job. */
 static boolean covered(LongitudinalHttpHandler.ClinicalEvidenceSource evidence,TrustedAccessContext a,UUID patient,Instant now){
  String capability=accessCapability(a);
  if(capability==null||!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,capability,now);
  return proof!=null&&proof.isPresent();
 }
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){return covered(evidence,a,patient,now);}
 static String text(Map<String,Object> b,String k,int min,int max){
  if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);
  String v=s.strip();
  if(v.length()<min||v.length()>max||v.chars().anyMatch(c->Character.isISOControl(c)||c=='<'||c=='>'))throw new IllegalArgumentException(k);
  return v;
 }
 static String optional(Map<String,Object> b,String k,int max){return b.get(k)==null||(b.get(k) instanceof String s&&s.isBlank())?null:text(b,k,1,max);}
 static UUID id(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s)||!s.matches(U))throw new IllegalArgumentException(k);return UUID.fromString(s);}
 static UUID optionalId(Map<String,Object> b,String k){return b.get(k)==null?null:id(b,k);}
 static int integer(Map<String,Object> b,String k,int min,int max){
  if(!(b.get(k) instanceof BigDecimal n))throw new IllegalArgumentException(k);
  try{int v=n.intValueExact();if(v<min||v>max)throw new IllegalArgumentException(k);return v;}catch(ArithmeticException e){throw new IllegalArgumentException(k);}
 }
 static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 static String phone(Map<String,Object> b){
  // People write 677-12-34-56, 677.12.34.56 or (237) 677 12 34 56: the punctuation is left out before the number is checked.
  String p=optional(b,"phone",40);
  if(p!=null)p=p.replaceAll("[-./()]"," ").replaceAll(" {2,}"," ").strip();
  if(p!=null&&!p.matches("\\+?[0-9 ]{6,20}"))throw new IllegalArgumentException("phone");
  return p;
 }
 static String language(Map<String,Object> b){Object l=b.get("language");if(l==null)return "en";if(!"en".equals(l)&&!"fr".equals(l))throw new IllegalArgumentException("language");return (String)l;}
 static void fields(Map<String,Object> b,Set<String> required,String... optional){
  var all=new HashSet<>(required);all.addAll(List.of(optional));
  if(!b.keySet().containsAll(required)||!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 static List<ConsultationArrivals.Choice> choices(Object v){
  if(v==null)return List.of();
  if(!(v instanceof List<?> l)||l.size()>12)throw new IllegalArgumentException("choices");
  List<ConsultationArrivals.Choice> out=new ArrayList<>();
  for(Object o:l){if(!(o instanceof Map<?,?>))throw new IllegalArgumentException("choices");var m=ContentJson.object(o);fields(m,Set.of("en","fr"));out.add(new ConsultationArrivals.Choice(text(m,"en",1,80),text(m,"fr",1,80)));}
  return List.copyOf(out);
 }
 /**
  * Checks the answers against the active questions of the point: each answer names one of them, at most once, in its own format; every required
  * question is answered. The prompt (and the chosen option) is copied so the record keeps what the person saw.
  */
 static List<ConsultationArrivals.Answer> answers(Object v,List<ConsultationArrivals.Question> questions){return answers(v,questions,true);}
 /** Staff registering a person may leave questions unanswered (the person is in front of them); the format rules still apply. */
 static List<ConsultationArrivals.Answer> answers(Object v,List<ConsultationArrivals.Question> questions,boolean requireAll){
  if(v==null)v=List.of();
  if(!(v instanceof List<?> l)||l.size()>questions.size())throw new IllegalArgumentException("answers");
  Map<UUID,ConsultationArrivals.Question> byId=new LinkedHashMap<>();for(var q:questions)byId.put(q.questionId(),q);
  Map<UUID,ConsultationArrivals.Answer> out=new LinkedHashMap<>();
  for(Object o:l){
   if(!(o instanceof Map<?,?>))throw new IllegalArgumentException("answers");
   var m=ContentJson.object(o);fields(m,Set.of("questionId","value"));
   var q=byId.get(id(m,"questionId"));
   if(q==null||out.containsKey(q.questionId()))throw new IllegalArgumentException("answers");
   String value=text(m,"value",0,200);
   if(value.isEmpty())continue;
   String en=null,fr=null;
   switch(q.kind()){
    case "YES_NO"->{if(!value.equals("YES")&&!value.equals("NO"))throw new IllegalArgumentException("answers");}
    case "CHOICE"->{
     if(!value.matches("[0-9]{1,2}")||Integer.parseInt(value)>=q.choices().size())throw new IllegalArgumentException("answers");
     var ch=q.choices().get(Integer.parseInt(value));en=ch.en();fr=ch.fr();
    }
    default->{}
   }
   out.put(q.questionId(),new ConsultationArrivals.Answer(q.questionId(),q.promptEn(),q.promptFr(),value,en,fr));
  }
  if(requireAll)for(var q:questions)if(q.required()&&!out.containsKey(q.questionId()))throw new ConsultationJdbc.Refused("answer_required");
  return List.copyOf(out.values());
 }
 static String json(Object o){return ConsultationHttpHandler.json(o);}
 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private static void send(HttpExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,json(body),rid);}
 private static void refuse(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 /** The HTTP status of a refusal code. A code that is not listed is an outage (503). */
 static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;case "rate_limited"->429;
   case "command_id_reused","conflict","stale_revision","state_conflict","point_inactive","serialization_conflict","already_arrived",
    // V1157: the service of the appointment has no check-in point yet (the desk chooses one), or the appointment is not one of today's arrivals.
    "point_required","appointment_not_arrived","appointment_not_today"->409;
   case "invalid_request","constraint_violation","answer_required"->422;
   default->503;
  };
 }
 private static Map<String,Object> questionJson(ConsultationArrivals.Question q){
  return map("questionId",q.questionId(),"pointId",q.pointId(),"position",q.position(),"promptEn",q.promptEn(),"promptFr",q.promptFr(),"answerKind",q.kind(),
   "choices",q.choices().stream().map(c->map("en",c.en(),"fr",c.fr())).toList(),"required",q.required(),"active",q.active(),"revision",q.revision());
 }
 /** The service day in the time zone of the caller's hospital: an arrival just after local midnight belongs to the new day. */
 LocalDate today(TrustedAccessContext a,Instant now){return zone.today(a,now);}
 /** A fixed-window limit per point and overall, so a QR code cannot be used to flood the day's numbers. */
 /** The hospital's number of self check-ins a point takes in a minute (SELF_CHECKINS_PER_MINUTE), read at most once a minute: a flood of requests must not reach the database. */
 private record SelfLimit(long minute,int perPoint){}
 private volatile SelfLimit selfLimit=new SelfLimit(-1,20);
 private int selfPerPoint(ConsultationJdbc db,Instant now){
  long minute=now.getEpochSecond()/60;var seen=selfLimit;
  if(seen.minute()==minute)return seen.perPoint();
  int limit=seen.perPoint();
  try{if(db.options().get(ArrivalOption.SELF_CHECKINS_PER_MINUTE.field) instanceof Integer chosen)limit=chosen;}
  catch(ConsultationJdbc.Refused unavailable){System.err.println("self check-in limit: settings unavailable: "+unavailable.getMessage());}
  selfLimit=new SelfLimit(minute,limit);
  return limit;
 }
 boolean allow(String key,int limit,Instant now){
  long minute=now.getEpochSecond()/60;
  if(buckets.size()>10000)buckets.clear();
  int[] b=buckets.compute(key,(k,v)->v==null||v[0]!=(int)minute?new int[]{(int)minute,1}:new int[]{v[0],v[1]+1});
  return b[1]<=limit;
 }
 private Map<String,Object> body(HttpExchange x)throws IOException{
  byte[] raw=x.getRequestBody().readNBytes(8193);
  if(raw.length>8192)throw new IllegalArgumentException("size");
  return ContentJson.object(ContentJson.parse(raw));
 }

 /** One request. The public self check-in routes come before the bearer check and use the configured check-in identity. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String method=x.getRequestMethod();
   boolean read="GET".equals(method);
   if(!read&&!"POST".equals(method)){refuse(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(!read&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   String query=uri.getRawQuery();
   try{
    if(m.group(1)!=null){self(x,m.group(2),read,query,now,rid);return;}
    var identity=bearer.admit(h,now);
    if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
    TrustedAccessContext a=identity.get();
    var store=arrivals.apply(a);
    if(m.group(3)!=null){questions(x,a,store,m.group(4),read,query,now,rid);return;}
    if(m.group(5)!=null){
     if(read||query!=null){refuse(x,405,"method_not_allowed",rid);return;}
     var b=body(x);
     UUID arrival=UUID.fromString(m.group(5));
     if(m.group(6).equals("identify"))identify(x,a,store,arrival,b,now,rid);else if(m.group(6).equals("send-again"))sendAgain(x,a,store,arrival,b,now,rid);else cancel(x,a,store,arrival,b,now,rid);
     return;
    }
    if("settings".equals(m.group(7))){settings(x,a,store,read,query,now,rid);return;}
    if(m.group(7)!=null){
     if(read||query!=null){refuse(x,405,"method_not_allowed",rid);return;}
     fromAppointment(x,a,store,body(x),now,rid);return;
    }
    if(read){list(x,a,store,query,now,rid);return;}
    if(query!=null){refuse(x,400,"invalid_request",rid);return;}
    register(x,a,store,body(x),now,rid);
   }catch(ConsultationJdbc.Refused r){refuse(x,status(r.code()),r.code(),rid);}
   catch(TriagePatientDeceased e){refuse(x,409,TriagePatientDeceased.CODE,rid);}
   catch(IllegalArgumentException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }

 // ---- public self-registration
 private void self(HttpExchange x,String sub,boolean read,String query,Instant now,UUID rid)throws IOException{
  if(h(x,"Authorization")){refuse(x,400,"invalid_request",rid);return;}
  if(selfIdentity==null){refuse(x,503,"self_check_in_not_configured",rid);return;}
  var store=arrivals.apply(selfIdentity);
  var db=queue.apply(selfIdentity);
  if(read){
   if("point".equals(sub)){
    if(query==null||!query.matches("token=[A-Za-z0-9_-]{43}")){refuse(x,400,"invalid_request",rid);return;}
    if(!allow("read|"+query,selfPerPoint(db,now)*6,now)){refuse(x,429,"rate_limited",rid);return;}
    var p=db.byToken(query.substring(6)).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
    var qs=p.active()?store.questions(true,p.pointId()):List.<ConsultationArrivals.Question>of();
    send(x,200,map("nameEn",p.nameEn(),"nameFr",p.nameFr(),"department",p.department(),"active",p.active(),"questions",qs.stream().map(ConsultationArrivalHttpHandler::questionJson).toList()),rid);
    return;
   }
   if("status".equals(sub)){
    if(query==null||!query.matches("receipt="+U)){refuse(x,400,"invalid_request",rid);return;}
    if(!allow("status",SELF_PER_MINUTE*10,now)){refuse(x,429,"rate_limited",rid);return;}
    var arrival=store.bySelfReceipt(UUID.fromString(query.substring(8))).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
    var ticket=selfTicket(arrival.queueNumber(),arrival.serviceDay(),arrival.pointNameEn(),arrival.pointNameFr(),arrival.state(),arrival.queueState());
    // V490: once staff call the ticket, the holder's phone shows the door to go to. Only the door label and the call time: no staff or clinical detail.
    String door=null;Instant calledAt=null;
    if(arrival.entryId()!=null){
     try{var call=calls.apply(selfIdentity).current(arrival.entryId(),now).orElse(null);if(call!=null){door=call.door();calledAt=call.calledAt();}}
     catch(ConsultationJdbc.Refused e){System.err.println("self check-in status: call unavailable: "+e.getMessage());}
    }
    ticket.put("door",door);ticket.put("calledAt",calledAt);
    // V1157: where the point is (the patient phone says "go now to Block A, Ground floor, Door 3") and whether the cashier comes first. The payment
    // state is only ever AWAITING_PAYMENT or null here: nothing about amounts, insurance or a deferral leaves on this public read.
    ticket.putAll(place(selfIdentity,arrival.block(),arrival.floor()));
    String pay=ConsultationArrivals.withReceptionFee(arrival,ConsultationArrivals.ReceptionFee.over(receptionClearance,triageHold,selfIdentity)).paymentState();
    boolean owed="AWAITING_PAYMENT".equals(pay)&&(arrival.queueState()==null||"WAITING".equals(arrival.queueState()))&&"REGISTERED".equals(arrival.state());
    ticket.put("paymentState",owed?"AWAITING_PAYMENT":null);
    send(x,200,ticket,rid);
    return;
   }
   refuse(x,405,"method_not_allowed",rid);return;
  }
  if(sub!=null||query!=null){refuse(x,405,"method_not_allowed",rid);return;}
  var b=body(x);
  fields(b,Set.of("commandId","pointToken","name"),"phone","language","answers");
  if(!(b.get("pointToken") instanceof String token)||!token.matches("[A-Za-z0-9_-]{43}"))throw new IllegalArgumentException("pointToken");
  if(!allow("self|"+token,selfPerPoint(db,now),now)||!allow("self",SELF_PER_MINUTE,now)){refuse(x,429,"rate_limited",rid);return;}
  var point=db.byToken(token).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  if(!point.active())throw new ConsultationJdbc.Refused("point_inactive");
  var answers=answers(b.get("answers"),store.questions(true,point.pointId()));
  // The person's identity is what they typed until staff confirm it: no M01 record is created or matched here.
  LocalDate day=today(selfIdentity,now);
  var r=store.record(selfIdentity,new ConsultationArrivals.NewArrival(id(b,"commandId"),point.pointId(),"SELF",null,text(b,"name",1,200),phone(b),language(b),answers),day,now);
  var body=selfTicket(r.queueNumber(),day,point.nameEn(),point.nameFr(),r.state(),null);
  body.put("created",r.created());
  send(x,r.created()?201:200,body,rid);
 }
 private static boolean h(HttpExchange x,String name){return x.getRequestHeaders().containsKey(name);}
 private static Map<String,Object> selfTicket(int number,LocalDate day,String en,String fr,String state,String queueState){
  return map("queueNumber",number,"serviceDay",day.toString(),"pointNameEn",en,"pointNameFr",fr,"state",state,"queueState",queueState);
 }

 /** {block,blockEn,blockFr,floor,floorEn,floorFr}: the stored codes and their names in the hospital's own lists; a code not in its list stands for itself. */
 private Map<String,Object> place(TrustedAccessContext a,String block,String floor){
  var out=map("block",block,"blockEn",block,"blockFr",block,"floor",floor,"floorEn",floor,"floorFr",floor);
  var read=receptionSettings;
  if(read!=null&&(block!=null||floor!=null)){
   try{
    for(Object s:read.apply(a).get("settings") instanceof List<?> l?l:List.of()){
     if(!(s instanceof Map<?,?> setting)||!(setting.get("value") instanceof List<?> options))continue;
     String field=BLOCKS.equals(setting.get("key"))?"block":FLOORS.equals(setting.get("key"))?"floor":null;
     if(field==null||out.get(field)==null)continue;
     for(Object o:options)if(o instanceof Map<?,?> named&&out.get(field).equals(named.get("code"))&&named.get("en")!=null&&named.get("fr")!=null){
      out.put(field+"En",named.get("en"));out.put(field+"Fr",named.get("fr"));
     }
    }
   }catch(RuntimeException unreadable){System.err.println("self check-in status: place names unavailable: "+unreadable.getClass().getSimpleName());}
  }
  return out;
 }

 // ---- staff
 /** Why an arrival left the list: a known code, or the words written at the time. One of the two is null; both are null while it is live. */
 record Removal(String code,String text){static final Removal NONE=new Removal(null,null);}
 /**
  * The desk's own reasons and the queue's own closures become codes the screen words in both languages. Any other text was written by a person:
  * a cancellation at the desk is shown as written; a reason written on a queue ticket by care staff only to a caller whose scope covers the patient.
  */
 static Removal removal(String state,String stored,boolean covered){
  if(stored==null)return Removal.NONE;
  if("CANCELLED".equals(state))return new Removal(null,stored);
  if(stored.startsWith("reception:"))return new Removal(stored.substring("reception:".length()),null);
  if(stored.equals("moved to another consultation point")||stored.equals("destination changed"))return new Removal("MOVED",null);
  return covered?new Removal(null,stored):Removal.NONE;
 }
 private static boolean arrivalStaff(TrustedAccessContext a){return any(a,ARRIVAL,"triage:intake","triage:queue",MANAGE);}
 /** Whose registered phone an arrival shows: the confirmed patient, else the one the appointment was booked for. Null for the other channels. */
 static UUID phoneOwner(String channel,UUID patient,UUID expectedPatient){
  return !"APPOINTMENT".equals(channel)?null:patient!=null?patient:expectedPatient;
 }
 /** The registered phones this caller may read, by patient; the list still answers without them when M01 refuses or cannot be read. */
 private Map<UUID,String> phonesFor(TrustedAccessContext a,List<ConsultationArrivals.Arrival> rows,Instant now){
  var owners=rows.stream().map(r->phoneOwner(r.channel(),r.patient(),r.expectedPatient())).filter(Objects::nonNull).distinct().toList();
  if(owners.isEmpty())return Map.of();
  try{return registeredPhones.phones(a,owners,now);}
  catch(RuntimeException refusedOrUnavailable){System.err.println("arrivals: registered phones unavailable: "+refusedOrUnavailable.getClass().getSimpleName());return Map.of();}
 }
 /** Today's arrivals, with those of the last hours that are still open. Says so when the list was cut. */
 private void list(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,String query,Instant now,UUID rid)throws IOException{
  if(!arrivalStaff(a))throw new ConsultationJdbc.Refused("permission_denied");
  UUID point=null;
  if(query!=null){if(!query.matches("pointId="+U))throw new IllegalArgumentException("query");point=UUID.fromString(query.substring(8));}
  LocalDate day=today(a,now);
  // Yesterday evening's patients who are still waiting stay listed after midnight (setting m03.reception.openArrivalHours).
  Instant since=store.openSince(now);
  var rows=store.dayAndOpen(day,since,point,MAX_LIST+1);
  boolean truncated=rows.size()>MAX_LIST;
  var untriaged=store.awaitingTriage(day,since,point);
  var allowed=new HashMap<UUID,Boolean>();
  // One fee reader for the whole response; it answers once per identified arrival still before the queue (cached for the counts below).
  var owed=new java.util.concurrent.ConcurrentHashMap<UUID,String>();   // "" = nothing to say
  var reader=ConsultationArrivals.ReceptionFee.over(receptionClearance,triageHold,a);
  // Each answer is a wait on billing, so a few are asked at once; the list and the counts below then read what was answered.
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(FEE_READS,Thread.ofVirtual().factory())){
   for(var r:rows)if(ConsultationArrivals.needsReceptionClearance(r.state(),r.patient(),r.queueState(),r.paymentState(),r.paymentDeferred()))
    pool.execute(()->owed.put(r.arrivalId(),Objects.requireNonNullElse(reader.shown(r.arrivalId(),r.patient()),"")));
  }
  ConsultationArrivals.ReceptionFee fee=new ConsultationArrivals.ReceptionFee(){
   @Override public boolean owed(UUID arrival,UUID patient){return "AWAITING_PAYMENT".equals(shown(arrival,patient));}
   @Override public String shown(UUID arrival,UUID patient){
    String said=owed.computeIfAbsent(arrival,k->Objects.requireNonNullElse(reader.shown(arrival,patient),""));return said.isEmpty()?null:said;
   }
  };
  var registered=phonesFor(a,rows,now);
  var out=rows.stream().limit(MAX_LIST).map(r0->{
   var r=ConsultationArrivals.withReceptionFee(r0,fee);
   UUID owner=phoneOwner(r.channel(),r.patient(),r.expectedPatient());
   // An identified patient is named only to a caller whose care scope covers them; the others see the number and the state.
   boolean visible=r.patient()!=null&&allowed.computeIfAbsent(r.patient(),p->a.permittedPatientIds().contains(p));
   var removed=removal(r.state(),r.removalReason(),visible);
   // V1157: the name and reason of an appointment arrival come from the registry and the booking, not from the person at the desk: same scope rule.
   boolean own=r.expectedPatient()==null||a.permittedPatientIds().contains(r.expectedPatient());
   return map("arrivalId",r.arrivalId(),"pointId",r.pointId(),"pointCode",r.pointCode(),"pointNameEn",r.pointNameEn(),"pointNameFr",r.pointNameFr(),
    "serviceDay",r.serviceDay().toString(),"queueNumber",r.queueNumber(),"channel",r.channel(),"identified",r.patient()!=null,"patientId",visible?r.patient():null,
    "declaredName",own?r.declaredName():null,"declaredPhone",r.declaredPhone()!=null||owner==null?r.declaredPhone():registered.get(owner),"language",r.language(),"answers",own?r.answers():List.of(),
    "state",r.state(),"admission",r.admission(),"queueState",r.queueState(),"revision",r.revision(),"recordedAt",r.recordedAt(),
     "visitType",r.visitType(),"paymentIntent",r.paymentIntent(),"payLaterReason",visible?r.payLaterReason():null,
     // V1152: AWAITING_PAYMENT = "At cashier"; FEE_NOT_CONFIGURED = no consultation fee is set, the patient goes on; NOT_REQUIRED = this hospital does not ask for payment first; a cleared state once queued = "Cashier confirmed"; EMERGENCY_PAYMENT_DEFERRED = emergency, pay later.
     "paymentState",r.paymentState(),"paymentDeferred",r.paymentDeferred(),
     // V1157: the note under a removed arrival, and the appointment it came from; the booked patient only inside the caller's care scope.
     "removalReasonCode",removed.code(),"removalReason",removed.text(),"appointmentId",r.appointmentId(),
     "appointmentPatientId",r.expectedPatient()!=null&&a.permittedPatientIds().contains(r.expectedPatient())?r.expectedPatient():null,
     // V1160: the booking reason of a point without a written question; scoped like the answers, which hold it otherwise.
     "bookingReason",own?r.bookingReason():null,
     // No triage case has been opened since this arrival: the triage lists show the patient from here, or nobody would call them.
     "awaitingTriage",untriaged.contains(r.arrivalId()));
  }).toList();
  // The active points to register at: names, and whether a doctor is assigned (yes or no, never who), so the gate can choose without the
  // consultation-point administration rights and does not send a patient where nobody will see them.
  var points=queue.apply(a).points().stream().filter(ConsultationJdbc.Point::active)
   .map(p->map("pointId",p.pointId(),"nameEn",p.nameEn(),"nameFr",p.nameFr(),"department",p.department(),
    "doctorAssigned",hasDoctor(p))).toList();
  send(x,200,map("serviceDay",day.toString(),"arrivals",out,"truncated",truncated,"points",points,"lastSevenDays",store.week(day,point),
   // Uncapped day totals (codes and counts only) so reports stay right when the item list is truncated.
   "counts",store.dayCounts(day,point,zone.of(a),fee),
   "canRegister",any(a,ARRIVAL,"triage:intake"),"canIdentify",any(a,"triage:intake","patient:register")),rid);
 }
 private String channel(TrustedAccessContext a){
  // The desk right first: reception holds both rights, and a walk-in added at the desk is a desk arrival. Display only; the triage lists rest on the admission.
  if(any(a,ARRIVAL))return "GATE";
  if(any(a,"triage:intake"))return "TRIAGE";
  throw new ConsultationJdbc.Refused("permission_denied");
 }
 /** Hands a registered arrival to the existing queue gate and records what it answered. A gate failure leaves the ticket, never loses it. */
 private Map<String,Object> admit(TrustedAccessContext a,ConsultationArrivals store,UUID arrival,UUID patient,UUID point,String channel,Instant now){
  String source=channel.equals("SELF")?"SCAN":"REGISTRATION";
  try{
   var r=queue.apply(a).admit(a,new ConsultationJdbc.NewEntry(patient,point,source,null,null,null,false,null),now);
   store.admitted(a,arrival,r.entryId()==null?r.state():"QUEUED",r.entryId(),now);
   // expectedPointId: where the patient is expected. It differs from the arrival's point when the patient's own check-in found a ticket,
   // or a request staff hold, at another point: a check-in never undoes where staff sent the patient.
   return map("entryId",r.entryId(),"queueState",r.state(),"expectedPointId",r.pointId());
  }catch(ConsultationJdbc.Refused refused){
   return map("entryId",null,"queueState",null,"admissionError",refused.code());
  }
 }
 /** Registers an arrival at the desk or the gate and gives it the next number. A known patient must be in the caller's scope and alive. */
 private void register(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  String channel=channel(a);
  fields(b,Set.of("commandId","pointId"),"patientId","name","phone","language","answers");
  UUID point=id(b,"pointId"),patient=optionalId(b,"patientId");
  String name=optional(b,"name",200);
  if(patient==null&&name==null)throw new IllegalArgumentException("patientId or name");
  if(patient!=null){
   // Naming an M01 patient needs the same care scope and evidence as the queue itself.
   if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
   patients.requireLiving(a,patient);
  }
  var answers=answers(b.get("answers"),store.questions(true,point),false);
  var r=store.record(a,new ConsultationArrivals.NewArrival(id(b,"commandId"),point,channel,patient,name,phone(b),language(b),answers),today(a,now),now);
  var out=map("arrivalId",r.arrivalId(),"queueNumber",r.queueNumber(),"created",r.created(),"state",r.state());
  if(patient!=null&&r.created())out.putAll(admit(a,store,r.arrivalId(),patient,point,channel,now));
  send(x,r.created()?201:200,out,rid);
 }
 /** Text from the appointment or the registry, made safe for the arrival's own columns; null when nothing is left. */
 private static String clean(String v){
  if(v==null)return null;
  String s=v.replaceAll("[\\p{Cntrl}<>]"," ").strip();
  return s.isEmpty()?null:s.length()>200?s.substring(0,200).strip():s;
 }
 static boolean hasDoctor(ConsultationJdbc.Point p){return p.staff().stream().anyMatch(s->"DOCTOR".equals(s.role()));}
 /** False when the point has no doctor while another open one has: the patient is then not sent there without anybody choosing it. */
 static boolean seesADoctor(UUID point,List<ConsultationJdbc.Point> points){
  var open=points.stream().filter(ConsultationJdbc.Point::active).toList();
  return open.stream().noneMatch(ConsultationArrivalHttpHandler::hasDoctor)||open.stream().anyMatch(p->p.pointId().equals(point)&&hasDoctor(p));
 }
 /**
  * V1157 (drawing 4, Appointments "Arrived"): the person of an M02 appointment marked Arrived gets today's next number at the check-in point of that
  * service and waits for identity, like every other arrival. The appointment is read from M02, never taken from the caller. Without a mapping the
  * answer is point_required and the desk sends the point. A second press or a retry gives the same ticket back.
  */
 private void fromAppointment(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  need(a,ARRIVAL,"triage:intake");
  fields(b,Set.of("commandId","appointmentId"),"pointId","language");
  UUID command=id(b,"commandId"),appointment=id(b,"appointmentId"),point=pointIdOf(b);
  String language=language(b);
  var first=store.forAppointment(appointment);
  if(first.isPresent()){send(x,200,arrived(first.get()),rid);return;}
  var booked=appointments.read(a,appointment).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  if(!covered(a,booked.patient(),now))throw new ConsultationJdbc.Refused("not_found");
  patients.requireLiving(a,booked.patient());
  if(!"ARRIVED".equals(booked.status()))throw new ConsultationJdbc.Refused("appointment_not_arrived");
  LocalDate day=today(a,now);
  if(!zone.today(a,booked.startsAt()).equals(day))throw new ConsultationJdbc.Refused("appointment_not_today");
  if(point==null)point=store.pointForService(booked.resourceCode()).filter(p->seesADoctor(p,queue.apply(a).points())).orElseThrow(()->new ConsultationJdbc.Refused("point_required"));
  // The reason given when booking answers the point's first written question, as a walk-in's reason does. A point without one keeps it in the
  // arrival's own booking reason (V1160), so it is never lost and never stored twice.
  String why=clean(booked.reason());
  var answers=why==null?List.<ConsultationArrivals.Answer>of():store.questions(true,point).stream().filter(q->"TEXT".equals(q.kind())).findFirst()
   .map(q->List.of(new ConsultationArrivals.Answer(q.questionId(),q.promptEn(),q.promptFr(),why,null,null))).orElse(List.of());
  // A registry without a name (an unnamed emergency patient) shows a dash; no name is made up.
  String name=clean(new ConsultationPatientFacts(scoped.apply(a),zone.of(a)).registeredName(booked.patient()).orElse(null));
  var r=store.record(a,new ConsultationArrivals.NewArrival(command,point,"APPOINTMENT",null,name==null?"—":name,null,language,answers,appointment,booked.patient(),
   answers.isEmpty()?why:null),day,now);
  send(x,r.created()?201:200,arrived(r),rid);
 }
 private static Map<String,Object> arrived(ConsultationArrivals.Recorded r){
  return map("arrivalId",r.arrivalId(),"queueNumber",r.queueNumber(),"created",r.created(),"state",r.state(),"revision",r.revision(),"pointId",r.pointId());
 }
 /** The arrival settings (V1157). The mapping travels as "SERVICE_CODE=POINT_CODE" lines, the shape the settings screen shows and sends. */
 private void settings(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,boolean read,String query,Instant now,UUID rid)throws IOException{
  if(query!=null){refuse(x,400,"invalid_request",rid);return;}
  if(read){
   // The desk and the nurses work by these settings (the meter's unit, the age ranges), so they may read them; only the administrator changes them.
   // Whoever records measurements in a stay needs the meter's unit too.
   if(!arrivalStaff(a)&&!any(a,"note.write",ConsultationHttpHandler.SETTINGS))throw new ConsultationJdbc.Refused("permission_denied");
   send(x,200,settingsJson(store.settings()),rid);return;
  }
  need(a,MANAGE,ConsultationHttpHandler.SETTINGS);
  var b=body(x);
  fields(b,Set.of("commandId","expectedVersion","setting","reasonCode"),"appointmentPoints","staffOnDutyOnly","value");
  for(var o:ArrivalOption.values())if(o.name().equals(b.get("setting"))){
   if(b.containsKey("appointmentPoints")||b.containsKey("staffOnDutyOnly"))throw new IllegalArgumentException("fields");
   send(x,200,settingsJson(store.changeOption(a,id(b,"commandId"),integer(b,"expectedVersion",0,Integer.MAX_VALUE),o,b.get("value"),text(b,"reasonCode",3,64),now)),rid);
   return;
  }
  if(b.containsKey("value"))throw new IllegalArgumentException("value");
  Map<String,String> points=null;Boolean duty=null;
  switch(String.valueOf(b.get("setting"))){
   // An empty or absent list clears the mapping: reception is then asked for the point.
   case "APPOINTMENT_POINTS"->{if(b.containsKey("staffOnDutyOnly"))throw new IllegalArgumentException("staffOnDutyOnly");points=mapping(b.get("appointmentPoints"));}
   case "STAFF_ON_DUTY_ONLY"->{if(b.containsKey("appointmentPoints"))throw new IllegalArgumentException("appointmentPoints");duty=bool(b,"staffOnDutyOnly");}
   default->throw new IllegalArgumentException("setting");
  }
  send(x,200,settingsJson(store.changeSettings(a,id(b,"commandId"),integer(b,"expectedVersion",0,Integer.MAX_VALUE),points,duty,text(b,"reasonCode",3,64),now)),rid);
 }
 /** The service-to-point list of a request, one "service=point" per line. The same service twice is refused. */
 static Map<String,String> mapping(Object v){
  if(v==null)return Map.of();
  if(!(v instanceof List<?> lines))throw new IllegalArgumentException("appointmentPoints");
  var out=new TreeMap<String,String>();
  for(Object line:lines){
   String[] p=line instanceof String s?s.split("=",-1):new String[0];
   if(p.length!=2||out.put(p[0].strip(),p[1].strip())!=null)throw new IllegalArgumentException("appointmentPoints");
  }
  return out;
 }
 private static Map<String,Object> settingsJson(ConsultationArrivals.ArrivalSettings s){
  var out=map("appointmentPoints",s.appointmentPoints().entrySet().stream().map(e->e.getKey()+"="+e.getValue()).toList(),"staffOnDutyOnly",s.staffOnDutyOnly(),
   "version",s.version(),"changedAt",s.changedAt(),"changedBy",s.changedBy(),"reasonCode",s.reasonCode());
  out.putAll(s.options());
  return out;
 }
 /** The drawn step 2 codes (V521), closed on the server: anything else is refused, never stored. */
 private static final Set<String> VISIT_TYPES=Set.of("NEW_PROBLEM","FOLLOW_UP","EMERGENCY"),PAYMENT_INTENTS=Set.of("SEND_TO_CASHIER","INSURANCE_CHECKED","EMERGENCY_PAY_LATER");
 /** V842: the optional service point chosen at identification; a canonical lower-case uuid or absent. */
 static UUID pointIdOf(Map<String,Object> b){
  Object v=b.get("pointId");if(v==null)return null;
  if(!(v instanceof String t)||!t.matches(U))throw new IllegalArgumentException("pointId");
  return UUID.fromString(t);
 }
 /**
  * Links an arrival to its patient record, with the visit type and how it is paid. Needs triage:intake or patient:register.
  * "Pay later" needs its reason.
  */
 private void identify(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,UUID arrival,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  need(a,"triage:intake","patient:register");
  fields(b,Set.of("expectedRevision","patientId"),"visitType","paymentIntent","payLaterReason","pointId");
  UUID patient=id(b,"patientId");
   String visitType=optional(b,"visitType",40),paymentIntent=optional(b,"paymentIntent",40),payLaterReason=optional(b,"payLaterReason",200);
   if(visitType!=null&&!VISIT_TYPES.contains(visitType))throw new IllegalArgumentException("visitType");
   if(paymentIntent!=null&&!PAYMENT_INTENTS.contains(paymentIntent))throw new IllegalArgumentException("paymentIntent");
   if("EMERGENCY_PAY_LATER".equals(paymentIntent)&&(payLaterReason==null||payLaterReason.isEmpty()))throw new IllegalArgumentException("payLaterReason");
   // Drawing 4, Confirm identity: pay later needs an emergency visit (the V1157 trigger refuses it too). Whether that visit then waits for the
   // cashier stays the hospital's V1152 rule.
   if("EMERGENCY_PAY_LATER".equals(paymentIntent)&&!"EMERGENCY".equals(visitType))throw new IllegalArgumentException("visitType");
   if(payLaterReason!=null&&!"EMERGENCY_PAY_LATER".equals(paymentIntent))throw new IllegalArgumentException("payLaterReason");
  if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
  patients.requireLiving(a,patient);
  var current=store.find(arrival);
  int revision=store.identify(a,arrival,integer(b,"expectedRevision",1,Integer.MAX_VALUE),patient,visitType,paymentIntent,payLaterReason,pointIdOf(b),now);
  var out=map("arrivalId",arrival,"queueNumber",current.queueNumber(),"state","REGISTERED","revision",revision);
  // The queue of the point in force: the one reception chose at this step (V842), else the arrival's own.
  UUID chosen=pointIdOf(b);
  out.putAll(admit(a,store,arrival,patient,chosen==null?current.pointId():chosen,current.channel(),now));
  send(x,200,out,rid);
 }
 /** A request that ran out while the patient was not eligible (often: gone to find money) is asked again, exactly as it was, and meets the same queue rules. */
 private void sendAgain(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,UUID arrival,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  need(a,ARRIVAL,"triage:intake",MANAGE);
  fields(b,Set.of());
  var request=store.expiredRequest(arrival).orElseThrow(()->new ConsultationJdbc.Refused("state_conflict"));
  if(!a.permittedPatientIds().contains(request.patient()))throw new ConsultationJdbc.Refused("not_found");
  patients.requireLiving(a,request.patient());
  var r=queue.apply(a).admit(a,request,now);
  store.admitted(a,arrival,r.entryId()==null?r.state():"QUEUED",r.entryId(),now);
  send(x,200,map("arrivalId",arrival,"entryId",r.entryId(),"queueState",r.state()),rid);
 }
 private void cancel(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,UUID arrival,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  need(a,ARRIVAL,"triage:intake",MANAGE);
  fields(b,Set.of("expectedRevision","reason"));
  int expected=integer(b,"expectedRevision",1,Integer.MAX_VALUE);String reason=text(b,"reason",1,200);
  var cases=triageCases;
  send(x,200,map("arrivalId",arrival,"state","CANCELLED","revision",cases==null?store.cancel(a,arrival,expected,reason,now):TriageCaseEnd.cancelArrival(cases,a,arrival,expected,reason,now)),rid);
 }
 /** Lists, adds or changes the intake questions. Arrival staff may read; changing needs consultation:manage. */
 private void questions(HttpExchange x,TrustedAccessContext a,ConsultationArrivals store,String question,boolean read,String query,Instant now,UUID rid)throws IOException{
  if(query!=null){refuse(x,400,"invalid_request",rid);return;}
  if(read){
   if(question!=null){refuse(x,405,"method_not_allowed",rid);return;}
   if(!arrivalStaff(a))throw new ConsultationJdbc.Refused("permission_denied");
   send(x,200,map("canManage",any(a,MANAGE),"questions",store.questions(false,null).stream().map(ConsultationArrivalHttpHandler::questionJson).toList()),rid);
   return;
  }
  need(a,MANAGE);
  var b=body(x);
  if(question==null){
   fields(b,Set.of("commandId","position","promptEn","promptFr","answerKind","required"),"pointId","choices");
   var q=store.createQuestion(a,id(b,"commandId"),optionalId(b,"pointId"),integer(b,"position",1,99),text(b,"promptEn",1,200),text(b,"promptFr",1,200),
    kind(b),choices(b.get("choices")),bool(b,"required"),now);
   send(x,201,questionJson(q),rid);
   return;
  }
  fields(b,Set.of("expectedRevision","position","promptEn","promptFr","answerKind","required","active"),"choices");
  int revision=store.updateQuestion(a,UUID.fromString(question),integer(b,"expectedRevision",1,Integer.MAX_VALUE),integer(b,"position",1,99),text(b,"promptEn",1,200),text(b,"promptFr",1,200),
   kind(b),choices(b.get("choices")),bool(b,"required"),bool(b,"active"),now);
  send(x,200,map("questionId",question,"revision",revision),rid);
 }
 private static String kind(Map<String,Object> b){
  if(!(b.get("answerKind") instanceof String k)||!ConsultationArrivals.KINDS.contains(k))throw new IllegalArgumentException("answerKind");
  return k;
 }
}
