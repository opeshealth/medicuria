package org.medicuria.longitudinal;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.sql.*;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.function.Function;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * GET /api/v1/clinical/consultations/summary for the clinician's Consultations page (M05, contract medicuria-m05-consultation-summary-v1).
 * Requires note.read. Two grouped counts for the signed-in clinician, in their facility and care scope, with days in the hospital's time zone:
 *   diagnosesThisMonth  ACTIVE diagnoses they recorded since the first day of this month, by code (top 10)
 *   consultationsThisWeek  encounters with a note they signed, by day since Monday of this week (seven entries, Monday first)
 * Counts only: no patient identifier leaves this read. An empty care scope gives zero counts.
 *
 * GET /api/v1/clinical/consultations/history[?page=&size=[&patients=]] (note.read): the clinician's own past consultations, one row per patient, paged
 * ({@link ConsultationHistoryReads}).
 *
 * GET /api/v1/clinical/consultations/progress (note.read): how far each of the clinician's own consultations in progress has got, the whole list in one
 * read ({@link ConsultationProgressReads}).
 */
@Controller
@RequestMapping({"/api/v1/clinical/consultations/summary","/api/v1/clinical/consultations/history","/api/v1/clinical/consultations/progress"})
public final class ConsultationSummaryHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String PATH="/api/v1/clinical/consultations/summary",HISTORY="/api/v1/clinical/consultations/history",PROGRESS="/api/v1/clinical/consultations/progress";
 static final int TOP=10;
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private final BearerAdmission bearer;private final Connections connections;private final Function<TrustedAccessContext,ZoneId> zone;private final Clock clock;

 /** A database connection scoped to the caller (row-level security set for their tenant and facility). */
 @FunctionalInterface public interface Connections { Connection open(TrustedAccessContext actor)throws SQLException; }

 public ConsultationSummaryHttpHandler(BearerAdmission bearer,Connections connections,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.zone=Objects.requireNonNull(zone);this.clock=Objects.requireNonNull(clock);
 }
 /** Who may read a patient's notes now (the check of the visit's note index). Until it is wired the notes steps of the progress read are null: not read. */
 private LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 public ConsultationSummaryHttpHandler evidence(LongitudinalHttpHandler.ClinicalEvidenceSource source){this.evidence=Objects.requireNonNull(source);return this;}
 public static boolean handles(String rawPath){return PATH.equals(rawPath)||HISTORY.equals(rawPath)||PROGRESS.equals(rawPath);}
 private static void problem(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }

 /** Two reads share this handler: the summary, which takes no query, and the history, which takes page, size and patients in one strict shape. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   boolean history=HISTORY.equals(uri.getRawPath());
   if(!handles(uri.getRawPath())||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   // The summary takes no query; the history takes its page, size and searched patients in one strict shape.
   var wanted=history?ConsultationHistoryReads.parse(uri.getRawQuery()):null;
   if(history?wanted==null:uri.getRawQuery()!=null){problem(x,400,"invalid_request",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var id=bearer.admit(h,now);
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   var actor=id.get();
   if(!actor.capabilities().contains("note.read")){problem(x,403,"forbidden",rid);return;}
   if(PROGRESS.equals(uri.getRawPath())){ClinicalResponse.send(x,200,ConsultationProgressReads.list(connections,actor,evidence,now),rid);return;}
   if(history){
    // An empty care scope is an empty list, never another clinician's patients.
    if(actor.permittedPatientIds().isEmpty()){ClinicalResponse.send(x,200,"{\"items\":[],\"page\":"+wanted.page()+",\"size\":"+wanted.size()+",\"total\":0}",rid);return;}
    String body;
    try(Connection c=connections.open(actor)){body=ConsultationHistoryReads.page(c,actor,wanted);c.rollback();}
    ClinicalResponse.send(x,200,body,rid);return;
   }
   ZoneId z=zone.apply(actor);
   LocalDate today=now.atZone(z).toLocalDate(),monday=today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)),first=today.withDayOfMonth(1);
   Instant monthStart=first.atStartOfDay(z).toInstant(),weekStart=monday.atStartOfDay(z).toInstant();
   long[] days=new long[7];var diagnoses=new StringBuilder();
   if(!actor.permittedPatientIds().isEmpty()){
    try(Connection c=connections.open(actor)){
     Array scope=org.medicuria.registration.api.PatientScopeSql.listed(c,actor.permittedPatientIds());
     try(PreparedStatement p=c.prepareStatement("SELECT code_system,code,max(display),count(*) FROM encounter_diagnoses WHERE tenant_id=? AND facility_id=? AND recorded_by=? AND status='ACTIVE' AND recorded_at>=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("encounter_diagnoses.patient_id",actor.permittedPatientIds())+" GROUP BY code_system,code ORDER BY count(*) DESC,code LIMIT "+TOP)){
      p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setTimestamp(4,Timestamp.from(monthStart));p.setArray(5,scope);
      try(ResultSet r=p.executeQuery()){int n=0;while(r.next()){if(n++>0)diagnoses.append(',');
       diagnoses.append("{\"codeSystem\":").append(json(r.getString(1))).append(",\"code\":").append(json(r.getString(2))).append(",\"display\":").append(json(r.getString(3))).append(",\"count\":").append(r.getLong(4)).append('}');}}
     }
     try(PreparedStatement p=c.prepareStatement("SELECT encounter_id,min(signed_at) FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND signer_id=? AND signed_at IS NOT NULL AND signed_at>=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("note_signature_worklist_index.patient_id",actor.permittedPatientIds())+" GROUP BY encounter_id")){
      p.setQueryTimeout(10);p.setObject(1,actor.tenantId());p.setObject(2,actor.facilityId());p.setObject(3,actor.actorId());p.setTimestamp(4,Timestamp.from(weekStart));p.setArray(5,scope);
      try(ResultSet r=p.executeQuery()){while(r.next()){int d=r.getTimestamp(2).toInstant().atZone(z).getDayOfWeek().getValue()-1;days[d]++;}}
     }
     c.rollback();
    }
   }
   var week=new StringBuilder();
   for(int d=0;d<7;d++){if(d>0)week.append(',');week.append("{\"day\":\"").append(monday.plusDays(d)).append("\",\"count\":").append(days[d]).append('}');}
   ClinicalResponse.send(x,200,"{\"zone\":"+json(z.getId())+",\"monthStart\":\""+first+"\",\"weekStart\":\""+monday+"\",\"diagnosesThisMonth\":["+diagnoses+"],\"consultationsThisWeek\":["+week+"]}",rid);
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
}
