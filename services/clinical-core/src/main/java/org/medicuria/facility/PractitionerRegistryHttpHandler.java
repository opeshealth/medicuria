package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 practitioner registry. Scope and actor come only from the verified bearer. Privileges themselves stay on the authority-grants routes.
 *   GET  /api/v1/clinical/practitioners                                  registered practitioners of the facility
 *   POST /api/v1/clinical/practitioners                                  {commandId,practitionerId,displayName,professionCode}   (authority:record or consultation:manage)
 *   GET  /api/v1/clinical/practitioners/{id}                             credentials and privileges with their current status
 *   POST /api/v1/clinical/practitioners/{id}/credentials                 {commandId,credentialCode,issuingBody,number,evidenceRef,validFrom[,validUntil]}
 *   POST /api/v1/clinical/practitioner-credentials/{id}/verification     {outcome:VERIFIED|REJECTED,evidenceRef}   (second person)
 *   POST /api/v1/clinical/practitioner-credentials/{id}/revocation       {reasonCode}   (also closes the privileges that rest on it)
 *   GET  /api/v1/clinical/authority-settings                             may the approved job stand in for a missing entry, and who worked that way
 *   POST /api/v1/clinical/authority-settings                             {commandId,expectedVersion,workByJobAllowed,reasonCode}   (authority:grant or authority:work_by_job)
 *   POST /api/v1/clinical/signing-attestation                            {}   the caller's own current privileges, signed, for at most one minute
 */
public final class PractitionerRegistryHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:(practitioners)|practitioners/("+U+")(/credentials)?|practitioner-credentials/("+U+")/(verification|revocation)|(signing-attestation)|(authority-settings))$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final DiagnosisHttpHandler.ScopedConnections connections;private final Clock clock;private final SigningAttestation attestation;
 public PractitionerRegistryHttpHandler(BearerAdmission bearer,DiagnosisHttpHandler.ScopedConnections connections,Clock clock,SigningAttestation attestation){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.attestation=Objects.requireNonNull(attestation);
 }
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static UUID uuid(Map<String,Object> b,String k){String s=text(b,k);if(!s.matches(U))throw new IllegalArgumentException(k);return UUID.fromString(s);}
 private static Instant time(Map<String,Object> b,String k){try{return Instant.parse(text(b,k)).truncatedTo(java.time.temporal.ChronoUnit.MICROS);}catch(java.time.format.DateTimeParseException e){throw new IllegalArgumentException(k);}}
 private static void only(Map<String,Object> b,Set<String> required,String optional){
  var all=new HashSet<>(required);if(optional!=null)all.add(optional);
  if(!b.keySet().containsAll(required)||!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static int status(String code){
  return switch(code){
   case "permission_denied","self_record_refused","self_grant_refused","second_person_required","forbidden"->403;case "not_found"->404;
   case "command_id_reused","conflict","already_decided","already_revoked","credential_not_verified","no_current_privilege"->409;
   case "invalid_practitioner","invalid_credential","invalid_reason","constraint_violation"->422;
   default->503;
  };
 }
 private static void refuse(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}

 /** The order of the checks matters: path, method, headers, sign-in, body, then the service. Rights are checked in {@link PractitionerRegistryJdbc}. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||uri.getRawFragment()!=null||uri.getRawQuery()!=null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   boolean settings=m.group(7)!=null,list=m.group(1)!=null,detail=m.group(2)!=null&&m.group(3)==null;String method=x.getRequestMethod();
   boolean read="GET".equals(method);
   if(!(read?list||detail||settings:"POST".equals(method)&&!detail)){refuse(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   if(!read&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){refuse(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=Map.of();
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096){refuse(x,400,"invalid_request",rid);return;}
    try{b=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){refuse(x,400,"invalid_request",rid);return;}
   }
   var registry=new PractitionerRegistryJdbc(connections.forActor(a));
   try{
    if(list&&read){ClinicalResponse.send(x,200,"{\"practitioners\":"+AttachmentAuthorityHttpHandler.render(registry.list(a))+"}",rid);return;}
    if(settings){
     if(!read){
      only(b,Set.of("commandId","expectedVersion","workByJobAllowed","reasonCode"),null);
      if(!(b.get("expectedVersion") instanceof Long version)||version<0||!(b.get("workByJobAllowed") instanceof Boolean allowed))throw new IllegalArgumentException("fields");
      ClinicalResponse.send(x,200,AttachmentAuthorityHttpHandler.render(registry.changeWorkByJob(a,uuid(b,"commandId"),version,allowed,text(b,"reasonCode"))),rid);return;
     }
     ClinicalResponse.send(x,200,AttachmentAuthorityHttpHandler.render(registry.workByJob(a)),rid);return;
    }
    if(detail){ClinicalResponse.send(x,200,AttachmentAuthorityHttpHandler.render(registry.details(a,UUID.fromString(m.group(2)))),rid);return;}
    if(m.group(6)!=null){
     only(b,Set.of(),null);
     ClinicalResponse.send(x,200,"{\"attestation\":\""+attestation.issue(a,registry.current(a),clock.instant())+"\"}",rid);return;
    }
    PractitionerRegistryJdbc.Result r;
    if(list){
     only(b,Set.of("commandId","practitionerId","displayName","professionCode"),null);
     r=registry.practitioner(a,uuid(b,"commandId"),new PractitionerRegistryJdbc.Practitioner(uuid(b,"practitionerId"),text(b,"displayName"),text(b,"professionCode")));
    }else if(m.group(2)!=null){
     only(b,Set.of("commandId","credentialCode","issuingBody","number","evidenceRef","validFrom"),"validUntil");
     r=registry.credential(a,uuid(b,"commandId"),new PractitionerRegistryJdbc.Credential(UUID.fromString(m.group(2)),text(b,"credentialCode"),text(b,"issuingBody"),text(b,"number"),
      text(b,"evidenceRef"),time(b,"validFrom"),b.get("validUntil")==null?null:time(b,"validUntil")));
    }else if("verification".equals(m.group(5))){
     only(b,Set.of("outcome","evidenceRef"),null);
     if(!Set.of("VERIFIED","REJECTED").contains(text(b,"outcome")))throw new IllegalArgumentException("outcome");
     r=registry.verify(a,UUID.fromString(m.group(4)),"VERIFIED".equals(text(b,"outcome")),text(b,"evidenceRef"));
    }else{
     only(b,Set.of("reasonCode"),null);
     r=registry.revoke(a,UUID.fromString(m.group(4)),text(b,"reasonCode"));
    }
    ClinicalResponse.send(x,r.replayed()||m.group(4)!=null?200:201,"{\"id\":\""+r.id()+"\",\"replay\":"+r.replayed()+"}",rid);
   }catch(PractitionerRegistryJdbc.Refused r){refuse(x,status(r.code()),r.code(),rid);}
   catch(IllegalArgumentException e){refuse(x,400,"invalid_request",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"unavailable",rid);}
 }
}
