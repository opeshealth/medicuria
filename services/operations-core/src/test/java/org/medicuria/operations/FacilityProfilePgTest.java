package org.medicuria.operations;

import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.FacilityProfileService.*;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M29 shared facility profile on real PostgreSQL through the restricted runtime role. Synthetic values only. */
final class FacilityProfilePgTest {
 private static final String PNG=Base64.getEncoder().encodeToString(new byte[]{(byte)0x89,'P','N','G',13,10,26,10,0,0});
 /** A PNG header whose IHDR colour type is the given one: 6 carries an alpha channel, 2 is opaque RGB. */
 private static String png(int colourType){
  byte[] b=new byte[40];byte[] head={(byte)0x89,'P','N','G',13,10,26,10,0,0,0,13,'I','H','D','R',0,0,0,1,0,0,0,1,8,(byte)colourType};
  System.arraycopy(head,0,b,0,head.length);return Base64.getEncoder().encodeToString(b);
 }
 private static final String SEAL=png(6);
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),admin=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private OperationsStore store(){return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime");}
 private FacilityProfileService service(){return new FacilityProfileService(store(),new JdbcTemplate(ds));}
 private OperationWorkflow.Actor actor(UUID facility,String...p){return new OperationWorkflow.Actor(admin,cell,facility,Set.of(p));}
 private OperationWorkflow.Actor manager(){return actor(fac,"m29:settings_manage","m29:read");}
 private static Values values(String name,String currency){return new Values(name,currency,"fr","DD/MM/YYYY","24H","Synthetic Road 1","+000 111 222",null,null,null,null,null,null);}
 private static ChangeRequest request(long version,UUID command,Values v){return new ChangeRequest(version,command,"synthetic test",v);}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private Long admin(String sql,Object...a){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"))).queryForObject(sql,Long.class,a);}

 @Test void unconfiguredFacilityGetsDocumentedDefaultsAndNoInventedNameOrCurrency(){
  ready();var p=service().current(actor(fac,"m22:read"));
  assertFalse(p.configured());assertEquals(0,p.version());
  assertNull(p.values().hospitalName());assertNull(p.values().defaultCurrency());assertEquals("en",p.values().defaultLanguage());
 }
 @Test void changeIsVersionedAuditedImmediateAndReplaySafe(){
  ready();var s=service();UUID command=UUID.randomUUID();
  var v1=s.change(manager(),request(0,command,values("Synthetic Hospital","XAF")));
  assertEquals(1,v1.version());
  assertEquals(v1,s.change(manager(),request(0,command,values("Synthetic Hospital","XAF"))),"same command and content replays");
  denied("idempotency_collision",()->s.change(manager(),request(0,command,values("Other","XAF"))));
  // a second service instance sees the change at once: nothing is cached
  var other=service();
  var v2=s.change(manager(),request(1,UUID.randomUUID(),new Values("Synthetic Hospital","EUR","fr","DD/MM/YYYY","24H","Synthetic Road 1","+000 111 222",null,"image/png",PNG,null,null,null)));
  assertEquals("EUR",other.current(actor(fac,"m22:read")).values().defaultCurrency());assertEquals(2,v2.version());
  denied("idempotency_result_superseded",()->s.change(manager(),request(0,command,values("Synthetic Hospital","XAF"))));
  denied("facility_profile_unchanged",()->s.change(manager(),request(2,UUID.randomUUID(),v2.values())));
  var history=s.history(manager(),10);
  assertEquals(List.of("defaultCurrency","logo"),history.getFirst().changedFields());assertEquals(admin.toString(),history.getFirst().changedBy());
  assertEquals(2L,admin("SELECT count(*) FROM medicuria_operations.facility_profile_audit WHERE facility_id=? AND actor_id=?",fac,admin));
 }
 @Test void cityAndOwnSealAreOptionalVersionedAndRemovable(){
  ready();var s=service();
  var v1=s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic Hospital","XAF")));
  assertNull(v1.values().city());assertNull(v1.values().sealBase64(),"no seal stored: the default Medicuria seal is drawn by the application");
  var with=new Values("Synthetic Hospital","XAF","fr","DD/MM/YYYY","24H","Synthetic Road 1","+000 111 222",null,null,null," Douala-CM ","image/png",SEAL);
  var v2=s.change(manager(),request(1,UUID.randomUUID(),with));
  assertEquals("Douala-CM",v2.values().city());assertEquals(SEAL,v2.values().sealBase64());
  assertEquals(List.of("city","seal"),s.history(manager(),1).getFirst().changedFields());
  var v3=s.change(manager(),request(2,UUID.randomUUID(),values("Synthetic Hospital","XAF")));
  assertNull(v3.values().city());assertNull(v3.values().sealMediaType());
 }
 /** V1395: the letterhead reads these three; until then the service dropped them. */
 @Test void openingHoursConfidentialityLineAndPaleSealAreKept(){
  ready();var s=service();
  var v1=s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic Hospital","XAF")));
  assertNull(v1.values().openingHours());assertEquals(Boolean.TRUE,v1.values().sealWatermark(),"shown unless the hospital hides it");
  var with=new Values("Synthetic Hospital","XAF","fr","DD/MM/YYYY","24H",v1.values().address(),v1.values().phone(),v1.values().email(),null,null,null,null,null,null,null," 24 h/24 ","Confidentiel",false);
  var v2=s.change(manager(),request(1,UUID.randomUUID(),with));
  assertEquals("24 h/24",v2.values().openingHours());assertEquals("Confidentiel",v2.values().confidentialityLine());assertEquals(Boolean.FALSE,v2.values().sealWatermark());
  assertEquals(List.of("openingHours","confidentialityLine","sealWatermark"),s.history(manager(),1).getFirst().changedFields());
 }
 @Test void staleAndConcurrentChangesAreRefused()throws Exception{
  ready();var s=service();s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic A","XAF")));
  denied("stale_version",()->s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic B","XAF"))));
  try(var pool=Executors.newFixedThreadPool(4)){
   List<Future<Boolean>> done=new ArrayList<>();
   for(int i=0;i<4;i++){String name="Synthetic race "+i;done.add(pool.submit(()->{
    try{service().change(manager(),request(1,UUID.randomUUID(),values(name,"XAF")));return true;}
    catch(WorkflowViolation e){assertEquals("stale_version",e.getMessage());return false;}}));}
   int won=0;for(var f:done)if(f.get(30,TimeUnit.SECONDS))won++;
   assertEquals(1,won);
  }
 }
 @Test void permissionFacilityAndHistoryAreEnforced(){
  ready();var s=service();
  assertThrows(WorkflowViolation.class,()->s.change(actor(fac,"m29:read"),request(0,UUID.randomUUID(),values("Synthetic","XAF"))));
  s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic","XAF")));
  assertFalse(s.current(actor(UUID.randomUUID(),"m29:read")).configured(),"another hospital sees nothing");
  var raw=new JdbcTemplate(ds);
  assertEquals(0L,raw.queryForObject("SELECT count(*) FROM medicuria_operations.facility_profile_versions",Long.class),"no scope, no rows");
  for(String sql:List.of("UPDATE medicuria_operations.facility_profile_versions SET hospital_name='X1'","DELETE FROM medicuria_operations.facility_profile_audit"))
   assertThrows(DataAccessException.class,()->raw.update(sql));
  assertEquals(2L,admin("SELECT count(*) FROM pg_class WHERE relname IN('facility_profile_versions','facility_profile_audit') AND relrowsecurity AND relforcerowsecurity"));
  assertEquals(2L,admin("SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgname='m39_cell_write_fence' AND c.relname IN('facility_profile_versions','facility_profile_audit')"));
 }
 @Test void aFacilityMemberWithoutAnyPermissionReadsOnlyTheirOwnFacilityAndCanDoNothingElse(){
  ready();var s=service();
  s.change(manager(),request(0,UUID.randomUUID(),values("Synthetic","XAF")));
  // what FacilityMembership gives the display route: the token's scope and no permission
  var member=new OperationWorkflow.Actor(UUID.randomUUID(),cell,fac,Set.of());
  assertEquals("Synthetic",s.current(member).values().hospitalName());
  assertFalse(s.current(new OperationWorkflow.Actor(member.actor(),cell,UUID.randomUUID(),Set.of())).configured(),"another facility of the same cell sees nothing");
  assertFalse(s.current(new OperationWorkflow.Actor(member.actor(),UUID.randomUUID(),fac,Set.of())).configured(),"the same facility id in another cell sees nothing");
  denied("capability_denied",()->s.history(member,10));
  denied("capability_denied",()->s.change(member,request(1,UUID.randomUUID(),values("Other","XAF"))));
  assertEquals(1,s.current(manager()).version(),"the refused change wrote nothing");
  assertEquals(1L,admin("SELECT count(*) FROM medicuria_operations.facility_profile_audit WHERE facility_id=?",fac));
 }
 @Test void unsafeValuesAreRefused(){
  Values ok=values("Synthetic","XAF");
  for(Values bad:List.of(values("X","XAF"),values("Synthetic","ZZZ"),values("Synthetic","XAU"),values("Synthetic","xaf"),
    new Values(ok.hospitalName(),"XAF","de","DD/MM/YYYY","24H",null,null,null,null,null,null,null,null),
    new Values(ok.hospitalName(),"XAF","en","MM-DD","24H",null,null,null,null,null,null,null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,"call me",null,null,null,null,null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,"nobody",null,null,null,null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,"image/svg+xml","PHN2Zz4=",null,null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,"image/png","PHN2Zz4=",null,null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,"image/png","A".repeat(24004),null,null,null),
    // city too short; a seal without its media type; a seal that is not a PNG; an opaque PNG (colour type 2 cannot be transparent)
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,null,null,"D",null,null),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,null,null,null,null,SEAL),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,null,null,null,"image/jpeg",SEAL),
    new Values(ok.hospitalName(),"XAF","en","DD/MM/YYYY","24H",null,null,null,null,null,null,"image/png",png(2))))
   denied("invalid_facility_profile",()->FacilityProfileService.validate(bad));
  assertEquals("XAF",FacilityProfileService.validate(ok).defaultCurrency());
 }
}
