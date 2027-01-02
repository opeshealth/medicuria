package org.medicuria.longitudinal;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.sql.*;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;

/**
 * GET /api/v1/clinical/notes/awaiting-signature[?page=&size=] for the staff role home (M05). Requires note.read and returns only notes that wait for the signed-in
 * clinician (a READY note they authored, or a SIGNED note they must co-sign), for patients in their care scope, in their facility. An empty scope is an empty list.
 * scope=signed-today lists the notes this clinician signed today, with the diagnoses of the visit (null without diagnosis:read).
 * Identifiers, kind and time only otherwise: the note itself is opened through the encounter's note routes, under their own authorization.
 *
 * V1177 adds two lists on the same path, for "Clinical documents" and "My reports" (2-doctor.html):
 *  - scope=mine[&state=draft|signed][&from=&to=][&page=&size=]: every note the signed-in clinician wrote, drafts included, newest first, with its
 *    document number, its state and the totals of the whole list (all, draft, signed), so a page never passes for the whole;
 *  - scope=numbers&patient=[&page=&size=]: the document number of each note of ONE patient of the caller's care scope.
 * Both stay inside the caller's facility and care scope and send no title and no text: titles stay in the encrypted case.
 */
public final class NoteSignatureWorklistHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/clinical/notes/awaiting-signature";
 private static final Pattern QUERY=Pattern.compile("^(?:page=(0|[1-9][0-9]{0,3})(?:&size=([1-9][0-9]?|100))?|size=([1-9][0-9]?|100))$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 /** The states of a note that is not signed yet, and of one that is (AMENDED: a later note corrects it). */
 private static final String DRAFTS="('DRAFT','REVIEW','READY')",SIGNED="('SIGNED','AMENDED')";
 /** A row written before V513 has no status: a note waiting for its author is READY, one waiting for a co-signature is SIGNED. */
 private static final String STATE="COALESCE(status,CASE kind WHEN 'SIGN' THEN 'READY' WHEN 'COSIGN' THEN 'SIGNED' END)";
 /** When the note was first kept; for a row older than V1177, when it was signed or last changed. */
 private static final String WRITTEN="COALESCE(first_written_at,signed_at,updated_at)";
 private static final Pattern PAGE=Pattern.compile("0|[1-9][0-9]{0,3}"),SIZE=Pattern.compile("[1-9][0-9]?|100"),ID=Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;

 public NoteSignatureWorklistHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return PATH.equals(rawPath);}
 private static void problem(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static String page(StringBuilder items,int page,int size,long total){return "{\"items\":["+items+"],\"page\":"+page+",\"size\":"+size+",\"total\":"+total+"}";}

 /** The order of the checks matters: address, method, headers, query, sign-in, right, then the read. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(!PATH.equals(uri.getRawPath())||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   int page=0,size=25;
   boolean signedToday=false;
   if(uri.getRawQuery()!=null){
    String raw=uri.getRawQuery();
    // V1177: the writer's own documents, and the document numbers of one patient
    if(raw.startsWith("scope=mine")||raw.startsWith("scope=numbers")){documents(x,h,raw,rid);return;}
    // V513: scope=signed-today lists the notes THIS clinician signed today (signer_id and signed_at on the index, written in
    // the same transaction as the signature) instead of the notes awaiting them. Page and size keep their strict shapes.
    if(raw.equals("scope=signed-today")||raw.startsWith("scope=signed-today&")){signedToday=true;raw=raw.substring("scope=signed-today".length());if(raw.startsWith("&"))raw=raw.substring(1);}
    if(!raw.isEmpty()){
     var q=QUERY.matcher(raw);
     if(!q.matches()){problem(x,400,"invalid_request",rid);return;}
     if(q.group(1)!=null)page=Integer.parseInt(q.group(1));
     String sz=q.group(2)!=null?q.group(2):q.group(3);if(sz!=null)size=Integer.parseInt(sz);
    }
   }
   var id=bearer.admit(h,clock.instant());
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   var actor=id.get();
   if(!actor.capabilities().contains("note.read")){problem(x,403,"forbidden",rid);return;}
   if(actor.permittedPatientIds().isEmpty()){ClinicalResponse.send(x,200,page(new StringBuilder(),page,size,0),rid);return;}
   // "Signed today" starts at midnight at the hospital, not at midnight UTC.
   var zone=org.medicuria.safety.HospitalDay.zone(actor);
   var dayStart=java.time.OffsetDateTime.ofInstant(clock.instant().atZone(zone).toLocalDate().atStartOfDay(zone).toInstant(),java.time.ZoneOffset.UTC);
   String where=signedToday
    ?" FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND signer_id=? AND signed_at IS NOT NULL AND "+org.medicuria.registration.api.PatientScopeSql.permitted("note_signature_worklist_index.patient_id",actor.permittedPatientIds())+" AND signed_at>=?"
    :" FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND awaiting_actor=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("note_signature_worklist_index.patient_id",actor.permittedPatientIds());
   var items=new StringBuilder();long total;
   var visits=new ArrayList<UUID>();var rows=new ArrayList<String>();
   try(Connection c=connections.forActor(actor).open()){
    Array scope=org.medicuria.registration.api.PatientScopeSql.listed(c,actor.permittedPatientIds());
    try(PreparedStatement p=c.prepareStatement("SELECT count(*)"+where)){
     p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setArray(4,scope);if(signedToday)p.setObject(5,dayStart);
     try(ResultSet r=p.executeQuery()){r.next();total=r.getLong(1);}
    }
    try(PreparedStatement p=c.prepareStatement("SELECT patient_id,encounter_id,note_id,kind,updated_at,signed_at"+where+(signedToday?" ORDER BY signed_at DESC,note_id":" ORDER BY updated_at,note_id")+" LIMIT ? OFFSET ?")){
     p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setArray(4,scope);int n=5;if(signedToday)p.setObject(n++,dayStart);p.setInt(n++,size);p.setLong(n,(long)page*size);
     try(ResultSet r=p.executeQuery()){
      while(r.next()){
       visits.add(r.getObject(2,UUID.class));
       rows.add("{\"patientId\":\""+r.getString(1)+"\",\"encounterId\":\""+r.getString(2)+"\",\"noteId\":\""+r.getString(3)
            +"\",\"kind\":\""+(signedToday?"SIGNED":r.getString(4))+"\",\"since\":\""+r.getTimestamp(5).toInstant()+"\""
            +(signedToday&&r.getTimestamp(6)!=null?",\"signedAt\":\""+r.getTimestamp(6).toInstant()+"\"":""));
      }
     }
    }
    // What was signed today also says the diagnosis of the visit; null when this caller may not read diagnoses, an empty list when none is recorded.
    var diagnoses=signedToday?ConsultationHistoryReads.diagnoses(c,actor,visits):null;
    for(int i=0;i<rows.size();i++){
     if(i>0)items.append(',');
     items.append(rows.get(i));
     if(signedToday)items.append(",\"diagnoses\":").append(diagnoses==null?"null":diagnoses.getOrDefault(visits.get(i),"[]"));
     items.append('}');
    }
    c.rollback();
   }
   ClinicalResponse.send(x,200,page(items,page,size,total),rid);
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }

 /** The parameters of the two V1177 lists: each at most once, each well formed; anything else is null and answered 400. */
 private static Map<String,String> parameters(String raw){
  Map<String,String> q=new HashMap<>();
  for(String part:raw.split("&",-1)){
   int eq=part.indexOf('=');
   if(eq<1||q.putIfAbsent(part.substring(0,eq),part.substring(eq+1))!=null)return null;
  }
  boolean mine="mine".equals(q.get("scope")),numbers="numbers".equals(q.get("scope"));
  if(!mine&&!numbers)return null;
  if(!(mine?Set.of("scope","state","from","to","page","size"):Set.of("scope","patient","page","size")).containsAll(q.keySet()))return null;
  if(!PAGE.matcher(q.getOrDefault("page","0")).matches()||!SIZE.matcher(q.getOrDefault("size","25")).matches())return null;
  if(mine&&!Set.of("all","draft","signed").contains(q.getOrDefault("state","all")))return null;
  if(numbers&&!ID.matcher(q.getOrDefault("patient","")).matches())return null;
  try{for(String k:List.of("from","to"))if(q.containsKey(k))Instant.parse(q.get(k));}catch(DateTimeParseException e){return null;}
  return q;
 }

 /** The writer's own documents, or the document numbers of one patient. Needs note.read. */
 private void documents(HttpExchange x,com.sun.net.httpserver.Headers h,String raw,UUID rid)throws IOException,SQLException{
  Map<String,String> q=parameters(raw);
  if(q==null){problem(x,400,"invalid_request",rid);return;}
  var id=bearer.admit(h,clock.instant());
  if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
  var actor=id.get();
  if(!actor.capabilities().contains("note.read")){problem(x,403,"forbidden",rid);return;}
  int page=Integer.parseInt(q.getOrDefault("page","0")),size=Integer.parseInt(q.getOrDefault("size","25"));
  boolean mine="mine".equals(q.get("scope"));
  // One patient outside the caller's care scope gives an empty list, exactly like a patient with no note.
  Set<UUID> patients=actor.permittedPatientIds();
  if(!mine){UUID one=UUID.fromString(q.get("patient"));patients=patients.contains(one)?Set.of(one):Set.of();}
  // A row older than V1177 has no author until its case is written again: until then its signer is the person who can be proven.
  List<Object> more=new ArrayList<>();
  String base=" FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("note_signature_worklist_index.patient_id",patients);
  if(mine){
   base+=" AND (author_id=? OR (author_id IS NULL AND signer_id=?))";more.add(actor.actorId());more.add(actor.actorId());
   if(q.containsKey("from")){base+=" AND "+WRITTEN+">=?";more.add(Timestamp.from(Instant.parse(q.get("from"))));}
   if(q.containsKey("to")){base+=" AND "+WRITTEN+"<?";more.add(Timestamp.from(Instant.parse(q.get("to"))));}
  }
  String wanted=q.getOrDefault("state","all");
  String state=wanted.equals("draft")?" AND "+STATE+" IN "+DRAFTS:wanted.equals("signed")?" AND "+STATE+" IN "+SIGNED:"";
  long all=0,draft=0,signed=0;var items=new StringBuilder();
  if(!patients.isEmpty())try(Connection c=connections.forActor(actor).open()){
   Array scope=org.medicuria.registration.api.PatientScopeSql.listed(c,patients);
   try(PreparedStatement p=c.prepareStatement("SELECT count(*),count(*) FILTER (WHERE "+STATE+" IN "+DRAFTS+"),count(*) FILTER (WHERE "+STATE+" IN "+SIGNED+")"+base)){
    bind(p,actor.tenantId(),actor.facilityId(),scope,more);
    try(ResultSet r=p.executeQuery()){r.next();all=r.getLong(1);draft=r.getLong(2);signed=r.getLong(3);}
   }
   try(PreparedStatement p=c.prepareStatement("SELECT patient_id,encounter_id,note_id,"+STATE+",document_number,"+WRITTEN+",signed_at"+base+state+" ORDER BY "+WRITTEN+" DESC,note_id LIMIT ? OFFSET ?")){
    int n=bind(p,actor.tenantId(),actor.facilityId(),scope,more);p.setInt(n,size);p.setLong(n+1,(long)page*size);
    try(ResultSet r=p.executeQuery()){
     while(r.next()){
      if(items.length()>0)items.append(',');
      String status=r.getString(4);Timestamp at=r.getTimestamp(7);
      items.append("{\"patientId\":\"").append(r.getString(1)).append("\",\"encounterId\":\"").append(r.getString(2)).append("\",\"noteId\":\"").append(r.getString(3))
       .append("\",\"status\":").append(status==null?"null":"\""+status+"\"").append(",\"documentNumber\":").append(r.getLong(5))
       .append(",\"writtenAt\":\"").append(r.getTimestamp(6).toInstant()).append("\",\"signedAt\":").append(at==null?"null":"\""+at.toInstant()+"\"").append('}');
     }
    }
   }
   c.rollback();
  }
  long total=wanted.equals("draft")?draft:wanted.equals("signed")?signed:all;
  String body=page(items,page,size,total);
  ClinicalResponse.send(x,200,body.substring(0,body.length()-1)+",\"counts\":{\"all\":"+all+",\"draft\":"+draft+",\"signed\":"+signed+"}}",rid);
 }
 /** Binds the shared part of both statements; returns the next free position. */
 private static int bind(PreparedStatement p,UUID tenant,UUID facility,Array scope,List<Object> more)throws SQLException{
  p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setArray(3,scope);
  int n=4;
  for(Object v:more){if(v instanceof Timestamp t)p.setTimestamp(n++,t);else p.setObject(n++,v);}
  return n;
 }
}
