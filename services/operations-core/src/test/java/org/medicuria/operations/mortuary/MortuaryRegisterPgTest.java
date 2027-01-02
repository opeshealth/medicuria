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
   id->KNOWN_DEATH.equals(id)?DeathConfirmationGate.Verdict.CONFIRMED:DeathConfirmationGate.Verdict.ABSENT,
   (a,module,cmd,who,title,body,locale)->{told.add(who+"|"+body);return UUID.randomUUID();});
 }
 private final List<String> told=new ArrayList<>();
 /** A received body; with a name and its proof it is identified. */
 private MortuaryRegisterStore.RecordView body(MortuaryRegisterStore s,OperationWorkflow.Actor a,String name){
  var f=new HashMap<String,String>(Map.of("sex","Female","from","Medicine","authorisingDocument","Death record","belongings","None","timeReceived","05:00"));
  if(name!=null){f.put("name",name);f.put("identityEvidence","CNI 0000");}
  var r=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"INTAKE",f,null));
  return s.step(a,r.recordId(),step(1,"RECEIVE",null));
 }
 private MortuaryRegisterStore.NewRecord release(String name,String reason){
  var f=new HashMap<String,String>(Map.of("name",name,"claimant","C","relationship","Son","claimantDocument","CNI","deathCertificateNumber","DC-7"));
  if(reason!=null)f.put("unidentifiedReason",reason);
  return new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,null);
 }
 @Test void aReleaseNeedsOneBodyHeldHereAndItsIdentity(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);
  body(s,a,"Synthetic One");body(s,a,"Synthetic Two");body(s,a,"synthetic two");var unknown=body(s,a,null);
  assertEquals("mortuary_body_not_matched",code(()->s.create(a,release("Sinthetic One",null))),"a misspelt name");
  assertEquals("mortuary_body_not_matched",code(()->s.create(a,release("Synthetic Two",null))),"two bodies share the name");
  assertEquals("mortuary_identity_required",code(()->s.create(a,release(unknown.recordRef(),null))));
  assertEquals("invalid_mortuary_record",code(()->s.create(a,release(unknown.recordRef(),"x"))));
  assertNotNull(s.create(a,release("synthetic one",null)).intakeRef());
  assertEquals(unknown.recordRef(),s.create(a,release(unknown.recordRef(),"Burial ordered by the prosecutor, no family found")).intakeRef());
  // The database refuses too: a release without a body, and an identity written later.
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.mortuary_register_records(record_id,cell_id,facility_id,kind,record_ref,fields,status,created_by,command_id)"
   +" VALUES(?,?,?,'RELEASE','REL-00000001','{}'::jsonb,'PENDING',?,?)",UUID.randomUUID(),cell,fac,attendant,UUID.randomUUID()));
 }
 @Test void identificationKeepsTheNameAndItsProofOnce(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var in=body(s,a,null);
  assertEquals("invalid_mortuary_record",code(()->s.step(a,in.recordId(),new MortuaryRegisterStore.Step(UUID.randomUUID(),2,"IDENTIFY",null,"Synthetic Three",null))));
  var i=s.step(a,in.recordId(),new MortuaryRegisterStore.Step(UUID.randomUUID(),2,"IDENTIFY",null,"Synthetic Three","Family, CNI 0000"));
  assertEquals("Synthetic Three",i.identifiedName());assertEquals("Family, CNI 0000",i.identityEvidence());
  assertEquals(in.recordRef(),s.create(a,release("Synthetic Three",null)).intakeRef(),"the release finds the body by the new name");
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET identified_name='Other',version=version+1 WHERE record_id=?",in.recordId()));
 }
 /** The police are told first, the family comes later: the note of the police stays and the body can still be identified. */
 @Test void aBodyReportedToThePoliceCanStillBeIdentified(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var in=body(s,a,null);
  s.step(a,in.recordId(),step(2,"POLICE_NOTIFIED","Central police station informed"));
  var i=s.step(a,in.recordId(),new MortuaryRegisterStore.Step(UUID.randomUUID(),3,"IDENTIFY",null,"Synthetic Six","Brother, CNI 0000"));
  assertEquals("Synthetic Six",i.identifiedName());assertEquals("Central police station informed",i.decisionReason());
 }
 @Test void aBodyThatLeftIsShownAsLeftAndCannotLeaveAgain(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);var dir=as(director,fac,ALL);
  var in=body(s,a,"Synthetic Four");
  var one=s.create(a,release("Synthetic Four",null));var two=s.create(a,release(in.recordRef(),null));
  for(var r:List.of(one,two)){s.step(c,r.recordId(),step(1,"CHECK",null));s.step(dir,r.recordId(),step(2,"AUTHORISE",null));}
  java.util.function.Function<String,MortuaryRegisterStore.NewRecord> hand=ref->new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"HANDOVER",
   Map.of("name","Synthetic Four","releaseReference",ref,"recipient","C","belongingsReturned","None","witness","Nurse","time","14:00"),null);
  var h=s.create(a,hand.apply(one.recordRef()));
  assertNull(s.get(a,in.recordId()).handedOverAt());
  s.step(a,h.recordId(),step(1,"SIGN",null));
  assertNotNull(s.get(a,in.recordId()).handedOverAt());
  assertEquals("mortuary_handover_exists",code(()->s.create(a,hand.apply(two.recordRef()))));
  assertEquals("mortuary_body_not_matched",code(()->s.create(a,release(in.recordRef(),null))));
  var here=body(s,a,"Synthetic Five");
  var list=s.list(a,"INTAKE",200).stream().map(MortuaryRegisterStore.RecordView::recordId).toList();
  assertTrue(list.indexOf(here.recordId())<list.indexOf(in.recordId()));
 }
 @Test void thePersonWhoMayAuthoriseIsToldWhenTheDocumentsAreChecked(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)"
   +" VALUES(?,?,?,1,ARRAY['m27:authorize'],true,clock_timestamp()-interval '9 hours',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',?,'synthetic-ci')",cell,fac,director,checker);
  body(s,a,"Synthetic Six");var r=s.create(a,release("Synthetic Six",null));
  var check=step(1,"CHECK",null);s.step(c,r.recordId(),check);s.step(c,r.recordId(),check);
  assertEquals(1,told.size());assertTrue(told.getFirst().startsWith(director.toString())&&told.getFirst().contains(r.recordRef()));
  assertFalse(told.getFirst().contains("Synthetic Six"),"the message never names the body");
 }
 private void grant(UUID who,String right){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)"
   +" VALUES(?,?,?,1,ARRAY[?],true,clock_timestamp()-interval '9 hours',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',?,'synthetic-ci')",cell,fac,who,right,UUID.randomUUID());
 }
 /** Nobody holds the right to authorise: the hospital director does, never for a release they asked for, and not once somebody else can or the hospital said no. */
 @Test void theDirectorAuthorisesOnlyWhenNobodyElseCan(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);var dir=as(director,fac,"m27:read","m27:review","gov:director");
  grant(director,"gov:director");body(s,a,"Synthetic Seven");body(s,a,"Synthetic Eight");body(s,a,"Synthetic Nine");
  var r=s.create(a,release("Synthetic Seven",null));assertEquals(true,r.directorDecides());
  told.clear();s.step(c,r.recordId(),step(1,"CHECK",null));assertTrue(told.size()==1&&told.getFirst().startsWith(director.toString()));
  assertEquals("OK",s.step(dir,r.recordId(),step(2,"AUTHORISE",null)).status());assertNull(s.get(a,r.recordId()).directorDecides());
  var own=s.create(dir,release("Synthetic Eight",null));s.step(c,own.recordId(),step(1,"CHECK",null));
  assertEquals("second_person_required",code(()->s.step(dir,own.recordId(),step(2,"AUTHORISE",null))));
  var later=s.create(a,release("Synthetic Nine",null));s.step(c,later.recordId(),step(1,"CHECK",null));
  assertEquals("capability_denied",code(()->s.step(as(UUID.randomUUID(),fac,"m27:read","gov:acting"),later.recordId(),step(2,"AUTHORISE",null))));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M27','release_by_director','0'::jsonb,?)",cell,fac,attendant);
  assertEquals("mortuary_head_doctor_authorises",code(()->s.step(dir,later.recordId(),step(2,"AUTHORISE",null))));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET status='OK',decided_by=?,authorised_as_director=true,version=3 WHERE record_id=?",director,later.recordId()));
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND setting_key='release_by_director'",cell);
  grant(UUID.randomUUID(),"m27:authorize");
  assertEquals("mortuary_head_doctor_authorises",code(()->s.step(dir,later.recordId(),step(2,"AUTHORISE",null))));
 }
 private MortuaryRegisterStore.NewRecord cleared(String name,String clearance){
  var f=new HashMap<String,String>(Map.of("name",name,"claimant","C","relationship","Son","claimantDocument","CNI","deathCertificateNumber","DC-7"));
  if(clearance!=null)f.put("policeClearance",clearance);
  return new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,null);
 }
 /** V1995: a police case is not asked for, not authorised and not handed over without the clearance; the hospital may make it optional. */
 @Test void aPoliceCaseLeavesOnlyWithTheClearance(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);var c=as(checker,fac,ALL);var dir=as(director,fac,ALL);String need="mortuary_police_clearance_required";
  var told=body(s,a,"Synthetic Twelve");s.step(a,told.recordId(),step(2,"POLICE_NOTIFIED","Synthetic station"));
  assertEquals(need,code(()->s.create(a,cleared("Synthetic Twelve",null))));
  assertEquals(need,code(()->s.create(a,cleared("Synthetic Twelve","Pending"))),"no clearance yet is not a clearance");
  var r=s.create(a,cleared("Synthetic Twelve","Synthetic clearance 12/2027"));
  s.step(c,r.recordId(),step(1,"CHECK",null));assertEquals("OK",s.step(dir,r.recordId(),step(2,"AUTHORISE",null)).status());
  // The written cause of death alone.
  var f=new HashMap<String,String>(Map.of("name","Synthetic Thirteen","identityEvidence","CNI 0000","sex","Male","from","Emergency","authorisingDocument","Death record","belongings","None","timeReceived","05:00","causeOfDeath","Accident de la voie publique"));
  var in=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"INTAKE",f,null));s.step(a,in.recordId(),step(1,"RECEIVE",null));
  assertEquals(need,code(()->s.create(a,cleared("Synthetic Thirteen",null))));
  // Told to the police after the request, and after the authorisation.
  var b1=body(s,a,"Synthetic Fourteen");var early=s.create(a,cleared("Synthetic Fourteen",null));s.step(c,early.recordId(),step(1,"CHECK",null));
  var b2=body(s,a,"Synthetic Fifteen");var late=s.create(a,cleared("Synthetic Fifteen",null));s.step(c,late.recordId(),step(1,"CHECK",null));s.step(dir,late.recordId(),step(2,"AUTHORISE",null));
  for(var b:List.of(b1,b2))s.step(a,b.recordId(),step(2,"POLICE_NOTIFIED",null));
  assertEquals(need,code(()->s.step(dir,early.recordId(),step(2,"AUTHORISE",null))));
  var hand=new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"HANDOVER",Map.of("name","Synthetic Fifteen","releaseReference",late.recordRef(),"recipient","C","belongingsReturned","None","witness","Nurse","time","14:00"),null);
  assertEquals(need,code(()->s.create(a,hand)));
  // The database refuses too.
  assertTrue(assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET status='OK',decided_by=?,version=version+1 WHERE record_id=?",director,early.recordId())).getMessage().contains(need));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M27','police_clearance_before_release','0'::jsonb,?)",cell,fac,director);
  assertEquals("OK",s.step(dir,early.recordId(),step(2,"AUTHORISE",null)).status());assertNotNull(s.create(a,hand));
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
  body(s,a,"Synthetic");body(s,a,"S");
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

 /** V1760: one person authorises an own release only while the hospital switched the second person off; the release and its history say so. */
 @Test void onePersonReleasesABodyOnlyWhenTheHospitalAllowsIt(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);
  body(s,a,"Synthetic Ten");body(s,a,"Synthetic Eleven");
  var r=s.create(a,release("Synthetic Ten",null));assertEquals(Boolean.TRUE,r.secondPersonRequired());
  s.step(a,r.recordId(),step(1,"CHECK",null));
  assertEquals("second_person_required",code(()->s.step(a,r.recordId(),step(2,"AUTHORISE",null))));
  assertEquals("second_person_required",code(()->s.step(a,r.recordId(),step(2,"REFUSE","Papers missing"))));
  // The database refuses too, whatever stamp the writer sends.
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET status='OK',decided_by=created_by,single_person_allowed=true,version=version+1 WHERE record_id=?",r.recordId()));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M27','body_release_needs_second_person','0'::jsonb,?)",cell,fac,director);
  assertEquals(Boolean.FALSE,s.get(a,r.recordId()).secondPersonRequired());
  assertEquals("capability_denied",code(()->s.step(as(attendant,fac,"m27:read"),r.recordId(),step(2,"AUTHORISE",null))));
  var go=step(2,"AUTHORISE",null);
  assertEquals("OK",s.step(a,r.recordId(),go).status());assertEquals(3L,s.step(a,r.recordId(),go).version(),"a retry changes nothing");
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_register_events WHERE record_id=? AND action='AUTHORISE_ALONE'",Long.class,r.recordId()));
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND setting_key='body_release_needs_second_person'",cell);
  assertEquals(Boolean.FALSE,s.get(a,r.recordId()).secondPersonRequired(),"a decided release keeps its rule");
  var next=s.create(a,release("Synthetic Eleven",null));
  assertEquals("second_person_required",code(()->s.step(a,next.recordId(),step(1,"REFUSE","Papers missing"))));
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
   "claimantDocument","CNI","deathCertificateNumber","DC-9","unidentifiedReason","Synthetic reason"),null));
  assertEquals(1L,rel.daysHeld());assertEquals(5000L,rel.feesOwed());assertEquals("C-4",rel.storagePlace());
  var loose=s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",Map.of("name","Nobody known","from","A","to","B","sealNumber","S","condition","N"),null));
  assertNull(loose.intakeRecordId());
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.mortuary_register_records SET intake_record_id=NULL,version=version+1 WHERE record_id=?",mv.recordId()));
 }
 @Test void aReleaseNamingAnUnknownClinicalDeathConfirmationIsRefused(){
  pgOnly();var s=store();var a=as(attendant,fac,ALL);body(s,a,"S");
  var f=Map.of("name","S","claimant","C","relationship","Son","claimantDocument","CNI","deathCertificateNumber","DC-3");
  assertEquals("death_confirmation_not_found",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,UUID.randomUUID()))));
  assertEquals(KNOWN_DEATH,s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"RELEASE",f,KNOWN_DEATH)).deathConfirmationRef());
  assertEquals("invalid_mortuary_record",code(()->s.create(a,new MortuaryRegisterStore.NewRecord(UUID.randomUUID(),"MOVE",
   Map.of("name","S","from","A","to","B","sealNumber","S","condition","N"),KNOWN_DEATH))));
 }
}
