package org.medicuria.longitudinal;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * The doctor's Results and Orders pages (contract contracts/openapi/medicuria-m05-doctor-desk-v1.json). Shares the mount of {@link OrderSearchHttpHandler}, so
 * the composition root needs no new route. Scope and actor come only from the verified bearer.
 *   GET  /api/v1/clinical/orders/result-reviews   the signed-in doctor's reviewed results, newest first
 *   POST /api/v1/clinical/orders/result-reviews   {commandId,source,sourceId,versionRef?,patientId,resultName,critical,actionCode?}
 *   GET  /api/v1/clinical/orders/desk-settings    the hospital's settings of both pages
 *   POST /api/v1/clinical/orders/desk-settings    {commandId,expectedVersion,reasonCode, and the settings to change} (clinical:workflow_rules)
 *   GET  /api/v1/clinical/orders/open/{patientId}/{encounterId}   what is still open before a discharge is signed (information only)
 */
final class DoctorDeskHttpHandler {
 static final String REVIEWS="/api/v1/clinical/orders/result-reviews",SETTINGS="/api/v1/clinical/orders/desk-settings";
 static boolean handles(String rawPath){return REVIEWS.equals(rawPath)||SETTINGS.equals(rawPath)||OPEN.matcher(rawPath).matches();}
 private static final int MAX_BODY=8192;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final java.util.regex.Pattern OPEN=java.util.regex.Pattern.compile("^/api/v1/clinical/orders/open/("+U+")/("+U+")$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private final BearerAdmission bearer;private final OrderSearchHttpHandler.ScopedConnections connections;private final OrderSearchHttpHandler.Gates gates;private final Clock clock;
 DoctorDeskHttpHandler(BearerAdmission bearer,OrderSearchHttpHandler.ScopedConnections connections,OrderSearchHttpHandler.Gates gates,Clock clock){
  this.bearer=bearer;this.connections=connections;this.gates=gates;this.clock=clock;
 }
 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;
   case "not_found"->404;
   case "command_id_reused","version_conflict","conflict","serialization_conflict","lock_timeout"->409;
   case "invalid_review","invalid_settings","action_required","unknown_action","constraint_violation"->422;
   default->503;
  };
 }
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work){
  try(Connection c=connections.forActor(a).open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new DoctorDeskRefused(SafetySql.map(e));}
 }
 private static void problem(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 private static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){var j=new StringJoiner(",","{","}");m.forEach((k,v)->j.add(OrderSearchHttpHandler.json(String.valueOf(k))+":"+render(v)));return j.toString();}
  if(o instanceof List<?> l){var j=new StringJoiner(",","[","]");l.forEach(v->j.add(render(v)));return j.toString();}
  return o instanceof Number||o instanceof Boolean?o.toString():OrderSearchHttpHandler.json(o.toString());
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Object v){if(!(v instanceof String s))throw new IllegalArgumentException("text");return s;}
 private static void only(Map<String,Object> b,Set<String> required,Set<String> optional){
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!b.keySet().containsAll(required)||!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }

 void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();String path=uri.getRawPath();
   if(!handles(path)||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   var open=OPEN.matcher(path);
   boolean write="POST".equals(x.getRequestMethod())&&!open.matches();
   if(!write&&!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   if(uri.getRawQuery()!=null){problem(x,400,"invalid_request",rid);return;}
   if(write&&!"application/json".equals(String.valueOf(h.getFirst("Content-Type")).trim().toLowerCase(Locale.ROOT))){problem(x,415,"unsupported_media_type",rid);return;}
   Instant now=clock.instant();
   var identity=bearer.admit(h,now);
   if(identity.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=identity.get();
   boolean reviews=REVIEWS.equals(path);
   try{
    if(open.matches()){
     UUID patient=UUID.fromString(open.group(1)),encounter=UUID.fromString(open.group(2));
     ClinicalResponse.send(x,200,render(tx(a,c->OpenOrders.list(c,a,gates,patient,encounter))),rid);return;
    }
    if(!write){
     if(!reviews&&!a.capabilities().contains(DoctorDeskSettings.CHANGE)&&!a.capabilities().contains("medication:read")&&DoctorResultReviews.READS.stream().noneMatch(a.capabilities()::contains))
      throw new DoctorDeskRefused("permission_denied");
     ClinicalResponse.send(x,200,render(tx(a,c->reviews?DoctorResultReviews.mine(c,a):DoctorDeskSettings.view(c,a))),rid);return;
    }
    byte[] raw=x.getRequestBody().readNBytes(MAX_BODY+1);
    if(raw.length>MAX_BODY){problem(x,413,"too_large",rid);return;}
    Map<String,Object> b=ContentJson.object(ContentJson.parse(raw));
    if(reviews)review(x,a,b,now,rid);else settings(x,a,b,now,rid);
   }catch(DoctorDeskRefused e){problem(x,status(e.code()),e.code(),rid);}
   catch(IllegalArgumentException|NullPointerException e){problem(x,400,"invalid_request",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
 /** Records that the doctor has read a result. A module that is switched off gives no results, so its results cannot be marked either. */
 private void review(ClinicalExchange x,TrustedAccessContext a,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  only(b,Set.of("commandId","source","sourceId","patientId","resultName","critical"),Set.of("versionRef","actionCode"));
  if(!(b.get("critical") instanceof Boolean critical))throw new IllegalArgumentException("critical");
  UUID command=uuid(b.get("commandId"));
  var entry=new DoctorResultReviews.Entry(text(b.get("source")),uuid(b.get("sourceId")),b.get("versionRef")==null?null:uuid(b.get("versionRef")),uuid(b.get("patientId")),
   text(b.get("resultName")).strip(),critical,b.get("actionCode")==null?null:text(b.get("actionCode")));
  DoctorResultReviews.check(a,entry);
  // The owner's gate applies to its results here too.
  if(entry.source().startsWith("LAB")&&!gates.on("lab")||"IMAGING".equals(entry.source())&&!gates.on("imaging")){problem(x,503,"module_not_authorized",rid);return;}
  var r=tx(a,c->DoctorResultReviews.record(c,a,command,entry,now));
  ClinicalResponse.send(x,r.replayed()?200:201,"{\"reviewId\":\""+r.reviewId()+"\",\"replay\":"+r.replayed()+"}",rid);
 }
 private void settings(ClinicalExchange x,TrustedAccessContext a,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  only(b,Set.of("commandId","expectedVersion","reasonCode"),DoctorDeskSettings.MEMBERS);
  UUID command=uuid(b.get("commandId"));
  if(!(b.get("expectedVersion") instanceof java.math.BigDecimal n))throw new IllegalArgumentException("expectedVersion");
  long seen;
  try{seen=n.longValueExact();}catch(ArithmeticException e){throw new IllegalArgumentException("expectedVersion");}
  String reason=text(b.get("reasonCode"));
  var r=tx(a,c->DoctorDeskSettings.change(c,a,command,seen,b,reason,now));
  ClinicalResponse.send(x,r.replayed()?200:201,"{\"version\":"+r.version()+",\"replay\":"+r.replayed()+"}",rid);
 }
}
