package org.medicuria.facility;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * Doctor death-confirmation HTTP adapter (drawn in 2-doctor.html "Death record"): POST records the signed
 * confirmation (ticks, causes, manner, family, named witness) and frees the encounter's bed in the same
 * transaction (AdtWorkflowJdbc.confirmDeath). Scope comes only from the verified bearer; bodies are closed
 * JSON. Contract: contracts/openapi/medicuria-clinical-death-confirmations-v1.json. Mounted at
 * /api/v1/clinical/death-confirmations. No witness PIN is taken or stored: the witness confirms in person.
 */
@Controller
@RequestMapping({"/api/v1/clinical/death-confirmations","/api/v1/clinical/death-confirmations/**"})
public final class DeathConfirmationHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return rawPath!=null&&rawPath.startsWith("/api/v1/clinical/death-confirmations");}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 private static final String PATH="/api/v1/clinical/death-confirmations";
 /** GET: the bodies sent to the mortuary (V1164), read by the mortuary with its own right; no cause of death. */
 private static final String TO_MORTUARY=PATH+"/sent-to-mortuary";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private final BearerAdmission bearer;
 private final BedOccupancyHttpHandler.ScopedConnections connections;
 private final Clock clock;
 private final EncounterAdmissionGateway gateway;
 private final GatedPlacementGuard.PatientGate patients;
 public DeathConfirmationHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock,EncounterAdmissionGateway gateway,GatedPlacementGuard.PatientGate patients){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);
  this.clock=Objects.requireNonNull(clock);this.gateway=Objects.requireNonNull(gateway);
  this.patients=Objects.requireNonNull(patients,"patient gate required");
 }
 /** POST: the declaration at the civil registry and the codes of the causes of one signed death (V1330). */
 private static final java.util.regex.Pattern CIVIL=java.util.regex.Pattern.compile("^/api/v1/clinical/death-confirmations/("+U+")/civil-registration$");
 /** GET ?year=2026: one calendar year of the hospital. Without it, the last 90 days. */
 private static final java.util.regex.Pattern YEAR=java.util.regex.Pattern.compile("year=((?:19|20)[0-9]{2})");
 /** The most rows one answer of the register holds; {@code truncated} says when there are more. */
 private static final int REGISTER_ROWS=2000;
 private volatile FacilityZone zone=FacilityZone.fixed(java.time.ZoneOffset.UTC);
 /** The hospital's time zone: a register year starts and ends at its midnight. */
 public DeathConfirmationHttpHandler inZone(FacilityZone z){this.zone=Objects.requireNonNull(z);return this;}
 private volatile org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 /** What ends with a stay: the medicine orders and the visit. */
 public DeathConfirmationHttpHandler withStayEnding(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 private static boolean optBool(Map<String,Object> b,String k){return b.get(k)==null?false:bool(b,k);}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;
   case "not_found"->404;
   case "command_id_reused","death_already_recorded","encounter_closed","patient_merged","encounter_unverified","encounter_patient_mismatch","stale_revision"->409;
   case "invalid_death_confirmation","invalid_civil_registration","constraint_violation"->422;
   default->503;
  };
 }
 private static void send(ClinicalExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String json(String s){
  if(s==null)return "null";
  StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }

 private static String civil(AdtWorkflowJdbc.CivilRegistration v){
  return v==null?"null":"{\"revision\":"+v.revision()+",\"declaredOn\":"+json(v.declaredOn()==null?null:v.declaredOn().toString())+",\"actNumber\":"+json(v.actNumber())+",\"registryOffice\":"+json(v.registryOffice())
   +",\"codeDirect\":"+json(v.codeDirect())+",\"codeDueTo\":"+json(v.codeDueTo())+",\"codeUnderlying\":"+json(v.codeUnderlying())+"}";
 }
 /** GET: the deaths register, or with {@code mortuary} the bodies sent to the mortuary: the last 90 days or one year, newest first; patients outside the reader's coverage are counted in notShown, never listed. */
 private void register(ClinicalExchange x,UUID rid,boolean mortuary,Integer year)throws IOException{
  var h=x.getRequestHeaders();
  for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
   if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
  Instant now=clock.instant();
  Optional<TrustedAccessContext> identity=bearer.admit(h,now);
  if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
  var a=identity.get();
  Instant since=now.minus(java.time.Duration.ofDays(90));
  try{
   if(mortuary){
    var j=new StringJoiner(",","[","]");int hidden=0;
    for(var r:new AdtWorkflowJdbc(connections.forActor(a),gateway,patients).sentToMortuary(a,since)){
     if(!a.permittedPatientIds().contains(r.patientId())){hidden++;continue;}
     j.add("{\"confirmationId\":"+json(r.confirmationId().toString())+",\"patientId\":"+json(r.patientId().toString())
      +",\"recordNumber\":"+json(r.patientNumber())+",\"sex\":"+json(r.administrativeSex())+",\"ward\":"+json(r.ward())
      +",\"confirmedAt\":"+json(r.confirmedAt().toString())+",\"belongingsListed\":"+r.belongingsListed()+"}");
    }
    send(x,200,"{\"items\":"+j+",\"notShown\":"+hidden+"}",rid);return;
   }
   var z=zone.of(a);
   if(year!=null)since=java.time.LocalDate.of(year,1,1).atStartOfDay(z).toInstant();
   Instant until=java.time.LocalDate.of((year!=null?year:java.time.LocalDate.ofInstant(now,z).getYear())+1,1,1).atStartOfDay(z).toInstant();
   var rows=new AdtWorkflowJdbc(connections.forActor(a),gateway,patients).deathRegister(a,since,until,REGISTER_ROWS+1);
   boolean truncated=rows.size()>REGISTER_ROWS;if(truncated)rows=rows.subList(0,REGISTER_ROWS);
   var j=new StringJoiner(",","[","]");int hidden=0;
   for(var r:rows){
    if(!a.permittedPatientIds().contains(r.patientId())){hidden++;continue;}
    j.add("{\"confirmationId\":"+json(r.confirmationId().toString())+",\"patientId\":"+json(r.patientId().toString())+",\"encounterId\":"+json(r.encounterId().toString())
     +",\"confirmedBy\":"+json(r.confirmedBy().toString())+",\"confirmedAt\":"+json(r.confirmedAt().toString())+",\"causeDirect\":"+json(r.causeDirect())+",\"causeDueTo\":"+json(r.causeDueTo())+",\"causeUnderlying\":"+json(r.causeUnderlying())+",\"manner\":"+json(r.manner())
     +",\"corrected\":"+r.corrected()+",\"civil\":"+civil(r.civil())+"}");
   }
   send(x,200,"{\"items\":"+j+",\"notShown\":"+hidden+",\"truncated\":"+truncated+"}",rid);
  }catch(BedOccupancyJdbc.Refused rf){int st=statusFor(rf.code());send(x,st,ClinicalResponse.problem(st,rf.code()),rid);}
 }

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   String query=uri.getRawQuery();var year=query==null?null:YEAR.matcher(query);var registration=uri.getRawPath()==null?null:CIVIL.matcher(uri.getRawPath());
   boolean isCivil=registration!=null&&registration.matches();
   boolean byYear=year!=null&&year.matches()&&PATH.equals(uri.getRawPath())&&"GET".equals(x.getRequestMethod());
   if(uri.getRawFragment()!=null||(query!=null&&!byYear)||uri.getRawPath()==null||!(isCivil||PATH.equals(uri.getRawPath())||TO_MORTUARY.equals(uri.getRawPath()))){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean mortuary=TO_MORTUARY.equals(uri.getRawPath());
   if(!isCivil&&"GET".equals(x.getRequestMethod())){register(x,rid,mortuary,byYear?Integer.valueOf(year.group(1)):null);return;}
   if(mortuary||!"POST".equals(x.getRequestMethod())){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   var ct=h.get("Content-Type");var len=h.get("Content-Length");
   if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
   if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")||Integer.parseInt(len.get(0))>8192){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   var a=identity.get();
   byte[] raw=x.getRequestBody().readNBytes(8193);
   if(raw.length>8192||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Map<String,Object> body;
   try{body=StrictJson.parse(raw,20,1000);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   try{
    if(isCivil){
     allow(body,Set.of("commandId","expectedRevision"),Set.of("declaredOn","actNumber","registryOffice","codeDirect","codeDueTo","codeUnderlying"));
     if(!(body.get("expectedRevision") instanceof Long seen)||seen<0||seen>1_000_000)throw new IllegalArgumentException("expectedRevision");
     String day=optText(body,"declaredOn");java.time.LocalDate declared=null;
     if(day!=null)try{declared=java.time.LocalDate.parse(day);}catch(java.time.format.DateTimeParseException e){throw new IllegalArgumentException("declaredOn");}
     var saved=new AdtWorkflowJdbc(connections.forActor(a),gateway,patients).registerDeath(a,uuid(body.get("commandId")),UUID.fromString(registration.group(1)),
      new AdtWorkflowJdbc.CivilRegistration(seen,declared,optText(body,"actNumber"),optText(body,"registryOffice"),optText(body,"codeDirect"),optText(body,"codeDueTo"),optText(body,"codeUnderlying")),
      java.time.LocalDate.ofInstant(now,zone.of(a)),now);
     send(x,200,"{\"civil\":"+civil(saved)+"}",rid);return;
    }
    allow(body,Set.of("commandId","patientId","encounterId","identityConfirmed","examined","noSignsOfLife","causeDirect","manner","witnessName"),
     Set.of("causeDueTo","causeUnderlying","familyTold","familyNextSteps","sentToMortuary","belongingsListed"));
    var svc=new AdtWorkflowJdbc(connections.forActor(a),gateway,patients).stay(stay);
    var req=new AdtWorkflowJdbc.DeathRequest(
     uuid(body.get("patientId")),uuid(body.get("encounterId")),
     bool(body,"identityConfirmed"),bool(body,"examined"),bool(body,"noSignsOfLife"),
     text(body,"causeDirect"),optText(body,"causeDueTo"),optText(body,"causeUnderlying"),
     text(body,"manner"),optBool(body,"familyTold"),optText(body,"familyNextSteps"),text(body,"witnessName"),
     optBool(body,"sentToMortuary"),optBool(body,"belongingsListed"));
    var r=svc.confirmDeath(a,uuid(body.get("commandId")),req,now);
    send(x,r.replayed()?200:201,"{\"confirmationId\":"+json(r.confirmationId().toString())+",\"encounterId\":"+json(r.encounterId().toString())+",\"status\":"+json(r.status())+",\"replay\":"+r.replayed()+"}",rid);
   }catch(BedOccupancyJdbc.Refused rf){
    int st=statusFor(rf.code());send(x,st,ClinicalResponse.problem(st,rf.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
