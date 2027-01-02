package org.medicuria.nursing;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.registration.api.NewbornRegistration;

/**
 * Maternity HTTP adapter (V524), riding the M10 gate like the incident reports: every request is refused 503 module_not_authorized
 * until MEDICURIA_M10_ENABLED=true AND a well-formed authorization ref are configured. Scope comes only from the verified bearer;
 * bodies are closed JSON (unknown fields refused). Contract: contracts/openapi/medicuria-maternity-v1.json.
 */
@Controller
@RequestMapping({"/api/v1/clinical/maternity/**"})
public final class MaternityHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return rawPath!=null&&rawPath.startsWith(B+"/");}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 static final String B="/api/v1/clinical/maternity";
 private static final int MAX_BYTES=32768;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private final BearerAdmission bearer;
 private final NursingHttpHandler.ScopedConnections connections;
 private final NursingModuleGate gate;
 private final Clock clock;
 private final NewbornRegistration newbornPatients;
 private final Runnable patientAdded;
 public MaternityHttpHandler(BearerAdmission bearer,NursingHttpHandler.ScopedConnections connections,NursingModuleGate gate,Clock clock,NewbornRegistration newbornPatients){this(bearer,connections,gate,clock,newbornPatients,()->{});}
 /** patientAdded runs after a birth was saved, because a live-born baby is a new patient: a kept list of patients is then read again. */
 public MaternityHttpHandler(BearerAdmission bearer,NursingHttpHandler.ScopedConnections connections,NursingModuleGate gate,Clock clock,NewbornRegistration newbornPatients,Runnable patientAdded){
  this.patientAdded=Objects.requireNonNull(patientAdded);this.newbornPatients=Objects.requireNonNull(newbornPatients);
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);
  this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }
 private volatile org.medicuria.workflowrules.ServicePayment.Billing billing=org.medicuria.workflowrules.ServicePayment.UNCONFIGURED;
 /** Whether planned care is paid (V1396). Not connected: nothing waits for a payment that nobody can confirm. */
 public MaternityHttpHandler withServicePayment(org.medicuria.workflowrules.ServicePayment.Billing source){billing=Objects.requireNonNull(source);return this;}
 private volatile org.medicuria.longitudinal.api.LabourVisit labourVisit;
 private volatile org.medicuria.facility.api.LabourBed labourBed;
 /** Who opens the visit and gives the bed of a woman admitted in labour (MA7). Not connected: the labour is recorded and the answer says the bed was not taken. */
 public MaternityHttpHandler withLabourAdmission(org.medicuria.longitudinal.api.LabourVisit visit,org.medicuria.facility.api.LabourBed bed){
  labourVisit=Objects.requireNonNull(visit);labourBed=Objects.requireNonNull(bed);return this;}
 /** A parsed route: name and optional id. Null when the path is not a maternity route. Package-visible for MaternityHttpHandlerTest. */
 record Route(String name,UUID id){}
 /** The route of a path, or null. Ids are accepted only as canonical UUIDs. */
 static Route route(String path){
  if(path==null||!path.startsWith(B+"/"))return null;
  String[] p=path.substring(B.length()+1).split("/",-1);
  if(p.length==1&&Set.of("settings","birth-alert-settings","newborn-settings","pressure-settings","antenatal-test-settings","pregnancies","labours","births","newborns","caesarean-calls","vaccine-calendar","vaccines-due","planned-care").contains(p[0]))return new Route(p[0],null);
  if(p.length==3&&p[1].matches(U)){
   String key=p[0]+"/"+p[2];
   if(Set.of("pregnancies/background","pregnancies/visits","labours/readings","labours/birth","births/notification","newborns/tag-check","labours/caesarean","births/checks","births/care","newborns/confirmation",
     "labours/caesarean-withdrawal","labours/closure","births/correction","pregnancies/checks","pregnancies/closure","pregnancies/planned-care","planned-care/start","planned-care/cancellation",
     "children/vaccines","children/measurements","child-records/marks").contains(key))
    return new Route(key,UUID.fromString(p[1]));
  }
  return null;
 }
 static boolean allowed(String route,boolean read){
  return switch(route){
   case "settings","birth-alert-settings","newborn-settings","pressure-settings","antenatal-test-settings","pregnancies","labours","pregnancies/visits","pregnancies/checks","labours/readings","births/checks","births/care","vaccine-calendar","children/vaccines","children/measurements"->true;
   case "births","newborns","caesarean-calls","vaccines-due","planned-care"->read;
   default->!read;
  };
 }
 /** HTTP status of a refusal code. Anything not listed is a content error (422). */
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","forbidden","second_person_required"->403;
   case "not_found"->404;
   case "version_conflict","conflict","labour_closed","labour_has_birth","pregnancy_closed","pregnancy_has_birth","labour_open","no_caesarean_call","already_notified","already_recorded","tag_not_checked",
    "payment_required","payment_price_missing","payment_first_off","already_planned","already_started","plan_ended",
    // MA7: the bed chosen for a woman admitted in labour cannot be given; nothing was saved and another bed is chosen.
    "bed_occupied","bed_reserved","bed_not_clean","bed_out_of_service","ward_closed","patient_deceased","visit_unavailable"->409;
   case "module_not_authorized","unavailable"->503;
   default->422;
  };
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static long num(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long n))throw new IllegalArgumentException(k);return n;}
 private static BigDecimal dec(Map<String,Object> b,String k){Object v=b.get(k);if(v instanceof Long n)return BigDecimal.valueOf(n);if(v instanceof BigDecimal d)return d;throw new IllegalArgumentException(k);}
 private static BigDecimal optDec(Map<String,Object> b,String k){return b.get(k)==null?null:dec(b,k);}
 /** Optional version check: the settings-area form sends none (the change is serialised by an advisory lock and versioned). */
 private static Long optNum(Map<String,Object> b,String k){return b.get(k)==null?null:num(b,k);}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 /** The real time of something written up later; null when it is happening now. */
 private static Instant optInstant(Map<String,Object> b,String k){
  if(b.get(k)==null)return null;
  try{return Instant.parse(text(b,k));}catch(java.time.format.DateTimeParseException e){throw new IllegalArgumentException(k);}
 }
 private static LocalDate optDate(Map<String,Object> b,String k){return b.get(k)==null?null:date(b,k);}
 /** A period of hospital days for the birth and newborn lists: from=…, to=…, or both in that order. */
 private static final java.util.regex.Pattern PERIOD=java.util.regex.Pattern.compile("(?:from=([0-9]{4}-[0-9]{2}-[0-9]{2}))?(?:(?:^|(?<=.)&)to=([0-9]{4}-[0-9]{2}-[0-9]{2}))?");
 static MaternityJdbc.Period period(String q){
  var m=PERIOD.matcher(q);
  if(q.isEmpty()||!m.matches())throw new IllegalArgumentException("period");
  return new MaternityJdbc.Period(m.group(1)==null?null:LocalDate.parse(m.group(1)),m.group(2)==null?null:LocalDate.parse(m.group(2)));
 }
 private static LocalDate date(Map<String,Object> b,String k){String s=text(b,k);if(!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw new IllegalArgumentException(k);return LocalDate.parse(s);}
 static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** One request: gate, route, headers, bearer, body, then the service. Nothing is parsed before the module is on and the caller is known. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   Optional<String> authRef=gate.authorizationRef();
   if(authRef.isEmpty()){send(x,503,ClinicalResponse.problem(503,NursingModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   Route r=uri.getRawFragment()==null?route(uri.getRawPath()):null;
   if(r==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   boolean read=method.equals("GET");
   if((!read&&!method.equals("POST"))||!allowed(r.name(),read)){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   UUID patientFilter=null;String stateFilter=null;var period=MaternityJdbc.Period.ALL;
   String q=uri.getRawQuery();
   if(q!=null){
    if(read&&r.name().equals("births")&&q.matches("patientId="+U))patientFilter=UUID.fromString(q.substring(10));
    else if(read&&(r.name().equals("births")||r.name().equals("newborns"))){
     try{period=period(q);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    }else{
    boolean ok=read&&q.matches("(patientId="+U+"|state=(ACTIVE|DELIVERED|CLOSED))")&&
     ((r.name().equals("pregnancies")&&q.startsWith("patientId="))||(r.name().equals("labours")&&q.startsWith("state=")));
    if(!ok){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    if(q.startsWith("patientId="))patientFilter=UUID.fromString(q.substring(10));else stateFilter=q.substring(6);
    }
   }
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>MAX_BYTES){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   var a=identity.get();
   Map<String,Object> b=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(MAX_BYTES+1);
    if(raw.length>MAX_BYTES||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{b=NursingJson.parseRichObject(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new MaternityJdbc(connections,authRef.get(),newbornPatients).admitting(labourVisit,labourBed);var child=new ChildHealthJdbc(connections,authRef.get());
   var planned=new MaternityPlannedCare(connections,authRef.get(),billing);
   try{
    if(read){
     Object out=switch(r.name()){
      case "settings"->svc.readSettings(a);
      case "birth-alert-settings"->svc.readBirthAlertSettings(a);
      case "newborn-settings"->svc.readNewbornSettings(a);
      case "pressure-settings"->svc.readPressureSettings(a);
      case "antenatal-test-settings"->svc.readAntenatalTestSettings(a);
      case "pregnancies"->svc.pregnancies(a,patientFilter);
      case "pregnancies/checks"->svc.postnatalChecksOfPregnancy(a,r.id());
      case "pregnancies/visits"->svc.visits(a,r.id());
      case "labours"->svc.labours(a,stateFilter);
      case "labours/readings"->svc.readings(a,r.id());
      case "births"->patientFilter==null?svc.births(a,period):svc.birthsOf(a,patientFilter);
      case "caesarean-calls"->svc.caesareanCalls(a);
      case "planned-care"->planned.open(a);
      case "births/checks"->svc.postnatalChecks(a,r.id());
      case "births/care"->svc.newbornCare(a,r.id());
      case "vaccine-calendar"->child.calendar(a);
      case "vaccines-due"->child.vaccinesDue(a,now);
      case "children/vaccines"->child.vaccines(a,r.id());
      case "children/measurements"->child.measurements(a,r.id());
      default->svc.newborns(a,period);
     };
     send(x,200,NursingJson.render(out),rid);return;
    }
    MaternityJdbc.Result res=switch(r.name()){
     case "settings"->{allow(b,Set.of("commandId","fetalHeartLow","fetalHeartHigh","maxContractionsPer10Min","reasonCode"),Set.of("expectedVersion"));
      yield svc.changeSettings(a,uuid(b.get("commandId")),optNum(b,"expectedVersion"),(int)num(b,"fetalHeartLow"),(int)num(b,"fetalHeartHigh"),(int)num(b,"maxContractionsPer10Min"),text(b,"reasonCode"),now);}
     case "pregnancies"->{allow(b,Set.of("commandId","patientId","gravida","para"),Set.of("dueDate","bloodGroup"));
      yield svc.registerPregnancy(a,uuid(b.get("commandId")),uuid(b.get("patientId")),num(b,"gravida"),num(b,"para"),optDate(b,"dueDate"),optText(b,"bloodGroup"),now);}
     case "pregnancies/background"->{allow(b,Set.of("commandId","expectedVersion","hivStatus"),Set.of("risk","dueDate","bloodGroup"));
      yield svc.background(a,uuid(b.get("commandId")),r.id(),num(b,"expectedVersion"),text(b,"hivStatus"),optText(b,"risk"),optDate(b,"dueDate"),optText(b,"bloodGroup"),now);}
     case "pregnancies/visits"->{allow(b,Set.of("commandId","bloodPressure","weightKg","nextVisitOn"),Set.of("fundalHeightCm","fetalHeartRate","note","urineProtein","haemoglobinGdl","malariaPreventionDose","tetanusDose","ironFolateGiven","presentation"));
      yield svc.recordVisit(a,uuid(b.get("commandId")),r.id(),text(b,"bloodPressure"),dec(b,"weightKg"),optNum(b,"fundalHeightCm"),optNum(b,"fetalHeartRate"),optText(b,"note"),date(b,"nextVisitOn"),
       new MaternityJdbc.AntenatalCard(optText(b,"urineProtein"),optDec(b,"haemoglobinGdl"),optNum(b,"malariaPreventionDose"),optNum(b,"tetanusDose"),b.get("ironFolateGiven")==null?null:bool(b,"ironFolateGiven"),optText(b,"presentation")),now);}
     case "pregnancies/planned-care"->{allow(b,Set.of("commandId","kind"),Set.of("birthMode"));
      yield planned.plan(a,uuid(b.get("commandId")),r.id(),text(b,"kind"),optText(b,"birthMode"),now);}
     case "planned-care/start"->{allow(b,Set.of("commandId"),Set.of("paymentOverrideReason"));
      yield planned.start(a,uuid(b.get("commandId")),r.id(),optText(b,"paymentOverrideReason"),now);}
     case "planned-care/cancellation"->{allow(b,Set.of("commandId","reason"),Set.of());
      yield planned.cancel(a,uuid(b.get("commandId")),r.id(),text(b,"reason"),now);}
     case "labours"->{allow(b,Set.of("commandId","pregnancyId","bed","membranes"),Set.of("bedId","admissionReason"));
      yield svc.startLabour(a,uuid(b.get("commandId")),uuid(b.get("pregnancyId")),text(b,"bed"),b.get("bedId")==null?null:uuid(b.get("bedId")),optText(b,"admissionReason"),text(b,"membranes"),now);}
     case "labours/readings"->{allow(b,Set.of("commandId","dilationCm","fetalHeartRate","contractionsPer10Min","bloodPressure"),Set.of("note","takenAt"));
      yield svc.recordReading(a,uuid(b.get("commandId")),r.id(),dec(b,"dilationCm"),num(b,"fetalHeartRate"),num(b,"contractionsPer10Min"),text(b,"bloodPressure"),optText(b,"note"),optInstant(b,"takenAt"),now);}
     case "labours/birth"->{allow(b,Set.of("commandId","mode","outcome","babySex","weightGrams","apgar1","apgar5","bloodLossMl","placentaComplete"),Set.of("perineum","bornAt","lastBaby","additionalBaby"));
      var birth=svc.recordBirth(a,uuid(b.get("commandId")),r.id(),new MaternityJdbc.BirthInput(text(b,"mode"),text(b,"outcome"),text(b,"babySex"),num(b,"weightGrams"),num(b,"apgar1"),num(b,"apgar5"),num(b,"bloodLossMl"),bool(b,"placentaComplete"),optText(b,"perineum"),
       optInstant(b,"bornAt"),b.get("lastBaby")==null||bool(b,"lastBaby"),b.get("additionalBaby")!=null&&bool(b,"additionalBaby")),now);
      patientAdded.run();yield birth;}
     case "births/notification"->{allow(b,Set.of("commandId"),Set.of());yield svc.notifyBirth(a,uuid(b.get("commandId")),r.id(),now);}
     case "newborns/tag-check"->{allow(b,Set.of("commandId","motherChecked","tagApplied"),Set.of());
      yield svc.tagCheck(a,uuid(b.get("commandId")),r.id(),bool(b,"motherChecked"),bool(b,"tagApplied"),now);}
     case "birth-alert-settings"->{allow(b,Set.of("commandId","bloodLossAlertMl","reasonCode"),Set.of("expectedVersion"));
      yield svc.changeBirthAlertSettings(a,uuid(b.get("commandId")),optNum(b,"expectedVersion"),num(b,"bloodLossAlertMl"),text(b,"reasonCode"),now);}
     case "newborn-settings"->{allow(b,Set.of("commandId","singlePersonAllowed","reasonCode"),Set.of("expectedVersion"));
      yield svc.changeNewbornSettings(a,uuid(b.get("commandId")),optNum(b,"expectedVersion"),bool(b,"singlePersonAllowed"),text(b,"reasonCode"),now);}
     case "newborns/confirmation"->{allow(b,Set.of("commandId","bornAt","sex","weightGrams","reasonCode"),Set.of("babyName"));
      Instant born;try{born=Instant.parse(text(b,"bornAt"));}catch(java.time.format.DateTimeParseException e){throw new IllegalArgumentException("bornAt");}
      yield svc.confirmNewborn(a,uuid(b.get("commandId")),r.id(),new MaternityJdbc.ConfirmInput(born,text(b,"sex"),num(b,"weightGrams"),optText(b,"babyName"),text(b,"reasonCode")),now);}
     case "labours/caesarean"->{allow(b,Set.of("commandId","indication"),Set.of());
      yield svc.callCaesarean(a,uuid(b.get("commandId")),r.id(),text(b,"indication"),now);}
     case "labours/caesarean-withdrawal"->{allow(b,Set.of("commandId","reason"),Set.of());
      yield svc.withdrawCaesarean(a,uuid(b.get("commandId")),r.id(),text(b,"reason"),now);}
     case "labours/closure"->{allow(b,Set.of("commandId","reason"),Set.of("note"));
      yield svc.closeLabour(a,uuid(b.get("commandId")),r.id(),text(b,"reason"),optText(b,"note"),now);}
     case "pregnancies/closure"->{allow(b,Set.of("commandId","reason"),Set.of("note"));
      yield svc.closePregnancy(a,uuid(b.get("commandId")),r.id(),text(b,"reason"),optText(b,"note"),now);}
     case "births/correction"->{allow(b,Set.of("commandId","bornAt","babySex","weightGrams","reason"),Set.of());
      yield svc.correctBirth(a,uuid(b.get("commandId")),r.id(),optInstant(b,"bornAt"),text(b,"babySex"),num(b,"weightGrams"),text(b,"reason"),now);}
     case "antenatal-test-settings"->{allow(b,Set.of("commandId","haemoglobinLowGl","haemoglobinLowSecondTrimesterGl","urineProteinFrom","reasonCode"),Set.of("expectedVersion"));
      yield svc.changeAntenatalTestSettings(a,uuid(b.get("commandId")),optNum(b,"expectedVersion"),num(b,"haemoglobinLowGl"),num(b,"haemoglobinLowSecondTrimesterGl"),text(b,"urineProteinFrom"),text(b,"reasonCode"),now);}
     case "pressure-settings"->{allow(b,Set.of("commandId","systolicLow","systolicHigh","diastolicHigh","reasonCode"),Set.of("expectedVersion"));
      yield svc.changePressureSettings(a,uuid(b.get("commandId")),optNum(b,"expectedVersion"),num(b,"systolicLow"),num(b,"systolicHigh"),num(b,"diastolicHigh"),text(b,"reasonCode"),now);}
     case "births/checks","pregnancies/checks"->{allow(b,Set.of("commandId","mother","baby"),Set.of("bloodLossMl","bloodPressure","pulse","temperatureC"));
      boolean here=r.name().equals("births/checks");
      yield svc.postnatalCheck(a,uuid(b.get("commandId")),here?r.id():null,here?null:r.id(),text(b,"mother"),text(b,"baby"),
       new MaternityJdbc.CheckMeasures(optNum(b,"bloodLossMl"),optText(b,"bloodPressure"),optNum(b,"pulse"),b.get("temperatureC")==null?null:dec(b,"temperatureC")),now);}
     case "births/care"->{allow(b,Set.of("commandId","care"),Set.of());
      yield svc.recordNewbornCare(a,uuid(b.get("commandId")),r.id(),text(b,"care"),now);}
     case "vaccine-calendar"->{allow(b,Set.of("commandId","vaccine","doseNumber","dueAgeDays","inUse","reasonCode"),Set.of());
      yield child.changeCalendar(a,uuid(b.get("commandId")),text(b,"vaccine"),num(b,"doseNumber"),num(b,"dueAgeDays"),bool(b,"inUse"),text(b,"reasonCode"),now);}
     case "children/vaccines"->{allow(b,Set.of("commandId","vaccine","doseNumber","givenOn","givenElsewhere"),Set.of("lot","nextDueOn","note"));
      yield child.recordVaccine(a,uuid(b.get("commandId")),r.id(),new ChildHealthJdbc.Dose(text(b,"vaccine"),num(b,"doseNumber"),optText(b,"lot"),date(b,"givenOn"),optDate(b,"nextDueOn"),bool(b,"givenElsewhere"),optText(b,"note")),now);}
     case "children/measurements"->{allow(b,Set.of("commandId","measuredOn"),Set.of("weightKg","heightCm","headCm","note"));
      yield child.measure(a,uuid(b.get("commandId")),r.id(),date(b,"measuredOn"),optDec(b,"weightKg"),optDec(b,"heightCm"),optDec(b,"headCm"),optText(b,"note"),now);}
     case "child-records/marks"->{allow(b,Set.of("commandId","kind","words"),Set.of());
      yield child.mark(a,uuid(b.get("commandId")),r.id(),text(b,"kind"),text(b,"words"),now);}
     default->throw new IllegalArgumentException("route");
    };
    Map<String,Object> m=new LinkedHashMap<>(res.body());m.put("replay",res.replayed());
    send(x,Boolean.TRUE.equals(m.get("waiting"))?202:res.replayed()?200:201,NursingJson.render(m),rid);
   }catch(Refused rf){
    int st=statusFor(rf.code());send(x,st,ClinicalResponse.problem(st,rf.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
