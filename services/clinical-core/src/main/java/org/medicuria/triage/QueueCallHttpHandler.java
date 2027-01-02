package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * Calling patients (V490). Scope and actor come only from the verified bearer.
 *   GET  /api/v1/triage/queue-calls/display/{pointId}       the waiting-room display of a point: numbers and doors, never a name or a patient id
 *                                                          (consultation:display, consultation:manage, triage:queue, or staff assigned to the point)
 *   GET  /api/v1/triage/queue-calls/patients/{patientId}    the patient's number today and the call to act on now
 *                                                          (queue:patient_status, the portal's service identity; or triage:read with the patient in scope)
 *   GET  /api/v1/triage/queue-calls/subjects/{id}/history   the call attempts of one ticket (triage:read, patient in scope)
 *   GET  /api/v1/triage/queue-calls/points                  points with their door (consultation:manage)
 *   GET  /api/v1/triage/queue-calls/display-settings        the facility's waiting-room display setting (V1154, consultation:manage)
 *   POST /api/v1/triage/queue-calls/display-settings        a new version: {"commandId":uuid,"expectedVersion":n,"earlierCount":0..20,"reasonCode":"HOSPITAL_POLICY"} (consultation:manage)
 *   POST /api/v1/triage/queue-calls/points/{pointId}/door   set or clear the door, and optionally block and floor (V506): {"expectedRevision":n,"door":"3B"|null,"block"?:"B"|null,"floor"?:"2"|null} (consultation:manage)
 * The calls themselves are recorded where they happen: the doctor's CALL / NO_ANSWER (ConsultationJdbc.act) and the triage QUEUE_CALL /
 * QUEUE_RECALL / QUEUE_PATIENT_UNAVAILABLE commands (TriageAuthenticatedCommandGateway.announcedBy).
 */
public final class QueueCallHttpHandler implements HttpHandler {
 public static final String DISPLAY="consultation:display",PATIENT_STATUS="queue:patient_status";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/queue-calls/(?:display/("+U+")|patients/("+U+")|subjects/("+U+")/history|(points)(?:/("+U+")/door)?|(display-settings))$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final Function<TrustedAccessContext,QueueCalls> store;
 private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;private final Clock clock;
 /** The hospital's time zone for the caller's facility (FacilityZone::of): decides where "today" starts for the earlier numbers. UTC until set. */
 private Function<TrustedAccessContext,ZoneId> zone=a->ZoneOffset.UTC;
 public QueueCallHttpHandler inZone(Function<TrustedAccessContext,ZoneId> zone){this.zone=Objects.requireNonNull(zone);return this;}
 public QueueCallHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,QueueCalls> store,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.evidence=Objects.requireNonNull(evidence);this.clock=Objects.requireNonNull(clock);
 }
 private static boolean any(TrustedAccessContext a,String... caps){for(String c:caps)if(a.capabilities().contains(c))return true;return false;}
 private static void need(TrustedAccessContext a,String... caps){if(!any(a,caps))throw new ConsultationJdbc.Refused("permission_denied");}
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){
  if(!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,"triage:read",now);
  return proof!=null&&proof.isPresent();
 }
 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private static void send(HttpExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "conflict","stale_revision","serialization_conflict"->409;
   case "invalid_request","constraint_violation"->422;
   default->503;
  };
 }
 static Map<String,Object> point(QueueCalls.Point p){
  return map("pointId",p.pointId(),"code",p.code(),"nameEn",p.nameEn(),"nameFr",p.nameFr(),"door",p.door(),"block",p.block(),"floor",p.floor(),"active",p.active(),"revision",p.revision());
 }
 static Map<String,Object> call(QueueCalls.Call k){
  return map("callId",k.callId(),"stage",k.stage(),"pointId",k.pointId(),"queueNumber",k.queueNumber(),"door",k.door(),"outcome",k.outcome(),"calledBy",k.calledBy(),"calledAt",k.calledAt());
 }
 /** The display body: no patient, subject or actor id. */
 static Map<String,Object> display(QueueCalls.Display d){
  var p=d.point();
  return map("point",map("pointId",p.pointId(),"nameEn",p.nameEn(),"nameFr",p.nameFr(),"door",p.door(),"block",p.block(),"floor",p.floor(),"active",p.active()),
   "called",d.called().stream().map(s->map("callId",s.callId(),"queueNumber",s.queueNumber(),"door",s.door(),"outcome",s.outcome(),"stage",s.stage(),"calledAt",s.calledAt())).toList(),
   "waiting",d.waiting(),"waitingWithoutNumber",d.waitingWithoutNumber(),"earlier",d.earlier());
 }

 /** The display setting: value in force, install default, allowed range and who changed it last (version 0: the default applies). */
 static Map<String,Object> displaySettings(QueueCalls.DisplaySettings s){
  return map("key",QueueCalls.EARLIER_KEY,"earlierCount",s.earlierCount(),"defaultEarlierCount",QueueCalls.EARLIER_DEFAULT,"min",0,"max",QueueCalls.EARLIER_MAX,
   "version",s.version(),"changedAt",s.changedAt(),"changedBy",s.changedBy(),"reasonCode",s.reasonCode());
 }
 /** An optional block or floor: null when the key is absent (keep), empty when it is null (clear), else the text. */
 private static Optional<String> place(Map<String,Object> b,String key){
  if(!b.containsKey(key))return null;
  Object v=b.get(key);
  if(v==null)return Optional.empty();
  if(!(v instanceof String s))throw new IllegalArgumentException(key);
  return Optional.of(s);
 }

 /** One request: route, headers, bearer, then the read or the setting of that route. The display answer never holds a name. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String displayPoint=m.group(1),patient=m.group(2),subject=m.group(3),doorPoint=m.group(5),method=x.getRequestMethod();
   boolean points=m.group(4)!=null,door=doorPoint!=null,settings=m.group(6)!=null;
   boolean write=door||(settings&&"POST".equals(method));
   if(settings?!("GET".equals(method)||"POST".equals(method)):door?!"POST".equals(method):!"GET".equals(method)){refuse(x,405,"method_not_allowed",rid);return;}
   if(uri.getRawQuery()!=null){refuse(x,400,"invalid_request",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(write&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=Map.of();
   if(write){
    byte[] raw=x.getRequestBody().readNBytes(1025);
    if(raw.length>1024){refuse(x,413,"invalid_request",rid);return;}
    try{b=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   var db=store.apply(a);
   try{
    if(displayPoint!=null){
     UUID target=UUID.fromString(displayPoint);
     if(!any(a,DISPLAY,ConsultationHttpHandler.MANAGE,"triage:queue")&&!db.assigned(a.actorId(),target))throw new ConsultationJdbc.Refused("permission_denied");
     // "Today" for the earlier numbers starts at midnight in the hospital's time zone.
     ZoneId z=zone.apply(a);
     send(x,200,display(db.display(target,now,LocalDate.ofInstant(now,z).atStartOfDay(z).toInstant())),rid);return;
    }
    if(patient!=null){
     UUID who=UUID.fromString(patient);
     if(!any(a,PATIENT_STATUS)){need(a,"triage:read");if(!covered(a,who,now))throw new ConsultationJdbc.Refused("not_found");}
     var s=db.patient(who,now);
     send(x,200,map("queueNumber",s.queueNumber(),"call",s.call()==null?null:map("stage",s.call().stage(),"queueNumber",s.call().queueNumber(),"door",s.call().door(),
       "outcome",s.call().outcome(),"calledAt",s.call().calledAt())),rid);return;
    }
    if(subject!=null){
     need(a,"triage:read");
     var calls=db.history(UUID.fromString(subject));
     if(calls.isEmpty()||!covered(a,calls.get(0).patient(),now))throw new ConsultationJdbc.Refused("not_found");
     send(x,200,map("calls",calls.stream().map(QueueCallHttpHandler::call).toList()),rid);return;
    }
    // The settings alone also open with the control panel's right; the doors of the points do not.
    if(settings)need(a,ConsultationHttpHandler.MANAGE,ConsultationHttpHandler.SETTINGS);else need(a,ConsultationHttpHandler.MANAGE);
    if(settings){
     if(!write){send(x,200,displaySettings(db.displaySettings()),rid);return;}
     if(!b.keySet().equals(Set.of("commandId","expectedVersion","earlierCount","reasonCode")))throw new IllegalArgumentException("fields");
     if(!(b.get("expectedVersion") instanceof Long seen)||!(b.get("earlierCount") instanceof Long n)||!(b.get("commandId") instanceof String cmd)||!(b.get("reasonCode") instanceof String reason))
      throw new IllegalArgumentException("types");
     if(n<0||n>QueueCalls.EARLIER_MAX)throw new IllegalArgumentException("earlierCount");
     var out=db.changeDisplaySettings(a,UUID.fromString(cmd),seen,n.intValue(),reason,now);
     send(x,200,map("version",out.version(),"replayed",out.replayed(),"earlierCount",n),rid);return;
    }
    if(!door){send(x,200,map("points",db.points().stream().map(QueueCallHttpHandler::point).toList()),rid);return;}
    // door and expectedRevision are required; block and floor (V506) are optional: absent keeps the stored value, null clears it.
    if(!b.keySet().containsAll(Set.of("expectedRevision","door"))||!Set.of("expectedRevision","door","block","floor").containsAll(b.keySet()))throw new IllegalArgumentException("fields");
    if(!(b.get("expectedRevision") instanceof Long n)||n<1||n>Integer.MAX_VALUE)throw new IllegalArgumentException("expectedRevision");
    Object value=b.get("door");
    if(value!=null&&!(value instanceof String))throw new IllegalArgumentException("door");
    Optional<String> block=place(b,"block"),floor=place(b,"floor");
    UUID target=UUID.fromString(doorPoint);
    int revision=db.setPlace(a,target,n.intValue(),(String)value,block,floor,now);
    var out=map("pointId",target,"revision",revision,"door",QueueCalls.door((String)value));
    if(block!=null)out.put("block",QueueCalls.door(block.orElse(null)));
    if(floor!=null)out.put("floor",QueueCalls.door(floor.orElse(null)));
    send(x,200,out,rid);
   }catch(ConsultationJdbc.Refused r){refuse(x,status(r.code()),r.code(),rid);}
   catch(IllegalArgumentException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
