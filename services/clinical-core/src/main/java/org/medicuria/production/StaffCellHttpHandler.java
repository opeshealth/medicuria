package org.medicuria.production;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.sql.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/**
 * The verified-staff read boundary the web tier's clinical-cell BFF calls:
 *   GET  /api/v1/security/session                 the actor, scope and capabilities the bearer resolves to
 *   GET  /api/v1/facility/context                 the active facility of the verified actor
 *   GET  /api/v1/patients/{id}                    identity status and revision only
 *   POST /api/v1/security/patient-disclosure      a fresh, exact M32 decision for one patient and resource
 *   POST /api/v1/security/encounter-disclosure    the same for one encounter
 * All scope comes from the verified bearer and forced RLS. A disclosure is decided only by the M32 port: with no provider configured every request is refused,
 * and scope members in the body must equal the verified actor. Disclosure answers are not cached and last at most 60 seconds. PHI is never returned here.
 */
public final class StaffCellHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern PATIENT=Pattern.compile("^/api/v1/patients/("+U+")$");
 private static final String SESSION="/api/v1/security/session",FACILITY="/api/v1/facility/context",PATIENT_DISCLOSURE="/api/v1/security/patient-disclosure",ENCOUNTER_DISCLOSURE="/api/v1/security/encounter-disclosure";
 private static final Set<String> PATIENT_RESOURCES=Set.of("patient.demographics","encounter.summary","observation.read","note.read");
 private static final Set<String> ENCOUNTER_RESOURCES=Set.of("encounter.summary","encounter.audit","note.read","observation.read");
 private static final Set<String> PATIENT_KEYS=Set.of("actorId","tenantId","facilityId","patientId","resource","purpose");
 private static final Set<String> ENCOUNTER_KEYS=Set.of("actorId","tenantId","facilityId","patientId","encounterId","resource","purpose");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private static final int MAX_BODY=2048;
 private static final long MAX_DECISION_SECONDS=55;

 private final BearerAdmission bearer;private final DataSource clinical;private final ConsentEvidencePort consent;private final Clock clock;
 public StaffCellHttpHandler(BearerAdmission bearer,DataSource clinical,ConsentEvidencePort consent,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.clinical=Objects.requireNonNull(clinical);this.consent=Objects.requireNonNull(consent);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String p){return p!=null&&(p.equals(SESSION)||p.equals(FACILITY)||p.equals(PATIENT_DISCLOSURE)||p.equals(ENCOUNTER_DISCLOSURE)||PATIENT.matcher(p).matches());}

 private static void fail(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static String quote(String s){return "\""+s+"\"";}

 private Connection scoped(TrustedAccessContext a)throws SQLException{
  Connection c=clinical.getConnection();
  try{c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}
  catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw e;}
 }
 private Optional<Long> facilityRevision(TrustedAccessContext a)throws SQLException{
  try(Connection c=scoped(a);PreparedStatement s=c.prepareStatement("SELECT revision FROM hospital_facilities WHERE tenant_id=? AND facility_id=? AND facility_status='ACTIVE'")){
   try{
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){return r.next()?Optional.of(r.getLong(1)):Optional.empty();}
   }finally{c.rollback();}
  }
 }
 private record PatientRow(String status,long revision){}
 private Optional<PatientRow> patient(TrustedAccessContext a,UUID id)throws SQLException{
  try(Connection c=scoped(a);PreparedStatement s=c.prepareStatement("SELECT identity_status,revision FROM patient_master_index WHERE tenant_id=? AND patient_id=? AND home_facility_id=?")){
   try{
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,id);s.setObject(3,a.facilityId());
    try(ResultSet r=s.executeQuery()){return r.next()?Optional.of(new PatientRow(r.getString(1).toLowerCase(Locale.ROOT),r.getLong(2))):Optional.empty();}
   }finally{c.rollback();}
  }
 }
 /** The encounter must be this patient's, read under the case policy (tenant, facility, patient and encounter scope), so a foreign pair is simply not visible. */
 private boolean encounterBelongs(TrustedAccessContext a,UUID patient,UUID encounter)throws SQLException{
  try(Connection c=scoped(a)){
   try{
    try(PreparedStatement b=c.prepareStatement("SELECT set_config('app.patient_id',?,true),set_config('app.encounter_id',?,true)")){b.setQueryTimeout(5);b.setString(1,patient.toString());b.setString(2,encounter.toString());try(ResultSet r=b.executeQuery()){if(!r.next())return false;}}
    try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM medicuria_longitudinal_cases_quarantine WHERE tenant_id=? AND facility_id=? AND patient_id=? AND encounter_id=?")){
     s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,patient);s.setObject(4,encounter);
     try(ResultSet r=s.executeQuery()){return r.next();}
    }
   }finally{c.rollback();}
  }
 }
 private static String text(Map<String,Object> body,String key){return body.get(key) instanceof String s?s:"";}

 /** Answers one disclosure question. Every refusal is the same not_found, so nobody learns whether a patient or a consent exists. */
 private void disclose(HttpExchange x,TrustedAccessContext a,boolean encounter,Instant now,UUID rid)throws IOException,SQLException{
  var len=x.getRequestHeaders().getFirst("Content-Length");
  if(len==null||!len.matches("[0-9]{1,5}")||Integer.parseInt(len)>MAX_BODY){fail(x,400,"invalid_request",rid);return;}
  Map<String,Object> body;
  try{body=PatientRegistryHttpHandler.parse(x.getRequestBody().readNBytes(MAX_BODY+1));}catch(RuntimeException e){fail(x,400,"invalid_request",rid);return;}
  if(!body.keySet().equals(encounter?ENCOUNTER_KEYS:PATIENT_KEYS)||!"TREATMENT".equals(body.get("purpose"))){fail(x,400,"invalid_request",rid);return;}
  String resource=text(body,"resource");
  if(!(encounter?ENCOUNTER_RESOURCES:PATIENT_RESOURCES).contains(resource)||!text(body,"patientId").matches(U)||(encounter&&!text(body,"encounterId").matches(U))){fail(x,400,"invalid_request",rid);return;}
  if(!a.actorId().toString().equals(body.get("actorId"))||!a.tenantId().toString().equals(body.get("tenantId"))||!a.facilityId().toString().equals(body.get("facilityId"))){fail(x,404,"not_found",rid);return;}
  UUID patientId=UUID.fromString(text(body,"patientId"));
  if(!a.permittedPatientIds().contains(patientId)||!a.capabilities().contains("patient:read")){fail(x,404,"not_found",rid);return;}
  var row=patient(a,patientId);
  if(row.isEmpty()){fail(x,404,"not_found",rid);return;}
  if(encounter&&!encounterBelongs(a,patientId,UUID.fromString(text(body,"encounterId")))){fail(x,404,"not_found",rid);return;}
  Optional<ConsentEvidencePort.Decision> answer;
  try{answer=consent.evaluate(a,patientId,resource,now);}catch(RuntimeException e){answer=Optional.empty();}
  if(answer==null||answer.isEmpty()){fail(x,404,"not_found",rid);return;}
  var d=answer.get();
  if(!d.consentOrLegalBasisVerified()||!d.purposeApproved()||d.validUntil()==null||!d.validUntil().isAfter(now)){fail(x,404,"not_found",rid);return;}
  Instant cap=now.plusSeconds(MAX_DECISION_SECONDS),until=d.validUntil().isBefore(cap)?d.validUntil():cap;
  StringBuilder out=new StringBuilder("{\"decision\":\"ALLOW\",\"actorId\":").append(quote(a.actorId().toString())).append(",\"tenantId\":").append(quote(a.tenantId().toString()))
   .append(",\"facilityId\":").append(quote(a.facilityId().toString())).append(",\"patientId\":").append(quote(patientId.toString()));
  if(encounter)out.append(",\"encounterId\":").append(quote(text(body,"encounterId")));
  out.append(",\"resource\":").append(quote(resource)).append(",\"revision\":").append(row.get().revision()).append(",\"expiresAt\":").append(until.toEpochMilli()).append('}');
  ClinicalResponse.send(x,200,out.toString(),rid);
 }

 /** One request. Every path needs a verified bearer; the two disclosure paths are POST, the others GET. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();
   if(path==null||uri.getRawQuery()!=null||uri.getRawFragment()!=null||!handles(path)){fail(x,404,"not_found",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){fail(x,400,"invalid_request",rid);return;}
   boolean post=path.equals(PATIENT_DISCLOSURE)||path.equals(ENCOUNTER_DISCLOSURE);
   if(!x.getRequestMethod().equals(post?"POST":"GET")){fail(x,405,"method_not_allowed",rid);return;}
   Instant now=clock.instant();
   var id=bearer.admit(h,now);
   if(id.isEmpty()){fail(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=id.get();
   if(post){disclose(x,a,path.equals(ENCOUNTER_DISCLOSURE),now,rid);return;}
   if(path.equals(SESSION)){
    StringBuilder caps=new StringBuilder();
    for(String c:new TreeSet<>(a.capabilities())){if(caps.length()>0)caps.append(',');caps.append(quote(c));}
    ClinicalResponse.send(x,200,"{\"actorId\":"+quote(a.actorId().toString())+",\"tenantId\":"+quote(a.tenantId().toString())+",\"facilityId\":"+quote(a.facilityId().toString())+",\"capabilities\":["+caps+"]}",rid);return;
   }
   if(path.equals(FACILITY)){
    var revision=facilityRevision(a);
    if(revision.isEmpty()){fail(x,404,"not_found",rid);return;}
    ClinicalResponse.send(x,200,"{\"facilityId\":"+quote(a.facilityId().toString())+",\"revision\":"+revision.get()+"}",rid);return;
   }
   if(!a.capabilities().contains("patient:read")){fail(x,404,"not_found",rid);return;}
   var m=PATIENT.matcher(path);
   if(!m.matches()){fail(x,404,"not_found",rid);return;}
   UUID patientId=UUID.fromString(m.group(1));
   var row=patient(a,patientId);
   if(row.isEmpty()){fail(x,404,"not_found",rid);return;}
   ClinicalResponse.send(x,200,"{\"patientId\":"+quote(patientId.toString())+",\"identityStatus\":"+quote(row.get().status())+",\"revision\":"+row.get().revision()+"}",rid);
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);fail(x,503,"unavailable",rid);}
 }
}
