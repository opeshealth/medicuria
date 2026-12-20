package org.medicuria.observation;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.observation.ObservationPorts.*;
import static org.junit.jupiter.api.Assertions.*;

/** "Device readings must be verified" at admission (V1061, option 1 of the M06 design note): a capture that names its device is held when the setting is on. */
final class ObservationAdmissionGuardDeviceTest {
 private final UUID t=UUID.randomUUID(),f=UUID.randomUUID();private final Instant now=Instant.parse("2026-12-19T10:00:00Z");
 private static Map<String,String> capture(String device){
  Map<String,String> m=new HashMap<>(Map.of("observationId",UUID.randomUUID().toString(),"code","code-x","unit","unit-x","value","72","measuredAt","2026-12-19T09:59:00Z"));
  if(device!=null)m.put("device",device);
  return m;
 }
 private static ObservationAdmissionGuard guard(DeviceVerificationSource rule){return new ObservationAdmissionGuard(null,null,null,rule);}

 @Test void onHoldsADeviceReading(){
  var d=guard((a,b)->true).evaluate(t,f,"observation.capture_numeric",capture("MONITOR-7"),now);
  assertEquals(ObservationAdmissionGuard.Outcome.QUARANTINE,d.outcome());
  assertEquals(ObservationAdmissionGuard.DEVICE_READING_UNVERIFIED,d.reasonCode());
  assertNull(d.policy(),"no policy: the hold comes from the facility setting");
 }
 @Test void onAdmitsAReadingWithoutADevice(){
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,guard((a,b)->true).evaluate(t,f,"observation.capture_numeric",capture(null),now).outcome());
 }
 @Test void offAdmitsADeviceReading(){
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,guard((a,b)->false).evaluate(t,f,"observation.capture_numeric",capture("MONITOR-7"),now).outcome());
 }
 @Test void aReleasedReadingIsNotHeldAgain(){
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,guard((a,b)->true).evaluate(t,f,"observation.capture_numeric",capture("MONITOR-7"),now,true).outcome());
 }
 @Test void anUnreadableSettingRefusesTheCapture(){
  var d=guard((a,b)->{throw new SourceUnavailableException("device verification setting");}).evaluate(t,f,"observation.capture_numeric",capture("MONITOR-7"),now);
  assertEquals(ObservationAdmissionGuard.Outcome.REJECT,d.outcome());assertEquals("DEVICE_SETTING_UNAVAILABLE",d.reasonCode());
 }
 @Test void withoutADeviceTheSettingIsNeverReadSoBedsideVitalsAreNeverBlocked(){
  var asked=new java.util.concurrent.atomic.AtomicInteger();
  var d=guard((a,b)->{asked.incrementAndGet();throw new SourceUnavailableException("device verification setting");}).evaluate(t,f,"observation.capture_numeric",capture(null),now);
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,d.outcome(),"no device + unreadable setting = admitted");
  assertEquals(0,asked.get(),"the setting is read only when the capture names a device");
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,guard((a,b)->{throw new SourceUnavailableException("x");}).evaluate(t,f,"observation.capture_numeric",capture("  "),now).outcome(),"a blank device is no device");
 }
 @Test void notWiredMeansNoHold(){
  assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,new ObservationAdmissionGuard(null,null,null).evaluate(t,f,"observation.capture_numeric",capture("MONITOR-7"),now).outcome());
  assertTrue(guard((a,b)->false).consults("observation.capture_numeric"),"the gateway asks the guard before the lock");
 }
}
