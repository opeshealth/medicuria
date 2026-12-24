package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** The HR answer about department heads: read exactly, and refused whenever it is missing, malformed or about somebody else. No database, no network. */
final class DepartmentLeadsTest {
 private static final UUID WHO=UUID.randomUUID(),STAFF=UUID.randomUUID(),DEPT=UUID.randomUUID();
 private static final TrustedAccessContext A=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),WHO,Set.of(),Set.of());
 private static Map<String,Object> reply(Object account,Object staff,List<?> items){Map<String,Object> m=new HashMap<>();m.put("source","M24_DEPARTMENT_LEADS");m.put("actorId",account);m.put("staffId",staff);m.put("items",items);return m;}
 private static DepartmentLeads says(Object body){ServiceReader r=(actor,path)->Optional.ofNullable(body);return DepartmentLeads.over(r);}
 private static Map<String,Object> post(String role){return Map.of("departmentId",DEPT.toString(),"role",role);}
 private static void unavailable(org.junit.jupiter.api.function.Executable x){assertEquals("department_leads_unavailable",assertThrows(NursingDb.Refused.class,x).code());}

 @Test void readsPostsAndAccounts(){
  var asked=new ArrayList<String>();
  ServiceReader hr=(actor,path)->{asked.add(path);return Optional.of(reply(WHO.toString(),path.contains("staffId")?STAFF.toString():null,List.of(post("ASSISTANT"))));};
  var leads=DepartmentLeads.over(hr);
  assertTrue(leads.byAccount(A,WHO).in(DEPT).orElseThrow().leads());
  assertEquals(WHO,leads.byStaff(A,STAFF).account());
  assertEquals(List.of("/api/v1/hr/department-leads?actorId="+WHO,"/api/v1/hr/department-leads?staffId="+STAFF),asked);
  assertFalse(says(reply(WHO.toString(),null,List.of(post("MEMBER")))).byAccount(A,WHO).in(DEPT).orElseThrow().leads());
  assertTrue(says(reply(WHO.toString(),null,List.of())).byAccount(A,WHO).in(DEPT).isEmpty());
  assertNull(says(reply(null,STAFF.toString(),List.of())).byStaff(A,STAFF).account());
 }
 @Test void everythingElseIsRefused(){
  unavailable(()->DepartmentLeads.UNAVAILABLE.byAccount(A,WHO));
  unavailable(()->DepartmentLeads.configured(Map.of(),UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC()).byAccount(A,WHO));
  unavailable(()->says(null).byAccount(A,WHO));
  unavailable(()->says(List.of()).byAccount(A,WHO));
  unavailable(()->says(reply(UUID.randomUUID().toString(),null,List.of(post("HEAD")))).byAccount(A,WHO));
  unavailable(()->says(reply(WHO.toString(),null,List.of(post("DIRECTOR")))).byAccount(A,WHO));
  unavailable(()->says(reply(null,STAFF.toString(),List.of(post("HEAD")))).byStaff(A,STAFF));
  unavailable(()->says(Map.of("source","OTHER","actorId",WHO.toString(),"items",List.of())).byAccount(A,WHO));
  unavailable(()->DepartmentLeads.over((actor,path)->{throw new org.medicuria.safety.SafetyRefused("unavailable");}).byAccount(A,WHO));
 }
}
