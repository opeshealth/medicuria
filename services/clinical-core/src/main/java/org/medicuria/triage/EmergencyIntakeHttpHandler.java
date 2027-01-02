package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.registration.RegistrationDraft;

/**
 * M03-S02 emergency intake HTTP adapter (opt-in; production OIDC/DB wiring is the integration lead's). Tenant, facility and actor come ONLY from the verified
 * bearer; any scope header is refused. Required capabilities (checked again by the service): triage:emergency-intake, triage:intake, patient:register, patient:identity-review.
 *   POST /api/v1/triage/emergency-intake
 *        {commandId, arrivalMode, birthInformation[, language, legalName, dateOfBirth, estimatedAgeYears, sex (male|female; absent = not recorded),
 *         companionName[, companionRelationship, companionPhone]]}
 *   or, for a patient already on file: {commandId, arrivalMode, patientId, caseId[, companionName, companionRelationship, companionPhone]}
 *        gated by the patient-scoped access evidence (withEvidence); the case carries intakeKind=EMERGENCY_KNOWN.
 * Creates a PROVISIONAL M01 patient and the M03 case in one transaction. No acuity, priority or disposition exists in this request or response.
 */
public final class EmergencyIntakeHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/triage/emergency-intake";
 private static final Set<String> FIELDS=Set.of("commandId","arrivalMode","birthInformation","language","legalName","dateOfBirth","estimatedAgeYears","sex","companionName","companionRelationship","companionPhone");
 // FIELDS: new PROVISIONAL patient form. KNOWN: patient already on file (separate schema in the contract).
 private static final Set<String> KNOWN=Set.of("commandId","arrivalMode","patientId","caseId","companionName","companionRelationship","companionPhone");
 private static final Set<String> REQUIRED=Set.of("commandId","arrivalMode","birthInformation");
 // language is optional here only: an emergency arrival may not know it. Absent = not recorded (null), never a guess; when present it must be en or fr.
 private final BearerAdmission bearer;private final EmergencyIntakeService service;
 private final PatientRegistryHttpHandler.Posture posture;private final Clock clock;
 public EmergencyIntakeHttpHandler(BearerAdmission bearer,EmergencyIntakeService service,PatientRegistryHttpHandler.Posture posture,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.service=Objects.requireNonNull(service);this.posture=Objects.requireNonNull(posture);this.clock=Objects.requireNonNull(clock);
 }
 private volatile TriageCommandHttpHandler.ClinicalEvidenceSource evidence;
 /** The access-evidence source the triage screens use; without it the known-patient form is refused (404). */
 public EmergencyIntakeHttpHandler withEvidence(TriageCommandHttpHandler.ClinicalEvidenceSource source){this.evidence=Objects.requireNonNull(source);return this;}
 private static void send(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static UUID uuid(Object v){
  if(!(v instanceof String s)||!s.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IllegalArgumentException("uuid");
  return UUID.fromString(s);
 }
 private static String text(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;
 }
 /** One request: route, headers, bearer, body, then the intake service. A retry of the command answers the first patient and case. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawQuery()!=null||uri.getRawFragment()!=null||!PATH.equals(uri.getRawPath())){send(x,404,"not_found",rid);return;}
   if(!"POST".equals(x.getRequestMethod())){send(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,"invalid_request",rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,"not_acceptable",rid);return;}
   var ct=h.get("Content-Type");var len=h.get("Content-Length");
   if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,"unsupported_media_type",rid);return;}
   if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")){send(x,400,"invalid_request",rid);return;}
   if(Integer.parseInt(len.get(0))>4096){send(x,413,"too_large",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,"authentication_required",rid);return;}
   var actor=identity.get();
   if(!actor.capabilities().contains("triage:emergency-intake")){send(x,403,"permission_denied",rid);return;}
   byte[] raw=x.getRequestBody().readNBytes(4097);
   if(raw.length>4096||raw.length!=Integer.parseInt(len.get(0))){send(x,400,"invalid_request",rid);return;}
   try{
    Map<String,Object> body;
    try{body=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){throw new IllegalArgumentException("json");}
    UUID command=uuid(body.get("commandId"));
    if(body.containsKey("patientId")){
     if(!KNOWN.containsAll(body.keySet())||!body.containsKey("caseId")||!body.containsKey("arrivalMode"))throw new IllegalArgumentException("fields");
     UUID patient=uuid(body.get("patientId")),caseId=uuid(body.get("caseId"));
     String kName=text(body,"companionName"),kRel=text(body,"companionRelationship"),kPhone=text(body,"companionPhone");
     if(kName==null&&(kRel!=null||kPhone!=null))throw new IllegalArgumentException("companion");
     var source=evidence;
     var proof=source==null?Optional.<org.medicuria.security.TrustedClinicalAccessEvidence>empty():source.resolve(actor,patient,"triage:intake",now);
     if(proof==null||proof.isEmpty()){send(x,404,"not_found",rid);return;}
     var k=service.intakeKnown(actor,proof.get(),command,caseId,patient,text(body,"arrivalMode"),kName==null?null:new EmergencyIntakeService.Companion(kName,kRel,kPhone),now);
     ClinicalResponse.send(x,k.replay()?200:201,"{\"patientId\":\""+k.patientId()+"\",\"caseId\":\""+k.caseId()+"\",\"identityStatus\":\"ON_FILE\",\"stage\":\"ARRIVED\",\"revision\":"+k.revision()
       +",\"eventDigest\":\""+k.eventDigest()+"\",\"replay\":"+k.replay()+"}",rid);
     return;
    }
    if(!FIELDS.containsAll(body.keySet())||!body.keySet().containsAll(REQUIRED))throw new IllegalArgumentException("fields");
    Object age=body.get("estimatedAgeYears");
    if(age!=null&&!(age instanceof Long))throw new IllegalArgumentException("age");
    String dob=text(body,"dateOfBirth");
    var draft=new RegistrationDraft(text(body,"legalName"),dob==null?null:LocalDate.parse(dob),age==null?null:Math.toIntExact((Long)age),
      RegistrationDraft.BirthInformation.valueOf(Objects.requireNonNull(text(body,"birthInformation"))),text(body,"language"),false,
      RegistrationDraft.AdministrativeSex.fromCode(text(body,"sex")));
    String cName=text(body,"companionName"),cRel=text(body,"companionRelationship"),cPhone=text(body,"companionPhone");
    if(cName==null&&(cRel!=null||cPhone!=null))throw new IllegalArgumentException("companion");
    var companion=cName==null?null:new EmergencyIntakeService.Companion(cName,cRel,cPhone);
    String mode=text(body,"arrivalMode");
    var gate=new EmergencyIntakeService.Gate(posture.facilityActive(actor),posture.shiftValid(actor,now),posture.grantsCurrent(actor,now));
    var r=service.intake(actor,gate,command,draft,mode,companion,now);
    ClinicalResponse.send(x,r.replay()?200:201,"{\"patientId\":\""+r.patientId()+"\",\"caseId\":\""+r.caseId()+"\",\"identityStatus\":\"PROVISIONAL\",\"stage\":\"ARRIVED\",\"revision\":"+r.revision()
      +",\"eventDigest\":\""+r.eventDigest()+"\",\"replay\":"+r.replay()+"}",rid);
   }catch(TriagePatientDeceased e){send(x,409,TriagePatientDeceased.CODE,rid);
   }catch(TriageCommandConflict e){send(x,409,"state_conflict",rid);
   }catch(SecurityException e){
    if(e.getMessage()!=null&&e.getMessage().startsWith("idempotency key reused"))send(x,409,"command_id_reused",rid);
    else send(x,403,"permission_denied",rid);
   }catch(IllegalArgumentException|NullPointerException|java.time.DateTimeException|ArithmeticException e){send(x,400,"invalid_request",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,"unavailable",rid);}
 }
}
