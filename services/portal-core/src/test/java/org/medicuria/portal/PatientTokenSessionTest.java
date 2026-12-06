package org.medicuria.portal;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.portal.Rules.Problem;

/** The patient token resolver accepts only a short-lived patient.self token naming an account, cell and facility. */
class PatientTokenSessionTest {
 static final Instant NOW=Instant.parse("2026-12-06T10:00:00Z");
 static final UUID ACCOUNT=UUID.randomUUID(),CELL=UUID.randomUUID(),FACILITY=UUID.randomUUID();
 static Jwt jwtSub(String sub,Object perms,Object cell,Object facility,Object until){
  Map<String,Object> c=new HashMap<>();c.put("sub",sub);
  if(perms!=null)c.put("medicuria_permissions",perms);
  if(cell!=null)c.put("medicuria_cell",cell);
  if(facility!=null)c.put("medicuria_facility",facility);
  if(until!=null)c.put("medicuria_grant_expires",until);
  return new Jwt("t",NOW.minusSeconds(60),NOW.plusSeconds(600),Map.of("alg","none"),c);
 }
 static final long OK=NOW.getEpochSecond()+600;
 static void refused(Jwt j){
  var e=assertThrows(Problem.class,()->PatientPorts.Defaults.tokenSession(j,NOW));
  assertEquals("patient_identity_unverified",e.getMessage());
 }
 @Test void aPatientTokenGivesTheAccountCellAndFacility(){
  var s=PatientPorts.Defaults.tokenSession(jwtSub(ACCOUNT.toString(),List.of("patient.self"),CELL.toString(),FACILITY.toString(),OK),NOW);
  assertEquals(ACCOUNT,s.accountId());assertEquals(CELL,s.cell());assertEquals(FACILITY,s.facility());
 }
 @Test void staffGrantsNeverActAsAPatient(){
  refused(jwtSub(ACCOUNT.toString(),List.of("m18:read"),CELL.toString(),FACILITY.toString(),OK));
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self","m18:read"),CELL.toString(),FACILITY.toString(),OK));
 }
 @Test void missingOrBadClaimsAreRefused(){
  refused(null);
  refused(jwtSub(ACCOUNT.toString(),null,CELL.toString(),FACILITY.toString(),OK));
  refused(jwtSub("not-a-uuid",List.of("patient.self"),CELL.toString(),FACILITY.toString(),OK));
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self"),null,FACILITY.toString(),OK));
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self"),CELL.toString(),"x",OK));
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self"),CELL.toString(),FACILITY.toString(),null));
 }
 @Test void expiredOrLongLivedGrantsAreRefused(){
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self"),CELL.toString(),FACILITY.toString(),NOW.getEpochSecond()-1));
  refused(jwtSub(ACCOUNT.toString(),List.of("patient.self"),CELL.toString(),FACILITY.toString(),NOW.getEpochSecond()+901));
 }
}
