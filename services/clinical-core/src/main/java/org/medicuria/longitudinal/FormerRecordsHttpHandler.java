package org.medicuria.longitudinal;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.sql.*;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.persistence.RecordReasonRequired;
import org.medicuria.security.TrustedAccessContext;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * Records of the hospital's former system ({@link FormerRecords}, V1697). Contract: contracts/openapi/medicuria-clinical-former-records-v1.json.
 *   GET /api/v1/clinical/former-records/patients/{patientId}                    how many of each kind the caller may read
 *   GET /api/v1/clinical/former-records/patients/{patientId}/{kind}[?after=]    one page of one kind, newest first
 *   GET /api/v1/clinical/former-records/laboratory?from=&amp;to=[&amp;after=]           the laboratory's register, both days included   lab:read and lab:facility
 */
@Controller
@RequestMapping({"/api/v1/clinical/former-records/laboratory","/api/v1/clinical/former-records/patients/{patientId}","/api/v1/clinical/former-records/patients/{patientId}/{kind}"})
public class FormerRecordsHttpHandler {
 public static final String PATH="/api/v1/clinical/former-records";
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ONE=Pattern.compile("^"+PATH+"/patients/("+U+")(?:/([a-z]{4,12}))?$");
 private static final Pattern AFTER=Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,18}Z)_("+U+")$");
 public static boolean owns(String rawPath){return rawPath!=null&&((PATH+"/laboratory").equals(rawPath)||ONE.matcher(rawPath).matches());}
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is otherwise answered by Spring itself; the endpoint refuses it, as it does every other method. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 private final BearerAdmission bearer;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final OrderSearchHttpHandler.ScopedConnections connections;private final Clock clock;private final Function<TrustedAccessContext,ZoneId> zone;
 /** @param zone the time zone of the caller's hospital: the days of the register are its days */
 public FormerRecordsHttpHandler(BearerAdmission bearer,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,OrderSearchHttpHandler.ScopedConnections connections,Clock clock,Function<TrustedAccessContext,ZoneId> zone){
  this.bearer=Objects.requireNonNull(bearer);this.evidence=Objects.requireNonNull(evidence);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.zone=Objects.requireNonNull(zone);
 }
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work)throws SQLException{
  try(Connection c=connections.forActor(a).open()){
   try{T out=work.run(c);c.commit();return out;}catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }
 }
 private static String q(String s){return s==null?"null":LongitudinalHttpHandler.json(s);}
 private static void refuse(ClinicalExchange x,int status,String code,UUID id)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),id);}
 private static Map<String,String> query(String raw,Set<String> allowed){
  Map<String,String> m=new HashMap<>();
  if(raw==null)return m;
  for(String part:raw.split("&",-1)){
   int i=part.indexOf('=');
   if(i<1||!allowed.contains(part.substring(0,i))||m.put(part.substring(0,i),part.substring(i+1))!=null)throw new IllegalArgumentException("query");
  }
  return m;
 }
 private static FormerRecords.Cursor cursor(String v){
  if(v==null)return null;
  Matcher m=AFTER.matcher(v.replace("%3A",":"));
  if(!m.matches())throw new IllegalArgumentException("after");
  return new FormerRecords.Cursor(Instant.parse(m.group(1)),UUID.fromString(m.group(2)));
 }

 void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   String path=x.getRequestURI().getRawPath();var h=x.getRequestHeaders();
   if(!owns(path)||x.getRequestURI().getRawFragment()!=null){refuse(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){refuse(x,405,"method_not_allowed",rid);return;}
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){refuse(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){refuse(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   Matcher one=ONE.matcher(path);
   if(!one.matches()){laboratory(x,a,rid);return;}
   UUID patient=UUID.fromString(one.group(1));
   // A patient outside the caller's care and a patient who does not exist give the same answer.
   if(!FormerRecords.inCare(a,patient)){refuse(x,404,"not_found",rid);return;}
   if(one.group(2)==null){summary(x,a,patient,now,rid);return;}
   FormerRecords.Kind kind=Arrays.stream(FormerRecords.Kind.values()).filter(k->k.name().toLowerCase(Locale.ROOT).equals(one.group(2))).findFirst().orElse(null);
   if(kind==null){refuse(x,404,"not_found",rid);return;}
   if(!a.capabilities().contains(kind.right)){refuse(x,403,"forbidden",rid);return;}
   var after=cursor(query(x.getRequestURI().getRawQuery(),Set.of("after")).get("after"));
   if(!allowed(a,patient,kind,now)){refuse(x,404,"not_found",rid);return;}
   ClinicalResponse.send(x,200,page(tx(a,c->FormerRecords.ofPatient(c,a,patient,kind,after)),false),rid);
  }catch(RecordReasonRequired ask){ClinicalResponse.send(x,409,ask.problem(),rid);}
   catch(IllegalArgumentException|DateTimeParseException e){refuse(x,400,"invalid_request",rid);}
   catch(SecurityException e){refuse(x,404,"not_found",rid);}
   catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);refuse(x,503,"service_unavailable",rid);}
 }
 /** The same question as for the record of Medicuria: consent, where the hospital asks for it, and the care relation. */
 private boolean allowed(TrustedAccessContext a,UUID patient,FormerRecords.Kind kind,Instant now){
  var proof=evidence.resolve(a,patient,kind.right,now);
  return proof!=null&&proof.isPresent();
 }
 private void summary(ClinicalExchange x,TrustedAccessContext a,UUID patient,Instant now,UUID rid)throws IOException,SQLException{
  query(x.getRequestURI().getRawQuery(),Set.of());
  Set<FormerRecords.Kind> open=EnumSet.noneOf(FormerRecords.Kind.class);Map<String,Boolean> asked=new HashMap<>();
  for(var k:FormerRecords.Kind.values())if(a.capabilities().contains(k.right)&&asked.computeIfAbsent(k.right,r->allowed(a,patient,k,now)))open.add(k);
  if(open.isEmpty()){refuse(x,403,"forbidden",rid);return;}
  StringBuilder b=new StringBuilder("{\"kinds\":[");
  tx(a,c->FormerRecords.counts(c,a,patient,open)).forEach((k,n)->b.append(b.charAt(b.length()-1)=='['?"":",").append("{\"kind\":\"").append(k.name()).append("\",\"count\":").append(n).append('}'));
  ClinicalResponse.send(x,200,b.append("]}").toString(),rid);
 }
 private void laboratory(ClinicalExchange x,TrustedAccessContext a,UUID rid)throws IOException,SQLException{
  if(!a.capabilities().contains("lab:read")||!a.capabilities().contains(FormerRecords.LABORATORY_WIDE)){refuse(x,403,"forbidden",rid);return;}
  var ask=query(x.getRequestURI().getRawQuery(),Set.of("from","to","after"));
  if(ask.get("from")==null||ask.get("to")==null)throw new IllegalArgumentException("days");
  LocalDate from=LocalDate.parse(ask.get("from")),to=LocalDate.parse(ask.get("to"));
  if(to.isBefore(from)||from.getYear()<1900||to.getYear()>2200)throw new IllegalArgumentException("days");
  var after=cursor(ask.get("after"));ZoneId here=zone.apply(a);
  ClinicalResponse.send(x,200,page(tx(a,c->FormerRecords.laboratory(c,a,from.atStartOfDay(here).toInstant(),to.plusDays(1).atStartOfDay(here).toInstant(),after)),true),rid);
 }
 private static String page(FormerRecords.Page p,boolean withPatient){
  StringBuilder b=new StringBuilder("{\"records\":[");boolean first=true;
  for(var r:p.rows()){
   b.append(first?"":",").append("{\"recordId\":").append(q(r.id().toString()));first=false;
   if(withPatient)b.append(",\"patientId\":").append(q(r.patient().toString()));
   // fields and lines are JSON of the database's own writing.
   b.append(",\"kind\":").append(q(r.kind().name())).append(",\"at\":").append(q(r.at().toString())).append(",\"title\":").append(q(r.title())).append(",\"state\":").append(q(r.state()))
    .append(",\"visit\":").append(q(r.visit())).append(",\"fields\":").append(r.fieldsJson()).append(",\"lines\":").append(r.linesJson()).append('}');
  }
  return b.append("],\"next\":").append(p.next()==null?"null":q(p.next().at()+"_"+p.next().id())).append('}').toString();
 }
}
