package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.domain.ReadQueries;

/** Input checks of the read-only HR lists, and the permission gate each list applies before it touches the database. */
class ReadQueriesTest {
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}

 @Test void paginationIsBounded(){
  assertEquals("NO_ERROR",code(()->ReadQueries.page(0,100)));
  assertEquals("invalid_pagination",code(()->ReadQueries.page(-1,25)));
  assertEquals("invalid_pagination",code(()->ReadQueries.page(0,0)));
  assertEquals("invalid_pagination",code(()->ReadQueries.page(0,101)));
 }
 @Test void expiryLookAheadIsRefusedOutsideItsRangeNeverClamped(){
  assertNull(ReadQueries.withinDays(null));
  assertEquals(0,ReadQueries.withinDays(0));
  assertEquals(90,ReadQueries.withinDays(90));
  assertEquals(ReadQueries.MAX_DAYS,ReadQueries.withinDays(ReadQueries.MAX_DAYS));
  assertEquals("invalid_query",code(()->ReadQueries.withinDays(-1)));
  assertEquals("invalid_query",code(()->ReadQueries.withinDays(ReadQueries.MAX_DAYS+1)));
 }
 @Test void credentialKindsAreAKnownSetWithoutDuplicates(){
  assertEquals(List.of(),ReadQueries.kinds(null));
  assertEquals(List.of(),ReadQueries.kinds(" "));
  assertEquals(List.of("LICENCE","REGISTRATION"),ReadQueries.kinds("LICENCE, REGISTRATION,LICENCE"));
  assertEquals("invalid_query",code(()->ReadQueries.kinds("LICENCE,DROP TABLE")));
  assertEquals("invalid_query",code(()->ReadQueries.kinds("licence")));
  assertEquals("invalid_query",code(()->ReadQueries.kinds("LICENCE,".repeat(20))));
 }
 @Test void statusFilterAcceptsOnlyListedValues(){
  assertNull(ReadQueries.status(null,Set.of("A")));
  assertEquals("A",ReadQueries.status("A",Set.of("A")));
  assertEquals("invalid_query",code(()->ReadQueries.status("B",Set.of("A"))));
 }
 @Test void everyListRefusesTheWrongRoleBeforeAnyDatabaseCall(){
  // db is null: a refusal must come from the permission gate or input check, never from a query
  StaffService staff=new StaffService(null);TimeService time=new TimeService(null,11);
  UUID f=UUID.randomUUID();
  Actor payroll=new Actor(UUID.randomUUID(),f,f,Set.of(Perm.PAYROLL_READ));
  assertEquals("permission_denied",code(()->staff.listContracts(payroll,null,null,null,0,25)));
  assertEquals("permission_denied",code(()->staff.listCredentials(payroll,null,null,null,null,0,25)));
  assertEquals("permission_denied",code(()->staff.listBadges(payroll,null,0,25)));
  assertEquals("permission_denied",code(()->staff.accountLink(payroll,UUID.randomUUID())));
  assertEquals("permission_denied",code(()->time.listRosterRevisions(payroll,null,null,0,25)));
  assertEquals("permission_denied",code(()->time.listAttendanceImports(payroll,0,25)));
  assertEquals("permission_denied",code(()->time.listOvertime(payroll,null,null,0,25)));
  Actor reader=new Actor(UUID.randomUUID(),f,f,Set.of(Perm.STAFF_READ,Perm.ROSTER_READ));
  assertEquals("invalid_query",code(()->staff.listContracts(reader,null,"OPEN",null,0,25)));
  assertEquals("invalid_query",code(()->staff.listCredentials(reader,null,"NOPE",null,null,0,25)));
  assertEquals("invalid_query",code(()->time.listOvertime(reader,null,"PAID",0,25)));
 }
}
