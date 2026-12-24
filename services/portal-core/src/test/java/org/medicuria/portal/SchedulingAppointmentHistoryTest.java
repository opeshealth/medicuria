package org.medicuria.portal;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Appointments from the scheduling service become history rows; an incomplete answer or configuration is refused. Needs
 * no database.
 */
class SchedulingAppointmentHistoryTest {
 @Test void mapsSchedulingItemsToHistoryRows(){
  var rows=SchedulingAppointmentHistory.parse(("{\"patientRef\":\"x\",\"items\":[{\"appointmentId\":\"a1\",\"status\":\"FULFILLED\",\"version\":3,"+
   "\"startsAt\":\"2026-01-02T08:00:00Z\",\"endsAt\":\"2026-01-02T08:30:00Z\",\"resourceCode\":\"GENERAL_OPD\",\"resourceType\":\"CLINIC\"}],\"hasMore\":false}")
   .getBytes(StandardCharsets.UTF_8));
  assertEquals(List.of(Map.of("id","a1","serviceCode","GENERAL_OPD","status","FULFILLED","at","2026-01-02T08:00:00Z")),rows);
 }
 @Test void refusesAnAnswerWithoutItems(){
  assertThrows(IllegalArgumentException.class,()->SchedulingAppointmentHistory.parse("{}".getBytes(StandardCharsets.UTF_8)));
  assertThrows(IllegalArgumentException.class,()->SchedulingAppointmentHistory.parse("{\"items\":[{\"status\":\"X\"}]}".getBytes(StandardCharsets.UTF_8)));
 }
 @Test void noConnectionMeansNoAdapterAndAPartialOneRefusesToStart(){
  assertTrue(SchedulingAppointmentHistory.from(Map.of(),"MEDICURIA_PORTAL_",Clock.systemUTC()).isEmpty());
  assertThrows(IllegalStateException.class,()->SchedulingAppointmentHistory.from(Map.of("MEDICURIA_PORTAL_SCHEDULING_BASE_URL","https://s.example"),"MEDICURIA_PORTAL_",Clock.systemUTC()));
  assertThrows(IllegalStateException.class,()->SchedulingAppointmentHistory.from(Map.of("MEDICURIA_PORTAL_SCHEDULING_BASE_URL","http://s.example",
   "MEDICURIA_PORTAL_SCHEDULING_TOKEN_ENDPOINT","https://t.example","MEDICURIA_PORTAL_SCHEDULING_CLIENT_ID","c","MEDICURIA_PORTAL_SCHEDULING_CLIENT_SECRET","s",
   "MEDICURIA_PORTAL_SCHEDULING_AUDIENCE","a"),"MEDICURIA_PORTAL_",Clock.systemUTC()));
  assertTrue(SchedulingAppointmentHistory.from(Map.of("MEDICURIA_PORTAL_SCHEDULING_BASE_URL","https://s.example",
   "MEDICURIA_PORTAL_SCHEDULING_TOKEN_ENDPOINT","https://t.example","MEDICURIA_PORTAL_SCHEDULING_CLIENT_ID","c","MEDICURIA_PORTAL_SCHEDULING_CLIENT_SECRET","s",
   "MEDICURIA_PORTAL_SCHEDULING_AUDIENCE","a"),"MEDICURIA_PORTAL_",Clock.systemUTC()).isPresent());
 }
 /** Scheduling on this machine: one patient's bookings, cancelled by version as the real service does. */
 private static final class Scheduling implements AutoCloseable{
  final com.sun.net.httpserver.HttpServer server;final List<String> keys=Collections.synchronizedList(new ArrayList<>());
  volatile String status="CONFIRMED";volatile long version=3;volatile int cancelAnswer=200;volatile boolean changedMeanwhile;volatile String becomes="CONFIRMED";
  static final UUID PATIENT=UUID.randomUUID(),BOOKING=UUID.randomUUID();
  Scheduling()throws Exception{
   server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
   server.createContext("/token",x->answer(x,200,"{\"access_token\":\"t\",\"expires_in\":900}"));
   server.createContext("/api/v1/scheduling/patients/",x->answer(x,200,x.getRequestURI().getPath().contains(PATIENT.toString())?
    "{\"items\":[{\"appointmentId\":\""+BOOKING+"\",\"status\":\""+status+"\",\"version\":"+version+"}],\"hasMore\":false}":"{\"items\":[],\"hasMore\":false}"));
   server.createContext("/api/v1/scheduling/appointments/"+BOOKING+"/cancel",x->{
    String body=new String(x.getRequestBody().readAllBytes());keys.add(x.getRequestHeaders().getFirst("Idempotency-Key"));
    if(changedMeanwhile){changedMeanwhile=false;version++;status=becomes;answer(x,409,"{\"error\":\"stale_version\"}");return;}
    if(cancelAnswer==200&&body.contains("\"expectedVersion\":"+version+",")&&body.contains("PATIENT_REQUEST"))status="CANCELLED";
    answer(x,cancelAnswer,"{}");
   });
   server.start();
  }
  private static void answer(com.sun.net.httpserver.HttpExchange x,int status,String body)throws java.io.IOException{
   byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();}
  String cancel(UUID patient){
   String base="http://127.0.0.1:"+server.getAddress().getPort();
   var client=SchedulingAppointmentHistory.from(Map.of("P_SCHEDULING_BASE_URL",base,"P_SCHEDULING_TOKEN_ENDPOINT",base+"/token","P_SCHEDULING_CLIENT_ID","c",
    "P_SCHEDULING_CLIENT_SECRET","s","P_SCHEDULING_AUDIENCE","a"),"P_",Clock.systemUTC()).orElseThrow();
   try{client.cancel(UUID.randomUUID(),UUID.randomUUID(),patient,BOOKING);return "cancelled";}catch(Rules.Problem p){return p.code();}
  }
  @Override public void close(){server.stop(0);}
 }
 @Test void cancelsTheBookingAndARepeatFindsItCancelled()throws Exception{
  try(var s=new Scheduling()){
   assertEquals("cancelled",s.cancel(Scheduling.PATIENT));assertEquals("CANCELLED",s.status);
   assertEquals("cancelled",s.cancel(Scheduling.PATIENT));assertEquals(1,s.keys.size(),"already cancelled: nothing is sent again");
  }
 }
 @Test void aLostAnswerIsRetriedWithTheSameKey()throws Exception{
  try(var s=new Scheduling()){
   s.cancelAnswer=503;
   assertEquals("booking_cancel_unavailable",s.cancel(Scheduling.PATIENT));assertEquals("booking_cancel_unavailable",s.cancel(Scheduling.PATIENT));
   assertEquals(2,s.keys.size());assertEquals(s.keys.get(0),s.keys.get(1));
  }
 }
 @Test void aBookingChangedMeanwhileIsReadAndJudgedAgain()throws Exception{
  try(var s=new Scheduling()){
   s.changedMeanwhile=true;
   assertEquals("cancelled",s.cancel(Scheduling.PATIENT));assertEquals(2,new HashSet<>(s.keys).size(),"another version is another command");
  }
  try(var s=new Scheduling()){
   s.changedMeanwhile=true;s.becomes="ARRIVED";
   assertEquals("booking_not_cancellable",s.cancel(Scheduling.PATIENT));assertEquals("ARRIVED",s.status);
  }
 }
 @Test void aVisitThatStartedOrARefusalOrAnotherPatientIsNeverReportedCancelled()throws Exception{
  try(var s=new Scheduling()){
   for(String st:List.of("ARRIVED","FULFILLED","NO_SHOW")){s.status=st;assertEquals("booking_not_cancellable",s.cancel(Scheduling.PATIENT));}
   s.status="CONFIRMED";
   assertEquals("booking_cancel_unavailable",s.cancel(UUID.randomUUID()));assertEquals(0,s.keys.size());
   s.cancelAnswer=403;assertEquals("booking_cancel_unavailable",s.cancel(Scheduling.PATIENT));assertEquals("CONFIRMED",s.status);
  }
 }
}
