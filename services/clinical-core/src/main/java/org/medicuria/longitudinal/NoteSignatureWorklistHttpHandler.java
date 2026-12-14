package org.medicuria.longitudinal;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.sql.*;
import java.time.Clock;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;

/**
 * GET /api/v1/clinical/notes/awaiting-signature[?page=&size=] for the staff role home (M05). Requires note.read and returns only notes that wait for the signed-in
 * clinician (a READY note they authored, or a SIGNED note they must co-sign), for patients in their care scope, in their facility. An empty scope is an empty list.
 * Identifiers, kind and time only: the note itself is opened through the encounter's note routes, under their own authorization.
 */
public final class NoteSignatureWorklistHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/clinical/notes/awaiting-signature";
 private static final Pattern QUERY=Pattern.compile("^(?:page=(0|[1-9][0-9]{0,3})(?:&size=([1-9][0-9]?|100))?|size=([1-9][0-9]?|100))$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;

 public NoteSignatureWorklistHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return PATH.equals(rawPath);}
 private static void problem(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static String page(StringBuilder items,int page,int size,long total){return "{\"items\":["+items+"],\"page\":"+page+",\"size\":"+size+",\"total\":"+total+"}";}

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
   String where=signedToday
    ?" FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND signer_id=? AND signed_at IS NOT NULL AND signed_at>=date_trunc('day',now()) AND patient_id=ANY(?)"
    :" FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND awaiting_actor=? AND patient_id=ANY(?)";
   var items=new StringBuilder();long total;
   try(Connection c=connections.forActor(actor).open()){
    Array scope=c.createArrayOf("uuid",actor.permittedPatientIds().toArray());
    try(PreparedStatement p=c.prepareStatement("SELECT count(*)"+where)){
     p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setArray(4,scope);
     try(ResultSet r=p.executeQuery()){r.next();total=r.getLong(1);}
    }
    try(PreparedStatement p=c.prepareStatement("SELECT patient_id,encounter_id,note_id,kind,updated_at,signed_at"+where+(signedToday?" ORDER BY signed_at DESC,note_id":" ORDER BY updated_at,note_id")+" LIMIT ? OFFSET ?")){
     p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setArray(4,scope);p.setInt(5,size);p.setLong(6,(long)page*size);
     try(ResultSet r=p.executeQuery()){
      int n=0;
      while(r.next()){
       if(n++>0)items.append(',');
       items.append("{\"patientId\":\"").append(r.getString(1)).append("\",\"encounterId\":\"").append(r.getString(2)).append("\",\"noteId\":\"").append(r.getString(3))
            .append("\",\"kind\":\"").append(signedToday?"SIGNED":r.getString(4)).append("\",\"since\":\"").append(r.getTimestamp(5).toInstant()).append("\"")
             .append(signedToday&&r.getTimestamp(6)!=null?",\"signedAt\":\""+r.getTimestamp(6).toInstant()+"\"":"").append("}");
      }
     }
    }
    c.rollback();
   }
   ClinicalResponse.send(x,200,page(items,page,size,total),rid);
  }catch(SQLException|RuntimeException e){problem(x,503,"unavailable",rid);}
 }
}
