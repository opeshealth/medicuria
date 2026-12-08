package org.medicuria.imaging;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M12 imaging HTTP adapter - DARK GATED BUILD (Issue #71). Opt-in; production OIDC/DB wiring is the integration lead's (see the interface contract doc).
 * Fail closed FIRST: unless {@link ImagingModuleGate} is open (MEDICURIA_M12_ENABLED=true AND MEDICURIA_M12_AUTHORIZATION_REF set) every request, on every route and for
 * every method, answers 503 {"code":"module_not_authorized"} before any header, token or body is looked at.
 * Scope (tenant, facility, actor, capabilities) comes only from the verified bearer; scope headers and scope fields are refused. Closed JSON bodies, bounded size.
 *
 *   GET  /api/v1/imaging/worklists/{requests|screening|schedule|acquisition|verification|results|modality-worklist|patient-identifiers}
 *   GET  /api/v1/imaging/requests/{id}                         request, bookings, acquisition, report versions, hash-chained history
 *   POST /api/v1/imaging/requests                              S02 submit request (+ screening outcome)
 *   POST /api/v1/imaging/requests/{id}/screening-review        reviewer decision on a referred screening
 *   POST /api/v1/imaging/requests/{id}/book                    S03 link an M02 appointment (read contract)
 *   POST /api/v1/imaging/requests/{id}/acquire                 S04 confirm acquisition outcome (StudyInstanceUID reference)
 *   POST /api/v1/imaging/requests/{id}/cancel                  cancellation (before acquisition)
 *   POST /api/v1/imaging/requests/{id}/reports                 S06 new report draft or amendment draft
 *   POST /api/v1/imaging/requests/{id}/viewer-launch           S05 PACS launch (refuses until the facility configures it)
 *   POST /api/v1/imaging/reports/{id}/{edit|submit|verify|return|acknowledge}
 *   POST /api/v1/imaging/modality-worklist/sync                S03/S04 send unconfirmed examinations to the modality worklist again
 *   POST /api/v1/imaging/patient-identifiers                   propose the Patient ID one PACS uses for a patient
 *   POST /api/v1/imaging/patient-identifiers/{id}/{approve|retire}
 *   GET  /api/v1/imaging/config/{screening-protocols|report-templates|critical-finding-definitions|scheduling-resources|pacs-connections}
 *   POST /api/v1/imaging/config                                draft governed configuration
 *   POST /api/v1/imaging/config/{id}/{approve|retire}
 */
public final class ImagingHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 /** Builds the service for one request; the production wiring supplies real adapters, tests supply fakes, the default is refusing. */
 public interface ServiceFactory { ImagingJdbc create(BedOccupancyJdbc.Connections connections); }

 static final int MAX_BODY=65536;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String P="^/api/v1/imaging/";
 private static final Pattern WORKLIST=Pattern.compile(P+"worklists/(requests|screening|schedule|acquisition|verification|results|modality-worklist|patient-identifiers)$");
 private static final Pattern REQUEST=Pattern.compile(P+"requests/("+U+")$");
 private static final Pattern REQUESTS=Pattern.compile(P+"requests$");
 private static final Pattern REQUEST_CMD=Pattern.compile(P+"requests/("+U+")/(screening-review|book|acquire|cancel|reports|viewer-launch)$");
 private static final Pattern REPORT_CMD=Pattern.compile(P+"reports/("+U+")/(edit|submit|verify|return|acknowledge)$");
 private static final Pattern CONFIG_LIST=Pattern.compile(P+"config/(screening-protocols|report-templates|critical-finding-definitions|scheduling-resources|pacs-connections)$");
 private static final Pattern SYNC=Pattern.compile(P+"modality-worklist/sync$");
 private static final Pattern PATIENT_ID=Pattern.compile(P+"patient-identifiers$");
 private static final Pattern PATIENT_ID_CMD=Pattern.compile(P+"patient-identifiers/("+U+")/(approve|retire)$");
 private static final Pattern CONFIG=Pattern.compile(P+"config$");
 private static final Pattern CONFIG_CMD=Pattern.compile(P+"config/("+U+")/(approve|retire)$");
 private static final List<String> FORBIDDEN_HEADERS=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");

 private final BearerAdmission bearer;private final ScopedConnections connections;private final ServiceFactory services;private final ImagingModuleGate gate;private final Clock clock;
 public ImagingHttpHandler(BearerAdmission bearer,ScopedConnections connections,ServiceFactory services,ImagingModuleGate gate,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.services=Objects.requireNonNull(services);this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }

 // ---- body helpers ---------------------------------------------------------------------------------------------------------------------------------
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 private static int integer(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long v)||v<0||v>Integer.MAX_VALUE)throw new IllegalArgumentException(k);return (int)(long)v;}
 @SuppressWarnings("unchecked") private static Map<String,Object> object(Map<String,Object> b,String k){if(!(b.get(k) instanceof Map<?,?> m))throw new IllegalArgumentException(k);return (Map<String,Object>)m;}
 /** A recorded measurement: a plain decimal string (JSON numbers here are integers only), at most 8 integer and 4 fraction digits. */
 private static java.math.BigDecimal decimal(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(v instanceof Long l)return java.math.BigDecimal.valueOf(l);
  if(!(v instanceof String s)||!s.matches("[0-9]{1,8}([.][0-9]{1,4})?"))throw new IllegalArgumentException(k);
  return new java.math.BigDecimal(s);
 }
 private static Instant instant(Map<String,Object> b,String k){try{return Instant.parse(text(b,k));}catch(DateTimeParseException e){throw new IllegalArgumentException(k);}}
 private static ImagingJdbc.ReportInput report(Map<String,Object> b){return new ImagingJdbc.ReportInput(text(b,"findings"),text(b,"impression"),text(b,"comparison"),bool(b,"criticalFinding"),optUuid(b,"criticalDefinitionId"));}

 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","forbidden","separation_of_duties"->403;
   case "not_found"->404;
   case "stale_version","command_id_reused","conflict","illegal_state","patient_merged","request_cancelled","appointment_already_linked","report_already_open","report_already_decided",
        "study_already_recorded","viewer_launch_already_used","patient_identifier_conflict","screening_pending","screening_declined","study_not_acquired"->409;
   case "invalid_request","invalid_review","invalid_booking","invalid_acquisition","invalid_reason","invalid_report","invalid_configuration","invalid_patient_identifier","report_incomplete","constraint_violation",
        "configuration_not_active","screening_protocol_not_configured","screening_incomplete","contrast_answer_required","report_template_not_configured","appointment_not_found","appointment_not_active","appointment_patient_mismatch","appointment_not_usable","appointment_procedure_mismatch","imaging_resource_not_configured"->422;
   default->503; // module_not_authorized, scheduling_unavailable, worklist/pacs unavailable, unavailable
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   // 1. dark by default: nothing else is evaluated while the module is not authorized
   if(!gate.open()){send(x,503,problem(503,ImagingModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,problem(404,"not_found"),rid);return;}
   String path=uri.getRawPath(),method=x.getRequestMethod();
   Matcher worklist=WORKLIST.matcher(path),request=REQUEST.matcher(path),requests=REQUESTS.matcher(path),requestCmd=REQUEST_CMD.matcher(path),reportCmd=REPORT_CMD.matcher(path),
     configList=CONFIG_LIST.matcher(path),config=CONFIG.matcher(path),configCmd=CONFIG_CMD.matcher(path),patientId=PATIENT_ID.matcher(path),patientIdCmd=PATIENT_ID_CMD.matcher(path);
   boolean isWorklist=worklist.matches(),isRequest=request.matches(),isRequests=requests.matches(),isRequestCmd=requestCmd.matches(),isReportCmd=reportCmd.matches(),
     isConfigList=configList.matches(),isConfig=config.matches(),isConfigCmd=configCmd.matches(),isSync=SYNC.matcher(path).matches(),isPatientId=patientId.matches(),isPatientIdCmd=patientIdCmd.matches();
   if(!(isWorklist||isRequest||isRequests||isRequestCmd||isReportCmd||isConfigList||isConfig||isConfigCmd||isSync||isPatientId||isPatientIdCmd)){send(x,404,problem(404,"not_found"),rid);return;}
   boolean read=isWorklist||isRequest||isConfigList;
   if(!method.equals(read?"GET":"POST")){send(x,405,problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN_HEADERS)if(h.containsKey(n)){send(x,400,problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,5}")||Integer.parseInt(len.get(0))>MAX_BODY){send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{body=ImagingJson.parseObject(raw);}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
    var idem=h.get("Idempotency-Key");
    if(idem!=null&&(idem.size()!=1||body.get("commandId")==null||!idem.get(0).trim().toLowerCase(Locale.ROOT).equals(String.valueOf(body.get("commandId")).toLowerCase(Locale.ROOT)))){send(x,400,problem(400,"invalid_request"),rid);return;}
   }
   var svc=services.create(connections.forActor(a));
   try{
    if(isWorklist)send(x,200,"{\"items\":"+ImagingJson.render(svc.list(a,worklist.group(1)))+"}",rid);
    else if(isRequest)send(x,200,ImagingJson.render(svc.detail(a,UUID.fromString(request.group(1)))),rid);
    else if(isConfigList){
     String kind=switch(configList.group(1)){case "screening-protocols"->"SCREENING_PROTOCOL";case "report-templates"->"REPORT_TEMPLATE";case "scheduling-resources"->"SCHEDULING_RESOURCE";case "pacs-connections"->"PACS_CONNECTION";default->"CRITICAL_FINDING_DEFINITION";};
     String items=ImagingJson.render(svc.listConfig(a,kind));
     send(x,200,"{\"items\":"+items+("PACS_CONNECTION".equals(kind)?",\"credentials\":"+ImagingJson.render(svc.pacsCredentials(a)):"")+"}",rid);
    }else if(isRequests){
     allow(body,Set.of("commandId","patientId","encounterId","procedureSystem","procedureCode","procedureDisplay","modalityCode","priority","indication","contrastRequired","screeningOutcome","screeningAnswers"),Set.of());
     var r=svc.createRequest(a,uuid(body.get("commandId")),new ImagingJdbc.RequestInput(uuid(body.get("patientId")),uuid(body.get("encounterId")),text(body,"procedureSystem"),text(body,"procedureCode"),
       text(body,"procedureDisplay"),text(body,"modalityCode"),text(body,"priority"),text(body,"indication"),bool(body,"contrastRequired"),text(body,"screeningOutcome"),object(body,"screeningAnswers")),now);
     reply(x,r,"requestId",rid);
    }else if(isRequestCmd)requestCommand(x,svc,a,UUID.fromString(requestCmd.group(1)),requestCmd.group(2),body,now,rid);
    else if(isReportCmd)reportCommand(x,svc,a,UUID.fromString(reportCmd.group(1)),reportCmd.group(2),body,now,rid);
    else if(isConfig){
     allow(body,Set.of("commandId","kind","key","content"),Set.of());
     reply(x,svc.draftConfig(a,uuid(body.get("commandId")),text(body,"kind"),text(body,"key"),object(body,"content"),now),"configId",rid);
    }else if(isSync){
     allow(body,Set.of(),Set.of());
     send(x,200,ImagingJson.render(svc.syncModalityWorklist(a)),rid);
    }else if(isPatientId){
     allow(body,Set.of("commandId","patientId","issuer","externalId"),Set.of());
     reply(x,svc.proposePatientIdentifier(a,uuid(body.get("commandId")),uuid(body.get("patientId")),text(body,"issuer"),text(body,"externalId"),now),"mappingId",rid);
    }else if(isPatientIdCmd){
     allow(body,Set.of(),Set.of());
     reply(x,svc.decidePatientIdentifier(a,UUID.fromString(patientIdCmd.group(1)),patientIdCmd.group(2).equals("approve"),now),"mappingId",rid);
    }else{
     allow(body,Set.of(),Set.of());
     UUID id=UUID.fromString(configCmd.group(1));
     reply(x,configCmd.group(2).equals("approve")?svc.approveConfig(a,id,now):svc.retireConfig(a,id,now),"configId",rid);
    }
   }catch(ImagingRefusal r){
    int st=statusFor(r.code());send(x,st,problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,problem(400,"invalid_request"),rid);
   }
  }catch(ImagingRefusal r){
   int st=statusFor(r.code());send(x,st,problem(st,r.code()),rid);
  }catch(RuntimeException e){send(x,503,problem(503,"unavailable"),rid);}
 }

 private static void reply(HttpExchange x,ImagingJdbc.Result r,String idName,UUID rid)throws IOException{
  send(x,r.replayed()?200:201,"{\""+idName+"\":\""+r.id()+"\",\"replay\":"+r.replayed()+"}",rid);
 }
 private void requestCommand(HttpExchange x,ImagingJdbc svc,TrustedAccessContext a,UUID id,String action,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  switch(action){
   case "screening-review"->{
    allow(b,Set.of("commandId","decision","reasonCode"),Set.of());
    reply(x,svc.reviewScreening(a,uuid(b.get("commandId")),id,text(b,"decision"),text(b,"reasonCode"),now),"requestId",rid);}
   case "book"->{
    allow(b,Set.of("commandId","appointmentRef","expectedVersion"),Set.of());
    var booked=svc.book(a,uuid(b.get("commandId")),id,uuid(b.get("appointmentRef")),integer(b,"expectedVersion"),now);
    svc.afterScheduleChange(a,id);reply(x,booked,"bookingId",rid);}
   case "acquire"->{
    // The study reference and modality default to the ones on the scanner worklist; contrast and dose are what the technologist records (W5-07).
    allow(b,Set.of("commandId","outcome","numberOfSeries","numberOfInstances","performedAt","identityConfirmed","expectedVersion"),Set.of("studyInstanceUid","modalityCode","contrastGiven","contrastAgent","contrastVolumeMl","ctdiVolMgy","dlpMgyCm","dapGyCm2","fluoroSeconds"));
    var acquired=svc.acquire(a,uuid(b.get("commandId")),id,new ImagingJdbc.AcquisitionInput(optText(b,"studyInstanceUid"),text(b,"outcome"),optText(b,"modalityCode"),integer(b,"numberOfSeries"),
      integer(b,"numberOfInstances"),instant(b,"performedAt"),bool(b,"identityConfirmed"),b.get("contrastGiven")==null?null:bool(b,"contrastGiven"),optText(b,"contrastAgent"),
      decimal(b,"contrastVolumeMl"),decimal(b,"ctdiVolMgy"),decimal(b,"dlpMgyCm"),decimal(b,"dapGyCm2"),b.get("fluoroSeconds")==null?null:integer(b,"fluoroSeconds")),integer(b,"expectedVersion"),now);
    svc.afterScheduleChange(a,id);reply(x,acquired,"acquisitionId",rid);}
   case "cancel"->{
    allow(b,Set.of("commandId","reasonCode","expectedVersion"),Set.of());
    var cancelled=svc.cancel(a,uuid(b.get("commandId")),id,text(b,"reasonCode"),integer(b,"expectedVersion"),now);
    svc.afterScheduleChange(a,id);reply(x,cancelled,"requestId",rid);}
   case "reports"->{
    allow(b,Set.of("commandId","findings","impression","comparison","criticalFinding"),Set.of("criticalDefinitionId","amendsVersionId","amendmentReasonCode"));
    reply(x,svc.draftReport(a,uuid(b.get("commandId")),id,report(b),optUuid(b,"amendsVersionId"),optText(b,"amendmentReasonCode"),now),"versionId",rid);}
   default->{
    allow(b,Set.of("commandId"),Set.of());
    send(x,200,ImagingJson.render(svc.launchViewer(a,uuid(b.get("commandId")),id,now)),rid);}
  }
 }
 private void reportCommand(HttpExchange x,ImagingJdbc svc,TrustedAccessContext a,UUID id,String action,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  switch(action){
   case "edit"->{
    allow(b,Set.of("commandId","findings","impression","comparison","criticalFinding","expectedRowVersion"),Set.of("criticalDefinitionId"));
    reply(x,svc.editDraft(a,uuid(b.get("commandId")),id,report(b),integer(b,"expectedRowVersion"),now),"versionId",rid);}
   case "submit"->{
    allow(b,Set.of("commandId","expectedRowVersion"),Set.of());
    reply(x,svc.submitReport(a,uuid(b.get("commandId")),id,integer(b,"expectedRowVersion"),now),"versionId",rid);}
   case "acknowledge"->{
    allow(b,Set.of("commandId"),Set.of());
    reply(x,svc.acknowledgeReport(a,uuid(b.get("commandId")),id,now),"versionId",rid);}
   case "verify"->{
    allow(b,Set.of("commandId","expectedRowVersion"),Set.of());
    reply(x,svc.verifyReport(a,uuid(b.get("commandId")),id,integer(b,"expectedRowVersion"),now),"versionId",rid);}
   default->{
    allow(b,Set.of("commandId","reasonCode","expectedRowVersion"),Set.of());
    reply(x,svc.returnReport(a,uuid(b.get("commandId")),id,text(b,"reasonCode"),integer(b,"expectedRowVersion"),now),"versionId",rid);}
  }
 }
}
