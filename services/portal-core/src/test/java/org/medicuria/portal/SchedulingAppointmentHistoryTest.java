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
}
