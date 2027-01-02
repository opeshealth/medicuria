package org.medicuria.longitudinal;

import org.medicuria.registration.api.ChartRecords;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.sql.*;
import java.time.Clock;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.facility.api.StayReads;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.registration.api.PatientRecordNumbers;

/**
 * GET /api/v1/clinical/encounters/worklist[?stage=&after=&limit=&assigned=me&inpatient=true] for M04-S01. chart=true with patient= also gives the visits of the records merged into that patient (REG-01), for reading the chart: patientId is then the record a visit was written on,
 * chartPatientId the one asked for. Screens that write ask without it, so nothing new is written on a closed record. inpatient=true keeps the open stays (in a bed, or admitted and waiting for one). assigned=me (V492) keeps the visits whose responsible clinician
 * or care team includes the verified caller ("My patients"); the caller is never taken from the request. Requires the encounter.worklist capability and returns only encounters of patients
 * in the caller's care scope, so an empty scope is an empty list. The response is identifiers, stage and times: type, department, clinician and the patient's name
 * are not in the index and come from the routes that own them, under their own authorization.
 */
public final class EncounterWorklistHttpHandler implements HttpHandler {
 private static final String PATH="/api/v1/clinical/encounters/worklist";
 private static final Pattern QUERY=Pattern.compile("^(?:(?:stage=(PLANNED|ACTIVE|DISCHARGE_PLANNED|DISCHARGED)|awaiting=(ADMISSION_APPROVAL|TRANSFER_ACCEPTANCE|TRANSFER_MOVE)|after=[0-9a-f-]{36}|patient=[0-9a-f-]{36}|limit=[0-9]{1,3}|assigned=me|inpatient=true|chart=true)(?:&|$))+$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private static final int DEFAULT_LIMIT=50,MAX_LIMIT=200;
 /**
  * An open stay: the visit holds a bed, or its admission was asked for and it still waits for one (the same meaning as the admission waiting list of AdtWorkflowJdbc).
  * A patient whose discharge is signed and who still lies in the bed (waiting for the cashier, for transport) is still the doctor's patient.
  */
 private static final String INPATIENT=" AND (stage='DISCHARGED' AND "+StayReads.inBed("encounter_worklist_index")+" OR stage IN ('ACTIVE','DISCHARGE_PLANNED') AND (admission_awaiting_approval"
   +" OR "+StayReads.inBed("encounter_worklist_index")+" OR "+StayReads.waitingForBed("encounter_worklist_index")+"))";
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;

 public EncounterWorklistHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return PATH.equals(rawPath);}

 private static void problem(HttpExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}

 /** Lists only patients in the caller's care scope and hospital; an empty scope is an empty list. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(!PATH.equals(uri.getRawPath())||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   String stage=null,awaiting=null;UUID after=null,only=null;int limit=DEFAULT_LIMIT;boolean mine=false,inpatient=false,chart=false;
   String q=uri.getRawQuery();
   if(q!=null){
    if(!QUERY.matcher(q).matches()){problem(x,400,"invalid_request",rid);return;}
    Set<String> seen=new HashSet<>();
    for(String part:q.split("&")){
     String k=part.substring(0,part.indexOf('=')),v=part.substring(part.indexOf('=')+1);
     if(!seen.add(k)){problem(x,400,"invalid_request",rid);return;}
     switch(k){
      case "stage"->stage=v;
      case "awaiting"->awaiting=v;
      case "limit"->limit=Integer.parseInt(v);
      case "assigned"->mine=true;
      case "inpatient"->inpatient=true;
      case "chart"->chart=true;
      case "patient"->{
       try{only=UUID.fromString(v);}catch(IllegalArgumentException e){problem(x,400,"invalid_request",rid);return;}
       if(!only.toString().equals(v)){problem(x,400,"invalid_request",rid);return;}
      }
      default->{
       try{after=UUID.fromString(v);}catch(IllegalArgumentException e){problem(x,400,"invalid_request",rid);return;}
       if(!after.toString().equals(v)){problem(x,400,"invalid_request",rid);return;}
      }
     }
    }
    if(chart&&only==null||limit<1||limit>MAX_LIMIT){problem(x,400,"invalid_request",rid);return;}
   }
   var id=bearer.admit(h,clock.instant());
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   var actor=id.get();
   if(!actor.capabilities().contains("encounter.worklist")){problem(x,403,"forbidden",rid);return;}
   if(actor.permittedPatientIds().isEmpty()||(only!=null&&!actor.permittedPatientIds().contains(only))){ClinicalResponse.send(x,200,"{\"items\":[],\"nextAfter\":null}",rid);return;}
   // responsible_me / team_me say whether the caller is the visit's responsible clinician or on its care team; other clinicians' identifiers are never returned.
   StringBuilder sql=new StringBuilder("SELECT patient_id,encounter_id,stage,revision,started_at,updated_at,admission_awaiting_approval,transfer_awaiting_acceptance,"
     +"responsible_clinician IS NOT DISTINCT FROM ?::uuid,?::uuid=ANY(care_team) FROM encounter_worklist_index WHERE tenant_id=? AND facility_id=? AND "+(chart?"patient_id IN "+ChartRecords.CHART:org.medicuria.registration.api.PatientScopeSql.permitted("encounter_worklist_index.patient_id",actor.permittedPatientIds())));
   if(mine)sql.append(" AND (responsible_clinician=? OR ?::uuid=ANY(care_team))");
   if(only!=null&&!chart)sql.append(" AND patient_id=?");
   if(stage!=null)sql.append(" AND stage=?");
   if(inpatient)sql.append(INPATIENT);
   // Fixed column names from the closed QUERY pattern, never from the request text.
   if("ADMISSION_APPROVAL".equals(awaiting))sql.append(" AND admission_awaiting_approval");
   else if("TRANSFER_ACCEPTANCE".equals(awaiting))sql.append(" AND transfer_awaiting_acceptance");
   else if("TRANSFER_MOVE".equals(awaiting))sql.append(" AND transfer_accepted_ward_id IS NOT NULL");
   if(after!=null)sql.append(" AND encounter_id>?");
   sql.append(" ORDER BY encounter_id LIMIT ?");
   var out=new StringBuilder("{\"items\":[");
   String next=null;
   try(Connection c=connections.forActor(actor).open();PreparedStatement p=c.prepareStatement(sql.toString())){
    p.setQueryTimeout(10);
    int i=1;
    p.setObject(i++,actor.actorId());p.setObject(i++,actor.actorId());
    p.setObject(i++,actor.tenantId());p.setObject(i++,actor.facilityId());
    if(chart)p.setObject(i++,only);else p.setArray(i++,org.medicuria.registration.api.PatientScopeSql.listed(c,actor.permittedPatientIds()));
    if(mine){p.setObject(i++,actor.actorId());p.setObject(i++,actor.actorId());}
    if(only!=null&&!chart)p.setObject(i++,only);
    if(stage!=null)p.setString(i++,stage);
    if(after!=null)p.setObject(i++,after);
    p.setInt(i,limit+1);
    int n=0;
    String lastReturned=null;
    // One line per visit; the patient numbers of the page are read together afterwards and put in front of each line.
    List<UUID> patients=new ArrayList<>();List<String> lines=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){
     while(r.next()){
      if(n==limit){next=lastReturned;break;}
      lastReturned=r.getString(2);
      n++;
      var line=new StringBuilder();patients.add(UUID.fromString(r.getString(1)));
      Timestamp started=r.getTimestamp(5);
      line.append(",\"encounterId\":\"").append(lastReturned).append("\",\"stage\":\"").append(r.getString(3))
         .append("\",\"revision\":").append(r.getLong(4)).append(",\"startedAt\":").append(started==null?"null":"\""+started.toInstant()+"\"")
         .append(",\"updatedAt\":\"").append(r.getTimestamp(6).toInstant()).append("\"")
         .append(",\"admissionAwaitingApproval\":").append(r.getBoolean(7)).append(",\"transferAwaitingAcceptance\":").append(r.getBoolean(8))
         .append(",\"responsibleIsMe\":").append(r.getBoolean(9)).append(",\"onMyCareTeam\":").append(r.getBoolean(10)).append('}');
      lines.add(line.toString());
     }
    }
    var numbers=PatientRecordNumbers.of(c,patients);
    for(int k=0;k<lines.size();k++){
     String number=numbers.get(patients.get(k));
     if(k>0)out.append(',');
     out.append("{\"patientId\":\"").append(patients.get(k)).append("\",\"recordNumber\":").append(number==null?"null":"\""+number+"\"").append(chart?",\"chartPatientId\":\""+only+"\"":"").append(lines.get(k));
    }
    c.rollback();
   }
   out.append("],\"nextAfter\":").append(next==null?"null":"\""+next+"\"").append('}');
   ClinicalResponse.send(x,200,out.toString(),rid);
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
}
