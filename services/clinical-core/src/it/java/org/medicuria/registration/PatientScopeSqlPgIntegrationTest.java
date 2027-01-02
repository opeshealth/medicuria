package org.medicuria.registration;

import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.longitudinal.TestScopeSeed;
import org.medicuria.registration.api.PatientScopeSql;
import org.medicuria.security.FacilityPatients;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * A list over the patients of a whole facility asks the registry in the database instead of sending every patient id, and shows exactly the same
 * patients: on real PostgreSQL 18.6, through the restricted runtime role. Synthetic data only.
 */
final class PatientScopeSqlPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_DB_USER"),System.getenv("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private final UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID(),other=UUID.randomUUID();
 private final UUID here=UUID.randomUUID(),hereToo=UUID.randomUUID(),elsewhere=UUID.randomUUID(),foreign=UUID.randomUUID();
 private TrustedAccessContext who(UUID f,Set<UUID> patients){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),Set.of(),patients);}
 private FacilityPatients all(UUID f,Set<UUID> named){return new FacilityPatients(tenant,f,Set.of(here,hereToo),named);}

 @BeforeEach void up(){ready();
  TestScopeSeed.seed(new ClinicalCaseCore.Scope(tenant,facility,here,UUID.randomUUID()));TestScopeSeed.seed(new ClinicalCaseCore.Scope(tenant,facility,hereToo,UUID.randomUUID()));
  TestScopeSeed.seed(new ClinicalCaseCore.Scope(tenant,other,elsewhere,UUID.randomUUID()));TestScopeSeed.seed(new ClinicalCaseCore.Scope(UUID.randomUUID(),UUID.randomUUID(),foreign,UUID.randomUUID()));
 }
 /** Which of the four patients a list would show. */
 private Set<UUID> shown(TrustedAccessContext a,boolean bound)throws SQLException{
  try(Connection c=runtime()){
   c.setAutoCommit(false);if(bound)ScopedDbTransaction.bind(c,a);
   try(PreparedStatement s=c.prepareStatement("SELECT worked.patient_id FROM unnest(?::uuid[]) AS worked(patient_id) WHERE "+PatientScopeSql.permitted("worked.patient_id",a.permittedPatientIds()))){
    s.setArray(1,c.createArrayOf("uuid",new Object[]{here,hereToo,elsewhere,foreign}));s.setArray(2,PatientScopeSql.listed(c,a.permittedPatientIds()));
    Set<UUID> out=new HashSet<>();try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
    return out;
   }finally{c.rollback();}
  }
 }
 @Test void theWholeFacilityShowsItsOwnPatientsAndNobodyElse()throws Exception{
  assertEquals(Set.of(here,hereToo),shown(who(facility,all(facility,Set.of())),true));
  assertEquals(shown(who(facility,new HashSet<>(Set.of(here,hereToo))),true),shown(who(facility,all(facility,Set.of())),true),"the same as with the list sent");
  assertEquals(Set.of(here,hereToo,foreign),shown(who(facility,all(facility,Set.of(here,foreign))),true),"a patient named beside the registry stays in scope, as before");
 }
 @Test void aShortListStaysAListAndNoScopeShowsNobody()throws Exception{
  assertEquals(Set.of(here),shown(who(facility,Set.of(here)),true));
  assertEquals(Set.of(),shown(who(facility,Set.of()),true));
  assertEquals(Set.of(),shown(who(facility,all(facility,Set.of())),false),"a connection without a bound scope finds nobody");
 }
 @Test void theScopeOfOneFacilityIsNeverTheScopeOfAnother()throws Exception{
  var moved=who(other,all(facility,Set.of()));
  assertFalse(moved.permittedPatientIds() instanceof FacilityPatients,"it is only a list once it leaves its facility");
  assertEquals(Set.of(here,hereToo),shown(moved,true),"and never opens the patients of the other facility");
 }
 @Test void onlyThePatientsBesideTheRegistryAreSent()throws Exception{
  Set<UUID> many=new HashSet<>();for(int i=0;i<60_000;i++)many.add(UUID.randomUUID());
  var scope=new FacilityPatients(tenant,facility,many,Set.of(foreign));
  try(Connection c=runtime()){assertEquals(1,((Object[])PatientScopeSql.listed(c,scope).getArray()).length);}
  assertEquals(60_001,scope.size());assertTrue(scope.contains(foreign)&&scope.containsAll(many)&&!scope.contains(here));
 }
 @Test void theColumnMustNameItsTable(){
  for(String bad:new String[]{"patient_id","scope_registry.patient_id","o.patient_id OR true",""})
   assertThrows(IllegalArgumentException.class,()->PatientScopeSql.permitted(bad,Set.of()),bad);
 }
}
