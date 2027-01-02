package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * Consultation points and their queues. Scope and actor come only from the verified bearer.
 *   GET/POST /api/v1/triage/consultation-points                     list; create (consultation:manage)
 *   GET      /api/v1/triage/consultation-points/resolve?token=      which point a scanned QR belongs to (grants nothing)
 *   GET      /api/v1/triage/consultation-points/staff-candidates[?duty=today]   names to assign (consultation:manage); duty=today limits them to staff on duty
 *   POST     /api/v1/triage/consultation-points/{id}[/staff|/staff-removal|/qr-token]   (consultation:manage)
 *   GET      /api/v1/triage/consultation-queue[?pointId=]           waiting patients, most urgent first
 *   GET      /api/v1/triage/consultation-queue?scope=mine-in-consultation   the consultations the caller started and has not finished
 *   GET      /api/v1/triage/consultation-queue/my-stages            the caller's own patients waiting for results, and own consultations finished today (triage:read)
 *   GET/POST /api/v1/triage/consultation-queue/home-settings        the doctor's home settings (V1171): read triage:read or consultation:manage, change consultation:manage or consultation:settings_manage (settings only)
 *   POST     /api/v1/triage/consultation-queue/returns              a patient of a finished or paused consultation is back: same point, visit and doctor (V1238)
 *   GET      /api/v1/triage/consultation-queue/earlier-visits/{patientId}   finished consultations recent enough for a follow-up (V1340): point, day, how paid; nothing clinical
 *   POST     /api/v1/triage/consultation-queue[/{entryId}]          add a patient; call, record no answer, start, complete, remove, take over or send an entry on
 * Contracts: contracts/openapi/medicuria-m03-doctor-home-v1.json (my-stages, home-settings) and medicuria-triage-to-consultation-v1.json. One live ticket per patient; START and COMPLETE belong to a receiving
 * clinician assigned to the point; an action sent with a commandId is replayed, not repeated, when the same request arrives again.
 *   GET      /api/v1/triage/consultation-queue/{entryId}/triage     what triage recorded for a queued patient (triage:read)
 *   GET      /api/v1/triage/consultation-queue/encounter/{encounterId}/triage   the same for a visit, from its latest triaged queue entry
 * A queued patient is shown only to a caller whose care scope and current evidence cover that patient; the others are counted, never disclosed.
 */
public final class ConsultationHttpHandler implements HttpHandler {
 public static final String MANAGE="consultation:manage",CHECKIN="consultation:checkin";
 /** The control panel's right: the consultation, arrival and waiting-room settings, and nothing else. It opens no queue, no arrival and no name. */
 public static final String SETTINGS="consultation:settings_manage";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/consultation-(?:points(?:/(resolve|staff-candidates)|/("+U+")(?:/(staff|staff-removal|qr-token))?)?|(queue)(?:/("+U+")(/triage)?)?|queue/encounter/("+U+")/triage|queue/(my-stages|home-settings|returns|earlier-visits/"+U+"))$");
 private volatile TriagePersistencePort cases;
 /** Gives the doctor's read of the triage case behind a queue entry; without it that route answers 503. */
 public ConsultationHttpHandler reading(TriagePersistencePort triageCases){this.cases=triageCases;return this;}
 private volatile PointDutyRoster duty=PointDutyRoster.NONE;private volatile java.util.function.Predicate<TrustedAccessContext> dutyLimited=a->true;
 /** Who is on duty today (published M24 roster) and the hospital's setting m03.checkInPoints.staffOnDutyOnly, for staff-candidates?duty=today (V1157). */
 public ConsultationHttpHandler withDutyRoster(PointDutyRoster roster,java.util.function.Predicate<TrustedAccessContext> limited){this.duty=Objects.requireNonNull(roster);this.dutyLimited=Objects.requireNonNull(limited);return this;}
 private volatile Function<TrustedAccessContext,ConsultationPatientFacts> patientFacts;
 /** Adds age, sex and time waited to each queue row (owner flow 2026-12-09, step 5); without it the rows carry none of them. */
 public ConsultationHttpHandler withPatientFacts(Function<TrustedAccessContext,ConsultationPatientFacts> facts){this.patientFacts=facts;return this;}
 /** Age (whole years, and whether estimated), administrative sex and minutes waited since queued, for rows already in the caller's scope.
  *  A registry failure leaves these fields out; it never hides the queue. */
 private void addPatientBasics(TrustedAccessContext a,List<Map<String,Object>> rows,Instant now){
  for(var r:rows)if(r.get("queuedAt") instanceof Instant q)r.put("waitedMinutes",Math.max(0,java.time.Duration.between(q,now).toMinutes()));
  var source=patientFacts;
  if(source==null||rows.isEmpty())return;
  Map<UUID,ConsultationPatientFacts.Basics> basics;
  try{basics=source.apply(a).basics(rows.stream().map(r->(UUID)r.get("patientId")).toList(),now);}
  catch(RuntimeException e){System.err.println("consultation queue: patient age and sex unavailable: "+e.getClass().getSimpleName());return;}
  for(var r:rows){
   var b=basics.get((UUID)r.get("patientId"));
   if(b==null)continue;
   r.put("ageYears",b.ageYears());r.put("ageEstimated",b.ageEstimated());if(b.ageMonths()!=null)r.put("ageMonths",b.ageMonths());r.put("administrativeSex",b.administrativeSex());
  }
 }
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 /**
  * Opens the visit a started consultation is written in and answers its id: the visit already on the ticket, else the patient's open visit, else a
  * new one. It must be safe to call again for the same ticket. Null means the caller may not open visits; the consultation still starts.
  */
 @FunctionalInterface public interface EncounterOpener {
  UUID open(TrustedAccessContext actor,ConsultationJdbc.Entry ticket,Instant now);
  /** {@code finished}: visits of the patient whose consultation was finished for an earlier arrival; they are not continued for a new one. */
  default UUID open(TrustedAccessContext actor,ConsultationJdbc.Entry ticket,Set<UUID> finished,Instant now){return open(actor,ticket,now);}
  /** The consultation is finished and the hospital closes outpatient visits then (V1340). It never fails the finish. */
  default void finished(TrustedAccessContext actor,ConsultationJdbc.Entry ticket,Instant now){}
  /** A colleague took the consultation over from {@code firstDoctor}: whoever answered for the visit as its doctor hands that over too. It never fails the takeover. */
  default void takenOver(TrustedAccessContext actor,ConsultationJdbc.Entry ticket,UUID firstDoctor,Instant now){}
 }
 private volatile EncounterOpener opener;
 /** Without it START only changes the ticket, as before the first delivery. */
 public ConsultationHttpHandler opening(EncounterOpener encounters){this.opener=encounters;return this;}
 private final BearerAdmission bearer;private final Function<TrustedAccessContext,ConsultationJdbc> store;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final TriageCommandCoordinator.PatientGate patients;private final TriageAcuityPolicy.Source acuity;private final Clock clock;
 public ConsultationHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,ConsultationJdbc> store,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,
   TriageCommandCoordinator.PatientGate patients,TriageAcuityPolicy.Source acuity,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.evidence=Objects.requireNonNull(evidence);
  this.patients=Objects.requireNonNull(patients);this.acuity=Objects.requireNonNull(acuity);this.clock=Objects.requireNonNull(clock);
 }
 private static boolean any(TrustedAccessContext a,String... caps){for(String c:caps)if(a.capabilities().contains(c))return true;return false;}
 private static void need(TrustedAccessContext a,String... caps){if(!any(a,caps))throw new ConsultationJdbc.Refused("permission_denied");}
 private boolean covered(TrustedAccessContext a,UUID patient,String capability,Instant now){
  if(!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,capability,now);
  return proof!=null&&proof.isPresent();
 }
 /** The patients of a list the caller may see, and how many are left out only because the consent check gave no answer. */
 private record Access(Set<UUID> allowed,int unanswered){}
 /** How many consent answers (M32) this service waits for at once, over all queue reads. */
 private static final int EVIDENCE_PARALLEL=32;
 private final java.util.concurrent.Semaphore evidenceSlots=new java.util.concurrent.Semaphore(EVIDENCE_PARALLEL);
 /**
  * The patients of a list this caller may see: the same check as {@link #covered} for each one. Each answer is a call to the consent service, and a
  * list used to wait for them one after the other, so its time grew with every waiting patient; they are now asked together. A failure of one
  * check fails the whole read, as before.
  */
 private Access coveredAll(TrustedAccessContext a,Collection<UUID> patients,Instant now){
  var out=new HashSet<UUID>();
  int unanswered=0;
  var answers=new LinkedHashMap<UUID,java.util.concurrent.Future<org.medicuria.security.ClinicalEvidenceAnswer>>();
  try(var pool=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()){
   for(UUID patient:new LinkedHashSet<>(patients))answers.put(patient,pool.submit(()->{
    evidenceSlots.acquireUninterruptibly();
    try{return a.permittedPatientIds().contains(patient)?evidence.ask(a,patient,"triage:read",now):org.medicuria.security.ClinicalEvidenceAnswer.REFUSED;}finally{evidenceSlots.release();}
   }));
   for(var e:answers.entrySet()){
    try{var answer=e.getValue().get();if(answer.granted())out.add(e.getKey());else if(answer.unanswered())unanswered++;}
    catch(java.util.concurrent.ExecutionException failed){if(failed.getCause() instanceof RuntimeException r)throw r;throw new IllegalStateException("evidence unavailable",failed);}
    catch(InterruptedException stopped){Thread.currentThread().interrupt();throw new IllegalStateException("evidence unavailable",stopped);}
   }
  }
  return new Access(out,unanswered);
 }
 private static String text(Map<String,Object> b,String k,int min,int max){
  if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);
  String v=s.strip();
  if(v.length()<min||v.length()>max||v.chars().anyMatch(c->Character.isISOControl(c)||c=='<'||c=='>'))throw new IllegalArgumentException(k);
  return v;
 }
 private static String match(Map<String,Object> b,String k,String regex){if(!(b.get(k) instanceof String s)||!s.matches(regex))throw new IllegalArgumentException(k);return s;}
 private static UUID id(Map<String,Object> b,String k){return UUID.fromString(match(b,k,U));}
 /** A list of at most {@code max} different identifiers. */
 private static List<UUID> ids(Map<String,Object> b,String k,int max){
  if(!(b.get(k) instanceof List<?> l)||l.size()>max)throw new IllegalArgumentException(k);
  var out=new LinkedHashSet<UUID>();
  for(Object v:l)if(!(v instanceof String s)||!s.matches(U)||!out.add(UUID.fromString(s)))throw new IllegalArgumentException(k);
  return List.copyOf(out);
 }
 private static int revision(Map<String,Object> b){if(!(b.get("expectedRevision") instanceof Long n)||n<1||n>Integer.MAX_VALUE)throw new IllegalArgumentException("expectedRevision");return n.intValue();}
 private static void fields(Map<String,Object> b,Set<String> required,String... optional){
  var all=new HashSet<>(required);all.addAll(List.of(optional));
  if(!b.keySet().containsAll(required)||!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 static String json(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){var j=new StringJoiner(",","{","}");m.forEach((k,v)->j.add(TriageReadHttpHandler.quoteJson(String.valueOf(k))+":"+json(v)));return j.toString();}
  if(o instanceof List<?> l){var j=new StringJoiner(",","[","]");l.forEach(v->j.add(json(v)));return j.toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return TriageReadHttpHandler.quoteJson(o.toString());
 }
 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private static void send(HttpExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,json(body),rid);}
 private static void refuse(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "code_in_use","command_id_reused","conflict","stale_revision","state_conflict","point_inactive","serialization_conflict","in_consultation","already_consulted","started_by_colleague"->409;
   case "invalid_request","constraint_violation"->422;
   default->503;
  };
 }

 /** One request: route, headers, bearer, then the action of that route. Each action checks its own permission. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   String byVisit=m.group(7),home=m.group(8);
   boolean queue=m.group(4)!=null||byVisit!=null,resolve="resolve".equals(m.group(1)),candidates="staff-candidates".equals(m.group(1)),clinical=m.group(6)!=null||byVisit!=null;
   String point=m.group(2),action=m.group(3),entry=m.group(5),method=x.getRequestMethod();
   boolean read="GET".equals(method);
   if(read?point!=null||entry!=null&&!clinical:!"POST".equals(method)||resolve||candidates||clinical||"my-stages".equals(home)||home!=null&&home.startsWith("earlier-visits/")||read&&"returns".equals(home)){refuse(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(!read&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=Map.of();
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096){refuse(x,413,"invalid_request",rid);return;}
    // The list is read only in the body of a ticket action; everywhere else a list is refused as before.
    try{b=org.medicuria.http.StrictJson.parse(raw,16,400,Set.of(),entry==null?Set.of():Set.of("seenCriticalResults"));}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   String query=uri.getRawQuery();
   var db=store.apply(a);
   try{
    if(home!=null){
     if(query!=null){refuse(x,400,"invalid_request",rid);return;}
     if(home.startsWith("earlier-visits/")){earlierVisits(x,a,db,UUID.fromString(home.substring("earlier-visits/".length())),now,rid);return;}
     if(home.equals("my-stages"))ownStages(x,a,db,now,rid);else if(home.equals("returns"))comeBack(x,a,db,b,now,rid);else homeSettings(x,a,db,read?null:b,now,rid);
     return;
    }
    if(queue){
     if(clinical){
      if(query!=null){refuse(x,400,"invalid_request",rid);return;}
      if(byVisit!=null){triageForVisit(x,a,db,UUID.fromString(byVisit),now,rid);return;}
      triage(x,a,db,UUID.fromString(entry),now,rid);return;
     }
     if(read){
      UUID only=null;
      if("scope=mine-in-consultation".equals(query)){ownConsultations(x,a,db,now,rid);return;}
      if(query!=null){if(!query.matches("pointId="+U)){refuse(x,400,"invalid_request",rid);return;}only=UUID.fromString(query.substring(8));}
      list(x,a,db,only,now,rid);return;
     }
     if(query!=null){refuse(x,400,"invalid_request",rid);return;}
     if(entry==null)add(x,a,db,b,now,rid);else act(x,a,db,UUID.fromString(entry),b,now,rid);
     return;
    }
    if(resolve){
     need(a,"triage:read",CHECKIN,MANAGE);
     if(query==null||!query.matches("token=[A-Za-z0-9_-]{43}")){refuse(x,400,"invalid_request",rid);return;}
     var p=db.byToken(query.substring(6)).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
     send(x,200,map("pointId",p.pointId(),"code",p.code(),"nameEn",p.nameEn(),"nameFr",p.nameFr(),"department",p.department(),"active",p.active()),rid);return;
    }
    boolean today=candidates&&"duty=today".equals(query);
    if(query!=null&&!today){refuse(x,400,"invalid_request",rid);return;}
    if(candidates){
     // Names to assign to a point: the facility's staff register (M05), names and profession only. No credential or privilege is disclosed.
     need(a,MANAGE);
     // duty=today (V1157): only staff on duty today when the hospital's setting is on and a published roster exists; everyone otherwise.
     var register=db.staffRegister();
     Optional<Set<UUID>> onDuty=today&&dutyLimited.test(a)?duty.today(a):Optional.empty();
     boolean limited=onDuty.isPresent()&&register.stream().anyMatch(s->onDuty.get().contains(s.staffId()));
     send(x,200,map("limitedToDuty",limited,"practitioners",(limited?PointDutyRoster.limit(register,onDuty.get()):register).stream().map(s->map("practitionerId",s.staffId(),"displayName",s.displayName(),"professionCode",s.role())).toList()),rid);return;
    }
    if(read){
     need(a,"triage:read",MANAGE);
     boolean manage=any(a,MANAGE);
     send(x,200,map("canManage",manage,"points",db.points().stream().map(p->map("pointId",p.pointId(),"code",p.code(),"nameEn",p.nameEn(),"nameFr",p.nameFr(),"department",p.department(),
       "active",p.active(),"revision",p.revision(),"mine",mine(a,p),"qrToken",manage?p.qrToken():null,
       "staff",p.staff().stream().map(s->map("staffId",s.staffId(),"role",s.role(),"displayName",s.displayName())).toList())).toList()),rid);
     return;
    }
    need(a,MANAGE);
    if(point==null){
     fields(b,Set.of("commandId","code","nameEn","nameFr","department"));
     var p=db.create(a,id(b,"commandId"),match(b,"code","[A-Z][A-Z0-9_]{1,39}"),text(b,"nameEn",1,80),text(b,"nameFr",1,80),text(b,"department",0,80),now);
     send(x,201,map("pointId",p.pointId(),"revision",p.revision()),rid);return;
    }
    UUID target=UUID.fromString(point);
    if(action==null){
     fields(b,Set.of("expectedRevision","nameEn","nameFr","department","active"));
     if(!(b.get("active") instanceof Boolean active))throw new IllegalArgumentException("active");
     send(x,200,map("pointId",target,"revision",db.update(a,target,revision(b),text(b,"nameEn",1,80),text(b,"nameFr",1,80),text(b,"department",0,80),active,now)),rid);
    }else if(action.equals("qr-token")){
     fields(b,Set.of("expectedRevision"));
     var p=db.rotate(a,target,revision(b),now);
     send(x,200,map("pointId",target,"revision",p.revision(),"qrToken",p.qrToken()),rid);
    }else if(action.equals("staff")){
     fields(b,Set.of("staffId","role","displayName"));
     send(x,200,map("pointId",target,"revision",db.assign(a,target,new ConsultationJdbc.Staff(id(b,"staffId"),match(b,"role","DOCTOR|NURSE|TRIAGE_OFFICER"),text(b,"displayName",1,200)),now)),rid);
    }else{
     fields(b,Set.of("staffId","role"));
     send(x,200,map("pointId",target,"revision",db.unassign(a,target,id(b,"staffId"),match(b,"role","DOCTOR|NURSE|TRIAGE_OFFICER"),now)),rid);
    }
   }catch(ConsultationJdbc.Refused r){refuse(x,status(r.code()),r.code(),rid);}
   catch(TriagePatientDeceased e){refuse(x,409,TriagePatientDeceased.CODE,rid);}
   catch(IllegalArgumentException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
 private static boolean mine(TrustedAccessContext a,ConsultationJdbc.Point p){return p.staff().stream().anyMatch(s->s.staffId().equals(a.actorId()));}

 /**
  * The waiting patients of the caller's points, or of one point. Another point needs triage:queue or consultation:manage.
  * Patients out of the caller's scope are counted, not shown.
  */
 private void list(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,UUID only,Instant now,UUID rid)throws IOException{
  need(a,"triage:read");
  var points=db.points();
  var assigned=points.stream().filter(p->mine(a,p)).map(ConsultationJdbc.Point::pointId).toList();
  List<UUID> wanted=assigned;
  if(only!=null){
   if(points.stream().noneMatch(p->p.pointId().equals(only)))throw new ConsultationJdbc.Refused("not_found");
   if(!assigned.contains(only))need(a,"triage:queue",MANAGE);
   wanted=List.of(only);
  }
  var queue=db.liveQueue(wanted,a.permittedPatientIds());
  var entries=queue.candidates();
  var access=coveredAll(a,entries.stream().map(ConsultationJdbc.Entry::patient).toList(),now);
  var allowed=access.allowed();
  var visible=new ArrayList<>(entries.stream().filter(e->allowed.contains(e.patient())).toList());
  long hidden=queue.outsideScope()+entries.size()-visible.size();
  var policy=visible.stream().anyMatch(e->e.priorityCode()!=null)?acuity.active(a).orElse(null):null;
  Function<ConsultationJdbc.Entry,Optional<TriageAcuityPolicy.Label>> label=e->policy==null||e.priorityCode()==null?Optional.empty():policy.label(e.priorityCode());
  // Emergency first, then the hospital's acuity rank (1 = most urgent, unranked last), then the longest wait.
  visible.sort(Comparator.comparing((ConsultationJdbc.Entry e)->!e.emergency()).thenComparingInt(e->label.apply(e).map(TriageAcuityPolicy.Label::rank).orElse(Integer.MAX_VALUE))
    .thenComparing(ConsultationJdbc.Entry::queuedAt).thenComparing(ConsultationJdbc.Entry::entryId));
  boolean truncated=visible.size()>100;
  send(x,200,map("entries",rows(a,db,visible.stream().limit(100).toList(),label,now),"assignedPoints",assigned.size(),"hidden",hidden,"consentUnanswered",access.unanswered(),"truncated",truncated,"standardPriorities",policy!=null&&policy.standard()),rid);
 }
 /** The rows of a queue as JSON. Numbers and notes are read once for the whole list, not per patient. */
 private List<Map<String,Object>> rows(TrustedAccessContext a,ConsultationJdbc db,List<ConsultationJdbc.Entry> shown,Function<ConsultationJdbc.Entry,Optional<TriageAcuityPolicy.Label>> label,Instant now){
  // The day's arrival number (V484), so staff and the calling screen use the number the patient holds.
  var numbers=db.arrivalNumbers(shown);
  // Without a reason from triage the doctor reads what the patient said at the desk.
  var saidAtDesk=db.reasonsAtReception(shown.stream().filter(e->e.reasonForVisit()==null).toList());
  var sentIn=db.sentIn(shown);
  var returning=db.returning(shown);
  var patientNumbers=db.patientNumbers(shown.stream().map(ConsultationJdbc.Entry::patient).toList());
  var rows=shown.stream().map(e->map("entryId",e.entryId(),"patientId",e.patient(),"pointId",e.pointId(),"pointCode",e.pointCode(),"pointNameEn",e.pointNameEn(),"pointNameFr",e.pointNameFr(),
    "source",e.source(),"state",e.state(),"revision",e.revision(),"triageCaseId",e.triageCaseId(),"encounterId",e.encounterId(),"priorityCode",e.priorityCode(),
    "priorityRank",label.apply(e).map(TriageAcuityPolicy.Label::rank).orElse(null),"priorityLabelEn",label.apply(e).map(TriageAcuityPolicy.Label::labelEn).orElse(null),
    "priorityLabelFr",label.apply(e).map(TriageAcuityPolicy.Label::labelFr).orElse(null),"emergency",e.emergency(),"paymentState",e.paymentState(),
    "queuedAt",e.queuedAt(),"calledAt",e.calledAt(),"startedAt",e.startedAt(),"startedBy",e.startedBy(),"queueNumber",numbers.get(e.entryId()),
    "reasonForVisit",e.reasonForVisit()!=null?e.reasonForVisit():saidAtDesk.get(e.entryId()),"triagedAt",e.triagedAt(),"pausedReason",e.pausedReason(),"pausedAt",e.pausedAt(),"sentInAt",sentIn.get(e.entryId()),
    // V1238: a patient who came back (returnTo: the doctor who saw them) or was sent on, and when a paused patient was back.
    "returnOf",returning.get(e.entryId())==null?null:returning.get(e.entryId()).of(),"returnTo",returning.get(e.entryId())==null?null:returning.get(e.entryId()).to(),
    "returnedAt",returning.get(e.entryId())==null?null:returning.get(e.entryId()).backAt(),
    // The hospital patient number of M01, the one on the patient's card.
    "recordNumber",patientNumbers.get(e.patient()))).toList();
  addPatientBasics(a,rows,now);
  return rows;
 }
 /** The consultations the caller started and has not finished, wherever they are assigned now: what the chart reopens after a reload. Same patient scope and evidence as the queue. */
 private void ownConsultations(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,Instant now,UUID rid)throws IOException{
  need(a,"triage:read");
  var found=db.inConsultationBy(a.actorId());
  // One more than is shown was read: when it came back, the answer says that there are more.
  boolean truncated=found.size()>ConsultationJdbc.OWN_CONSULTATIONS;
  // The newest are kept; they are shown with the earliest started first.
  var started=(truncated?found.subList(0,ConsultationJdbc.OWN_CONSULTATIONS):found).reversed();
  var access=coveredAll(a,started.stream().map(ConsultationJdbc.Entry::patient).toList(),now);
  var allowed=access.allowed();
  var visible=started.stream().filter(e->allowed.contains(e.patient())).toList();
  var policy=visible.stream().anyMatch(e->e.priorityCode()!=null)?acuity.active(a).orElse(null):null;
  Function<ConsultationJdbc.Entry,Optional<TriageAcuityPolicy.Label>> label=e->policy==null||e.priorityCode()==null?Optional.empty():policy.label(e.priorityCode());
  long assigned=db.points().stream().filter(p->mine(a,p)).count();
  send(x,200,map("entries",rows(a,db,visible,label,now),"assignedPoints",assigned,"hidden",(long)(started.size()-visible.size()),"consentUnanswered",access.unanswered(),"truncated",truncated,"standardPriorities",policy!=null&&policy.standard()),rid);
 }
 /**
  * My work, tabs "Awaiting investigations" and "Completed": the caller's own patients whose tests or scans have no result yet, one line per
  * patient with the orders waited for, and the consultations the caller finished today (the hospital's day). Same patient scope and evidence as the
  * queue; {@code hidden} counts the patients left out. A kind of order the caller may not read is named in {@code unavailable}, never shown as none.
  */
 private void ownStages(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,Instant now,UUID rid)throws IOException{
  need(a,"triage:read");
  int lookback=db.homeSettings().orderLookback();
  var source=patientFacts;
  java.time.ZoneId zone=source==null?java.time.ZoneOffset.UTC:source.apply(a).zone();
  Instant today=now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant(),since=now.minus(lookback,java.time.temporal.ChronoUnit.DAYS);
  boolean lab=any(a,"lab:read","lab:order"),imaging=any(a,"imaging:read","imaging:request");
  var own=db.ownStages(a,since,lab,imaging);
  var finished=own.tickets().stream().filter(t->t.state().equals("COMPLETED")&&t.endedAt()!=null&&!t.endedAt().isBefore(today))
   .sorted(Comparator.comparing(ConsultationJdbc.OwnTicket::endedAt).reversed().thenComparing(ConsultationJdbc.OwnTicket::entryId)).toList();
  var orders=new LinkedHashMap<UUID,List<ConsultationJdbc.WaitingOrder>>();
  own.waiting().stream().sorted(Comparator.comparing(ConsultationJdbc.WaitingOrder::orderedAt).thenComparing(ConsultationJdbc.WaitingOrder::orderId))
   .forEach(o->orders.computeIfAbsent(o.patient(),p->new ArrayList<>()).add(o));
  var people=new LinkedHashSet<UUID>(orders.keySet());
  for(var t:finished)people.add(t.patient());
  var access=coveredAll(a,people,now);
  var allowed=access.allowed();
  var patientNumbers=db.patientNumbers(allowed);
  // The visit opened from a line is the patient's latest one with this doctor (tickets come newest first).
  var visit=new HashMap<UUID,UUID>();
  for(var t:own.tickets())if(t.encounterId()!=null)visit.putIfAbsent(t.patient(),t.encounterId());
  var unavailable=new ArrayList<String>();
  if(!lab)unavailable.add("lab");
  if(!imaging)unavailable.add("imaging");
  send(x,200,map(
   "investigations",orders.entrySet().stream().filter(e->allowed.contains(e.getKey())).map(e->map("patientId",e.getKey(),"recordNumber",patientNumbers.get(e.getKey()),"encounterId",visit.get(e.getKey()),
     "orders",e.getValue().stream().map(o->map("kind",o.kind(),"orderId",o.orderId(),"name",o.name(),"status",o.status(),"orderedAt",o.orderedAt())).toList())).toList(),
   "completed",finished.stream().filter(t->allowed.contains(t.patient())).map(t->map("entryId",t.entryId(),"patientId",t.patient(),"recordNumber",patientNumbers.get(t.patient()),
     "encounterId",t.encounterId(),"startedAt",t.startedAt(),"endedAt",t.endedAt())).toList(),
   "hidden",people.size()-allowed.size(),"consentUnanswered",access.unanswered(),"truncated",own.truncated(),"unavailable",unavailable),rid);
 }
 /** The doctor's home settings (V1171). A doctor reads them to draw the page; only consultation:manage or consultation:settings_manage changes them, with a reason and the version seen. */
 private void homeSettings(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  if(b==null){
   need(a,"triage:read",MANAGE,SETTINGS);
   var s=db.homeSettings();var o=db.options();
   // The last three are changed with the arrival settings; a doctor's page needs them and may not read those.
   send(x,200,map("oldTicketHours",o.get(ArrivalOption.OLD_TICKET_HOURS.field),"reasonLookbackDays",o.get(ArrivalOption.REASON_LOOKBACK_DAYS.field),"followUpLookbackDays",o.get(ArrivalOption.FOLLOW_UP_LOOKBACK_DAYS.field),"showAllWorkflows",s.showAllWorkflows(),"orderLookback",s.orderLookback(),"openTicketHours",s.openTicketHours(),"closeVisitAtFinish",s.closeVisitAtFinish(),"followUpDays",s.followUpDays(),"version",s.version(),"changedAt",s.changedAt(),"changedBy",s.changedBy(),"reasonCode",s.reasonCode()),rid);
   return;
  }
  need(a,MANAGE,SETTINGS);
  fields(b,Set.of("commandId","expectedVersion","showAllWorkflows","orderLookback","reasonCode"),"openTicketHours","closeVisitAtFinish","followUpDays");
  if(!(b.get("expectedVersion") instanceof Long seen)||!(b.get("orderLookback") instanceof Long back)||!(b.get("showAllWorkflows") instanceof Boolean link))throw new IllegalArgumentException("types");
  if(back<1||back>ConsultationJdbc.LOOKBACK_MAX)throw new IllegalArgumentException("orderLookback");
  // Optional: a caller that does not send it keeps the hours in force.
  Integer hours=null;
  if(b.containsKey("openTicketHours")){
   if(!(b.get("openTicketHours") instanceof Long h)||h<1||h>ConsultationJdbc.OPEN_HOURS_MAX)throw new IllegalArgumentException("openTicketHours");
   hours=h.intValue();
  }
  Boolean close=null;Integer followUp=null;
  if(b.containsKey("closeVisitAtFinish")){
   if(!(b.get("closeVisitAtFinish") instanceof Boolean v))throw new IllegalArgumentException("closeVisitAtFinish");
   close=v;
  }
  if(b.containsKey("followUpDays")){
   if(!(b.get("followUpDays") instanceof Long d)||d<0||d>ConsultationJdbc.FOLLOW_UP_DAYS_MAX)throw new IllegalArgumentException("followUpDays");
   followUp=d.intValue();
  }
  var done=db.changeHomeSettings(a,id(b,"commandId"),seen,link,back.intValue(),hours,close,followUp,match(b,"reasonCode","[A-Z][A-Z0-9_]{2,63}"),now);
  send(x,200,map("version",done.version(),"replayed",done.replayed(),"showAllWorkflows",link,"orderLookback",back),rid);
 }
 /** What triage recorded for a queued patient: complaint, observations and priority. Same patient scope and evidence as the queue, and audited. */
 private void triage(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,UUID entryId,Instant now,UUID rid)throws IOException{
  need(a,"triage:read");
  var port=cases;if(port==null)throw new IllegalStateException("triage cases unavailable");
  sendTriage(x,a,db,port,db.find(entryId),now,rid);
 }
 /** The same read for a visit opened from a list rather than from the queue: the visit's latest queue entry that carries a triage case.
  * Same capability, point and patient-scope checks as the read by queue entry, and the same audit; a visit without triage answers not_found. */
 private void triageForVisit(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,UUID encounterId,Instant now,UUID rid)throws IOException{
  need(a,"triage:read");
  var port=cases;if(port==null)throw new IllegalStateException("triage cases unavailable");
  sendTriage(x,a,db,port,db.latestTriagedForEncounter(encounterId).orElseThrow(()->new ConsultationJdbc.Refused("not_found")),now,rid);
 }
 /** What triage recorded for a queued patient. Needs the point or triage:queue, and evidence for the patient. The opening is logged. */
 private void sendTriage(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,TriagePersistencePort port,ConsultationJdbc.Entry e,Instant now,UUID rid)throws IOException{
  UUID entryId=e.entryId();
  if(db.point(e.pointId()).filter(p->mine(a,p)).isEmpty())need(a,"triage:queue");
  if(!covered(a,e.patient(),"triage:read",now))throw new ConsultationJdbc.Refused("not_found");
  if(e.triageCaseId()==null)throw new ConsultationJdbc.Refused("not_found");
  var scope=new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),e.patient(),e.triageCaseId());
  TriageCase c=port.reading(tx->tx.loadShared(scope));
  if(c==null||!TriageAudit.verify(c))throw new ConsultationJdbc.Refused("not_found");
  db.viewed(a,entryId,e.patient(),now);
  // Built by the one builder that also serves the nurse's read of the same case (TriageRecordView), so the two answers cannot drift.
  send(x,200,TriageRecordView.forTicket(c,e.patient(),e.encounterId()),rid);
 }
 /** Adds a patient to a queue from a scan, from triage or from the desk. Each source needs its own permission. */
 private void add(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  fields(b,Set.of("patientId","source"),"pointId","pointToken","triageCaseId","encounterId","priorityCode","emergency");
  String source=match(b,"source","SCAN|TRIAGE|REGISTRATION");
  switch(source){
   case "SCAN"->need(a,"triage:queue",CHECKIN);
   case "TRIAGE"->need(a,"triage:queue","triage:handover");
   default->need(a,"triage:queue");
  }
  UUID patient=id(b,"patientId");
  // A check-in identity holds no clinical evidence: its verified patient scope is the limit. Staff need current evidence for the patient.
  boolean inScope=any(a,CHECKIN)&&source.equals("SCAN")?a.permittedPatientIds().contains(patient):covered(a,patient,"triage:read",now);
  if(!inScope)throw new ConsultationJdbc.Refused("not_found");
  patients.requireLiving(a,patient);
  if((b.get("pointId")==null)==(b.get("pointToken")==null))throw new IllegalArgumentException("one of pointId, pointToken");
  UUID point=b.get("pointId")!=null?id(b,"pointId"):db.byToken(match(b,"pointToken","[A-Za-z0-9_-]{43}")).orElseThrow(()->new ConsultationJdbc.Refused("not_found")).pointId();
  // Acuity and emergency are never taken from the caller (priorityCode and emergency are accepted and ignored): the eligibility gate reads them from the triage case.
  var r=db.admit(a,new ConsultationJdbc.NewEntry(patient,point,source,b.get("triageCaseId")==null?null:id(b,"triageCaseId"),b.get("encounterId")==null?null:id(b,"encounterId"),null,false,null),now);
  // No entry id: held until vital signs and payment allow it (the state says which is missing). pointId is where the patient is expected.
  send(x,r.entryId()==null?202:r.created()?201:200,map("entryId",r.entryId(),"created",r.created(),"state",r.state(),"moved",r.moved(),"pointId",r.pointId()),rid);
 }
 /** For reception, before a patient is sent to a point again: the desk sees that the patient was seen there a few days ago and proposes a follow-up. */
 private void earlierVisits(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,UUID patient,Instant now,UUID rid)throws IOException{
  need(a,CHECKIN,"triage:queue","triage:receive","triage:intake","patient:register");
  // The front desk proves access with its own permission, as when it links the patient to an arrival.
  if(!ConsultationArrivalHttpHandler.covered(evidence,a,patient,now))throw new ConsultationJdbc.Refused("not_found");
  int days=db.homeSettings().followUpDays();
  send(x,200,map("followUpDays",days,"visits",db.earlierFor(patient,now).stream().map(v->map("pointId",v.pointId(),"endedAt",v.endedAt(),"paymentState",v.paymentState())).toList()),rid);
 }
 /** {"commandId","patientId"}: for the nurse at the queue and for the doctor. No new arrival, triage or fee: it is the same consultation. */
 private void comeBack(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  fields(b,Set.of("commandId","patientId"));
  need(a,"triage:queue","triage:receive");
  UUID patient=id(b,"patientId");
  if(!covered(a,patient,"triage:read",now))throw new ConsultationJdbc.Refused("not_found");
  patients.requireLiving(a,patient);
  var e=db.comeBack(a,patient,id(b,"commandId"),now);
  send(x,200,map("entryId",e.entryId(),"state",e.state(),"pointId",e.pointId(),"pointNameEn",e.pointNameEn(),"pointNameFr",e.pointNameFr()),rid);
 }
 /** One action on a queue ticket. Seeing the patient is for a clinician of that point; calling is also open to who runs the waiting room. */
 private void act(HttpExchange x,TrustedAccessContext a,ConsultationJdbc db,UUID entryId,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  fields(b,Set.of("action","expectedRevision"),"reason","commandId","pointId","seenCriticalResults");
  String action=match(b,"action","CALL|NO_ANSWER|START|COMPLETE|REMOVE|PAUSE|RESUME|SENT_IN|TAKE_OVER|RETURN|SEND_TO");
  // Starting and finishing a consultation is the receiving clinician's act, at a point they are assigned to. Running the waiting room
  // (call, no answer, remove) is also open to whoever manages the queue.
  boolean clinicians=action.equals("START")||action.equals("COMPLETE")||action.equals("PAUSE")||action.equals("RESUME")||action.equals("SEND_TO")||action.equals("TAKE_OVER");
  if(action.equals("SEND_TO")!=(b.get("pointId")!=null))throw new IllegalArgumentException("pointId");
  UUID target=b.get("pointId")==null?null:id(b,"pointId");
  // The critical results the doctor ticked "I have seen it" for. Only a finish carries them; leaving them out never stops it, the audit then says so.
  List<UUID> seen=b.get("seenCriticalResults")==null?List.of():ids(b,"seenCriticalResults",50);
  if(!seen.isEmpty()&&!action.equals("COMPLETE"))throw new IllegalArgumentException("seenCriticalResults");
  String reason=b.get("reason")==null?null:text(b,"reason",1,200);
  if((action.equals("REMOVE")||action.equals("PAUSE")||action.equals("TAKE_OVER"))&&reason==null)throw new IllegalArgumentException("reason");
  UUID command=b.get("commandId")==null?null:id(b,"commandId");
  int expected=revision(b);
  // A repeat after a lost reply is answered first, from the stored answer: only to the person who made the request, for the same ticket and
  // the same request, so it tells them nothing they were not already told. It must not fail because the ticket, their assignment or their
  // permissions changed after the action was carried out. Anything else goes through every check below.
  var repeat=db.replayed(a,entryId,action,expected,reason,target,seen,command);
  if(repeat.isPresent()){
   var first=repeat.get();
   send(x,200,map("entryId",entryId,"state",first.state(),"revision",first.revision(),"encounterId",first.encounterId(),"replay",first.replay()),rid);
   return;
  }
  if(clinicians)need(a,"triage:receive");else need(a,"triage:queue","triage:receive");
  var current=db.find(entryId);
  if(!covered(a,current.patient(),"triage:read",now))throw new ConsultationJdbc.Refused("not_found");
  // Whoever started a consultation can always finish it, also after leaving the point. Taking over a colleague's is open to every receiving
  // clinician: the colleague may have gone home, and the reason and both names are in the audit.
  boolean own=current.state().equals("IN_CONSULTATION")&&a.actorId().equals(current.startedBy());
  if(!own&&!action.equals("TAKE_OVER")&&(clinicians||!any(a,"triage:queue"))&&db.point(current.pointId()).filter(p->mine(a,p)).isEmpty())throw new ConsultationJdbc.Refused("permission_denied");
  // The visit is opened before the ticket changes: opening is repeatable for one ticket, so a failure between the two leaves nothing to undo
  // and the retry finds the same visit. Not asked for a request that cannot start (stale, wrong state or a replay).
  UUID visit=null;
  var open=opener;
  if(action.equals("START")&&open!=null&&current.revision()==expected&&(current.state().equals("WAITING")||current.state().equals("CALLED")))visit=open.open(a,current,db.finishedVisits(current),now);
  var done=db.act(a,entryId,action,expected,reason,command,visit,target,seen,now);
  if(action.equals("COMPLETE")&&open!=null&&!done.replay()&&done.encounterId()!=null&&!current.emergency()&&db.homeSettings().closeVisitAtFinish())open.finished(a,db.find(entryId),now);
  if(action.equals("TAKE_OVER")&&open!=null&&!done.replay()&&done.encounterId()!=null&&current.startedBy()!=null)open.takenOver(a,current,current.startedBy(),now);
  send(x,200,map("entryId",entryId,"state",done.state(),"revision",done.revision(),"encounterId",done.encounterId(),"replay",done.replay()),rid);
  // The consultation is over, so is the triage case. After the answer: the doctor does not wait for it, and it never undoes the finish.
  var triage=cases;
  if(action.equals("COMPLETE")&&!done.replay()&&triage!=null)TriageCaseEnd.afterFinish(triage,db,a,current,now);
 }
}
