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
import java.time.ZoneId;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * Emergency case events (V710; contract contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml). Scope and actor come only from the
 * verified bearer; an event or case of a patient the reader has no evidence for is left out (counted in casesNotShown / eventsNotShown).
 *   GET  /api/v1/triage/emergency/board                    the department today: cases, arrivals by mode, outcomes by sex, beds, deaths (triage:read)
 *   GET  /api/v1/triage/emergency/cases/{caseId}/events    the per-casualty history (triage:read)
 *   GET  /api/v1/triage/emergency/patients/{patientId}/events  the emergency events of one patient over every case, for the record's timeline (triage:read)
 *   POST /api/v1/triage/emergency/cases/{caseId}/events    {commandId,patientId,kind,code,note,party,sealNumber,dueMinutes} (triage:assess); the case must be open
 *                                                          for the patient, or already have emergency steps recorded (handed over to the doctor)
 *   GET  /api/v1/triage/emergency/settings                 observation beds, arrival modes, common concerns in force (triage:read or clinical:workflow_rules)
 *   POST /api/v1/triage/emergency/settings                 {commandId,expectedVersion,observationBeds,arrivalModes,commonConcerns,reason}, lists one value per line (clinical:workflow_rules)
 * Writes answer 201 (200 for a replay of the same command).
 */
@Controller
@RequestMapping({"/api/v1/triage/emergency/board","/api/v1/triage/emergency/settings","/api/v1/triage/emergency/settings/**","/api/v1/triage/emergency/cases/{caseId}/events","/api/v1/triage/emergency/patients/{patientId}/events"})
public final class EmergencyCaseEventHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String READ="triage:read",WRITE="triage:assess",CONFIRM="triage:confirm_outcome";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/emergency/(?:board|(settings)(/proposals(?:/("+U+")/decision)?)?|cases/("+U+")/events|patients/("+U+")/events)$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=8192;

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,EmergencyCaseEvents> store;
 private final TriageCommandHttpHandler.ClinicalEvidenceSource evidence;private final ConsultationEligibility.OpenCases openCases;
 private final Function<TrustedAccessContext,ConsultationPatientFacts> facts;
 private final Function<TrustedAccessContext,EmergencySettings> settings;
 private final Function<TrustedAccessContext,ZoneId> zone;private final Clock clock;
 public EmergencyCaseEventHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,EmergencyCaseEvents> store,TriageCommandHttpHandler.ClinicalEvidenceSource evidence,
   ConsultationEligibility.OpenCases openCases,Function<TrustedAccessContext,ConsultationPatientFacts> facts,Function<TrustedAccessContext,EmergencySettings> settings,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  this.settings=Objects.requireNonNull(settings);
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.evidence=Objects.requireNonNull(evidence);
  this.openCases=Objects.requireNonNull(openCases);this.facts=Objects.requireNonNull(facts);this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }
 private volatile org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 /** A death confirmed here stops the patient's medicine orders in the same transaction. */
 public EmergencyCaseEventHttpHandler withStayEnding(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}
 private volatile TriageOutcomeClosure closure;
 public EmergencyCaseEventHttpHandler closingWith(TriageOutcomeClosure outcomeClosure){this.closure=outcomeClosure;return this;}
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){
  if(patient==null||!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,READ,now);
  return proof!=null&&proof.isPresent();
 }
 /** The emergency settings and their waiting changes name no patient: whoever may change them (clinical:workflow_rules) reads them without triage:read. */
 private static void needSettings(TrustedAccessContext a){if(!a.capabilities().contains(EmergencySettings.CHANGE))need(a,READ);}
 private static void need(TrustedAccessContext a,String cap){if(!a.capabilities().contains(cap))throw new ConsultationJdbc.Refused("permission_denied");}
 /** The HTTP status of a refusal code. A code that is not listed is an outage (503). */
 static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "not_a_setting"->422;
   case "own_handover"->403;case "wrong_outcome","not_confirmed","no_handover","already_sent","already_accepted"->409;
   case "own_proposal","own_outcome"->403;case "no_outcome","outcome_changed","already_confirmed"->409;case "second_person_required"->409;
   case "command_id_reused","case_closed","bed_in_use","stale_version","already_decided","conflict","serialization_conflict","lock_timeout"->409;
   case "constraint_violation"->422;
   default->503;
  };
 }
 /** Registry sex to MALE / FEMALE; anything else is not recorded (null). */
 static String sex(String administrative){
  if(administrative==null)return null;
  String s=administrative.strip().toUpperCase(Locale.ROOT);
  return s.equals("MALE")||s.equals("M")?"MALE":s.equals("FEMALE")||s.equals("F")?"FEMALE":null;
 }
 private static String text(Object v){return v==null?null:v.toString();}
 static Map<String,Object> view(EmergencyCaseEvents.Event e){
  var m=new LinkedHashMap<String,Object>();
  m.put("eventId",e.eventId().toString());m.put("caseId",e.caseId().toString());m.put("patientId",e.patientId().toString());m.put("kind",e.kind());
  m.put("code",e.code());m.put("note",e.note());m.put("recordedBy",e.recordedBy().toString());m.put("recordedAt",e.recordedAt().toString());
  m.put("party",e.party());m.put("sealNumber",e.sealNumber());m.put("dueAt",text(e.dueAt()));
  return m;
 }
 /** One case as JSON. The names are the contract's. */
 static Map<String,Object> view(EmergencyCaseEvents.CaseState s){
  var m=new LinkedHashMap<String,Object>();
  m.put("caseId",s.caseId().toString());m.put("patientId",s.patientId().toString());m.put("arrivalMode",s.arrivalMode());m.put("stage",s.stage());
  m.put("observationBed",s.observationBed());m.put("outcome",s.outcome());m.put("outcomeAt",s.outcomeAt()==null?null:s.outcomeAt().toString());m.put("lastAt",s.lastAt().toString());
  m.put("outcomeBy",text(s.outcomeBy()));m.put("outcomeConfirmedAt",text(s.outcomeConfirmedAt()));m.put("outcomeConfirmedBy",text(s.outcomeConfirmedBy()));
  m.put("secondOpinion",s.secondOpinion());m.put("secondOpinionAt",text(s.secondOpinionAt()));m.put("secondOpinionBy",text(s.secondOpinionBy()));
  m.put("reviewDueAt",text(s.reviewDueAt()));m.put("handoverTo",s.handoverTo());m.put("handoverSentAt",text(s.handoverSentAt()));m.put("handoverSentBy",text(s.handoverSentBy()));
  m.put("handoverAcceptedAt",text(s.handoverAcceptedAt()));m.put("mortuarySentAt",text(s.mortuarySentAt()));m.put("observationPlan",s.observationPlan());
  return m;
 }
 static Map<String,Object> view(EmergencySettings.Values v){
  var m=new LinkedHashMap<String,Object>();
  m.put("version",v.version());m.put("observationBeds",v.observationBeds());m.put("arrivalModes",v.arrivalModes());m.put("commonConcerns",v.commonConcerns());
  m.put("changedBy",v.changedBy()==null?null:v.changedBy().toString());m.put("changedAt",v.changedAt()==null?null:v.changedAt().toString());
  m.put("preAlertMaxMinutes",v.preAlertMaxMinutes());m.put("twoPerson",v.twoPerson());m.put("approvedBy",v.approvedBy()==null?null:v.approvedBy().toString());
  m.put("observationReviewMinutes",v.observationReviewMinutes());
  return m;
 }
 static Map<String,Object> view(EmergencySettings.Proposal p){
  var m=new LinkedHashMap<String,Object>();
  m.put("proposalId",p.proposalId().toString());m.put("expectedVersion",p.expectedVersion());m.put("observationBeds",p.observationBeds());m.put("arrivalModes",p.arrivalModes());
  m.put("commonConcerns",p.commonConcerns());m.put("preAlertMaxMinutes",p.preAlertMaxMinutes());m.put("twoPerson",p.twoPerson());m.put("observationReviewMinutes",p.observationReviewMinutes());m.put("reason",p.reason());
  m.put("proposedBy",p.proposedBy().toString());m.put("proposedAt",p.proposedAt().toString());m.put("decision",p.decision());
  m.put("decidedBy",p.decidedBy()==null?null:p.decidedBy().toString());m.put("decidedAt",p.decidedAt()==null?null:p.decidedAt().toString());
  return m;
 }
 static Map<String,Object> outcome(EmergencySettings.Outcome o){
  var m=new LinkedHashMap<String,Object>();
  if(o.applied()!=null)m.put("settings",view(o.applied()));
  if(o.proposal()!=null)m.put("proposal",view(o.proposal()));
  return m;
 }
 /** A list sent as one string, one value per line (the shared strict JSON reader takes flat objects only); "" is the empty list. */
 static List<String> strings(Object v){
  if(!(v instanceof String s))throw new IllegalArgumentException("list");
  return s.isEmpty()?List.of():List.of(s.split("\n",-1));
 }
 private static void send(ClinicalExchange x,int status,Object body,UUID rid)throws IOException{ClinicalResponse.send(x,status,ConsultationHttpHandler.json(body),rid);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String opt(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}

 private static Integer whole(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof Number n)||n.doubleValue()!=n.intValue())throw new IllegalArgumentException(k);return n.intValue();}

 /** One request: route, headers, bearer, then the board, the events, one new event or the settings. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   boolean isSettings=m.group(1)!=null,isProposals=m.group(2)!=null;String proposalText=m.group(3);String caseText=m.group(4),patientText=m.group(5);String method=x.getRequestMethod();boolean write="POST".equals(method);
   if(!write&&!"GET".equals(method)||write&&caseText==null&&!isSettings){refuse(x,405,"method_not_allowed",rid);return;}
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
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY){refuse(x,413,"too_large",rid);return;}
    try{b=org.medicuria.http.StrictJson.parse(raw);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   var db=store.apply(a).stay(stay);
   Map<UUID,Boolean> seen=new HashMap<>();
   // Patients left out only because the consent check gave no answer: a number for the board, never who.
   var unanswered=new HashSet<UUID>();
   java.util.function.Predicate<UUID> visible=p->seen.computeIfAbsent(p,q->{
    if(!a.permittedPatientIds().contains(q))return false;
    var asked=evidence.ask(a,q,READ,now);if(asked.unanswered())unanswered.add(q);return asked.granted();
   });
   try{
    if(isSettings){
     var st=settings.apply(a);
     if(isProposals){
      // V844 second-person approval: list waiting proposals (triage:read), decide one (clinical:workflow_rules, never the author).
      if(!write){if(proposalText!=null){refuse(x,405,"method_not_allowed",rid);return;}needSettings(a);
       var rows=new ArrayList<Map<String,Object>>();for(var p:st.pending())rows.add(view(p));send(x,200,Map.of("proposals",rows),rid);return;}
      if(proposalText==null){refuse(x,405,"method_not_allowed",rid);return;}
      need(a,EmergencySettings.CHANGE);
      if(!b.keySet().equals(Set.of("commandId","decision")))throw new IllegalArgumentException("fields");
      var o=st.decide(a,uuid(b.get("commandId")),UUID.fromString(proposalText),opt(b,"decision"),now);
      send(x,200,outcome(o),rid);return;
     }
     if(!write){needSettings(a);var shown=view(st.read());shown.put("outcomeSecondPerson",st.outcomeSecondPerson(a));send(x,200,Map.of("settings",shown),rid);return;}
     need(a,EmergencySettings.CHANGE);
     var keys=new HashSet<>(b.keySet());keys.remove("preAlertMaxMinutes");keys.remove("twoPerson");keys.remove("observationReviewMinutes");
     if(!keys.equals(Set.of("commandId","expectedVersion","observationBeds","arrivalModes","commonConcerns","reason")))throw new IllegalArgumentException("fields");
     if(!(b.get("expectedVersion") instanceof Number n)||n.longValue()<0||n.doubleValue()!=n.longValue())throw new IllegalArgumentException("expectedVersion");
     Integer max=null;Boolean two=null;
     if(b.containsKey("preAlertMaxMinutes")){if(!(b.get("preAlertMaxMinutes") instanceof Number q)||q.doubleValue()!=q.intValue())throw new IllegalArgumentException("preAlertMaxMinutes");max=q.intValue();}
     if(b.containsKey("twoPerson")){if(!(b.get("twoPerson") instanceof Boolean t2))throw new IllegalArgumentException("twoPerson");two=t2;}
     var o=st.change(a,uuid(b.get("commandId")),n.longValue(),strings(b.get("observationBeds")),strings(b.get("arrivalModes")),strings(b.get("commonConcerns")),max,two,whole(b,"observationReviewMinutes"),opt(b,"reason"),now);
     send(x,o.applied()!=null?200:202,outcome(o),rid);return;
    }
    if(!write){
     need(a,READ);
     if(patientText!=null){
      UUID patient=UUID.fromString(patientText);
      if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
      var all=db.ofPatient(a,patient);var rows=new ArrayList<Map<String,Object>>();
      for(var e:all.subList(0,Math.min(all.size(),EmergencyCaseEvents.PATIENT_EVENTS)))rows.add(view(e));
      send(x,200,Map.of("patientId",patient.toString(),"events",rows,"more",all.size()>rows.size()),rid);return;
     }
     if(caseText==null){
      var pf=facts.apply(a);
      var board=db.board(Resuscitations.midnight(now,zone.apply(a)),ids->{
       var out=new HashMap<UUID,String>();
       for(var e:pf.basics(ids,now).entrySet()){String s=sex(e.getValue().administrativeSex());if(s!=null)out.put(e.getKey(),s);}
       return out;
      });
      var cases=new ArrayList<Map<String,Object>>();int hidden=0;
      // E30: the stage counts are taken here over every visible case of the board, so the list chips do not depend on the capped queue page.
      // TREATMENT and OBSERVATION count cases in that stage without an outcome; LEAVING_TO_CONFIRM counts an outcome nobody confirmed yet,
      // or a case moved to leaving without an outcome.
      var stageCounts=new LinkedHashMap<String,Integer>();stageCounts.put("TREATMENT",0);stageCounts.put("OBSERVATION",0);stageCounts.put("LEAVING_TO_CONFIRM",0);
      for(var s:board.cases()){if(visible.test(s.patientId())){cases.add(view(s));
        if(s.outcome()==null&&("TREATMENT".equals(s.stage())||"OBSERVATION".equals(s.stage())))stageCounts.merge(s.stage(),1,Integer::sum);
        if((s.outcome()!=null&&s.outcomeConfirmedAt()==null)||(s.outcome()==null&&"LEAVING".equals(s.stage())))stageCounts.merge("LEAVING_TO_CONFIRM",1,Integer::sum);}
       else hidden++;}
      var deaths=new ArrayList<Map<String,Object>>();int deathsHidden=0;
      for(var d:board.deaths()){if(visible.test(d.patientId()))deaths.add(view(d));else deathsHidden++;}
      var body=new LinkedHashMap<String,Object>();
      body.put("since",Resuscitations.midnight(now,zone.apply(a)).toString());
      body.put("cases",cases);body.put("casesNotShown",hidden);body.put("consentUnanswered",unanswered.size());
      body.put("arrivalsByMode",board.arrivalsByMode());body.put("outcomesBySex",board.outcomesBySex());
      body.put("observationBedsInUse",board.observationBedsInUse());
      body.put("stageCounts",stageCounts);
      body.put("deaths",deaths);body.put("deathsNotShown",deathsHidden);
      send(x,200,body,rid);return;
     }
     var rows=new ArrayList<Map<String,Object>>();int hidden=0;
     for(var e:db.history(UUID.fromString(caseText))){if(visible.test(e.patientId()))rows.add(view(e));else hidden++;}
     var body=new LinkedHashMap<String,Object>();body.put("events",rows);body.put("eventsNotShown",hidden);
     var with=db.companion(UUID.fromString(caseText)).filter(p->visible.test(p.patientId())).orElse(null);Map<String,Object> companion=null;
     if(with!=null){companion=new LinkedHashMap<>();companion.put("name",with.name());companion.put("relationship",with.relationship());companion.put("phone",with.phone());}
     body.put("companion",companion);
     send(x,200,body,rid);return;
    }
    // Confirming an outcome may also be done by a person who holds only that right (the medical director); every other record needs WRITE.
    if(!("OUTCOME_CONFIRMED".equals(b.get("kind"))&&a.capabilities().contains(CONFIRM)))need(a,WRITE);
    if(!b.keySet().containsAll(Set.of("commandId","patientId","kind"))||!Set.of("commandId","patientId","kind","code","note","party","sealNumber","dueMinutes").containsAll(b.keySet()))throw new IllegalArgumentException("fields");
    UUID caseId=UUID.fromString(caseText);UUID patient=uuid(b.get("patientId"));
    if(!covered(a,patient,now))throw new ConsultationJdbc.Refused("not_found");
    var open=openCases.of(a.tenantId(),a.facilityId(),patient);
    // A handed-over case is no open triage work any more, but its treatment, outcome and hand-off are still recorded on it.
    if((open==null||!open.contains(caseId))&&!db.known(caseId,patient))throw new ConsultationJdbc.Refused("not_found");
    Object kind=b.get("kind");if(!(kind instanceof String k))throw new IllegalArgumentException("kind");
    var r=db.record(a,uuid(b.get("commandId")),caseId,patient,k,opt(b,"code"),opt(b,"note"),
     new EmergencyCaseEvents.Extra(opt(b,"party"),opt(b,"sealNumber"),whole(b,"dueMinutes")),now);
    var closes=closure;
    // The confirmation is recorded; a case that could not be closed is closed by a repeat of the same command, and stays visible until then.
    if(closes!=null)try{closes.close(a,evidence.resolve(a,patient,READ,now).orElseThrow(),r.event(),now);}
    catch(RuntimeException e){System.err.println("triage case was not closed after a confirmed outcome: "+e.getClass().getSimpleName());}
    send(x,r.replayed()?200:201,Map.of("event",view(r.event())),rid);
   }catch(ConsultationJdbc.Refused e){refuse(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
}
