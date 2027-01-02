package org.medicuria.triage;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * The front desk's view of today's consultation queue (drawing 4, Reception "Today's queue"): Call next, Call again, No answer, Gone in, Remove.
 * Served behind consultation:arrival (or consultation:manage), the capability reception already holds for arrivals, so reception never needs
 * triage:read, triage:queue or triage:receive and never sees what triage recorded.
 *   GET  /api/v1/triage/reception-queue[?pointId=]      today's tickets that came through an arrival: number, point, state and call facts only
 *   POST /api/v1/triage/reception-queue/{entryId}       {"commandId":uuid,"action":"CALL|CALL_AGAIN|NO_ANSWER|SENT_IN|REMOVE","expectedRevision":n,"reasonCode"?:...}
 * Contract: contracts/openapi/medicuria-triage-to-consultation-v1.json.
 *
 * What is never in an answer: complaint (reasonForVisit), priority, emergency flag, observations, vital signs, triage case or visit ids.
 * Actions go through the one queue store (ConsultationJdbc.act): the same state rules, the same audit record and the same call record and
 * outbox event (QueueCalls.consultation) are written in the same transaction as the ticket change. A commandId is replayed, not repeated.
 * Tenant and facility come only from the verified bearer; row level security limits every read and write to them, so a ticket of another
 * facility is answered as not_found.
 */
@Controller
@RequestMapping({"/api/v1/triage/reception-queue","/api/v1/triage/reception-queue/{entryId}"})
public final class ReceptionQueueHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}
 public static final String ARRIVAL=ConsultationArrivalHttpHandler.ARRIVAL,MANAGE=ConsultationHttpHandler.MANAGE;
 /** The front-desk actions and the queue action each one carries out. CALL_AGAIN is a CALL on a ticket already called (a recall). */
 static final Map<String,String> ACTIONS=Map.of("CALL","CALL","CALL_AGAIN","CALL","NO_ANSWER","NO_ANSWER","SENT_IN","SENT_IN","REMOVE","REMOVE");
 /** Why reception takes a ticket off the queue (drawing 4 remove dialog). Stored as the audited end reason "reception:CODE". */
 static final Set<String> REMOVE_REASONS=Set.of("PATIENT_LEFT","REGISTERED_TWICE","SENT_TO_EMERGENCY","OTHER");
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/reception-queue(?:/("+U+"))?$");
 /** Live states shown at the desk; IN_CONSULTATION is shown (as "with the doctor") but cannot be changed from here. */
 private static final Set<String> LIVE=Set.of("WAITING","CALLED","IN_CONSULTATION");
 private static final int MAX_ROWS=2000;
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}

 private final BearerAdmission bearer;
 private final Function<TrustedAccessContext,ConsultationArrivals> arrivals;
 private final Function<TrustedAccessContext,QueueCalls> calls;
 private final Function<TrustedAccessContext,ConsultationJdbc> queue;
 /** Which calendar day an instant is for the caller's facility (the hospital's time zone, FacilityZone::today in the composition roots). */
 private final BiFunction<TrustedAccessContext,Instant,LocalDate> zone;
 private final Clock clock;
 /** Stores and the day rule come from the composition roots, so this M03 handler never imports M04 (facility) or M01 (registration) classes. */
 public ReceptionQueueHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,ConsultationArrivals> arrivals,Function<TrustedAccessContext,QueueCalls> calls,Function<TrustedAccessContext,ConsultationJdbc> queue,BiFunction<TrustedAccessContext,Instant,LocalDate> zone,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.arrivals=Objects.requireNonNull(arrivals);this.calls=Objects.requireNonNull(calls);
  this.queue=Objects.requireNonNull(queue);this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }

 private static boolean any(TrustedAccessContext a,String... caps){for(String c:caps)if(a.capabilities().contains(c))return true;return false;}
 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "command_id_reused","conflict","stale_revision","state_conflict","serialization_conflict"->409;
   case "invalid_request","constraint_violation"->422;
   default->503;
  };
 }

 /** One request: route, headers, bearer, then today's queue or one action on a ticket. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String method=x.getRequestMethod(),entry=m.group(1);
   boolean read="GET".equals(method);
   // GET on the collection only, POST on one ticket only.
   if(read?entry!=null:!"POST".equals(method)||entry==null){refuse(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   // Identity and scope never come from headers the caller can set.
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(!read&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   String query=uri.getRawQuery();
   try{
    if(!any(a,ARRIVAL,MANAGE))throw new ConsultationJdbc.Refused("permission_denied");
    if(read){
     UUID point=null;
     if(query!=null){if(!query.matches("pointId="+U))throw new IllegalArgumentException("query");point=UUID.fromString(query.substring(8));}
     list(x,a,point,now,rid);return;
    }
    if(query!=null)throw new IllegalArgumentException("query");
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096){refuse(x,413,"invalid_request",rid);return;}
    Map<String,Object> b;
    try{b=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
    act(x,a,UUID.fromString(entry),b,now,rid);
   }catch(ConsultationJdbc.Refused r){refuse(x,status(r.code()),r.code(),rid);}
   catch(IllegalArgumentException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }

 /** Today's arrivals (hospital day) that reached the queue, joined to their live ticket. Only front-desk fields are copied out. */
 private void list(ClinicalExchange x,TrustedAccessContext a,UUID point,Instant now,UUID rid)throws IOException{
  LocalDate day=zone.apply(a,now);
  var today=arrivals.apply(a).dayAndOpen(day,arrivals.apply(a).openSince(now),point,MAX_ROWS+1);
  boolean truncated=today.size()>MAX_ROWS;
  Map<UUID,ConsultationArrivals.Arrival> byEntry=new LinkedHashMap<>();
  for(var r:today.stream().limit(MAX_ROWS).toList())if(r.entryId()!=null)byEntry.put(r.entryId(),r);
  var db=queue.apply(a);
  var pointIds=byEntry.values().stream().map(ConsultationArrivals.Arrival::pointId).distinct().toList();
  // live() reads every live ticket of those points; only the ones that came through today's arrivals are kept.
  var tickets=db.live(pointIds).stream().filter(e->byEntry.containsKey(e.entryId())&&LIVE.contains(e.state())).toList();
  var sentIn=db.sentIn(tickets);
  var callLog=calls.apply(a);
  var rows=new ArrayList<Map<String,Object>>();
  for(var e:tickets){
   var r=byEntry.get(e.entryId());
   // Number of calls made for this ticket (first call and recalls); a no-answer is not a call.
   long called=e.calledAt()==null?0:callLog.history(e.entryId()).stream().filter(c->!"NO_ANSWER".equals(c.outcome())).count();
   boolean named=r.patient()!=null&&a.permittedPatientIds().contains(r.patient());
   rows.add(map("entryId",e.entryId(),"arrivalId",r.arrivalId(),"serviceDay",r.serviceDay().toString(),"queueNumber",r.queueNumber(),"pointId",e.pointId(),"pointCode",e.pointCode(),
     "pointNameEn",e.pointNameEn(),"pointNameFr",e.pointNameFr(),"state",e.state(),"stage",r.state(),"revision",e.revision(),
     "queuedAt",e.queuedAt(),"calledAt",e.calledAt(),"calledCount",called,"sentInAt",sentIn.get(e.entryId()),
     // Payment stage for the "At cashier / Cashier confirmed" label: billing words only.
     "paymentState",e.paymentState(),"paymentDeferred",r.paymentDeferred(),
     // The name the person gave at the desk (already on the arrivals list); the M01 patient id only when the caller's scope covers it.
     // The name of an appointment arrival (V1157) is the registry's, so it follows the scope rule too.
     "declaredName",r.expectedPatient()==null||a.permittedPatientIds().contains(r.expectedPatient())?r.declaredName():null,"patientId",named?r.patient():null));
  }
  // Number order: the order the patients hold their tickets in.
  rows.sort(Comparator.comparingInt(o->(Integer)o.get("queueNumber")));
  send(x,200,map("serviceDay",day.toString(),"entries",rows,"truncated",truncated),rid);
 }

 /** One desk action on a ticket. Removing needs a reason. The queue store applies the same rules as for a doctor. */
 private void act(ClinicalExchange x,TrustedAccessContext a,UUID entryId,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  var allowed=Set.of("commandId","action","expectedRevision","reasonCode");
  if(!b.keySet().containsAll(Set.of("commandId","action","expectedRevision"))||!allowed.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
  if(!(b.get("commandId") instanceof String c)||!c.matches(U))throw new IllegalArgumentException("commandId");
  UUID command=UUID.fromString(c);
  if(!(b.get("action") instanceof String desk)||!ACTIONS.containsKey(desk))throw new IllegalArgumentException("action");
  if(!(b.get("expectedRevision") instanceof Long n)||n<1||n>Integer.MAX_VALUE)throw new IllegalArgumentException("expectedRevision");
  int expected=n.intValue();
  String reason=null;
  if(desk.equals("REMOVE")){
   if(!(b.get("reasonCode") instanceof String code)||!code.matches("[A-Z][A-Z0-9_]{2,39}"))throw new IllegalArgumentException("reasonCode");
   reason="reception:"+code;
  }else if(b.containsKey("reasonCode"))throw new IllegalArgumentException("reasonCode");
  String action=ACTIONS.get(desk);
  var db=queue.apply(a);
  // A repeat after a lost reply gets its first answer back, unchanged (same person, ticket and request), before anything is re-checked.
  var repeat=db.replayed(a,entryId,action,expected,reason,command);
  if(repeat.isPresent()){send(x,200,answer(repeat.get()),rid);return;}
  // The hospital's own reasons stand beside the drawn four; a word taken off the list since still answers the repeat above.
  if(desk.equals("REMOVE")&&!REMOVE_REASONS.contains(b.get("reasonCode"))&&!ArrivalOption.QUEUE_REMOVE_REASONS.has(db.options(),(String)b.get("reasonCode")))throw new IllegalArgumentException("reasonCode");
  // RLS: a ticket of another facility is not found. The desk may only act on tickets that came through an arrival it is shown.
  var current=db.find(entryId);
  LocalDate day=zone.apply(a,now);
  if(arrivals.apply(a).dayAndOpen(day,arrivals.apply(a).openSince(now),current.pointId(),MAX_ROWS+1).stream().noneMatch(r->entryId.equals(r.entryId())))throw new ConsultationJdbc.Refused("not_found");
  // Call next only on a waiting ticket, Call again only on one already called; the store checks the rest (revision, state) under the row lock.
  if(current.revision()==expected){
   if(desk.equals("CALL")&&!current.state().equals("WAITING"))throw new ConsultationJdbc.Refused("state_conflict");
   if(desk.equals("CALL_AGAIN")&&!current.state().equals("CALLED"))throw new ConsultationJdbc.Refused("state_conflict");
   // A consultation that has started belongs to the clinician: the desk cannot remove it.
   if(desk.equals("REMOVE")&&current.state().equals("IN_CONSULTATION"))throw new ConsultationJdbc.Refused("state_conflict");
  }
  var done=db.act(a,entryId,action,expected,reason,command,null,now);
  send(x,200,answer(done),rid);
 }
 /** The answer to an action: the ticket's new state and revision. No visit id is given to the desk. */
 private static Map<String,Object> answer(ConsultationJdbc.Acted d){return map("entryId",d.entryId(),"state",d.state(),"revision",d.revision(),"replay",d.replay());}
}
