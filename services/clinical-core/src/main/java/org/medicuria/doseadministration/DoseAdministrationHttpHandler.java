package org.medicuria.doseadministration;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M09 HTTP adapter. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Scope comes only from the verified bearer; bodies are closed JSON.
 * Every route answers 503 {"code":"module_not_authorized"} unless MEDICURIA_M09_ENABLED=true AND MEDICURIA_M09_AUTHORIZATION_REF are configured (checked first, before authentication).
 *   GET  /api/v1/clinical/patients/{id}/medication-administration-record   M09-S01
 *   GET  /api/v1/clinical/medication-administration-worklist[?page=&size=]  staff role home: due and overdue doses in the caller's care scope (medication:read)
 *   POST /api/v1/clinical/medication-dose-checks                           M09-S02 bedside verification
 *   POST /api/v1/clinical/medication-dose-witnesses                        independent double-check, under the witness's own session
 *   POST /api/v1/clinical/medication-dose-witnesses/bedside                the second person confirms beside the nurse: the sign-in service's proof of their PIN, recorded by the nurse who made the check (medication:administer; V1161)
 *   POST /api/v1/clinical/medication-administrations                       M09-S03 (architecture 26.2)
 *   POST /api/v1/clinical/medication-dose-outcomes                         M09-S04 omitted, refused or held
 *   GET  /api/v1/clinical/medication-administrations/{doseId}              M09-S05 original record and correction history
 *   POST /api/v1/clinical/medication-administrations/{doseId}/corrections  M09-S05, If-Match: "correction sequence seen"
 *   GET  /api/v1/clinical/medication-administrations/{doseId}/fhir         HL7 FHIR R4 MedicationAdministration
 *   GET  /api/v1/clinical/medication-administration-policies               every version and its state (facility:view; content only for proposer and approver)
 *   POST /api/v1/clinical/medication-administration-policies               maker: propose a DRAFT policy (medication:policy:propose)
 *   GET  /api/v1/clinical/medication-administration-policies/{v}           checker reads a DRAFT before deciding (medication:policy:approve)
 *   POST /api/v1/clinical/medication-administration-policies/{v}/approve   checker, a different actor (medication:policy:approve)
 *   GET  /api/v1/clinical/medication-witness-requests                      "doses awaiting my witness": other people's valid checks that need a second person (medication:witness)
 *   GET  /api/v1/clinical/medication-dose-checks/{checkId}/witness          the checker's own check: has it been witnessed yet (medication:check)
 *   GET  /api/v1/clinical/medication-correction-countersigns                 unwitnessed corrections nobody has countersigned (medication:read; V1060)
 *   POST /api/v1/clinical/medication-correction-countersigns/{correctionId}  {commandId[,note]} countersign by a different person (medication:witness)
 *   GET  /api/v1/clinical/medication-administrations/{doseId}/correction-witnesses   unused CORRECTION attestations by other people (medication:correct)
 *   GET  /api/v1/clinical/medication-administration-day-summary?from=&to=  doses recorded in a window of at most 48 h, counted by outcome and route (medication:read; drawing 3-nurse Reports)
 *   GET  /api/v1/clinical/medication-administration-pick-lists             identity methods and reason codes of the ACTIVE policy, with their reviewed wording (medication:read, medication:policy:propose or medication:policy:approve)
 */
public final class DoseAdministrationHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:patients/("+U+")/medication-administration-record|(medication-dose-checks|medication-dose-witnesses|medication-administrations|medication-dose-outcomes)|medication-administrations/("+U+")(/corrections|/fhir)?|(medication-administration-policies)(?:/([1-9][0-9]{0,8})(/approve)?)?)$");
 /** Staff worklist (dashboard): doses due or overdue in the caller's care scope. The only M09 route that takes a query: page and size, each at most once. */
 static final String WORKLIST="/api/v1/clinical/medication-administration-worklist";
 private static final Pattern WORKLIST_QUERY=Pattern.compile("^(?:page=(0|[1-9][0-9]{0,3})(?:&size=([1-9][0-9]?|100))?|size=([1-9][0-9]?|100))$");
 static final String WITNESS_REQUESTS="/api/v1/clinical/medication-witness-requests",PICK_LISTS="/api/v1/clinical/medication-administration-pick-lists";
 private static final Pattern CHECK_WITNESS=Pattern.compile("^/api/v1/clinical/medication-dose-checks/("+U+")/witness$"),CORRECTION_WITNESSES=Pattern.compile("^/api/v1/clinical/medication-administrations/("+U+")/correction-witnesses$");
 /** Drawing 3-nurse: the witness types their staff ID and PIN beside the nurse. Only the sign-in service's signed proof comes here, never the PIN. */
 static final String BEDSIDE_WITNESS="/api/v1/clinical/medication-dose-witnesses/bedside";
 /** Drawing 21: unwitnessed corrections waiting for a second person (GET), and the countersignature of one correction (POST, V1060). */
 static final String COUNTERSIGNS="/api/v1/clinical/medication-correction-countersigns";
 private static final Pattern COUNTERSIGN=Pattern.compile("^/api/v1/clinical/medication-correction-countersigns/("+U+")$");
 /** Drawing 3-nurse Reports: doses recorded in one hospital day (the client sends the day's bounds), counted by outcome and by route. */
 static final String DAY_SUMMARY="/api/v1/clinical/medication-administration-day-summary";
 private static final Pattern DAY_QUERY=Pattern.compile("^from=([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,3})?Z)&to=([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,3})?Z)$");
 private static boolean extra(String p){return WITNESS_REQUESTS.equals(p)||BEDSIDE_WITNESS.equals(p)||PICK_LISTS.equals(p)||COUNTERSIGNS.equals(p)||COUNTERSIGN.matcher(p).matches()||CHECK_WITNESS.matcher(p).matches()||CORRECTION_WITNESSES.matcher(p).matches();}
 public static boolean handles(String rawPath){return rawPath!=null&&(ROUTE.matcher(rawPath).matches()||WORKLIST.equals(rawPath)||DAY_SUMMARY.equals(rawPath)||extra(rawPath));}
 private static final int MAX_BODY=8192;
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Clock clock;private final ModuleGate gate;private final DoseAdministrationPorts ports;
 /** Called after a dose, a dose not given or a correction is saved: the composition root lets M08 assess the patient's prescriptions again, so the next dose is not stopped. */
 public interface AfterChange {void changed(TrustedAccessContext a,UUID command,UUID patient,Instant now);}
 private final AfterChange after;
 public DoseAdministrationHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,ModuleGate gate,DoseAdministrationPorts ports){this(bearer,connections,clock,gate,ports,(a,command,patient,now)->{});}
 public DoseAdministrationHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,ModuleGate gate,DoseAdministrationPorts ports,AfterChange after){
  this.after=Objects.requireNonNull(after);
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.gate=Objects.requireNonNull(gate);this.ports=Objects.requireNonNull(ports);
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static String opt(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String req(Map<String,Object> b,String k){String s=opt(b,k);if(s==null)throw new IllegalArgumentException(k);return s;}
 private static Integer optInt(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof Long n)||n<0||n>1_000_000)throw new IllegalArgumentException(k);return n.intValue();}
 private static long num(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long v)||v<1||v>1_000_000_000_000L)throw new IllegalArgumentException(k);return v;}
 private static Instant optTime(Map<String,Object> b,String k){String s=opt(b,k);if(s==null)return null;try{return Instant.parse(s);}catch(RuntimeException e){throw new IllegalArgumentException(k);}}
 private static boolean flag(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return false;if(!(v instanceof Boolean f))throw new IllegalArgumentException(k);return f;}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 @SuppressWarnings("unchecked")
 private static Coded coded(Object o){
  if(o==null)return null;
  if(!(o instanceof Map<?,?> m))throw new IllegalArgumentException("coded");
  var v=(Map<String,Object>)m;allow(v,Set.of("system","code"),Set.of());
  return new Coded(req(v,"system"),req(v,"code"));
 }

 /**
  * The HTTP status of each refusal: 403 for a missing right or witness, 404 for what the caller may not see, 412 for a stale version, 409 for the state
  * of the dose, order or check, 422 for invalid input. An unknown code is 503.
  */
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","maker_checker_violation","witness_rules_need_second_person","forbidden","no_active_privilege","witness_same_as_actor","check_not_own","witness_pin_refused"->403;
   case "not_found"->404;
   case "stale_version","stale_revision"->412;
   case "command_id_reused","conflict","dose_already_recorded","patient_merged","wrong_patient","wrong_medication","wrong_dose","wrong_route","outside_time_window","dose_too_late","dose_replaced","order_not_active","order_review_required","policy_not_draft","check_expired","check_required","safety_inputs_incomplete","medication_withdrawn","record_closed","correction_not_applicable","witness_required","witness_invalid","witness_pin_not_allowed","scan_reason_required","late_entry_required","batch_and_expiry_required","site_required"->409;
   case "invalid_check","given_in_future","given_before_prescription","given_after_death","invalid_witness","invalid_administration","invalid_outcome","invalid_correction","invalid_dose_value","reason_not_allowed","site_not_allowed","terminology_system_not_allowed","escalation_required","downtime_not_approved","invalid_policy","constraint_violation","invalid_safety_change"->422;
   default->503;   // module_not_authorized, downtime_entry_unavailable, policy_unconfigured, safety_registry_unconfigured, dose_source_unavailable, content_unavailable, bedside_verification_unavailable, alert_flags_unavailable, witness_pin_unavailable, evidence_expired, lock_timeout, unavailable
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}

 /** The order of the checks matters: module gate, path, method, headers, sign-in, body, then the service. Rights and patient scope are checked in the service. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   if(!gate.enabled()){send(x,503,problem(503,ModuleGate.REFUSAL),rid);return;}   // dark by default: before routing, before authentication
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,problem(404,"not_found"),rid);return;}
   boolean worklist=WORKLIST.equals(uri.getRawPath());
   boolean daySummary=DAY_SUMMARY.equals(uri.getRawPath());
   int page=0,size=25;Instant dayFrom=null,dayTo=null;
   if(daySummary){
    var q=uri.getRawQuery()==null?null:DAY_QUERY.matcher(uri.getRawQuery());
    if(q==null||!q.matches()){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{dayFrom=Instant.parse(q.group(1));dayTo=Instant.parse(q.group(2));}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
   }
   else if(uri.getRawQuery()!=null){
    var q=worklist?WORKLIST_QUERY.matcher(uri.getRawQuery()):null;
    if(q==null){send(x,404,problem(404,"not_found"),rid);return;}
    if(!q.matches()){send(x,400,problem(400,"invalid_request"),rid);return;}
    if(q.group(1)!=null)page=Integer.parseInt(q.group(1));
    String sz=q.group(2)!=null?q.group(2):q.group(3);if(sz!=null)size=Integer.parseInt(sz);
   }
   String path=uri.getRawPath();boolean other=extra(path);
   if(other&&uri.getRawQuery()!=null){send(x,404,problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(worklist||daySummary||other?"/api/v1/clinical/medication-dose-checks":path);
   if(!m.matches()){send(x,404,problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod(),kind;UUID id=null;
   if(other){
    var cw=CHECK_WITNESS.matcher(path);var cr=CORRECTION_WITNESSES.matcher(path);var cs=COUNTERSIGN.matcher(path);
    if(cs.matches()){id=UUID.fromString(cs.group(1));kind=method.equals("POST")?"countersign":"";}
    else if(BEDSIDE_WITNESS.equals(path))kind=method.equals("POST")?"witness-bedside":"";
    else{
     String k=WITNESS_REQUESTS.equals(path)?"witness-requests":PICK_LISTS.equals(path)?"pick-lists":COUNTERSIGNS.equals(path)?"countersign-queue":cw.matches()?"check-witness":"correction-witnesses";
     if(cw.matches())id=UUID.fromString(cw.group(1));else if(cr.matches())id=UUID.fromString(cr.group(1));
     kind=method.equals("GET")?k:"";
    }
   }
   else if(worklist)kind=method.equals("GET")?"worklist":"";
   else if(daySummary)kind=method.equals("GET")?"day-summary":"";
   else if(m.group(5)!=null){kind=m.group(6)!=null&&m.group(7)==null?(method.equals("GET")?"policy-draft":""):m.group(6)==null&&method.equals("GET")?"policy-versions":!method.equals("POST")?"":m.group(6)==null?"policy-propose":"policy-approve";}
   else if(m.group(1)!=null){id=UUID.fromString(m.group(1));kind=method.equals("GET")?"mar":"";}
   else if(m.group(2)!=null){kind=method.equals("POST")?m.group(2):"";}
   else{id=UUID.fromString(m.group(3));String tail=m.group(4);kind=tail==null?(method.equals("GET")?"history":""):tail.equals("/fhir")?(method.equals("GET")?"fhir":""):(method.equals("POST")?"correct":"");}
   if(kind.isEmpty()){send(x,405,problem(405,"method_not_allowed"),rid);return;}
   boolean read=method.equals("GET");
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,problem(400,"invalid_request"),rid);return;}
   if(h.containsKey("If-Match")&&!kind.equals("correct")){send(x,400,problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","application/fhir+json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>MAX_BODY){send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{b=SafetyJson.parseObject(raw);}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
   }
   var svc=new DoseAdministrationJdbc(connections.forActor(a),gate,ports);
   try{
    switch(kind){
     case "worklist"->send(x,200,SafetyJson.render(svc.worklist(a,page,size,now)),rid);
     case "day-summary"->send(x,200,SafetyJson.render(svc.daySummary(a,dayFrom,dayTo,now)),rid);
     case "witness-requests"->send(x,200,SafetyJson.render(svc.witnessRequests(a,now)),rid);
     case "pick-lists"->send(x,200,SafetyJson.render(svc.pickLists(a,now)),rid);
     case "countersign-queue"->send(x,200,SafetyJson.render(svc.correctionsAwaitingCountersign(a,now)),rid);
     case "countersign"->{
      allow(b,Set.of("commandId"),Set.of("note"));
      var r=svc.countersign(a,uuid(b.get("commandId")),id,opt(b,"note"),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("countersignId",r.countersignId().toString());o.put("correctionId",id.toString());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     case "check-witness"->send(x,200,SafetyJson.render(svc.checkWitness(a,id,now)),rid);
     case "correction-witnesses"->send(x,200,SafetyJson.render(svc.correctionWitnesses(a,id,now)),rid);
     case "mar"->send(x,200,SafetyJson.render(svc.administrationRecord(a,id,now)),rid);
     case "history"->send(x,200,SafetyJson.render(svc.history(a,id,now)),rid);
     case "fhir"->send(x,200,SafetyJson.render(svc.fhir(a,id,now)),rid);
     case "policy-versions"->send(x,200,SafetyJson.render(svc.policyVersions(a)),rid);
     case "policy-draft"->send(x,200,SafetyJson.render(svc.draftPolicy(a,Integer.parseInt(m.group(6)),now)),rid);
     case "policy-propose"->{
      allow(b,Set.of("commandId","evidenceRef","payload"),Set.of());
      if(!(b.get("payload") instanceof Map<?,?> raw))throw new IllegalArgumentException("payload");
      @SuppressWarnings("unchecked") var payload=(Map<String,Object>)raw;
      int v=svc.proposePolicy(a,uuid(b.get("commandId")),payload,req(b,"evidenceRef"),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("policyVersion",(long)v);o.put("status","DRAFT");
      send(x,201,SafetyJson.render(o),rid);}
     case "policy-approve"->{
      allow(b,Set.of("commandId"),Set.of());
      int v=Integer.parseInt(m.group(6));
      svc.approvePolicy(a,uuid(b.get("commandId")),v,now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("policyVersion",(long)v);o.put("status","ACTIVE");
      send(x,200,SafetyJson.render(o),rid);}
     case "medication-dose-checks"->{
      allow(b,Set.of("commandId","doseId","patientId","orderVersion","identityMethod","medication","doseValue","unit","route"),Set.of("scanRef","scanUnavailableReason","givenAt","alreadyGiven"));
      var r=svc.check(a,uuid(b.get("commandId")),new CheckInput(uuid(b.get("doseId")),uuid(b.get("patientId")),num(b,"orderVersion"),req(b,"identityMethod"),opt(b,"scanRef"),coded(b.get("medication")),DoseAdministrationModel.parseDose(req(b,"doseValue")),coded(b.get("unit")),coded(b.get("route")),opt(b,"scanUnavailableReason"),optTime(b,"givenAt"),flag(b,"alreadyGiven")),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("checkId",r.checkId().toString());o.put("orderVersion",r.orderVersion());o.put("safetyRevision",r.safetyRevision());o.put("validUntil",r.validUntil().toString());o.put("witnessRequired",r.witnessRequired());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     case "medication-dose-witnesses"->{
      allow(b,Set.of("commandId","doseId","patientId","purpose"),Set.of("checkId"));
      var r=svc.witness(a,uuid(b.get("commandId")),new WitnessInput(uuid(b.get("doseId")),uuid(b.get("patientId")),req(b,"purpose"),optUuid(b,"checkId")),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("attestationId",r.attestationId().toString());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     case "witness-bedside"->{
      allow(b,Set.of("commandId","doseId","patientId","checkId","witnessId","pinProof"),Set.of());
      UUID witness=uuid(b.get("witnessId"));
      var r=svc.witnessAtBedside(a,uuid(b.get("commandId")),new BedsideWitnessInput(uuid(b.get("doseId")),uuid(b.get("patientId")),uuid(b.get("checkId")),witness,req(b,"pinProof")),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("attestationId",r.attestationId().toString());o.put("witnessId",witness.toString());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     case "medication-administrations"->{
      allow(b,Set.of("commandId","doseId","patientId","orderVersion","safetyRevision","medication","doseValue","unit","route","occurredAt","entryMode"),Set.of("checkId","site","witnessAttestationId","lateReasonCode","downtimeRef","batchNumber","productExpiry","rate","painScore","wastedAmount","comment","suppliedBy","enteredOn","detailsAsked","notKnownReason"));
      var r=svc.administer(a,uuid(b.get("commandId")),new AdministerInput(uuid(b.get("doseId")),uuid(b.get("patientId")),optUuid(b,"checkId"),num(b,"orderVersion"),num(b,"safetyRevision"),coded(b.get("medication")),DoseAdministrationModel.parseDose(req(b,"doseValue")),coded(b.get("unit")),coded(b.get("route")),coded(b.get("site")),optTime(b,"occurredAt"),optUuid(b,"witnessAttestationId"),req(b,"entryMode"),opt(b,"lateReasonCode"),opt(b,"downtimeRef")),
       new EntryDetails(opt(b,"batchNumber"),opt(b,"productExpiry"),opt(b,"rate"),optInt(b,"painScore"),opt(b,"wastedAmount"),opt(b,"comment"),opt(b,"suppliedBy")),opt(b,"enteredOn"),flag(b,"detailsAsked"),opt(b,"notKnownReason"),now);
      changed(a,uuid(b.get("commandId")),uuid(b.get("patientId")),now);
      send(x,r.replayed()?200:201,SafetyJson.render(result(r)),rid);}
     case "medication-dose-outcomes"->{
      allow(b,Set.of("commandId","doseId","patientId","orderVersion","outcome","reasonCode","occurredAt"),Set.of("escalationRef","reviewAt","details"));
      var r=svc.recordNotGiven(a,uuid(b.get("commandId")),new NotGivenInput(uuid(b.get("doseId")),uuid(b.get("patientId")),num(b,"orderVersion"),req(b,"outcome"),req(b,"reasonCode"),opt(b,"escalationRef"),optTime(b,"reviewAt"),optTime(b,"occurredAt")),opt(b,"details"),now);
      changed(a,uuid(b.get("commandId")),uuid(b.get("patientId")),now);
      send(x,r.replayed()?200:201,SafetyJson.render(result(r)),rid);}
     default->{
      String im=h.getFirst("If-Match");
      if(im==null||!im.matches("\"[0-9]{1,9}\""))throw new IllegalArgumentException("If-Match");
      allow(b,Set.of("commandId","kind","reasonCode"),Set.of("doseValue","unit","route","site","occurredAt","witnessAttestationId"));
      var r=svc.correct(a,uuid(b.get("commandId")),id,Long.parseLong(im.substring(1,im.length()-1)),new CorrectionInput(req(b,"kind"),req(b,"reasonCode"),b.get("doseValue")==null?null:DoseAdministrationModel.parseDose(req(b,"doseValue")),coded(b.get("unit")),coded(b.get("route")),coded(b.get("site")),optTime(b,"occurredAt"),optUuid(b,"witnessAttestationId")),now);
      changed(a,uuid(b.get("commandId")),svc.patientOf(a,id),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("correctionId",r.correctionId().toString());o.put("correctionSeq",r.correctionSeq());o.put("committedSafetyRevision",r.committedSafetyRevision());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
    }
   }catch(SafetyRefused r){int st=statusFor(r.code());send(x,st,problem(st,r.code()),rid);}
   catch(IllegalArgumentException | ClassCastException | NullPointerException e){send(x,400,problem(400,"invalid_request"),rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,problem(503,"unavailable"),rid);}
 }
 private void changed(TrustedAccessContext a,UUID command,UUID patient,Instant now){
  if(patient==null)return;
  try{after.changed(a,command,patient,now);}catch(RuntimeException left){/* the dose is saved; the prescriptions wait in the doctor's list */}
 }
 private static Map<String,Object> result(DoseAdministrationJdbc.RecordResult r){
  Map<String,Object> o=new LinkedHashMap<>();o.put("doseId",r.doseId().toString());o.put("outcome",r.outcome());o.put("checkedSafetyRevision",r.checkedSafetyRevision());o.put("committedSafetyRevision",r.committedSafetyRevision());o.put("replay",r.replayed());
  return o;
 }
}
