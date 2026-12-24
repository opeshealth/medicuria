package org.medicuria.allergy;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.events.nutrition.AllergyDelivery;
import org.medicuria.events.nutrition.ContextDelivery;
import org.medicuria.safety.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M04 to M26 patient context: the bed trigger projects every placement and discharge, the restricted worker delivers the newest state once. Synthetic content only. */
final class NutritionContextDeliveryPgIntegrationTest {
 private final SafetyPgFixture fx=new SafetyPgFixture();

 private static void assign(Connection c,UUID tenant,UUID facility,UUID bed,UUID encounter,UUID patient)throws SQLException{
  exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,?,clock_timestamp(),gen_random_uuid())",
   tenant,facility,bed,encounter,patient);
 }
 private static void release(Connection c,UUID patient,String reason)throws SQLException{
  exec(c,"UPDATE bed_assignments SET release_command_id=gen_random_uuid(),released_at=clock_timestamp(),released_by=gen_random_uuid(),release_reason=? WHERE patient_id=? AND released_at IS NULL",reason,patient);
 }

 /** A move as the bed service makes it: the old bed is freed and the new one given in one transaction, by one command (V1321 refuses anything else). */
 private static void move(Connection c,UUID tenant,UUID facility,UUID bed,UUID encounter,UUID patient)throws SQLException{
  UUID command=UUID.randomUUID();c.setAutoCommit(false);
  try{
   exec(c,"UPDATE bed_assignments SET release_command_id=?,released_at=clock_timestamp(),released_by=gen_random_uuid(),release_reason='TRANSFERRED' WHERE patient_id=? AND released_at IS NULL",command,patient);
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,gen_random_uuid(),?,?,?,?,clock_timestamp(),gen_random_uuid())",tenant,facility,command,bed,encounter,patient);
   c.commit();
  }finally{c.setAutoCommit(true);}
 }

 @Test void theDietTheWardWroteGoesToTheKitchenAndEndsWithTheStay()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));fx.base();
  UUID ward=UUID.randomUUID(),bed1=UUID.randomUUID(),bed2=UUID.randomUUID(),encounter=UUID.randomUUID(),patient=fx.patient();var a=fx.who(M07_CAPS);
  String last="SELECT %s FROM m04_nutrition_context_events WHERE patient_id=? ORDER BY context_version DESC LIMIT 1";
  try(var c=admin()){
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',now())",a.tenantId(),a.facilityId(),ward,"DIET"+UUID.randomUUID().toString().substring(0,6).toUpperCase());
   for(UUID bed:List.of(bed1,bed2))exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',now())",a.tenantId(),a.facilityId(),bed,ward,bed==bed1?"B1":"B2");
   exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'discharge.payment_before_bed_release',1,gen_random_uuid(),false,'HOSPITAL_POLICY',gen_random_uuid(),now())",a.tenantId(),a.facilityId());
   assign(c,a.tenantId(),a.facilityId(),bed1,encounter,patient);
   assertNull(str(String.format(last,"ward_diet"),patient));
   exec(c,"INSERT INTO adt_stay_details(tenant_id,facility_id,encounter_id,revision,command_id,patient_id,admission_reason,diet,allergies,resuscitation_status,author_is_prescriber,recorded_by,recorded_at) VALUES(?,?,?,1,gen_random_uuid(),?,'synthetic','No salt','','FULL_TREATMENT',false,gen_random_uuid(),clock_timestamp())",a.tenantId(),a.facilityId(),encounter,patient);
   assertEquals("WARD_DIET",str(String.format(last,"reason"),patient));assertEquals("No salt",str(String.format(last,"ward_diet"),patient));
   move(c,a.tenantId(),a.facilityId(),bed2,encounter,patient);
   assertEquals("B2",str(String.format(last,"bed_code"),patient));assertEquals("No salt",str(String.format(last,"ward_diet"),patient),"the diet moves with the patient");
   exec(c,"INSERT INTO patient_registration_demographics(tenant_id,facility_id,patient_id,legal_name,birth_information_status,preferred_language,recorded_at) VALUES(?,?,?,'Synthetic Old','UNKNOWN','fr',now()) ON CONFLICT DO NOTHING",a.tenantId(),a.facilityId(),patient);
   exec(c,"UPDATE patient_registration_demographics SET preferred_language=preferred_language WHERE patient_id=?",patient);
   assertEquals("BED_ASSIGNED",str(String.format(last,"reason"),patient),"nothing is sent when the name stays the same");
   exec(c,"UPDATE patient_registration_demographics SET legal_name='Synthetic Corrected' WHERE patient_id=?",patient);
   assertEquals("NAME_CHANGED",str(String.format(last,"reason"),patient));assertEquals("Synthetic Corrected",str(String.format(last,"patient_label"),patient));
   assertEquals("B2",str(String.format(last,"bed_code"),patient));assertEquals("No salt",str(String.format(last,"ward_diet"),patient),"the diet is repeated, never lost");
   release(c,patient,"DISCHARGED");
   assertEquals("false",str(String.format(last,"admitted::text"),patient));assertNull(str(String.format(last,"ward_diet"),patient),"the diet ends with the stay");
  }
 }

 @Test void placementsAndDischargeAreProjectedAndDeliveredNewestFirstOnce()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));fx.base();
  String login="nutrition_ctx_"+UUID.randomUUID().toString().substring(0,8),password=UUID.randomUUID().toString();
  UUID cell=UUID.randomUUID(),ward=UUID.randomUUID(),bed1=UUID.randomUUID(),bed2=UUID.randomUUID(),encounter=UUID.randomUUID();
  var a=fx.who(M07_CAPS);UUID patient=fx.patient();
  String wardCode="CTX"+UUID.randomUUID().toString().substring(0,6).toUpperCase();
  try(var c=admin();var s=c.createStatement()){
   s.execute("DO $x$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='medicuria_nutrition_delivery') THEN CREATE ROLE medicuria_nutrition_delivery NOLOGIN NOINHERIT; END IF; END $x$");
   s.execute("CREATE ROLE "+login+" LOGIN NOINHERIT PASSWORD '"+password+"'");
   s.execute("GRANT medicuria_nutrition_delivery TO "+login+" WITH INHERIT FALSE, SET TRUE");
   s.execute(Files.readString(Path.of("../../deploy/production/commissioning/m07_nutrition_delivery.sql")));
   s.execute(Files.readString(Path.of("../../deploy/production/commissioning/m04_nutrition_context_delivery.sql")));
   exec(c,"INSERT INTO m07_nutrition_delivery.bindings VALUES(?,?,?,?,?,'https://m26.synthetic.test','m26-test','https://issuer.synthetic.test','https://m32.synthetic.test','nutrition-test',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes')",login,cell,a.tenantId(),a.facilityId(),a.actorId());
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',now())",a.tenantId(),a.facilityId(),ward,wardCode);
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',now())",a.tenantId(),a.facilityId(),bed1,ward);
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,'B2','IN_SERVICE',now())",a.tenantId(),a.facilityId(),bed2,ward);
   // The raw releases below ask no billing service: this hospital does not make a discharge wait for the cashier (V1231).
   exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'discharge.payment_before_bed_release',1,gen_random_uuid(),false,'HOSPITAL_POLICY',gen_random_uuid(),now())",a.tenantId(),a.facilityId());
   assign(c,a.tenantId(),a.facilityId(),bed1,encounter,patient);
   move(c,a.tenantId(),a.facilityId(),bed2,encounter,patient); // only the new placement is projected
   assertEquals(2L,count("SELECT count(*) FROM m04_nutrition_context_events WHERE patient_id=?",patient),"one event per placement, none for the release of a move");
   release(c,patient,"DISCHARGED");
   assertEquals(3L,count("SELECT count(*) FROM m04_nutrition_context_events WHERE patient_id=?",patient));
   assertEquals("false",str("SELECT admitted::text FROM m04_nutrition_context_events WHERE patient_id=? ORDER BY context_version DESC LIMIT 1",patient),"discharge sets admitted false");
   assertEquals("B2",str("SELECT bed_code FROM m04_nutrition_context_events WHERE patient_id=? ORDER BY context_version DESC LIMIT 1",patient),"the last location stays: M26 requires one");
   assertThrows(SQLException.class,()->exec(c,"UPDATE m04_nutrition_context_events SET admitted=true WHERE patient_id=?",patient),"events are immutable");
  }
  var scope=new AllergyDelivery.Scope(cell,a.tenantId(),a.facilityId(),a.actorId(),"https://m26.synthetic.test","m26-test","https://issuer.synthetic.test","https://m32.synthetic.test","nutrition-test");
  AllergyDelivery.Connections connections=()->DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),login,password);
  var sent=new ArrayList<Map<String,Object>>();
  var relay=new ContextDelivery(scope,connections,new ContextDelivery.Recipient(){
   @Override public boolean permitted(UUID p,java.time.Instant t){return true;}
   @Override public void sendContext(UUID p,UUID key,long version,Map<String,Object> context){
    try{assertEquals(0L,count("SELECT count(*) FROM pg_stat_activity WHERE usename=? AND state LIKE 'idle in transaction%'",login),"no transaction is open during the remote call");}
    catch(SQLException e){throw new AssertionError(e);}
    assertEquals(key.toString(),context.get("sourceEventId"));assertEquals(version,context.get("identityVersion"));
    sent.add(context);
   }
  });
  assertEquals(3,relay.capture());assertEquals(0,relay.capture(),"capture is idempotent");assertFalse(relay.caughtUp());
  assertTrue(relay.deliverOne());
  assertFalse(relay.deliverOne(),"older states of the patient are superseded, not sent");assertTrue(relay.caughtUp());
  assertEquals(1,sent.size());
  assertEquals(false,sent.get(0).get("admitted"));assertEquals(wardCode,sent.get(0).get("wardCode"));assertEquals("B2",sent.get(0).get("bedCode"));
  assertEquals(1L,count("SELECT count(*) FROM m07_nutrition_delivery.context_receipts WHERE patient_id=? AND disposition='DELIVERED'",patient));
  assertEquals(2L,count("SELECT count(*) FROM m07_nutrition_delivery.context_receipts WHERE patient_id=? AND disposition='SUPERSEDED'",patient));
  try(var d=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),login,password);var s=d.createStatement()){
   s.execute("SET ROLE medicuria_nutrition_delivery");
   assertEquals("42501",assertThrows(SQLException.class,()->s.executeUpdate("UPDATE public.m04_nutrition_context_events SET admitted=true")).getSQLState(),"the delivery login cannot change events");
  }
  try(var c=admin()){
   exec(c,"DELETE FROM m07_nutrition_delivery.bindings WHERE database_login=?",login);
   // backfill: a current stay that has no event gets one, a second run adds nothing
   exec(c,"ALTER TABLE bed_assignments DISABLE TRIGGER m04_nutrition_context_capture");
   try{assign(c,a.tenantId(),a.facilityId(),bed1,UUID.randomUUID(),patient);}
   finally{exec(c,"ALTER TABLE bed_assignments ENABLE TRIGGER m04_nutrition_context_capture");}
   String backfill=Files.readString(Path.of("../../deploy/production/commissioning/m04_nutrition_context_backfill.sql"));
   long before=count("SELECT count(*) FROM m04_nutrition_context_events WHERE patient_id=?",patient);
   try(var s=c.createStatement()){s.execute(backfill);}
   assertEquals(before+1,count("SELECT count(*) FROM m04_nutrition_context_events WHERE patient_id=?",patient));
   assertEquals("BACKFILL",str("SELECT reason FROM m04_nutrition_context_events WHERE patient_id=? ORDER BY context_version DESC LIMIT 1",patient));
   try(var s=c.createStatement()){s.execute(backfill);}
   assertEquals(before+1,count("SELECT count(*) FROM m04_nutrition_context_events WHERE patient_id=?",patient),"the backfill is idempotent");
  }
 }
}
