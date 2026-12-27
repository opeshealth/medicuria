package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** Medicine reference and relations (two-person approval, never deleted) against PostgreSQL as the restricted runtime role with FORCE RLS. SYNTHETIC data only. */
@SpringBootTest(classes={Db.class,SecondPersonService.class,MedicineReferenceService.class,MedicineReferencePgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class MedicineReferencePgIntegrationTest {
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
 }
 @Autowired MedicineReferenceService service;@Autowired SecondPersonService people;
 UUID cell,fac;Actor maker,checker,reader;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  cell=UUID.randomUUID();fac=UUID.randomUUID();
  maker=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ,Perm.CONFIG_PROPOSE,Perm.CONFIG_REVIEW));
  checker=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ,Perm.CONFIG_REVIEW));
  reader=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ));
 }
 private UUID id(Reply r,String k){return Db.uuid(((Map<?,?>)r.body()).get(k));}

 @Test void referenceNeedsASecondPersonAndANewVersionSupersedesTheOld(){
  var p=new MedicineReferenceService.ProposeReference(List.of("Brand A"),"500 mg","1 tablet 3 times a day","Not with milk","20","Drug committee 2026-12");
  UUID key=UUID.randomUUID();
  UUID ref=id(service.proposeReference(maker,key,"SYNAMX500",p),"referenceId");
  assertEquals(ref,id(service.proposeReference(maker,key,"SYNAMX500",p),"referenceId"),"retry makes no duplicate");
  assertNull(service.read(reader,"SYNAMX500").get("reference"));
  assertEquals("self_approval_denied",assertThrows(Violation.class,()->service.decideReference(maker,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(true,null))).getMessage());
  assertThrows(Violation.class,()->service.decideReference(reader,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(true,null)));
  service.decideReference(checker,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(true,null));
  Map<?,?> active=(Map<?,?>)service.read(reader,"SYNAMX500").get("reference");
  assertEquals("1 tablet 3 times a day",active.get("usualAdultDose"));assertEquals(List.of("Brand A"),active.get("brandNames"));
  UUID ref2=id(service.proposeReference(maker,UUID.randomUUID(),"SYNAMX500",new MedicineReferenceService.ProposeReference(List.of(),"500 mg","2 tablets twice a day",null,null,"Drug committee 2027-01")),"referenceId");
  service.decideReference(checker,UUID.randomUUID(),ref2,new MedicineReferenceService.Decide(true,null));
  assertEquals("2 tablets twice a day",((Map<?,?>)service.read(reader,"SYNAMX500").get("reference")).get("usualAdultDose"));
  assertEquals("RETIRED",((Map<?,?>)service.retire(checker,UUID.randomUUID(),"reference",ref2,new MedicineReferenceService.Retire("Withdrawn by committee")).body()).get("status"));
  assertNull(service.read(reader,"SYNAMX500").get("reference"));
 }

 /** Setting REFERENCE: off only when two people agree; then the one pharmacist finishes a proposal, and the row and the audit line say so. */
 @Test void onePersonMayWriteAndApproveOnceTheHospitalSaysSo(){
  var asked=(Map<?,?>)people.change(maker,UUID.randomUUID(),"reference",new SecondPersonService.Change(false,0L,"There is one pharmacist here")).body();
  people.answer(checker,UUID.randomUUID(),Db.uuid(asked.get("requestId")),new SecondPersonService.Answer(true));
  UUID ref=id(service.proposeReference(maker,UUID.randomUUID(),"SYNONE",new MedicineReferenceService.ProposeReference(null,"500 mg",null,null,null,"Hospital list")),"referenceId");
  service.decideReference(maker,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(true,null));
  UUID sub=id(service.proposeRelation(maker,UUID.randomUUID(),"SYNONE",new MedicineReferenceService.ProposeRelation("SUBSTITUTE","SYNTWO",null,null,null,"Equivalence list")),"relationId");
  service.decideRelation(maker,UUID.randomUUID(),sub,new MedicineReferenceService.Decide(true,null));
  var admin=new JdbcTemplate(PgFixture.admin());
  assertEquals(true,admin.queryForObject("SELECT single_person_allowed FROM medicuria_pharmacy.medicine_reference WHERE reference_id=?",Boolean.class,ref));
  assertEquals("true",admin.queryForObject("SELECT details->>'singlePerson' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='APPROVED'",String.class,sub));
 }

 @Test void rejectingNeedsAReasonAndAnotherFacilitySeesNothing(){
  UUID ref=id(service.proposeReference(maker,UUID.randomUUID(),"SYNPARA",new MedicineReferenceService.ProposeReference(null,"500 mg",null,null,null,"Hospital list")),"referenceId");
  assertEquals("reason_required",assertThrows(Violation.class,()->service.decideReference(checker,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(false,null))).getMessage());
  assertNull(service.read(new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.READ)),"SYNPARA").get("pending"));
  service.decideReference(checker,UUID.randomUUID(),ref,new MedicineReferenceService.Decide(false,"Strength unclear"));
  assertNull(service.read(reader,"SYNPARA").get("pending"));
 }

 @Test void interactionAndSubstituteBecomeVisibleOnlyAfterApprovalOnBothMedicines(){
  UUID ix=id(service.proposeRelation(maker,UUID.randomUUID(),"SYNA",new MedicineReferenceService.ProposeRelation("INTERACTION","SYNB","MAJOR","Do not give together","Bleeding risk","Hospital interaction list v1")),"relationId");
  assertThrows(Violation.class,()->service.proposeRelation(maker,UUID.randomUUID(),"SYNB",new MedicineReferenceService.ProposeRelation("INTERACTION","SYNA","MINOR","Watch","x","Other source")));
  assertThrows(Violation.class,()->service.proposeRelation(maker,UUID.randomUUID(),"SYNA",new MedicineReferenceService.ProposeRelation("SUBSTITUTE","SYNC","MAJOR",null,null,"Equivalence list")));
  UUID sub=id(service.proposeRelation(maker,UUID.randomUUID(),"SYNA",new MedicineReferenceService.ProposeRelation("SUBSTITUTE","SYNC",null,null,null,"Equivalence list v1")),"relationId");
  service.decideRelation(checker,UUID.randomUUID(),ix,new MedicineReferenceService.Decide(true,null));
  service.decideRelation(checker,UUID.randomUUID(),sub,new MedicineReferenceService.Decide(true,null));
  List<?> pairsB=(List<?>)service.read(reader,"SYNB").get("pairs");
  assertEquals(1,pairsB.size());assertEquals("SYNA",((Map<?,?>)pairsB.getFirst()).get("otherCode"));
  Map<?,?> s=(Map<?,?>)((List<?>)service.read(reader,"SYNA").get("substitutes")).getFirst();
  assertEquals("SYNC",s.get("otherCode"));assertEquals(false,s.get("inStock"));
 }
}
