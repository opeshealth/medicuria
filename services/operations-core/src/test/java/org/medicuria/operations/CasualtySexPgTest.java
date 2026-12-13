package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * V510 on real PostgreSQL: a casualty's sex is MALE or FEMALE, or empty while not yet recorded (mass-casualty quick entry). UNKNOWN and OTHER
 * are refused by the table itself, whatever the caller. Synthetic rows only, written as the migration owner. Runs when MEDICURIA_OPS_PG_TEST=1.
 */
final class CasualtySexPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static JdbcTemplate owner(){
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private static final String INSERT="INSERT INTO medicuria_operations.m29_casualties(cell_id,facility_id,casualty_id,incident_version,tag_number,triage_tag,sex,registered_by,updated_by)"
  +" VALUES(?,?,?,1,?,'MINIMAL',?,?,?)";
 private static int insert(JdbcTemplate db,UUID cell,UUID fac,int tag,String sex){
  UUID actor=UUID.randomUUID();return db.update(INSERT,cell,fac,UUID.randomUUID(),tag,sex,actor,actor);
 }

 @Test void onlyMaleFemaleOrNotRecorded(){
  ready();var db=owner();UUID cell=UUID.randomUUID(),fac=UUID.randomUUID();
  assertEquals(1,insert(db,cell,fac,1,"MALE"));
  assertEquals(1,insert(db,cell,fac,2,"FEMALE"));
  assertEquals(1,insert(db,cell,fac,3,null),"quick entry: sex not yet recorded is empty");
  String[] refusedValues={"UNKNOWN","OTHER","U","X","male"};
  for(int i=0;i<refusedValues.length;i++){
   String refused=refusedValues[i];int tag=10+i;
   assertThrows(Exception.class,()->insert(db,cell,fac,tag,refused),refused+" is not a sex");
  }
  assertEquals(1L,db.queryForObject("SELECT count(*) FROM medicuria_operations.m29_casualties WHERE cell_id=? AND facility_id=? AND sex IS NULL",Long.class,cell,fac));
 }

 @Test void noColumnDefaultInventsAValue(){
  ready();
  assertNull(owner().queryForObject("SELECT column_default FROM information_schema.columns WHERE table_schema='medicuria_operations' AND table_name='m29_casualties' AND column_name='sex'",String.class));
  assertEquals("YES",owner().queryForObject("SELECT is_nullable FROM information_schema.columns WHERE table_schema='medicuria_operations' AND table_name='m29_casualties' AND column_name='sex'",String.class));
 }
}
