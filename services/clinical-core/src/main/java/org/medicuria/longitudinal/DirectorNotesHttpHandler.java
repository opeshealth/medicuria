package org.medicuria.longitudinal;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.sql.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.persistence.RecordReadAudit;
import org.medicuria.persistence.RecordReasonRequired;
import org.medicuria.registration.api.PatientRecordNumbers;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.triage.api.ArrivalSettingReads;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * The hospital director reads the signed notes of one patient, when the hospital opened this (rule {@code note.director_reads}, closed by default).
 * Reading only: no list of patients, no draft, no confidential note, no command. The patient's consent is asked as for every reader. Each opening writes
 * its own line in the audit log in the transaction of the reading, and the database refuses that line, and so the reading, while the rule is closed (R1453).
 *   GET  /api/v1/clinical/director-notes                                      {"open":true|false}
 *   POST /api/v1/clinical/director-notes       {patientNumber}                the signed notes of the patient's latest visits
 *   POST /api/v1/clinical/director-notes/open  {patientNumber,encounterId,noteId}   one note
 */
@Controller
@RequestMapping({"/api/v1/clinical/director-notes","/api/v1/clinical/director-notes/open"})
public class DirectorNotesHttpHandler {
 public static final String PATH="/api/v1/clinical/director-notes";
 /** The kind of reading in the audit log. */
 public static final String READ=org.medicuria.persistence.ClinicalAuditEntry.DIRECTOR_READ;
 private static final String U="([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
 private static final Pattern BODY=Pattern.compile("^\\{\"patientNumber\":\"([A-Za-z0-9-]{1,40})\"(?:,\"encounterId\":\""+U+"\",\"noteId\":\""+U+"\")?}$");
 public static boolean handles(String path){return PATH.equals(path)||(PATH+"/open").equals(path);}
 /** Whether this controller owns the raw path; the servlet dispatch asks this before the legacy router. */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** The one entry of every method and path above. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is otherwise answered by Spring itself; the endpoint answers it, as it does every other method. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 private final BearerAdmission bearer;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final LongitudinalAuthenticatedGateway notes;private final OrderSearchHttpHandler.ScopedConnections connections;private final Clock clock;
 public DirectorNotesHttpHandler(BearerAdmission bearer,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,ClinicalCaseCore.Persistence cases,
   OrderSearchHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.evidence=Objects.requireNonNull(evidence);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
  // Its own gateway: the rule is asked again inside the reading, and the audit line says that the director read.
  this.notes=new LongitudinalAuthenticatedGateway(Objects.requireNonNull(cases)).readAudit((c,a,patient,operation)->{
   if(!WorkflowRules.on(c,a,WorkflowRule.NOTE_DIRECTOR_READS))throw new SecurityException("closed by the hospital");
   RecordReadAudit.writeForChart(c,a,patient,READ);
  });
 }
 /** Closed unless the rule was read and is on: an outage never opens a record. */
 private boolean open(TrustedAccessContext a)throws SQLException{
  try(Connection c=connections.forActor(a).open()){boolean on=WorkflowRules.on(c,a,WorkflowRule.NOTE_DIRECTOR_READS);c.rollback();return on;}
 }
 private static String q(String s){return LongitudinalHttpHandler.json(s);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID id)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),id);}

 void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   String path=x.getRequestURI().getRawPath(),method=x.getRequestMethod();var h=x.getRequestHeaders();
   if(!handles(path)||x.getRequestURI().getRawQuery()!=null){refuse(x,404,"not_found",rid);return;}
   boolean status=PATH.equals(path)&&"GET".equals(method);
   if(!status&&!"POST".equals(method)){refuse(x,405,"method_not_allowed",rid);return;}
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   if(!a.capabilities().contains(WorkflowRules.DIRECTOR_READER)){refuse(x,403,"forbidden",rid);return;}
   boolean on=open(a);
   if(status){ClinicalResponse.send(x,200,"{\"open\":"+on+"}",rid);return;}
   if(!on){refuse(x,403,"closed_by_hospital",rid);return;}
   byte[] raw=x.getRequestBody().readNBytes(513);
   Matcher m=BODY.matcher(new String(raw,java.nio.charset.StandardCharsets.UTF_8));
   if(raw.length>512||!m.matches()||(m.group(2)!=null)!=path.endsWith("/open")){refuse(x,400,"invalid_request",rid);return;}
   ClinicalResponse.send(x,200,m.group(2)==null?list(a,m.group(1),now):one(a,m.group(1),UUID.fromString(m.group(2)),UUID.fromString(m.group(3)),now),rid);
  }catch(RecordReasonRequired ask){ClinicalResponse.send(x,409,ask.problem(),rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
   catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
 /** The reader for this one patient and nothing else: only the right to read notes, so a confidential note stays closed. */
 private static TrustedAccessContext reader(TrustedAccessContext a,UUID patient){
  return new TrustedAccessContext(a.tenantId(),a.facilityId(),a.actorId(),Set.of("note.read"),Set.of(patient));
 }
 private UUID patient(Connection c,String number)throws SQLException{
  UUID p=PatientRecordNumbers.patientOf(c,number);
  if(p==null)throw new SecurityException("unknown patient");
  return p;
 }
 private String list(TrustedAccessContext a,String number,Instant now)throws SQLException{
  UUID patient;List<UUID> visits=new ArrayList<>();int most;
  try(Connection c=connections.forActor(a).open()){
   patient=patient(c,number);most=ArrivalSettingReads.directorNoteVisits(c);
   try(PreparedStatement s=c.prepareStatement("SELECT encounter_id FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND patient_id=? AND signed_at IS NOT NULL"
     +" GROUP BY encounter_id ORDER BY max(signed_at) DESC,encounter_id LIMIT ?")){
    s.setQueryTimeout(10);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,patient);s.setInt(4,most+1);
    try(ResultSet r=s.executeQuery()){while(r.next())visits.add(r.getObject(1,UUID.class));}
   }
   c.rollback();
  }
  boolean more=visits.size()>most;
  TrustedAccessContext reader=reader(a,patient);
  var proof=evidence.resolve(reader,patient,"note.read",now);
  if(proof==null||proof.isEmpty())throw new SecurityException("no legal basis");
  StringBuilder rows=new StringBuilder();
  for(UUID visit:more?visits.subList(0,most):visits){
   var scope=new ClinicalCaseCore.Scope(a.tenantId(),a.facilityId(),patient,visit);
   for(var n:notes.noteIndex(reader,proof.get(),scope,null,100,now).rows())if(n.signedAt()!=null&&!n.confidential())
    rows.append(rows.isEmpty()?"":",").append("{\"encounterId\":").append(q(visit.toString())).append(",\"noteId\":").append(q(n.id().toString())).append(",\"title\":").append(q(n.title()))
     .append(",\"status\":").append(q(n.status().name())).append(",\"author\":").append(q(n.author().toString())).append(",\"signedAt\":").append(q(n.signedAt().toString())).append('}');
  }
  return "{\"notes\":["+rows+"],\"more\":"+more+"}";
 }
 private String one(TrustedAccessContext a,String number,UUID visit,UUID note,Instant now)throws SQLException{
  UUID patient;
  try(Connection c=connections.forActor(a).open()){patient=patient(c,number);c.rollback();}
  TrustedAccessContext reader=reader(a,patient);
  var proof=evidence.resolve(reader,patient,"note.read",now);
  if(proof==null||proof.isEmpty())throw new SecurityException("no legal basis");
  var n=notes.note(reader,proof.get(),new ClinicalCaseCore.Scope(a.tenantId(),a.facilityId(),patient,visit),note,now);
  if(n.signedAt()==null||n.confidential())throw new SecurityException("not a signed note");
  return "{\"noteId\":"+q(n.id().toString())+",\"title\":"+q(n.title())+",\"status\":"+q(n.status().name())+",\"author\":"+q(n.author().toString())+",\"signedAt\":"+q(n.signedAt().toString())
   +",\"body\":"+q(n.body())+",\"sections\":{"+String.join(",",new TreeMap<>(n.sections()).entrySet().stream().map(e->q(e.getKey())+":"+q(e.getValue())).toList())+"}}";
 }
}
