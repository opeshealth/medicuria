package org.medicuria.longitudinal;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.GatedPlacementGuard;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientIdentityJdbc;

/**
 * POST /api/v1/clinical/patients/{patientId}/encounters/{encounterId}/provision creates the empty PLANNED case row that every later encounter command needs.
 * It needs the encounter.provision capability, current access evidence and an active patient in the caller's facility. Scope comes only from the verified bearer,
 * the body must be empty, and a second call for the same encounter answers 409.
 */
public final class EncounterProvisioningHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/patients/("+U+")/encounters/("+U+")/provision$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private final BearerAdmission bearer;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final LongitudinalJdbcProvisioning provisioning;private final GatedPlacementGuard.PatientGate patients;private final Clock clock;

 public EncounterProvisioningHttpHandler(BearerAdmission bearer,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,LongitudinalJdbcProvisioning provisioning,GatedPlacementGuard.PatientGate patients,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.evidence=Objects.requireNonNull(evidence);this.provisioning=Objects.requireNonNull(provisioning);
  this.patients=Objects.requireNonNull(patients);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}

 private static void reply(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}

 /** Opens an empty visit for a patient. The body must be empty. A merged or deceased patient is refused; a patient outside the caller's scope answers 404. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||uri.getRawQuery()!=null||uri.getRawFragment()!=null||!m.matches()){reply(x,404,"not_found",rid);return;}
   if(!x.getRequestMethod().equals("POST")){reply(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){reply(x,400,"invalid_request",rid);return;}
   var len=h.getFirst("Content-Length");
   if(h.containsKey("Content-Type")||(len!=null&&!len.equals("0"))||x.getRequestBody().readNBytes(1).length!=0){reply(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var id=bearer.admit(h,now);
   if(id.isEmpty()){reply(x,401,"authentication_required",rid);return;}
   UUID patient=UUID.fromString(m.group(1)),encounter=UUID.fromString(m.group(2));
   var proof=evidence.resolve(id.get(),patient,"encounter.provision",now);
   if(proof==null||proof.isEmpty()){reply(x,404,"not_found",rid);return;}
   try{patients.requireActive(id.get(),patient);}
   catch(PatientIdentityJdbc.Refused r){
    if(r.code().equals("patient_merged")){reply(x,409,"patient_merged",rid);return;}
    if(r.code().equals("patient_deceased")){reply(x,409,"patient_deceased",rid);return;}
    if(r.code().equals("unavailable")){reply(x,503,"unavailable",rid);return;}
    reply(x,404,"not_found",rid);return;
   }
   try{
    provisioning.initialize(id.get(),proof.get(),new ClinicalCaseCore.Scope(id.get().tenantId(),id.get().facilityId(),patient,encounter),now);
    ClinicalResponse.send(x,201,"{\"provisioned\":true}",rid);
   }catch(SecurityException e){reply(x,404,"not_found",rid);}
    catch(IllegalStateException e){reply(x,409,"state_conflict",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);reply(x,503,"unavailable",rid);}
 }
}
