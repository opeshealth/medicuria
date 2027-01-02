package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.registration.PatientAttributeService;
import org.medicuria.registration.PatientIdentityJdbc;
import org.medicuria.security.TrustedAccessContext;

/**
 * The doctor's view of the whole registered patient (owner flow 2026-12-09, step 5): identity, age, sex, language, occupation, address, phone and
 * other contacts (emergency contact and next of kin are contact uses the hospital governs), other names and identity documents.
 *   GET /api/v1/triage/consultation-patients/{entryId}                     the patient behind a consultation queue entry
 *   GET /api/v1/triage/consultation-patients/encounter/{encounterId}       the same for a visit, from its latest queue entry
 * Same rule as the doctor's triage read (ConsultationHttpHandler): triage:read; a point the caller is assigned to, or triage:queue; the patient in
 * the caller's verified care scope with current clinical evidence. Anything else answers not_found and discloses nothing.
 * Audited twice: a consultation audit row in the same transaction as the identity read, and the M01 attribute read event for the sealed values.
 * Only identifiers travel in the path; no name, birth date or contact is ever placed in a URL. Answers are no-store.
 * Allergies (M07) and insurance (M20) are separate, separately authorised reads; this answer does not stand in for them.
 */
public final class ConsultationPatientSummaryHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/consultation-patients/(?:("+U+")|encounter/("+U+"))$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}

 private final BearerAdmission bearer;private final Function<TrustedAccessContext,ConsultationJdbc> store;
 private final Function<TrustedAccessContext,ConsultationPatientFacts> facts;private final Function<TrustedAccessContext,PatientAttributeService> attributes;
 private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;private final Clock clock;
 public ConsultationPatientSummaryHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,ConsultationJdbc> store,Function<TrustedAccessContext,ConsultationPatientFacts> facts,
   Function<TrustedAccessContext,PatientAttributeService> attributes,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.facts=Objects.requireNonNull(facts);
  this.attributes=attributes;this.evidence=Objects.requireNonNull(evidence);this.clock=Objects.requireNonNull(clock);
 }

 private static void refuse(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private static boolean mine(TrustedAccessContext a,ConsultationJdbc db,UUID point){
  return db.point(point).filter(p->p.staff().stream().anyMatch(s->s.staffId().equals(a.actorId()))).isPresent();
 }
 private boolean covered(TrustedAccessContext a,UUID patient,Instant now){
  if(!a.permittedPatientIds().contains(patient))return false;
  var proof=evidence.resolve(a,patient,"triage:read",now);
  return proof!=null&&proof.isPresent();
 }

 /** One request: route, headers, bearer, then the patient behind the queue entry. Anything out of scope is not_found. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   var m=uri.getRawPath()==null||uri.getRawFragment()!=null?null:ROUTE.matcher(uri.getRawPath());
   if(m==null||!m.matches()){refuse(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){refuse(x,405,"method_not_allowed",rid);return;}
   if(uri.getRawQuery()!=null){refuse(x,400,"invalid_request",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   try{
    if(!a.capabilities().contains("triage:read"))throw new ConsultationJdbc.Refused("permission_denied");
    var db=store.apply(a);var f=facts.apply(a);
    ConsultationJdbc.Entry e=m.group(1)!=null?db.find(UUID.fromString(m.group(1)))
     :f.latestForEncounter(db,UUID.fromString(m.group(2))).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
    if(!mine(a,db,e.pointId())&&!a.capabilities().contains("triage:queue"))throw new ConsultationJdbc.Refused("permission_denied");
    if(!covered(a,e.patient(),now))throw new ConsultationJdbc.Refused("not_found");
    var person=f.demographics(a,e.entryId(),e.patient(),now).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
    var body=map("patientId",e.patient(),"entryId",e.entryId(),"encounterId",e.encounterId(),"pointNameEn",e.pointNameEn(),"pointNameFr",e.pointNameFr(),"demographics",person);
    attach(body,a,e.patient(),now);
    ClinicalResponse.send(x,200,ConsultationHttpHandler.json(body),rid);
   }catch(ConsultationJdbc.Refused r){
    String code=r.code();
    refuse(x,switch(code){case "permission_denied","forbidden"->403;case "not_found"->404;default->503;},code.equals("forbidden")?"permission_denied":code.equals("permission_denied")||code.equals("not_found")?code:"service_unavailable",rid);
   }
   catch(IllegalArgumentException|SecurityException e){refuse(x,404,"not_found",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }

 /** The sealed M01 attributes, grouped for reading. When the attribute keys are not configured, the status says so and no group is invented. */
 @SuppressWarnings("unchecked")
 private void attach(Map<String,Object> body,TrustedAccessContext a,UUID patient,Instant now){
  List<Map<String,Object>> items;String status;
  if(attributes==null){items=null;status="not_configured";}
  else try{items=attributes.apply(a).forCare(a,patient,now);status="available";}
  catch(RuntimeException r){
   // The identity part stands on its own: a sealed-attribute failure is reported as a status, never as an empty list.
   items=null;String code=r instanceof PatientIdentityJdbc.Refused x?x.code():"";
   status=switch(code){case "attributes_not_configured"->"not_configured";case "outside_care_scope"->"outside_care_scope";default->"unavailable";};
  }
  body.put("attributesStatus",status);
  var occupations=new ArrayList<Object>();var addresses=new ArrayList<Object>();var contacts=new ArrayList<Object>();var identifiers=new ArrayList<Object>();var aliases=new ArrayList<Object>();
  if(items!=null)for(var i:items){
   var fields=(Map<String,Object>)i.get("fields");
   switch(String.valueOf(i.get("kind"))){
    case "OCCUPATION"->occupations.add(map("value",fields.get("value"),"recordedAt",i.get("createdAt")));
    case "ADDRESS"->{var ad=new LinkedHashMap<String,Object>(fields);ad.put("recordedAt",i.get("createdAt"));addresses.add(ad);}
    case "CONTACT"->contacts.add(map("use",i.get("code"),"labelEn",i.get("labelEn"),"labelFr",i.get("labelFr"),"value",fields.get("value"),"recordedAt",i.get("createdAt")));
    case "IDENTIFIER"->identifiers.add(map("type",i.get("code"),"labelEn",i.get("labelEn"),"labelFr",i.get("labelFr"),"value",fields.get("value"),"issuer",fields.get("issuer")));
    case "ALIAS"->aliases.add(map("value",fields.get("value")));
    default->{}
   }
  }
  body.put("occupations",items==null?null:occupations);body.put("addresses",items==null?null:addresses);body.put("contacts",items==null?null:contacts);
  body.put("identifiers",items==null?null:identifiers);body.put("aliases",items==null?null:aliases);
 }
}
