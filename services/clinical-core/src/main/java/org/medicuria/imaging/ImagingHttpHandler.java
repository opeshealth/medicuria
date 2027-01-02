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
 *   GET  /api/v1/imaging/patients/{patientId}/{requests|results}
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
 *   GET  /api/v1/imaging/critical-alerts?state=open|all       V509 consumer list (recipient / in-scope / escalated verifier)
 *   POST /api/v1/imaging/critical-alerts/{id}/{acknowledge|attempts}
 *   GET|POST /api/v1/imaging/settings                        V509 imaging settings (ack minutes, escalation role, vetting required) + V870 workflow rules
 *   GET  /api/v1/imaging/schedule?day=YYYY-MM-DD             V509 room-by-time grid
 *   POST /api/v1/imaging/requests/{id}/{vet|resend|check-in|no-show|release|repeat-reject}
 *   POST /api/v1/imaging/machines, machines/{id}/state, maintenance, maintenance/{id}/update (V509 registers)
 *   POST /api/v1/imaging/badges, badges/{id}/send-for-reading, stock-items, stock-items/{id}/movements (V509 registers)
 */
public final class ImagingHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 /** Builds the service for one request; the production wiring supplies real adapters, tests supply fakes, the default is refusing. */
 public interface ServiceFactory { ImagingJdbc create(BedOccupancyJdbc.Connections connections); }

 static final int MAX_BODY=65536;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String P="^/api/v1/imaging/";
 private static final Pattern WORKLIST=Pattern.compile(P+"worklists/(requests|screening|schedule|acquisition|verification|results|modality-worklist|patient-identifiers|dose-log|repeat-reject|staff-badges|contrast-stock|machines|maintenance-records|audit-trail|my-drafts|summary)$");
 private static final Pattern PATIENT_LIST=Pattern.compile(P+"patients/("+U+")/(requests|results)$");
 private static final Pattern REQUEST=Pattern.compile(P+"requests/("+U+")$");
 private static final Pattern REQUESTS=Pattern.compile(P+"requests$");
 private static final Pattern REQUEST_CMD=Pattern.compile(P+"requests/("+U+")/(screening-review|book|acquire|cancel|reports|viewer-launch|vet|resend|check-in|no-show|release|repeat-reject|measurements|arrival-screening|arrival-screening-review)$");
 private static final Pattern REPORT_CMD=Pattern.compile(P+"reports/("+U+")/(edit|submit|verify|return|acknowledge)$");
 private static final Pattern CONFIG_LIST=Pattern.compile(P+"config/(screening-protocols|report-templates|critical-finding-definitions|scheduling-resources|pacs-connections)$");
 private static final Pattern SYNC=Pattern.compile(P+"modality-worklist/sync$");
 private static final Pattern PATIENT_ID=Pattern.compile(P+"patient-identifiers$");
 private static final Pattern PATIENT_ID_CMD=Pattern.compile(P+"patient-identifiers/("+U+")/(approve|retire)$");
 private static final Pattern CONFIG=Pattern.compile(P+"config$");
 private static final Pattern CONFIG_CMD=Pattern.compile(P+"config/("+U+")/(approve|retire)$");
 private static final Pattern CRITICAL_ALERTS=Pattern.compile(P+"critical-alerts$");
 private static final Pattern CRITICAL_ALERT_CMD=Pattern.compile(P+"critical-alerts/("+U+")/(acknowledge|attempts)$");
 private static final Pattern SETTINGS_READ=Pattern.compile(P+"settings$");
 private static final Pattern SETTINGS_CMD=Pattern.compile(P+"settings$");
 private static final Pattern SCHEDULE_GRID=Pattern.compile(P+"schedule$");
 private static final Pattern MACHINES=Pattern.compile(P+"machines$");
 private static final Pattern MACHINE_CMD=Pattern.compile(P+"machines/("+U+")/state$");
 private static final Pattern MAINTENANCE=Pattern.compile(P+"maintenance$");
 private static final Pattern MAINTENANCE_CMD=Pattern.compile(P+"maintenance/("+U+")/update$");
 private static final Pattern BADGES=Pattern.compile(P+"badges$");
 private static final Pattern BADGE_CMD=Pattern.compile(P+"badges/("+U+")/send-for-reading$");
 private static final Pattern STOCK_ITEMS=Pattern.compile(P+"stock-items$");
 private static final Pattern PRICE_REQUESTS=Pattern.compile(P+"price-requests$");
 private static final Pattern STOCK_CMD=Pattern.compile(P+"stock-items/("+U+")/movements$");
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
 private static UUID pathId(Pattern pattern,String path){var m=pattern.matcher(path);m.matches();return UUID.fromString(m.group(1));}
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
 private static java.time.LocalDate dateOf(Map<String,Object> b,String k){try{return java.time.LocalDate.parse(text(b,k));}catch(RuntimeException e){throw new IllegalArgumentException(k);}}
 private static java.time.LocalDate optDate(Map<String,Object> b,String k){return b.get(k)==null?null:dateOf(b,k);}
 private static ImagingJdbc.ReportInput report(Map<String,Object> b){return new ImagingJdbc.ReportInput(text(b,"findings"),text(b,"impression"),text(b,"comparison"),bool(b,"criticalFinding"),optUuid(b,"criticalDefinitionId"));}

 /** The HTTP status of each refusal; an unknown code is 503. */
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","forbidden","separation_of_duties","not_recipient","sonographer_reports_off"->403;
   case "not_found"->404;
   case "payment_required","payment_price_missing"->409;
   case "stale_version","command_id_reused","conflict","illegal_state","patient_merged","patient_deceased","request_cancelled","appointment_already_linked","report_already_open","report_already_decided",
        "study_already_recorded","viewer_launch_already_used","patient_identifier_conflict","screening_pending","screening_declined","study_not_acquired","vetting_required","order_returned","walk_in_not_allowed","critical_unacknowledged","alert_closed","already_arrived","already_released","insufficient_stock","arrival_screening_not_cleared","arrival_screening_required","machine_out_of_service"->409;
   case "invalid_request","invalid_review","invalid_screening","invalid_booking","invalid_acquisition","invalid_reason","invalid_report","invalid_configuration","modality_code_required","invalid_patient_identifier","report_incomplete","constraint_violation",
        "send_change_alone","configuration_not_active","screening_protocol_not_configured","screening_incomplete","screening_reason_required","implant_reason_required","contrast_answer_required","machine_required","report_template_not_configured","appointment_not_found","appointment_not_active","appointment_patient_mismatch","appointment_not_usable","appointment_procedure_mismatch","imaging_resource_not_configured","read_back_required","receiver_required","invalid_attempt","invalid_vetting","invalid_check_in","invalid_release","invalid_repeat_reject","invalid_measurement","invalid_price_request","invalid_settings","invalid_filter","invalid_machine","invalid_maintenance","invalid_badge","invalid_stock"->422;
   default->503; // module_not_authorized, scheduling_unavailable, worklist/pacs unavailable, unavailable
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}

 /** The order of the checks matters: module gate, path, method, headers, sign-in, body, then the service. Rights are checked in {@link ImagingJdbc}. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   // 1. dark by default: nothing else is evaluated while the module is not authorized
   if(!gate.open()){send(x,503,problem(503,ImagingModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,problem(404,"not_found"),rid);return;}
   String path=uri.getRawPath(),method=x.getRequestMethod();
   Matcher worklist=WORKLIST.matcher(path),request=REQUEST.matcher(path),requests=REQUESTS.matcher(path),requestCmd=REQUEST_CMD.matcher(path),reportCmd=REPORT_CMD.matcher(path),
     configList=CONFIG_LIST.matcher(path),config=CONFIG.matcher(path),configCmd=CONFIG_CMD.matcher(path),patientId=PATIENT_ID.matcher(path),patientIdCmd=PATIENT_ID_CMD.matcher(path);
   boolean isWorklist=worklist.matches(),isRequest=request.matches(),isRequests=requests.matches(),isRequestCmd=requestCmd.matches(),isReportCmd=reportCmd.matches(),
     isConfigList=configList.matches(),isConfig=config.matches(),isConfigCmd=configCmd.matches(),isSync=SYNC.matcher(path).matches(),isPatientId=patientId.matches(),isPatientIdCmd=patientIdCmd.matches(),
     isCriticalAlerts=CRITICAL_ALERTS.matcher(path).matches(),isCriticalCmd=CRITICAL_ALERT_CMD.matcher(path).matches(),
     isSettingsRead=SETTINGS_READ.matcher(path).matches(),isSettingsCmd=SETTINGS_CMD.matcher(path).matches(),
     isScheduleGrid=SCHEDULE_GRID.matcher(path).matches(),isMachines=MACHINES.matcher(path).matches(),isMachineCmd=MACHINE_CMD.matcher(path).matches(),
     isMaintenance=MAINTENANCE.matcher(path).matches(),isMaintenanceCmd=MAINTENANCE_CMD.matcher(path).matches(),
     isBadges=BADGES.matcher(path).matches(),isBadgeCmd=BADGE_CMD.matcher(path).matches(),
     isStockItems=STOCK_ITEMS.matcher(path).matches(),isStockCmd=STOCK_CMD.matcher(path).matches(),isPriceRequest=PRICE_REQUESTS.matcher(path).matches();
   Matcher patientList=PATIENT_LIST.matcher(path);boolean isPatientList=patientList.matches();
   if(!(isPatientList||isWorklist||isRequest||isRequests||isRequestCmd||isReportCmd||isConfigList||isConfig||isConfigCmd||isSync||isPatientId||isPatientIdCmd||isCriticalAlerts||isCriticalCmd||isSettingsRead||isScheduleGrid||isMachines||isMachineCmd||isMaintenance||isMaintenanceCmd||isBadges||isBadgeCmd||isStockItems||isStockCmd||isPriceRequest)){send(x,404,problem(404,"not_found"),rid);return;}
   boolean read=isPatientList||isWorklist||isRequest||isConfigList||isCriticalAlerts||isScheduleGrid||(isSettingsRead&&"GET".equals(method));
   if(isSettingsRead&&method.equals("POST")&&!isSettingsCmd){send(x,405,problem(405,"method_not_allowed"),rid);return;}
   String rawQuery=uri.getRawQuery(),alertState="open";java.time.LocalDate scheduleDay=null;
   if(isCriticalAlerts&&"GET".equals(method)){
    if(rawQuery==null||rawQuery.equals("state=open"))alertState="open";
    else if(rawQuery.equals("state=all"))alertState="all";
    else{send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(isScheduleGrid&&"GET".equals(method)){
    if(rawQuery==null)scheduleDay=null; // today in the hospital, once the caller is known
    else if(rawQuery.matches("day=[0-9]{4}-[0-9]{2}-[0-9]{2}")){try{scheduleDay=java.time.LocalDate.parse(rawQuery.substring(4));}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}}
    else{send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(rawQuery!=null){send(x,404,problem(404,"not_found"),rid);return;}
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
    else if(isPatientList)send(x,200,"{\"items\":"+ImagingJson.render(svc.patientList(a,UUID.fromString(patientList.group(1)),patientList.group(2)))+"}",rid);
    else if(isRequest)send(x,200,ImagingJson.render(svc.detail(a,UUID.fromString(request.group(1)))),rid);
    else if(isCriticalAlerts)send(x,200,"{\"items\":"+ImagingJson.render(svc.listCriticalAlerts(a,alertState,now))+"}",rid);
    else if(isScheduleGrid)send(x,200,ImagingJson.render(svc.scheduleGrid(a,scheduleDay==null?org.medicuria.safety.HospitalDay.of(a,clock.instant()):scheduleDay)),rid);
    else if(isSettingsRead&&method.equals("GET"))send(x,200,ImagingJson.render(svc.imagingSettingsView(a)),rid);
    else if(isConfigList){
     String kind=switch(configList.group(1)){case "screening-protocols"->"SCREENING_PROTOCOL";case "report-templates"->"REPORT_TEMPLATE";case "scheduling-resources"->"SCHEDULING_RESOURCE";case "pacs-connections"->"PACS_CONNECTION";default->"CRITICAL_FINDING_DEFINITION";};
     String items=ImagingJson.render(svc.listConfig(a,kind));
     send(x,200,"{\"items\":"+items+("PACS_CONNECTION".equals(kind)?",\"credentials\":"+ImagingJson.render(svc.pacsCredentials(a)):"")+"}",rid);
    }else if(isRequests){
     allow(body,Set.of("commandId","patientId","encounterId","procedureSystem","procedureCode","procedureDisplay","modalityCode","priority","indication","contrastRequired","screeningOutcome","screeningAnswers"),Set.of("screeningConfirmReason"));
     var r=svc.createRequest(a,uuid(body.get("commandId")),new ImagingJdbc.RequestInput(uuid(body.get("patientId")),uuid(body.get("encounterId")),text(body,"procedureSystem"),text(body,"procedureCode"),
       text(body,"procedureDisplay"),text(body,"modalityCode"),text(body,"priority"),text(body,"indication"),bool(body,"contrastRequired"),text(body,"screeningOutcome"),object(body,"screeningAnswers")),optText(body,"screeningConfirmReason"),now);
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
    }else if(isCriticalCmd){
     var m=CRITICAL_ALERT_CMD.matcher(path);m.matches();
     if(m.group(2).equals("acknowledge")){
      allow(body,Set.of("commandId","readBackConfirmed","expectedVersion"),Set.of("note"));
      reply(x,svc.acknowledgeCritical(a,uuid(body.get("commandId")),UUID.fromString(m.group(1)),bool(body,"readBackConfirmed"),integer(body,"expectedVersion"),optText(body,"note"),now),"alertId",rid);
     }else{
      allow(body,Set.of("commandId","methodCode","outcomeCode"),Set.of("reachedStaffId"));
      reply(x,svc.recordCriticalAttempt(a,uuid(body.get("commandId")),UUID.fromString(m.group(1)),text(body,"methodCode"),text(body,"outcomeCode"),optUuid(body,"reachedStaffId"),now),"attemptId",rid);
     }
    }else if(isSettingsCmd){
     allow(body,Set.of("commandId","ackMinutes","vettingRequired","reasonCode"),Set.of("escalateToRoleCode","riskyScreeningSecondPerson","onlyOrderingDoctorAcknowledges","paymentBeforeScan","sonographerPreliminaryReports","scanAfterArrival","arrivalQuestionsRequired","machineRequired","dateLocale","unreportedAlertMinutes","unreportedLookBackDays","mriImplantNoteRequired"));
     ImagingJdbc.WorkflowRules rules=body.containsKey("riskyScreeningSecondPerson")||body.containsKey("onlyOrderingDoctorAcknowledges")||body.containsKey("paymentBeforeScan")||body.containsKey("sonographerPreliminaryReports")||body.containsKey("scanAfterArrival")||body.containsKey("arrivalQuestionsRequired")||body.containsKey("machineRequired")||body.containsKey("dateLocale")||body.containsKey("unreportedAlertMinutes")||body.containsKey("unreportedLookBackDays")||body.containsKey("mriImplantNoteRequired")
      ?new ImagingJdbc.WorkflowRules(bool(body,"riskyScreeningSecondPerson"),bool(body,"onlyOrderingDoctorAcknowledges"),bool(body,"paymentBeforeScan"),bool(body,"sonographerPreliminaryReports"),
       body.containsKey("scanAfterArrival")?(Boolean)bool(body,"scanAfterArrival"):null,body.containsKey("arrivalQuestionsRequired")?(Boolean)bool(body,"arrivalQuestionsRequired"):null,
       body.containsKey("machineRequired")?(Boolean)bool(body,"machineRequired"):null,optText(body,"dateLocale"),body.containsKey("unreportedAlertMinutes")?(Integer)integer(body,"unreportedAlertMinutes"):null,
       body.containsKey("unreportedLookBackDays")?(Integer)integer(body,"unreportedLookBackDays"):null,
       body.containsKey("mriImplantNoteRequired")?(Boolean)bool(body,"mriImplantNoteRequired"):null):null;
     var saved=svc.changeImagingSettings(a,uuid(body.get("commandId")),integer(body,"ackMinutes"),optText(body,"escalateToRoleCode"),bool(body,"vettingRequired"),text(body,"reasonCode"),rules,now);
     send(x,Boolean.TRUE.equals(saved.get("waiting"))?202:201,ImagingJson.render(saved),rid);
    }else if(isMachines){
     allow(body,Set.of("commandId","code","name","room","modalityCode"),Set.of("model","serialNumber","aeTitle","nextServiceDate"));
     reply(x,svc.createMachine(a,uuid(body.get("commandId")),text(body,"code"),text(body,"name"),text(body,"room"),text(body,"modalityCode"),optText(body,"model"),optText(body,"serialNumber"),optText(body,"aeTitle"),optDate(body,"nextServiceDate"),now),"machineId",rid);
    }else if(isMachineCmd){
     allow(body,Set.of("commandId","state","reasonCode"),Set.of());
     reply(x,svc.changeMachineState(a,uuid(body.get("commandId")),pathId(MACHINE_CMD,path),text(body,"state"),text(body,"reasonCode"),now),"machineId",rid);
    }else if(isMaintenance){
     allow(body,Set.of("commandId","machineId","kind","title"),Set.of("dueDate","resultValue","note","machineStateCode"));
     reply(x,svc.reportMaintenance(a,uuid(body.get("commandId")),uuid(body.get("machineId")),text(body,"kind"),text(body,"title"),optDate(body,"dueDate"),optText(body,"resultValue"),optText(body,"note"),optText(body,"machineStateCode"),now),"recordId",rid);
    }else if(isMaintenanceCmd){
     // Item 127: returnToService (optional) puts the machine back in service when the work order closes or the check passes.
     allow(body,Set.of("commandId","state","note"),Set.of("resultValue","returnToService"));
     reply(x,svc.updateMaintenance(a,uuid(body.get("commandId")),pathId(MAINTENANCE_CMD,path),text(body,"state"),optText(body,"resultValue"),text(body,"note"),body.get("returnToService")!=null&&bool(body,"returnToService"),now),"recordId",rid);
    }else if(isBadges){
     allow(body,Set.of("commandId","wearerId","badgeCode","periodLabel","monthMsv","yearMsv"),Set.of());
     reply(x,svc.enterBadge(a,uuid(body.get("commandId")),uuid(body.get("wearerId")),text(body,"badgeCode"),text(body,"periodLabel"),decimal(body,"monthMsv"),decimal(body,"yearMsv"),now),"badgeId",rid);
    }else if(isBadgeCmd){
     allow(body,Set.of("commandId"),Set.of());
     reply(x,svc.sendBadgeForReading(a,uuid(body.get("commandId")),pathId(BADGE_CMD,path),now),"badgeId",rid);
    }else if(isStockItems){
     allow(body,Set.of("commandId","name","kind","lot","onHand","minimum"),Set.of("expiryDate"));
     reply(x,svc.createStockItem(a,uuid(body.get("commandId")),text(body,"name"),text(body,"kind"),text(body,"lot"),optDate(body,"expiryDate"),integer(body,"onHand"),integer(body,"minimum"),now),"itemId",rid);
    }else if(isPriceRequest){
     allow(body,Set.of("commandId","chargeCode","proposedMinor","reason"),Set.of());
     if(!(body.get("proposedMinor") instanceof Long pm))throw new ImagingRefusal("invalid_price_request");
     reply(x,svc.requestPriceChange(a,uuid(body.get("commandId")),text(body,"chargeCode"),pm,text(body,"reason"),now),"priceRequestId",rid);
    }else if(isStockCmd){
     allow(body,Set.of("commandId","movementKind","quantity"),Set.of("reference"));
     reply(x,svc.recordStockMovement(a,uuid(body.get("commandId")),pathId(STOCK_CMD,path),text(body,"movementKind"),integer(body,"quantity"),optText(body,"reference"),now),"movementId",rid);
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
  }catch(org.medicuria.persistence.RecordReasonRequired ask){send(x,409,ask.problem(),rid);
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,problem(503,"unavailable"),rid);}
 }

 private static void reply(HttpExchange x,ImagingJdbc.Result r,String idName,UUID rid)throws IOException{
  send(x,r.replayed()?200:201,"{\""+idName+"\":\""+r.id()+"\",\"replay\":"+r.replayed()+"}",rid);
 }
 /** The commands on one imaging request. Each names exactly the fields it takes; any other field is refused. */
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
    // Item 119: machineId (optional) names the machine used, from the department's machine register.
    allow(b,Set.of("commandId","outcome","numberOfSeries","numberOfInstances","performedAt","identityConfirmed","expectedVersion"),Set.of("studyInstanceUid","modalityCode","contrastGiven","contrastAgent","contrastVolumeMl","ctdiVolMgy","dlpMgyCm","dapGyCm2","fluoroSeconds","rejectedCount","rejectReasonCode","machineId","paymentOverrideReason"));
    var acquired=svc.acquire(a,uuid(b.get("commandId")),id,new ImagingJdbc.AcquisitionInput(optText(b,"studyInstanceUid"),text(b,"outcome"),optText(b,"modalityCode"),integer(b,"numberOfSeries"),
      integer(b,"numberOfInstances"),instant(b,"performedAt"),bool(b,"identityConfirmed"),b.get("contrastGiven")==null?null:bool(b,"contrastGiven"),optText(b,"contrastAgent"),
      decimal(b,"contrastVolumeMl"),decimal(b,"ctdiVolMgy"),decimal(b,"dlpMgyCm"),decimal(b,"dapGyCm2"),b.get("fluoroSeconds")==null?null:integer(b,"fluoroSeconds"),b.get("rejectedCount")==null?null:integer(b,"rejectedCount"),optText(b,"rejectReasonCode")),integer(b,"expectedVersion"),optUuid(b,"machineId"),optText(b,"paymentOverrideReason"),now);
    svc.afterScheduleChange(a,id);reply(x,acquired,"acquisitionId",rid);}
   // Item 118: the safety screening asked again when the patient arrives, and the reviewer's decision on one sent for review.
   case "arrival-screening"->{
    allow(b,Set.of("commandId","expectedVersion","answers","allergyContrast","allergyDrugs","allergyLatex","outcome"),Set.of("allergyNote"));
    reply(x,svc.recordArrivalScreening(a,uuid(b.get("commandId")),id,integer(b,"expectedVersion"),new ImagingJdbc.ArrivalScreeningInput(object(b,"answers"),bool(b,"allergyContrast"),bool(b,"allergyDrugs"),bool(b,"allergyLatex"),optText(b,"allergyNote"),text(b,"outcome")),now),"requestId",rid);}
   case "arrival-screening-review"->{
    allow(b,Set.of("commandId","expectedVersion","decision","reasonCode"),Set.of());
    reply(x,svc.reviewArrivalScreening(a,uuid(b.get("commandId")),id,integer(b,"expectedVersion"),text(b,"decision"),text(b,"reasonCode"),now),"requestId",rid);}
   case "cancel"->{
    allow(b,Set.of("commandId","reasonCode","expectedVersion"),Set.of());
    var cancelled=svc.cancel(a,uuid(b.get("commandId")),id,text(b,"reasonCode"),integer(b,"expectedVersion"),now);
    svc.afterScheduleChange(a,id);reply(x,cancelled,"requestId",rid);}
   case "reports"->{
    allow(b,Set.of("commandId","findings","impression","comparison","criticalFinding"),Set.of("criticalDefinitionId","amendsVersionId","amendmentReasonCode"));
    reply(x,svc.draftReport(a,uuid(b.get("commandId")),id,report(b),optUuid(b,"amendsVersionId"),optText(b,"amendmentReasonCode"),now),"versionId",rid);}
   case "vet"->{
    allow(b,Set.of("commandId","decision"),Set.of("protocol","priority","contrastRequired","reasonCode"));
    reply(x,svc.vet(a,uuid(b.get("commandId")),id,new ImagingJdbc.VetInput(text(b,"decision"),optText(b,"protocol"),optText(b,"priority"),b.get("contrastRequired")==null?null:bool(b,"contrastRequired"),optText(b,"reasonCode")),now),"requestId",rid);}
   case "resend"->{
    allow(b,Set.of("commandId"),Set.of("note"));
    reply(x,svc.resend(a,uuid(b.get("commandId")),id,optText(b,"note"),now),"requestId",rid);}
   case "check-in"->{
    allow(b,Set.of("commandId","expectedVersion","nameConfirmed","dobConfirmed","examConfirmed","preparation"),Set.of("paymentReceiptRef","paymentOverrideReason"));
    reply(x,svc.checkIn(a,uuid(b.get("commandId")),id,integer(b,"expectedVersion"),new ImagingJdbc.CheckInInput(bool(b,"nameConfirmed"),bool(b,"dobConfirmed"),bool(b,"examConfirmed"),text(b,"preparation"),optText(b,"paymentReceiptRef"),optText(b,"paymentOverrideReason")),now),"requestId",rid);}
   case "no-show"->{
    allow(b,Set.of("commandId","expectedVersion","reasonCode"),Set.of());
    var missed=svc.noShow(a,uuid(b.get("commandId")),id,integer(b,"expectedVersion"),text(b,"reasonCode"),now);
    svc.afterScheduleChange(a,id);reply(x,missed,"requestId",rid);}
   case "release"->{
    allow(b,Set.of("commandId","expectedVersion","releasedToCode","identityChecked"),Set.of("collectorName"));
    reply(x,svc.release(a,uuid(b.get("commandId")),id,integer(b,"expectedVersion"),new ImagingJdbc.ReleaseInput(text(b,"releasedToCode"),optText(b,"collectorName"),bool(b,"identityChecked")),now),"requestId",rid);}
   case "repeat-reject"->{
    allow(b,Set.of("commandId","reasonCode"),Set.of("count","note"));
    reply(x,svc.recordRepeat(a,uuid(b.get("commandId")),id,text(b,"reasonCode"),b.get("count")==null?1:integer(b,"count"),optText(b,"note"),now),"repeatId",rid);}
   case "measurements"->{
    allow(b,Set.of("commandId","group","items"),Set.of());
    if(!(b.get("items") instanceof List<?> raw))throw new ImagingRefusal("invalid_measurement");
    var items=new ArrayList<ImagingJdbc.Measurement>();
    for(Object o:raw){
     if(!(o instanceof Map<?,?> mm)||!mm.keySet().stream().allMatch(k->Set.of("code","value","unit").contains(k)))throw new ImagingRefusal("invalid_measurement");
     items.add(new ImagingJdbc.Measurement(mm.get("code") instanceof String s1?s1:null,mm.get("value") instanceof String s2?s2:null,mm.get("unit") instanceof String s3&&!s3.isEmpty()?s3:null));
    }
    reply(x,svc.recordMeasurements(a,uuid(b.get("commandId")),id,text(b,"group"),items,now),"commandId",rid);}
   default->{
    allow(b,Set.of("commandId"),Set.of());
    send(x,200,ImagingJson.render(svc.launchViewer(a,uuid(b.get("commandId")),id,now)),rid);}
  }
 }
 /** The commands on one report. Each names exactly the fields it takes; any other field is refused. */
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
