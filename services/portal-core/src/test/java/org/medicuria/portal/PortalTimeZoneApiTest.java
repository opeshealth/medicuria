package org.medicuria.portal;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.portal.PatientPorts.PatientSession;
import org.medicuria.portal.Rules.Problem;

/**
 * The portal gives the time zone of the session's facility, never guesses one, and refuses an unverified patient. Needs
 * no database.
 */
class PortalTimeZoneApiTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 @Test void zoneOfTheSessionFacility(){
  var api=new PortalTimeZoneApi(j->new PatientSession(UUID.randomUUID(),cell,facility),FacilityZones.from(Map.of(),"X_","Africa/Douala",Clock.systemUTC()));
  var r=api.zone(null);
  assertEquals("no-store",r.getHeaders().getFirst("Cache-Control"));
  assertEquals(Map.of("configured",true,"timeZone","Africa/Douala"),r.getBody());
 }
 @Test void noZoneIsNeverGuessed(){
  var api=new PortalTimeZoneApi(j->new PatientSession(UUID.randomUUID(),cell,facility),FacilityZones.from(Map.of(),"X_","",Clock.systemUTC()));
  var body=api.zone(null).getBody();
  assertEquals(false,body.get("configured"));assertNull(body.get("timeZone"));
 }
 @Test void unverifiedPatientIsRefused(){
  var zones=FacilityZones.from(Map.of(),"X_","UTC",Clock.systemUTC());
  for(var api:List.of(new PortalTimeZoneApi(j->{throw new RuntimeException("boom");},zones),new PortalTimeZoneApi(j->null,zones),
    new PortalTimeZoneApi(new PatientPorts.Defaults().refusingPatientSession(),zones)))
   assertEquals("patient_identity_unverified",assertThrows(Problem.class,()->api.zone(null)).code());
 }
}
