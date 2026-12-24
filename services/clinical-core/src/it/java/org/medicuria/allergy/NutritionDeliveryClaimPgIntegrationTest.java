package org.medicuria.allergy;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.events.nutrition.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M07 to M26 delivery in its own restricted login: no transaction is open while M32 or M26 is called, and a stopped worker loses nothing. Synthetic content only. */
final class NutritionDeliveryClaimPgIntegrationTest {
 private final SafetyPgFixture fx=new SafetyPgFixture();
 private static void due()throws SQLException{try(var c=admin()){exec(c,"UPDATE m07_nutrition_delivery.receipts SET next_attempt_at=clock_timestamp() WHERE completed_at IS NULL");}}

 @Test void theReceiptIsClaimedBeforeTheCallAndClosedOnceAfterIt()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));fx.base();fx.activateM07Config(true);
  String login="nutrition_claim_"+UUID.randomUUID().toString().substring(0,8),password=UUID.randomUUID().toString();
  UUID cell=UUID.randomUUID();
  var a=fx.who(M07_CAPS);UUID patient=fx.patient();
  try(var c=admin();var s=c.createStatement()){
   s.execute("DO $x$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='medicuria_nutrition_delivery') THEN CREATE ROLE medicuria_nutrition_delivery NOLOGIN NOINHERIT; END IF; END $x$");
   s.execute("CREATE ROLE "+login+" LOGIN NOINHERIT PASSWORD '"+password+"'");
   s.execute("GRANT medicuria_nutrition_delivery TO "+login+" WITH INHERIT FALSE, SET TRUE");
   s.execute(Files.readString(Path.of("../../deploy/production/commissioning/m07_nutrition_delivery.sql")));
   s.execute(Files.readString(Path.of("../../deploy/production/commissioning/m04_nutrition_context_delivery.sql")));
   exec(c,"INSERT INTO m07_nutrition_delivery.bindings VALUES(?,?,?,?,?,'https://m26.synthetic.test','m26-test','https://issuer.synthetic.test','https://m32.synthetic.test','nutrition-test',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes')",login,cell,a.tenantId(),a.facilityId(),a.actorId());
  }
  var entry=new Entry("allergy",null,"high","confirmed","active",SUBSTANCES,"S1",null,"Synthetic S1",null,List.of(new Reaction(MANIFESTATIONS,"R1","Synthetic reaction","moderate")),null,"PATIENT",null,null);
  new AllergyJdbc(fx.scoped(a),new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get)).record(a,UUID.randomUUID(),patient,entry,fx.now);
  var scope=new AllergyDelivery.Scope(cell,a.tenantId(),a.facilityId(),a.actorId(),"https://m26.synthetic.test","m26-test","https://issuer.synthetic.test","https://m32.synthetic.test","nutrition-test");
  AllergyDelivery.Connections connections=()->DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),login,password);
  var sent=new ArrayList<UUID>();var crash=new boolean[]{true};
  AllergyDelivery[] other=new AllergyDelivery[1];
  var relay=new AllergyDelivery(scope,connections,new AllergyDelivery.Recipient(){
   @Override public boolean permitted(UUID p,java.time.Instant t){return true;}
   @Override public void send(UUID p,UUID key,long version,Map<String,Object> feed){
    try{
     assertEquals(0L,count("SELECT count(*) FROM pg_stat_activity WHERE usename=? AND state LIKE 'idle in transaction%'",login),"no transaction is open during the remote call");
     assertEquals(sent.size()+1L,count("SELECT attempts FROM m07_nutrition_delivery.receipts WHERE patient_id=?",patient),"the claim is committed before the call");
     assertFalse(other[0].deliverOne(),"a second worker does not take a claimed receipt");
    }catch(SQLException e){throw new AssertionError(e);}
    sent.add(key);
    if(crash[0])throw new IllegalStateException("synthetic worker stop");
   }
  });
  other[0]=new AllergyDelivery(scope,connections,new AllergyDelivery.Recipient(){
   @Override public boolean permitted(UUID p,java.time.Instant t){throw new AssertionError("claimed twice");}
   @Override public void send(UUID p,UUID k,long v,Map<String,Object> f){throw new AssertionError("claimed twice");}
  });
  assertEquals(1,relay.capture());
  assertThrows(IllegalStateException.class,relay::deliverOne);
  assertFalse(relay.deliverOne(),"it waits for the claim time");assertFalse(relay.caughtUp());
  crash[0]=false;due();
  assertTrue(relay.deliverOne());assertTrue(relay.caughtUp());
  assertEquals(2,sent.size());assertEquals(sent.get(0),sent.get(1),"the recipient sees the same command");
  assertEquals("DELIVERED",str("SELECT disposition FROM m07_nutrition_delivery.receipts WHERE patient_id=?",patient));
  // The same list is told again twice a day, only for a patient in a bed.
  var news=new ArrayList<Map<String,Object>>();var time=new java.time.Instant[]{java.time.Instant.now()};
  var clock=new java.time.Clock(){
   @Override public java.time.ZoneId getZone(){return java.time.ZoneOffset.UTC;}
   @Override public java.time.Clock withZone(java.time.ZoneId z){return this;}
   @Override public java.time.Instant instant(){return time[0];}
  };
  var daily=new AllergyNews(relay,new AllergyNews.Recipient(){
   @Override public boolean permitted(UUID p,java.time.Instant t){return true;}
   @Override public void sendNews(UUID p,UUID k,long v,Map<String,Object> n){assertEquals(patient,p);news.add(n);}
  },clock);
  assertEquals(0,daily.tell(()->{}),"no bed, no news");
  try(var c=admin()){
   UUID ward=UUID.randomUUID(),bed=UUID.randomUUID();
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',now())",a.tenantId(),a.facilityId(),ward,"NEWS"+UUID.randomUUID().toString().substring(0,6).toUpperCase());
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',now())",a.tenantId(),a.facilityId(),bed,ward);
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),?,clock_timestamp(),gen_random_uuid())",a.tenantId(),a.facilityId(),bed,patient);
  }
  assertEquals(0,daily.tell(()->{}),"the ward is not read again at once");
  time[0]=time[0].plusSeconds(600);assertEquals(1,daily.tell(()->{}));
  time[0]=time[0].plusSeconds(3600);assertEquals(0,daily.tell(()->{}),"already told today");
  time[0]=time[0].plusSeconds(12*3600);assertEquals(1,daily.tell(()->{}));
  assertEquals(1L,news.get(1).get("sourceVersion"));assertEquals(1,((List<?>)news.get(1).get("allergenCodes")).size());assertEquals(time[0].toString(),news.get(1).get("readAt"));
  try(var c=admin()){
   assertEquals("23503",assertThrows(SQLException.class,()->exec(c,"INSERT INTO m07_nutrition_delivery.receipts(tenant_id,facility_id,source_event_id,patient_id,list_version) SELECT tenant_id,facility_id,event_id,gen_random_uuid(),1 FROM clinical_outbox WHERE tenant_id=? AND event_id NOT IN (SELECT source_event_id FROM m07_nutrition_delivery.receipts) LIMIT 1",a.tenantId())).getSQLState(),"a receipt names a patient of the registry");
   exec(c,"DELETE FROM m07_nutrition_delivery.bindings WHERE database_login=?",login);
  }
 }
}
