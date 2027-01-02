package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ADT workflow HTTP adapter (opt-in; production OIDC/DB wiring and the encounter gateway are the integration lead's). Scope comes only from the
 * verified bearer; scope-bearing headers/fields are refused. Mount it at /api/v1/clinical/adt.
 *   GET  /api/v1/clinical/adt/census                          GET /adt/throughput/{days}          GET /adt/length-of-stay/{days}
 *   GET  /adt/outcomes-confirmed/{days}                        stays ended (confirmed outcomes) in the last 1-90 days (bed:read)
 *   GET  /adt/outcomes                                         proposals waiting for confirmation (makers and checkers only)
 *   GET  /adt/encounters/{id}/outcome                         POST {commandId,patientId,outcome,reason[,lastSeenAt,told][,destination]}
 *   POST /adt/encounters/{id}/cancel-discharge {commandId,patientId,reason}   a planned or signed discharge is taken back while the patient is in the bed
 *   POST /adt/outcomes/{id}/confirm {commandId[,withoutPayment{basis,reason}]}               POST /adt/outcomes/{id}/withdraw {}
 *   GET  /adt/admission-requests                               admissions waiting for approval or a bed, with the ward asked and the reason (V1163)
 *   POST /adt/encounters/{id}/admission-request {commandId,patientId,reason[,wardId]}   the ward asked and the reason of a request
 *   GET  /adt/doctor-rounds                                    when a doctor last saw each of the caller's own stays (V1176)
 *   POST /adt/encounters/{id}/doctor-round {commandId,patientId,noteId}   a ward round note was saved on the stay
 *   GET  /adt/encounters/{id}/rounds                          the latest ward rounds and notes of one stay (bed:read)
 *   GET  /adt/encounters/{id}/consent                         POST {commandId,patientId,decision,basis,evidenceRef}
 *   GET  /adt/wards/{id}/staff-grants                         POST {staffId,privilege[,validUntil]}
 *   POST /adt/staff-grants/{id}/revoke {}
 */
public final class AdtWorkflowHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/adt/(?:(census)|(throughput|length-of-stay|outcomes-confirmed)/([0-9]{1,2})|(encounters)/("+U+")/(outcome|consent|admission-request|doctor-round|rounds)|(outcomes)(?:/("+U+")/(confirm|withdraw))?|(wards)/("+U+")/(staff-grants)|(staff-grants)/("+U+")/(revoke)|(admission-requests)|(doctor-rounds)|encounters/("+U+")/(cancel-discharge))$");
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;private final EncounterAdmissionGateway gateway;private final GatedPlacementGuard.PatientGate patients;
 public AdtWorkflowHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock,EncounterAdmissionGateway gateway,GatedPlacementGuard.PatientGate patients){
  this.patients=Objects.requireNonNull(patients,"patient gate required");
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.gateway=Objects.requireNonNull(gateway);
 }
 private volatile DischargePaymentClearance billing=DischargePaymentClearance.UNCONFIGURED;
 /** Who answers for billing at the last step of a discharge (V1231). */
 public AdtWorkflowHttpHandler withDischargePayment(DischargePaymentClearance clearance){this.billing=Objects.requireNonNull(clearance);return this;}
 private volatile org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 private volatile org.medicuria.facility.api.OpenLabour labour=org.medicuria.facility.api.OpenLabour.UNKNOWN;
 /** The maternity register: may a nurse name the ward for a woman in labour. */
 public AdtWorkflowHttpHandler withOpenLabour(org.medicuria.facility.api.OpenLabour reads){this.labour=Objects.requireNonNull(reads);return this;}
 /** What ends with a stay: the medicine orders and the visit. */
 public AdtWorkflowHttpHandler withStayEnding(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void allow(Map<String,Object> b,String... keys){if(!Set.of(keys).equals(b.keySet()))throw new IllegalArgumentException("fields");}
 private static void allowSome(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required)||b.keySet().stream().anyMatch(k->!required.contains(k)&&!optional.contains(k)))throw new IllegalArgumentException("fields");
 }
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","ward_privilege_required","self_grant_refused","maker_checker_required"->403;
   case "not_found"->404;
   case "conflict","command_id_reused","outcome_exists","outcome_final","grant_exists","already_revoked","ward_closed","patient_merged","encounter_unverified","encounter_patient_mismatch","discharge_not_authorized","encounter_closed","admission_not_requested","no_discharge_to_cancel","stay_ended",DischargePaymentCheck.WAITING,DischargePaymentCheck.SILENT,DischargePaymentCheck.NOT_A_TRANSFER,DischargePaymentCheck.NIGHT_CLOSED,DischargePaymentCheck.DEATH_MISSING->409;
   case "invalid_input","constraint_violation"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. Rights are checked in {@link AdtWorkflowJdbc}. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   String kind;UUID id=null;int days=0;
   if(m.group(1)!=null)kind="census";
   else if(m.group(16)!=null)kind="admission-requests";
   else if(m.group(17)!=null)kind="doctor-rounds";
   else if(m.group(19)!=null){kind="cancel-discharge";id=UUID.fromString(m.group(18));}
   else if(m.group(2)!=null){kind=m.group(2);days=Integer.parseInt(m.group(3));}
   else if(m.group(4)!=null){kind="encounter-"+m.group(6);id=UUID.fromString(m.group(5));}
   else if(m.group(7)!=null&&m.group(8)==null)kind="outcome-pending";
   else if(m.group(7)!=null){kind="outcome-"+m.group(9);id=UUID.fromString(m.group(8));}
   else if(m.group(10)!=null){kind="grants";id=UUID.fromString(m.group(11));}
   else{kind="grant-revoke";id=UUID.fromString(m.group(14));}
   boolean getRoute=kind.equals("census")||kind.equals("encounter-rounds")||kind.equals("admission-requests")||kind.equals("doctor-rounds")||kind.equals("outcome-pending")||kind.equals("throughput")||kind.equals("length-of-stay")||kind.equals("outcomes-confirmed");
   boolean both=kind.equals("encounter-outcome")||kind.equals("encounter-consent")||kind.equals("grants");
   boolean read=getRoute||(both&&method.equals("GET"));
   if(!(read?method.equals("GET"):method.equals("POST"))){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=StrictJson.parse(raw,16,1000,Set.of("withoutPayment"));}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new AdtWorkflowJdbc(connections.forActor(a),gateway,patients).dischargePayment(billing).stay(stay).openLabour(labour);
   try{
    switch(kind){
     case "census"->send(x,200,render(svc.census(a,now)),rid);
     case "admission-requests"->send(x,200,render(svc.admissionRequests(a)),rid);
     case "encounter-admission-request"->{
      if(!body.keySet().containsAll(Set.of("commandId","patientId","reason"))||!Set.of("commandId","patientId","reason","wardId").containsAll(body.keySet()))throw new IllegalArgumentException("fields");
      var o=svc.recordAdmissionRequest(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),body.get("wardId")==null?null:uuid(body.get("wardId")),text(body,"reason"),now);
      send(x,o.replayed()?200:201,"{\"revision\":"+o.revision()+",\"replay\":"+o.replayed()+"}",rid);}
     case "doctor-rounds"->send(x,200,render(svc.doctorRounds(a)),rid);
     case "encounter-rounds"->send(x,200,render(Map.of("rounds",new WardBoardJdbc(connections.forActor(a)).roundsOfStay(a,id))),rid);
     case "encounter-doctor-round"->{
      allow(body,"commandId","patientId","noteId");
      var o=svc.recordDoctorRound(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),uuid(body.get("noteId")),now);
      send(x,o.replayed()?200:201,"{\"roundId\":"+json(o.roundId().toString())+",\"replay\":"+o.replayed()+"}",rid);}
     case "outcome-pending"->send(x,200,render(svc.pendingOutcomes(a)),rid);
     case "throughput"->send(x,200,render(svc.throughput(a,now,days)),rid);
     case "length-of-stay"->send(x,200,render(svc.lengthOfStay(a,now,days)),rid);
     case "outcomes-confirmed"->send(x,200,render(svc.confirmedOutcomes(a,now,days)),rid);
     case "encounter-outcome"->{
      if(read)send(x,200,render(svc.outcomeOf(a,id)),rid);
      else{allowSome(body,Set.of("commandId","patientId","outcome","reason"),Set.of("lastSeenAt","told","destination"));
       Instant seen=null;
       if(body.containsKey("lastSeenAt")){try{seen=Instant.parse(text(body,"lastSeenAt"));}catch(DateTimeParseException e){throw new IllegalArgumentException("lastSeenAt");}}
       var details=new AdtWorkflowJdbc.OutcomeDetails(seen,body.containsKey("told")?text(body,"told"):null,body.containsKey("destination")?text(body,"destination"):null);
       var o=svc.proposeOutcome(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),text(body,"outcome"),text(body,"reason"),details,now);
       send(x,o.replayed()?200:201,"{\"outcomeId\":"+json(o.outcomeId().toString())+",\"status\":"+json(o.status())+",\"replay\":"+o.replayed()+"}",rid);}}
     case "cancel-discharge"->{
      allow(body,"commandId","patientId","reason");
      boolean replay=svc.cancelDischarge(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),text(body,"reason"),now);
      send(x,replay?200:201,"{\"cancelled\":true,\"replay\":"+replay+"}",rid);}
     case "outcome-confirm"->{
      allowSome(body,Set.of("commandId"),Set.of("withoutPayment"));
      var o=svc.confirmOutcome(a,uuid(body.get("commandId")),id,DischargePaymentCheck.Without.of(body.get("withoutPayment")),now);
      send(x,200,"{\"outcomeId\":"+json(o.outcomeId().toString())+",\"status\":"+json(o.status())+",\"replay\":"+o.replayed()+"}",rid);}
     case "outcome-withdraw"->{allow(body);svc.withdrawOutcome(a,id,now);send(x,200,"{\"withdrawn\":true}",rid);}
     case "encounter-consent"->{
      if(read)send(x,200,render(svc.consentStatus(a,id)),rid);
      else{allow(body,"commandId","patientId","decision","basis","evidenceRef");
       boolean replay=svc.recordConsent(a,uuid(body.get("commandId")),id,uuid(body.get("patientId")),text(body,"decision"),text(body,"basis"),text(body,"evidenceRef"),now);
       send(x,replay?200:201,"{\"recorded\":true,\"replay\":"+replay+"}",rid);}}
     case "grants"->{
      if(read)send(x,200,"{\"grants\":"+render(svc.wardGrants(a,id))+"}",rid);
      else{
       if(!body.containsKey("staffId")||!body.containsKey("privilege")||!Set.of("staffId","privilege","validUntil").containsAll(body.keySet()))throw new IllegalArgumentException("fields");
       Instant until=null;
       if(body.containsKey("validUntil")){try{until=Instant.parse(text(body,"validUntil"));}catch(DateTimeParseException e){throw new IllegalArgumentException("validUntil");}}
       UUID g=svc.grantWardPrivilege(a,id,uuid(body.get("staffId")),text(body,"privilege"),until,now);
       send(x,201,"{\"grantId\":"+json(g.toString())+"}",rid);}}
     default->{allow(body);svc.revokeWardPrivilege(a,id,now);send(x,200,"{\"revoked\":true}",rid);}
    }
   }catch(BedOccupancyJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
