package org.medicuria.portal;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.portal.PatientPorts.*;
import org.medicuria.portal.Rules.Problem;

/**
 * The patient portal's read of M02 scheduling for appointment history: GET /api/v1/scheduling/patients/{patientRef}/appointments
 * (contracts/openapi/medicuria-m02-scheduling-v1.yaml, listPatientAppointments) with a short-lived service token for the one
 * facility. Uses the same connection settings as the facility time zone (MEDICURIA_PORTAL_SCHEDULING_BASE_URL, _TOKEN_ENDPOINT,
 * _CLIENT_ID, _CLIENT_SECRET, _AUDIENCE: all or none). The service client needs m02:read_patient. Without the connection no bean is
 * made and the portal shows its own requests only. Every failure refuses (scheduling_history_unavailable); nothing is guessed.
 * Also cancels one booking of the patient (POST /api/v1/scheduling/appointments/{id}/cancel, m02:cancel), so that a place the patient gives up is free again.
 * Reads the bookings the desk moved or cancelled as well (GET .../appointments/changes, m02:read_patient), for BookingChanges.
 * Called outside any portal database transaction.
 */
public final class SchedulingAppointmentHistory implements AppointmentHistorySource,BookingCancelSource {
 private static final List<String> KEYS=List.of("BASE_URL","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET","AUDIENCE");
 private static final int MAX_BODY=262144;
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private record Scope(UUID cell,UUID facility){}
 private record Token(String value,Instant renewAt){}
 private final Map<String,String> connection;private final Clock clock;private final HttpClient http;
 private final Map<Scope,Token> tokens=new ConcurrentHashMap<>();

 SchedulingAppointmentHistory(Map<String,String> connection,Clock clock,HttpClient http){this.connection=connection;this.clock=clock;this.http=http;}
 /** Empty when no connection is configured; refuses to start when it is only partly configured or not https. */
 public static Optional<SchedulingAppointmentHistory> from(Map<String,String> env,String prefix,Clock clock){
  Map<String,String> c=new HashMap<>();
  for(String k:KEYS){String v=env.get(prefix+"SCHEDULING_"+k);if(v!=null&&!v.isBlank())c.put(k,v.strip());}
  if(c.isEmpty())return Optional.empty();
  if(c.size()!=KEYS.size()||!https(c.get("BASE_URL"))||!https(c.get("TOKEN_ENDPOINT")))throw new IllegalStateException("scheduling_connection_invalid");
  return Optional.of(new SchedulingAppointmentHistory(Map.copyOf(c),clock,
   HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build()));
 }
 private static boolean https(String url){
  URI u=URI.create(url);
  return u.getHost()!=null&&u.getRawUserInfo()==null&&("https".equals(u.getScheme())||"http".equals(u.getScheme())&&"127.0.0.1".equals(u.getHost()));
 }
 /** The patient's appointments known to scheduling. When scheduling cannot answer the call is refused, so a short list is never shown as complete. */
 @Override public List<Map<String,Object>> history(UUID cell,UUID facility,UUID subject){
  if(cell==null||facility==null||subject==null)throw new Problem("scheduling_history_unavailable");
  try{return read(new Scope(cell,facility),subject);}
  catch(InterruptedException e){Thread.currentThread().interrupt();throw new Problem("scheduling_history_unavailable");}
  catch(IOException|RuntimeException e){throw new Problem("scheduling_history_unavailable");}
 }
 /** Asks scheduling for at most 100 appointments; the size of the answer is limited. */
 private List<Map<String,Object>> read(Scope s,UUID subject)throws IOException,InterruptedException{return parse(listing(s,subject));}
 private byte[] listing(Scope s,UUID subject)throws IOException,InterruptedException{
  Instant now=clock.instant();
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("BASE_URL").replaceAll("/+$","")+
    "/api/v1/scheduling/patients/"+subject+"/appointments?limit=100")).timeout(Duration.ofSeconds(3))
   .header("Authorization","Bearer "+token(s,now)).header("Accept","application/json").header("Cache-Control","no-store").GET().build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
  if(r.statusCode()==401)tokens.remove(s);
  if(r.statusCode()!=200)throw new IOException("scheduling_status");
  return r.body();
 }
 /**
  * Cancels one booking of this patient. The booking is read first and only cancelled while the visit has not started. When somebody changed it in
  * between, it is read and judged again, once. The key comes from the booking and its version, so a retry after a lost answer cancels only once.
  */
 @Override public void cancel(UUID cell,UUID facility,UUID subject,UUID appointment){
  if(cell==null||facility==null||subject==null||appointment==null)throw new Problem("booking_cancel_unavailable");
  Scope s=new Scope(cell,facility);
  try{
   for(int attempt=0;attempt<2;attempt++){
    JsonNode b=booking(listing(s,subject),appointment);
    String status=b.get("status").asString();
    if("CANCELLED".equals(status))return;
    if(!"REQUESTED".equals(status)&&!"CONFIRMED".equals(status))throw new Problem("booking_not_cancellable");
    long version=b.get("version").asLong();
    HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/scheduling/appointments/"+appointment+"/cancel"))
     .timeout(Duration.ofSeconds(5)).header("Authorization","Bearer "+token(s,clock.instant())).header("Content-Type","application/json").header("Accept","application/json")
     .header("Idempotency-Key",UUID.nameUUIDFromBytes(("portal-cancel|"+appointment+"|"+version).getBytes(StandardCharsets.UTF_8)).toString())
     .POST(HttpRequest.BodyPublishers.ofString("{\"expectedVersion\":"+version+",\"reasonCode\":\"PATIENT_REQUEST\"}")).build(),
     HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
    if(r.statusCode()==200)return;
    if(r.statusCode()==401)tokens.remove(s);
    if(r.statusCode()!=409)throw new IOException("scheduling_status");
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();}
  catch(Problem e){throw e;}
  catch(IOException|RuntimeException e){/* answered below: the booking stands */}
  throw new Problem("booking_cancel_unavailable");
 }
 /** Every booking moved or cancelled in the last days. A page that cannot be read refuses the whole answer; the next round reads it again. */
 List<BookingChanges.Change> changes(UUID cell,UUID facility)throws IOException,InterruptedException{
  Scope s=new Scope(cell,facility);List<BookingChanges.Change> out=new ArrayList<>();String after="";
  while(true){
   HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/scheduling/appointments/changes?limit=200"+after))
    .timeout(Duration.ofSeconds(5)).header("Authorization","Bearer "+token(s,clock.instant())).header("Accept","application/json").header("Cache-Control","no-store").GET().build(),
    HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
   if(r.statusCode()==401)tokens.remove(s);
   if(r.statusCode()!=200)throw new IOException("scheduling_status");
   JsonNode body=JSON.readTree(r.body()),items=body.get("items");
   if(items==null||!items.isArray())throw new IOException("scheduling_answer");
   for(JsonNode n:items)out.add(new BookingChanges.Change(UUID.fromString(n.get("changeId").asString()),UUID.fromString(n.get("appointmentId").asString()),
    UUID.fromString(n.get("patientRef").asString()),"CANCELLED".equals(n.get("status").asString()),Instant.parse(n.get("startsAt").asString()),Instant.parse(n.get("changedAt").asString())));
   if(items.isEmpty()||!body.hasNonNull("hasMore")||!body.get("hasMore").asBoolean())return out;
   after="&after="+out.getLast().booking();
  }
 }
 /** The one booking, only when it is in this patient's own list: a reference to another patient's booking finds nothing. */
 private static JsonNode booking(byte[] body,UUID appointment)throws IOException{
  JsonNode items=JSON.readTree(body).get("items");
  if(items!=null&&items.isArray())for(JsonNode n:items)
   if(n.hasNonNull("appointmentId")&&appointment.toString().equals(n.get("appointmentId").asString())&&n.hasNonNull("status")&&n.hasNonNull("version"))return n;
  throw new IOException("booking_not_found");
 }
 /** Maps listPatientAppointments items to the portal history row: id, serviceCode, status, at. */
 static List<Map<String,Object>> parse(byte[] body){
  JsonNode items=JSON.readTree(body).get("items");
  if(items==null||!items.isArray())throw new IllegalArgumentException("scheduling_answer");
  List<Map<String,Object>> out=new ArrayList<>();
  for(JsonNode n:items){
   if(!n.hasNonNull("appointmentId")||!n.hasNonNull("status"))throw new IllegalArgumentException("scheduling_answer");
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("id",n.get("appointmentId").asString());
   m.put("serviceCode",n.hasNonNull("resourceCode")?n.get("resourceCode").asString():null);
   m.put("status",n.get("status").asString());
   m.put("at",n.hasNonNull("startsAt")?n.get("startsAt").asString():null);
   out.add(m);
  }
  return out;
 }
 private static String q(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /** The service token for this hospital, kept until one minute before it ends. */
 private String token(Scope s,Instant now)throws IOException,InterruptedException{
  Token t=tokens.get(s);
  if(t!=null&&now.isBefore(t.renewAt()))return t.value();
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("TOKEN_ENDPOINT"))).timeout(Duration.ofSeconds(3)).header("Content-Type","application/x-www-form-urlencoded")
   .header("Authorization","Basic "+Base64.getEncoder().encodeToString((q(connection.get("CLIENT_ID"))+":"+q(connection.get("CLIENT_SECRET"))).getBytes(StandardCharsets.UTF_8)))
   .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+q(connection.get("AUDIENCE"))+"&medicuria_cell="+s.cell()+"&medicuria_facility="+s.facility())).build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),16384));
  if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
  JsonNode n=JSON.readTree(r.body());
  if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
  long life=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
  Token fresh=new Token(n.get("access_token").asString(),now.plusSeconds(Math.max(0,life-60)));
  tokens.put(s,fresh);
  return fresh.value();
 }

 /** Made only when the scheduling connection is configured. */
 @Configuration(proxyBeanMethods=false)
 public static class Wiring {
  /** The one connection behind both ports. It is held here and never a bean itself: this class is both ports at once, so each port would find two. */
  record Link(Optional<SchedulingAppointmentHistory> scheduling){}
  @Bean Link schedulingLink(Clock clock){return new Link(from(System.getenv(),"MEDICURIA_PORTAL_",clock));}
  @Bean AppointmentHistorySource schedulingAppointmentHistory(Link link){
   return link.scheduling().<AppointmentHistorySource>map(x->x::history).orElse(AppointmentHistorySource.UNAVAILABLE);
  }
  @Bean BookingChanges.Source schedulingBookingChanges(Link link){
   return link.scheduling().<BookingChanges.Source>map(x->x::changes).orElse(BookingChanges.Source.NOT_CONNECTED);
  }
  @Bean BookingCancelSource schedulingBookingCancel(Link link){
   return link.scheduling().<BookingCancelSource>map(x->x::cancel).orElse(BookingCancelSource.NOT_CONNECTED);
  }
 }
}
