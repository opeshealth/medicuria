package org.medicuria.operations.mortuary;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V940 drawn mortuary registers on real PostgreSQL with the restricted runtime role and FORCE RLS. All records are SYNTHETIC. */
final class MortuaryRegisterPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),attendant=UUID.randomUUID(),checker=UUID.randomUUID(),director=UUID.randomUUID();
 private static final String[] ALL={"m27:read","m27:intake","m27:identify","m27:transfer","m27:custody_receive","m27:review","m27:authorize","m27:handover"};
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private MortuaryRegisterStore store(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return new MortuaryRegisterStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",
   id->KNOWN_DEATH.equals(id)?DeathConfirmationGate.Verdict.CONFIRMED:DeathConfirmationGate.Verdict.ABSENT);
 }
 private static final UUID KNOWN_DEATH=UUID.randomUUID();
 private OperationWorkflow.Actor as(UUID who,UUID facility,String...p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 private MortuaryRegisterStore.Step step(long v,String act,String why){return new MortuaryRegisterStore.Step(UUID.randomUUID(),v,act,why);}

 @Test void intakeIsReceivedOnceIdentifiedAndAudited(){
  pgOnly();var s=store();var w=as(attendant,fac,ALL);
  UUID cmd=UUID.randomUUID();
  var in=new MortuaryRegisterStore.NewRecord(cmd,"INTAKE",Map.of("sex","Male","from","Medicine","authorisingDocument","Death record ADM","belongings","Watch","timeReceived","03:10"),null);
  var r=s.create(w,in);
  assertEquals("NEW",r.status());assertEquals("UNIDENTIFIED",r.identification());assertTrue(r.recordRef().startsWith("MIN-"));
  assertEquals(r.recordId(),s.create(w,in).recordId(),"retry makes no duplicate");
  var d=s.step(w,r.recordId(),step(1,"RECEIVE",null));
  assertEquals("DONE",d.status());
  var i=s.step(w,r.recordId(),step(2,"IDENTIFY","Synthetic Name, CNI 0000"));
  assertEquals("IDENTIFIED",i.identification());
  assertEquals("invalid_state_transition",code(()->s.step(w,r.recordId(),step(3,"IDENTIFY","again"))));
  assertNotNull(s.step(w,r.recordId(),step(3,"POLICE_NOTIFIED",null)).policeNotifiedAt());
  assertEquals(4,s.history(w,r.recordId()).size());
  String payload=admin().queryForObject("SELECT string_agg(o.payload::text,' ') FROM medicuria_operations.mortuary_register_outbox o JOIN medicuria_operations.mortuary_register_events e USING(event_id) WHERE e.record_id=?",String.class,r.recordId());
  assertFalse(payload.contains("Watch")||payload.contains("Synthetic"),"no personal data in the outbox");
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.mortuary_register_records WHERE record_id=?",r.recordId()));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET fields='{}'::jsonb,version=version+1 WHERE record_id=?",r.recordId()));
 }

 private void moveNeedsSecondPerson(int value){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M27','custody_move_second_person',?::jsonb,?)"
   +" ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1",cell,fac,String.valueOf(value),director);
 }
 private MortuaryRegisterStore.RecordView move(MortuaryRegisterStore s,OperationWorkflow.Actor a){
  return s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name","Synthetic","from","Intake","to","C-1","sealNumber","SL-1","condition","Normal"),null));
 }
 @Test void oneAttendantConfirmsAMoveUnlessTheHospitalAsksForASecondPerson(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);
  var alone=move(s,a);
  assertEquals(Boolean.FALSE,alone.secondPersonRequired());
  var confirm=step(1,"CONFIRM",null);
  var done=s.step(a,alone.recordId(),confirm);
  assertEquals("DONE",done.status());assertEquals(attendant,done.decidedBy());
  assertEquals(2L,s.step(a,alone.recordId(),confirm).version(),"a retry changes nothing");
  assertEquals("capability_denied",code(()->s.step(as(attendant,fac,"m27:read"),move(s,a).recordId(),step(1,"CONFIRM",null))));
  moveNeedsSecondPerson(1);
  assertEquals(Boolean.FALSE,s.get(a,alone.recordId()).secondPersonRequired(),"a finished move keeps its rule");
  var two=move(s,a);
  assertEquals(Boolean.TRUE,two.secondPersonRequired());
  assertEquals("second_person_required",code(()->s.step(a,two.recordId(),step(1,"CONFIRM",null))));
  // The database refuses too, whatever stamp the writer sends.
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET status='DONE',decided_by=created_by,single_person_allowed=true,version=version+1 WHERE record_id=?",two.recordId()));
  assertEquals("DONE",s.step(c,two.recordId(),step(1,"CONFIRM",null)).status());
 }

 @Test void moveAndReleaseNeedASecondPersonAndHandoverNeedsAnAuthorisedRelease(){
  pgOnly();var s=store();moveNeedsSecondPerson(1);
  var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);var dir=as(director,fac,ALL);
  var mv=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name","Synthetic","from","Intake","to","C-1","sealNumber","SL-1","condition","Normal"),null));
  assertEquals("second_person_required",code(()->s.step(a,mv.recordId(),step(1,"CONFIRM",null))));
  assertEquals("DONE",s.step(c,mv.recordId(),step(1,"CONFIRM",null)).status());
  var rel=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",Map.of("name","Synthetic","claimant","Claimant","relationship","Daughter",
   "claimantDocument","CNI 1","deathCertificateNumber","DC-1"),null));
  assertEquals(5000L,rel.dailyStorageFee());
  var hand=Map.of("name","Synthetic","releaseReference",rel.recordRef(),"recipient","Claimant","belongingsReturned","Watch","witness","Nurse","time","14:00");
  assertEquals("mortuary_release_not_authorised",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"HANDOVER",hand,null))));
  s.step(c,rel.recordId(),step(1,"CHECK",null));
  assertEquals("second_person_required",code(()->s.step(c,rel.recordId(),step(2,"AUTHORISE",null))));
  assertEquals("second_person_required",code(()->s.step(a,rel.recordId(),step(2,"AUTHORISE",null))));
  assertEquals("OK",s.step(dir,rel.recordId(),step(2,"AUTHORISE",null)).status());
  var h=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"HANDOVER",hand,null));
  assertEquals("mortuary_handover_exists",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"HANDOVER",hand,null))));
  assertEquals("DONE",s.step(a,h.recordId(),step(1,"SIGN",null)).status());
  // The database refuses an authorisation by the asker even from the owner role.
  var rel2=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",Map.of("name","S","claimant","C","relationship","Son","claimantDocument","CNI","deathCertificateNumber","DC-2"),null));
  s.step(c,rel2.recordId(),step(1,"CHECK",null));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET status='OK',decided_by=created_by,version=version+1 WHERE record_id=?",rel2.recordId()));
 }

 @Test void wrongPermissionOtherFacilityAndBadFieldsAreRefused(){
  pgOnly();var s=store();
  var f=Map.of("sex","Other","from","X","authorisingDocument","Y","belongings","Z","timeReceived","03:10");
  assertEquals("invalid_mortuary_record",code(()->s.create(as(attendant,fac,ALL),new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"INTAKE",f,null))));
  assertEquals("capability_denied",code(()->s.create(as(attendant,fac,"m27:read"),new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",
   Map.of("name","S","from","A","to","B","sealNumber","S","condition","N"),null))));
  var mv=s.create(as(attendant,fac,ALL),new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name","S","from","A","to","B","sealNumber","S","condition","N"),null));
  assertTrue(s.list(as(attendant,UUID.randomUUID(),"m27:read"),null,50).isEmpty());
  assertEquals("not_found",code(()->s.step(as(checker,UUID.randomUUID(),ALL),mv.recordId(),step(1,"CONFIRM",null))));
 }
 @Test void movesAndReleasesLinkToTheirIntakeForStoragePlaceAndFees(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);
  var in=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"INTAKE",Map.of("sex","Female","from","Maternity","authorisingDocument","Death record",
   "belongings","None","timeReceived","05:00"),null));
  s.step(a,in.recordId(),step(1,"RECEIVE",null));
  var mv=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name",in.recordRef(),"from","Intake","to","C-4","sealNumber","SL-9","condition","Normal"),null));
  assertEquals(in.recordId(),mv.intakeRecordId());
  s.step(c,mv.recordId(),step(1,"CONFIRM",null));
  assertEquals("C-4",s.get(a,in.recordId()).storagePlace());
  var rel=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",Map.of("name",in.recordRef(),"claimant","C","relationship","Son",
   "claimantDocument","CNI","deathCertificateNumber","DC-9"),null));
  assertEquals(1L,rel.daysHeld());assertEquals(5000L,rel.feesOwed());assertEquals("C-4",rel.storagePlace());
  var loose=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name","Nobody known","from","A","to","B","sealNumber","S","condition","N"),null));
  assertNull(loose.intakeRecordId());
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET intake_record_id=NULL,version=version+1 WHERE record_id=?",mv.recordId()));
 }
 @Test void aReleaseNamingAnUnknownClinicalDeathConfirmationIsRefused(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);
  var f=Map.of("name","S","claimant","C","relationship","Son","claimantDocument","CNI","deathCertificateNumber","DC-3");
  assertEquals("death_confirmation_not_found",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,UUID.randomUUID()))));
  assertEquals(KNOWN_DEATH,s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,KNOWN_DEATH)).deathConfirmationRef());
  assertEquals("invalid_mortuary_record",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",
   Map.of("name","S","from","A","to","B","sealNumber","S","condition","N"),KNOWN_DEATH))));
 }
}
