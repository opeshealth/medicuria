package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jwt.Jwt;

/** An acting director decides only on the days they are named for, checked at each request on real PostgreSQL. Synthetic values only. */
final class ActingDirectorPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),director=UUID.randomUUID(),acting=UUID.randomUUID();
 private static final ZoneId ZONE=ZoneId.of("Africa/Douala");
 private static final String[] RIGHTS={"gov:read","gov:actions_manage","gov:budget_manage","m21:read","m21:approve","documents:attach","gov:acting"};
 private static String env(String k){return String.valueOf(System.getenv(k));}
 private final DriverManagerDataSource ds=new DriverManagerDataSource(env("MEDICURIA_OPS_TEST_JDBC_URL"),env("MEDICURIA_OPS_TEST_DB_USER"),env("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate owner=new JdbcTemplate(new DriverManagerDataSource(env("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_OPS_TEST_ADMIN_USER"),env("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 private final WorkforceAdmission admission=new WorkforceAdmission(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),ZONE.getId());

 private Set<String> today(UUID who,UUID facility,String...rights){
  return admission.requireAuthoritativeGrant(Jwt.withTokenValue("t").header("alg","none").subject(who.toString()).claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString())
   .claim("medicuria_permissions",List.of(rights)).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+300).claim("medicuria_grant_revision",1L).build()).permissions();
 }
 private void grant(UUID who,UUID facility,String...rights){
  owner.update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,string_to_array(?,','),true,now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 day',?,'test')",cell,facility,who,String.join(",",rights),UUID.randomUUID());
 }
 private void name(UUID facility,int from,int to){
  LocalDate day=LocalDate.now(ZONE);
  owner.update("INSERT INTO medicuria_operations.gov_delegations(cell_id,facility_id,delegation_id,delegate_id,starts_on,ends_on,created_by) VALUES(?,?,?,?,?,?,?)",
   cell,facility,UUID.randomUUID(),acting,java.sql.Date.valueOf(day.plusDays(from)),java.sql.Date.valueOf(day.plusDays(to)),director);
 }

 @Test void theDecisionsFollowTheDatesAndEndWithTheDelegation(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  grant(acting,fac,RIGHTS);
  Set<String> reads=Set.of("gov:read","m21:read","documents:attach","gov:acting");
  assertEquals(reads,today(acting,fac,RIGHTS),"not named: they only read");
  name(fac,-9,-2);name(fac,2,9);
  assertEquals(reads,today(acting,fac,RIGHTS),"named for other days");
  UUID other=UUID.randomUUID();name(other,0,0);
  assertEquals(reads,today(acting,fac,RIGHTS),"named in another hospital");
  name(fac,0,0);
  assertEquals(Set.of(RIGHTS),today(acting,fac,RIGHTS),"named for today");
  owner.update("UPDATE medicuria_operations.gov_delegations SET state='ENDED',ended_by=?,ended_at=now(),version=version+1 WHERE facility_id=? AND starts_on=ends_on",director,fac);
  assertEquals(reads,today(acting,fac,RIGHTS),"the next request after the end");
 }
 @Test void theDirectorByOfficeAndEverybodyElseAreNeverLimited(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  String[] office=Arrays.copyOf(RIGHTS,RIGHTS.length+1);office[RIGHTS.length]="gov:director";
  grant(director,fac,office);
  assertEquals(Set.of(office),today(director,fac,office));
  UUID buyer=UUID.randomUUID();grant(buyer,fac,"m21:read","m21:approve");
  assertEquals(Set.of("m21:read","m21:approve"),today(buyer,fac,"m21:read","m21:approve"));
 }
}
