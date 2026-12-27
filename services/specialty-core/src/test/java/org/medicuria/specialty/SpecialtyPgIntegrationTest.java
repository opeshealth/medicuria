package org.medicuria.specialty;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.*;

/**
 * Specialty care against a real database: restricted specialties, enrolment, links to referrals and what happens when
 * the owner withdraws. Needs a PostgreSQL 18 admin login in the MEDICURIA_M17_TEST_* variables and
 * MEDICURIA_M17_PG_TEST=1; skipped without them.
 */
class SpecialtyPgIntegrationTest{
 static final UUID CELL=UUID.fromString("17000000-0000-4000-8000-000000000001");
 static final UUID FAC=UUID.fromString("17000000-0000-4000-8000-000000000002");
 static final UUID PATIENT=UUID.fromString("17000000-0000-4000-8000-000000000004");
 static final UUID MAKER=UUID.fromString("17000000-0000-4000-8000-000000000010");
 static final UUID CHECKER=UUID.fromString("17000000-0000-4000-8000-000000000011");
 static final UUID CLIN=UUID.fromString("17000000-0000-4000-8000-000000000012");
 static final UUID NURSE=UUID.fromString("17000000-0000-4000-8000-000000000013");
 JdbcTemplate admin;SpecialtyStore store;boolean verified=true;
 static UUID key(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 static Actor actor(UUID id,String...p){return new Actor(id,CELL,FAC,Set.of(p));}
 static String err(Runnable r){return assertThrows(Problem.class,r::run).code;}
 DriverManagerDataSource ds(String u,String p){return new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),u,p);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_runtime') "+
   "THEN CREATE ROLE medicuria_specialty_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm17-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_specialty CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
  var rt=ds("medicuria_specialty_runtime","m17-ci-only");
  store=new SpecialtyStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),
   (actor,patient)->verified,"medicuria_specialty_runtime");
 }
 /** Configures an approved package + pathway through the real maker-checker flow; returns the pathway id. */
 UUID configure(String pkg){
  var mk=actor(MAKER,"m17:configure");var ck=actor(CHECKER,"m17:approve_config");
  UUID act=id(store.proposeActivation(mk,key(),new ActivationRequest(pkg,"PROTOCOL-REF-SYNTHETIC")));
  store.actOnActivation(ck,key(),act,"approve",new Action(1));
  UUID path=id(store.proposePathway(mk,key(),new PathwayRequest(pkg,"SYNTH_PATH",1,"Synthetic pathway","Parcours synthétique","PROTOCOL-REF-SYNTHETIC")));
  store.actOnPathway(ck,key(),path,"approve",new Action(1));
  return path;
 }
 UUID enrol(UUID path,String pkg){
  return id(store.enrol(actor(NURSE,"m17:enrol"),key(),new EnrolRequest(PATIENT,pkg,path,null,CLIN,"team",LocalDate.now())));
 }
 void reason(String code){store.addClosureReason(actor(MAKER,"m17:configure"),key(),new ReasonRequest(code,"Reason","Motif"));}

 JdbcTemplate issuer(String role,String module){
  String password=key().toString();
  if(!Set.of("m17_test_lab","m17_test_referrals").contains(role))throw new IllegalArgumentException();
  if(!admin.queryForObject("SELECT EXISTS(SELECT FROM pg_roles WHERE rolname=?)",Boolean.class,role))
   admin.execute("CREATE ROLE "+role+" LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION");
  admin.execute("ALTER ROLE "+role+" PASSWORD '"+password+"'");
  admin.execute("GRANT USAGE ON SCHEMA medicuria_specialty TO "+role);
  admin.execute("GRANT SELECT ON medicuria_specialty.correlation_issuers TO "+role);
  admin.execute("GRANT INSERT(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at,confirmed) ON medicuria_specialty.record_correlations TO "+role);
  admin.update("INSERT INTO medicuria_specialty.correlation_issuers VALUES(?::regrole,?,?,?, ?,true)",role,role,CELL,FAC,module);
  return new JdbcTemplate(ds(role,password));
 }
 @Test void aRestrictedSpecialtyNeedsItsOwnRightAndTheListNamesTheLastEntry(){
  UUID path=configure("CARDIOLOGY"),ep=enrol(path,"CARDIOLOGY");
  store.assess(actor(CLIN,"m17:assess"),key(),ep,new AssessRequest("FIRST_VISIT",Map.of("note","x"),null));
  var reader=actor(CLIN,"m17:read");
  var row=store.worklist(reader,25,null,null,null,PATIENT).get(0);
  assertEquals("FIRST_VISIT",row.get("last_entry_kind"));assertNotNull(row.get("last_entry_at"));
  try{
   store.restrictedPackages("CARDIOLOGY, PSYCHIATRY");
   assertTrue(store.worklist(reader,25,null,null,null,PATIENT).isEmpty());
   assertEquals("permission_denied",err(()->store.detail(reader,ep)));
   assertEquals("permission_denied",err(()->store.transitions(reader,ep,5)));
   assertEquals("permission_denied",err(()->store.startTreatment(actor(CLIN,"m17:advance"),key(),ep,new Action(2))));
   var trusted=actor(CLIN,"m17:read",SpecialtyApplication.RESTRICTED);
   assertEquals(1,store.worklist(trusted,25,null,null,null,PATIENT).size());
   assertEquals("CARDIOLOGY",store.detail(trusted,ep).get("package_code"));
  }finally{store.restrictedPackages("PSYCHIATRY");}
 }
 long nextRevision=0;
 void issue(JdbcTemplate owner,UUID cell,UUID facility,UUID patient,UUID episode,String module,String kind,UUID ref){
  owner.update("INSERT INTO medicuria_specialty.record_correlations(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at) VALUES(?,?,?,?,?,?,?,?,clock_timestamp()+interval '3 minutes')",
   cell,facility,patient,episode,module,kind,ref,++nextRevision);
 }
 @Test void ownerCorrelationBindsRecordScopeKindPatientEpisodeAndIssuingService(){
  UUID path=configure("CARDIOLOGY"),ep=enrol(path,"CARDIOLOGY"),other=enrol(path,"CARDIOLOGY"),ref=key(),command=key();
  var clinician=actor(CLIN,"m17:link","m17:read");var link=new LinkRequest("RESULT","M11",ref);
  var lab=issuer("m17_test_lab","M11");
  assertEquals("record_owner_unverified",err(()->store.linkOrder(clinician,command,ep,link)));
  issue(lab,CELL,FAC,key(),ep,"M11","RESULT",ref);
  issue(lab,CELL,FAC,PATIENT,other,"M11","RESULT",ref);
  issue(lab,CELL,FAC,PATIENT,ep,"M11","ORDER",ref);
  assertEquals("record_owner_unverified",err(()->store.linkOrder(clinician,command,ep,link)));
  assertThrows(DataAccessException.class,()->issue(lab,key(),FAC,PATIENT,ep,"M11","RESULT",ref));
  assertThrows(DataAccessException.class,()->issue(lab,CELL,key(),PATIENT,ep,"M11","RESULT",ref));
  assertThrows(DataAccessException.class,()->issue(lab,CELL,FAC,PATIENT,ep,"M12","RESULT",ref));
  assertThrows(DataAccessException.class,()->issue(new JdbcTemplate(ds("medicuria_specialty_runtime","m17-ci-only")),CELL,FAC,PATIENT,ep,"M11","RESULT",ref));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.order_links",Integer.class));
  issue(lab,CELL,FAC,PATIENT,ep,"M11","RESULT",ref);
  admin.update("UPDATE medicuria_specialty.correlation_issuers SET enabled=false");
  assertEquals("record_owner_unverified",err(()->store.linkOrder(clinician,command,ep,link)));
  admin.update("UPDATE medicuria_specialty.correlation_issuers SET enabled=true");
  lab.update("INSERT INTO medicuria_specialty.record_correlations(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at,confirmed) VALUES(?,?,?,?,'M11','RESULT',?,?,clock_timestamp()+interval '1 minute',false)",CELL,FAC,PATIENT,ep,ref,++nextRevision);
  assertEquals("record_owner_unverified",err(()->store.linkOrder(clinician,command,ep,link)));
  issue(lab,CELL,FAC,PATIENT,ep,"M11","RESULT",ref);
  var saved=store.linkOrder(clinician,command,ep,link);
  assertEquals(201,saved.status());assertEquals(id(saved),id(store.linkOrder(clinician,command,ep,link)));
  assertEquals(Boolean.TRUE,admin.queryForObject("SELECT owner_proof IS NOT NULL FROM medicuria_specialty.order_links",Boolean.class));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.order.linked'",Integer.class));
  UUID expired=key();
  admin.update("INSERT INTO medicuria_specialty.record_correlations(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,issued_by,issued_at,expires_at) VALUES(?,?,?,?,'M11','RESULT',?,1,'m17_test_lab'::regrole,now()-interval '2 minutes',now()-interval '1 minute')",CELL,FAC,PATIENT,ep,expired);
  assertEquals("record_owner_unverified",err(()->store.linkOrder(clinician,key(),ep,new LinkRequest("RESULT","M11",expired))));
 }
 @Test void referralEnrolmentRequiresOwnerReleaseForPatientAndCannotBeReused(){
  UUID path=configure("CARDIOLOGY"),ref=key(),command=key();
  var enrol=actor(NURSE,"m17:enrol");
  var request=new EnrolRequest(PATIENT,"CARDIOLOGY",path,ref,CLIN,null,LocalDate.now());
  var referral=issuer("m17_test_referrals","M16");
  issue(referral,CELL,FAC,key(),null,"M16","REFERRAL",ref);
  assertEquals("record_owner_unverified",err(()->store.enrol(enrol,command,request)));
  issue(referral,CELL,FAC,PATIENT,null,"M16","REFERRAL",ref);
  var saved=store.enrol(enrol,command,request);
  assertEquals(201,saved.status());assertEquals(id(saved),id(store.enrol(enrol,command,request)));
  assertEquals("referral_already_used",err(()->store.enrol(enrol,key(),request)));
 }

 /** A link saved on a good proof must stop reading as owner-confirmed once the owner withdraws or reassigns the record. */
 @Test void ownerWithdrawalOrReassignmentAfterLinkingIsShownOnTheSavedLinkAndReferral(){
  UUID path=configure("CARDIOLOGY"),ref=key(),referralRef=key();
  var lab=issuer("m17_test_lab","M11");var referral=issuer("m17_test_referrals","M16");
  issue(referral,CELL,FAC,PATIENT,null,"M16","REFERRAL",referralRef);
  UUID ep=id(store.enrol(actor(NURSE,"m17:enrol"),key(),new EnrolRequest(PATIENT,"CARDIOLOGY",path,referralRef,CLIN,null,LocalDate.now())));
  UUID other=enrol(path,"CARDIOLOGY");
  issue(lab,CELL,FAC,PATIENT,ep,"M11","RESULT",ref);
  store.linkOrder(actor(CLIN,"m17:link"),key(),ep,new LinkRequest("RESULT","M11",ref));
  assertEquals("CONFIRMED",linkStatus(ep));assertEquals("CONFIRMED",referralStatus(ep));assertNull(referralStatus(other));
  issue(lab,CELL,FAC,PATIENT,other,"M11","RESULT",ref);
  assertEquals("WITHDRAWN",linkStatus(ep),"the owner moved the result to another episode");
  issue(lab,CELL,FAC,PATIENT,ep,"M11","RESULT",ref);assertEquals("CONFIRMED",linkStatus(ep));
  issue(lab,CELL,FAC,key(),ep,"M11","RESULT",ref);
  assertEquals("WITHDRAWN",linkStatus(ep),"the owner moved the result to another patient");
  issue(referral,CELL,FAC,PATIENT,ep,"M16","REFERRAL",referralRef);assertEquals("CONFIRMED",referralStatus(ep));
  referral.update("INSERT INTO medicuria_specialty.record_correlations(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at,confirmed) VALUES(?,?,?,?,'M16','REFERRAL',?,?,clock_timestamp()+interval '1 minute',false)",CELL,FAC,PATIENT,ep,referralRef,++nextRevision);
  assertEquals("WITHDRAWN",referralStatus(ep));
 }
 @SuppressWarnings("unchecked") String linkStatus(UUID ep){
  var link=((List<Map<String,Object>>)store.detail(actor(CLIN,"m17:read"),ep).get("orderLinks")).get(0);
  assertEquals("CONFIRMED".equals(link.get("owner_status")),link.get("owner_verified"));
  return (String)link.get("owner_status");
 }
 String referralStatus(UUID ep){return (String)store.detail(actor(CLIN,"m17:read"),ep).get("referral_owner_status");}
 @Test void cancelledEnrolmentReleasesItsReferralWhileAnActiveOneKeepsIt(){
  UUID path=configure("CARDIOLOGY"),ref=key();reason("ENTERED_IN_ERROR");
  var request=new EnrolRequest(PATIENT,"CARDIOLOGY",path,ref,CLIN,null,LocalDate.now());
  issue(issuer("m17_test_referrals","M16"),CELL,FAC,PATIENT,null,"M16","REFERRAL",ref);
  var nurse=actor(NURSE,"m17:enrol","m17:cancel");
  UUID first=id(store.enrol(nurse,key(),request));
  assertEquals("referral_already_used",err(()->store.enrol(nurse,key(),request)));
  store.cancel(nurse,key(),first,new CancelRequest(1,"ENTERED_IN_ERROR"));
  assertEquals(201,store.enrol(nurse,key(),request).status());
  assertEquals("referral_already_used",err(()->store.enrol(nurse,key(),request)));
 }

 @Test void shipsEmptyAndEnrolmentFailsClosedUntilConfiguredAndIdentityVerified(){
  var cfg=store.configuration(actor(CLIN,"m17:read"));
  assertTrue(((List<?>)cfg.get("packages")).isEmpty());assertTrue(((List<?>)cfg.get("pathways")).isEmpty());
  assertTrue(((List<?>)cfg.get("closureReasons")).isEmpty());
  for(String right:List.of("m17:configure","m17:approve_config"))assertTrue(((List<?>)store.configuration(actor(MAKER,right)).get("packages")).isEmpty(),right);
  assertEquals("permission_denied",err(()->store.configuration(actor(CLIN,"m17:assess"))));
  var enrol=actor(NURSE,"m17:enrol");
  assertEquals("package_not_activated",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",key(),null,CLIN,null,LocalDate.now()))));
  UUID path=configure("CARDIOLOGY");
  assertEquals("invalid_package",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"ASTROLOGY",path,null,CLIN,null,LocalDate.now()))));
  assertEquals("package_not_activated",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"ONCOLOGY",path,null,CLIN,null,LocalDate.now()))));
  verified=false;
  assertEquals("patient_identity_unverified",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",path,null,CLIN,null,LocalDate.now()))));
  assertEquals("pathway_not_approved",err(()->{verified=true;store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",key(),null,CLIN,null,LocalDate.now()));}));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
 }

 /** V112: as shipped one person proposes and switches on. The rule in force is stamped by the database, whatever the caller writes. */
 /** Two people is chosen by one person; going back to one waits for another person, in the service and in the database (V114). */
 @Test void goingBackToOnePersonNeedsASecondPerson(){
  var one=actor(MAKER,"m17:read","m17:configure","m17:approve_config");var other=actor(CHECKER,"m17:read","m17:approve_config");
  assertEquals(200,store.changeOnePerson(one,key(),new OnePersonRequest(false,0L,"Two specialists now")).status());
  assertEquals(202,store.changeOnePerson(one,key(),new OnePersonRequest(true,1L,"One specialist left")).status());
  var view=(Map<?,?>)store.configuration(other).get("onePerson");
  assertEquals(false,view.get("value"),"nothing changes yet");assertEquals(false,((Map<?,?>)view.get("waiting")).get("askedByMe"));
  assertEquals("independent_approver_required",err(()->store.changeOnePerson(one,key(),new OnePersonRequest(true,2L,"One specialist left"))));
  // Refused, asked again, agreed.
  assertEquals(200,store.changeOnePerson(other,key(),new OnePersonRequest(false,2L,"Kept as it was")).status());
  assertEquals(202,store.changeOnePerson(one,key(),new OnePersonRequest(true,3L,"One specialist left")).status());
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_specialty.configuration_settings(cell_id,facility_id,setting_key,version,value,reason,changed_by,command_id) SELECT cell_id,facility_id,setting_key,5,true,reason,changed_by,gen_random_uuid() FROM medicuria_specialty.configuration_settings WHERE version=4"),
   "the database refuses the same person");
  assertEquals(200,store.changeOnePerson(other,key(),new OnePersonRequest(true,4L,"Agreed")).status());
  assertEquals(true,((Map<?,?>)store.configuration(one).get("onePerson")).get("value"));
 }
 @Test void onePersonSwitchesOnAProgrammeAndItsPathway(){
  var one=actor(MAKER,"m17:read","m17:configure","m17:approve_config");
  assertEquals(Map.of("value",true,"version",0L,"mayChange",true,"maySwitchOn",true),store.configuration(one).get("onePerson"));
  assertEquals(false,((Map<?,?>)store.configuration(actor(MAKER,"m17:read","m17:configure")).get("onePerson")).get("maySwitchOn"));
  UUID act=id(store.proposeActivation(one,key(),new ActivationRequest("DENTISTRY","PROTOCOL-REF-SYNTHETIC")));
  assertNull(admin.queryForObject("SELECT single_person_allowed FROM medicuria_specialty.package_activations WHERE id=?",Boolean.class,act));
  assertEquals("permission_denied",err(()->store.actOnActivation(actor(MAKER,"m17:configure"),key(),act,"approve",new Action(1))));
  UUID press=key();
  assertEquals(200,store.actOnActivation(one,press,act,"approve",new Action(1)).status());
  assertEquals(200,store.actOnActivation(one,press,act,"approve",new Action(1)).status(),"a retry gives the same answer");
  UUID path=id(store.proposePathway(one,key(),new PathwayRequest("DENTISTRY","PATH_ONE",1,"a b c","a b c","REF-123")));
  store.actOnPathway(one,key(),path,"approve",new Action(1));
  for(String table:List.of("package_activations","pathways"))
   assertEquals(true,admin.queryForObject("SELECT single_person_allowed AND approved_by=proposed_by FROM medicuria_specialty."+table,Boolean.class),table);
  // The setting: right, version and reason are asked for; a retry writes one version; the history cannot be changed.
  assertEquals("permission_denied",err(()->store.changeOnePerson(actor(MAKER,"m17:configure"),key(),new OnePersonRequest(false,0L,"Two specialists now"))));
  assertEquals("invalid_request",err(()->store.changeOnePerson(one,key(),new OnePersonRequest(false,0L,"no"))));
  UUID change=key();
  store.changeOnePerson(one,change,new OnePersonRequest(false,0L,"Two specialists now"));store.changeOnePerson(one,change,new OnePersonRequest(false,0L,"Two specialists now"));
  assertEquals("stale_version",err(()->store.changeOnePerson(one,key(),new OnePersonRequest(true,0L,"Older screen"))));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.configuration_settings",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.configuration_settings SET value=true"));
  // Switched off: the proposer is refused again, by the service and by the database, and the stamp cannot be chosen.
  assertEquals("independent_approver_required",err(()->store.actOnActivation(one,key(),act,"suspend",new Action(2))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.package_activations SET status='SUSPENDED',single_person_allowed=true,version=version+1 WHERE id=?",act));
 }

 /** V113: keeping more apart applies at once; taking a specialty off opens confidential records and needs another person, in the service and in the database. */
 @Test void theConfidentialSpecialtiesAreASetting(){
  var one=actor(MAKER,"m17:approve_config");var two=actor(CHECKER,"m17:approve_config");
  assertEquals("PSYCHIATRY",((Map<?,?>)store.configuration(one).get("confidential")).get("value"),"nobody chose: as installed");
  assertEquals("permission_denied",err(()->store.changeConfidential(actor(MAKER,"m17:configure"),key(),new ConfidentialRequest("CARDIOLOGY",0L,"Kept apart"))));
  assertEquals("invalid_request",err(()->store.changeConfidential(one,key(),new ConfidentialRequest("heart",0L,"Kept apart"))));
  UUID press=key();var more=new ConfidentialRequest("PSYCHIATRY,CARDIOLOGY",0L,"Kept apart");
  assertEquals(200,store.changeConfidential(one,press,more).status());assertEquals(200,store.changeConfidential(one,press,more).status(),"a retry writes one version");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.confidential_specialties",Integer.class));
  UUID path=UUID.randomUUID();
  assertEquals("permission_denied",err(()->store.enrol(actor(NURSE,"m17:enrol"),key(),new EnrolRequest(PATIENT,"CARDIOLOGY",path,null,CLIN,null,LocalDate.now()))));
  // Taking one off waits; the same person cannot agree with themselves.
  assertEquals(202,store.changeConfidential(one,key(),new ConfidentialRequest("PSYCHIATRY",1L,"No longer apart")).status());
  assertEquals("CARDIOLOGY,PSYCHIATRY",((Map<?,?>)store.configuration(two).get("confidential")).get("value"));
  assertEquals("independent_approver_required",err(()->store.changeConfidential(one,key(),new ConfidentialRequest("PSYCHIATRY",2L,"No longer apart"))));
  String row="INSERT INTO medicuria_specialty.confidential_specialties(cell_id,facility_id,version,status,codes,before_codes,reason,changed_by,command_id) "+
   "SELECT cell_id,facility_id,3,'IN_FORCE',?,before_codes,reason,?,gen_random_uuid() FROM medicuria_specialty.confidential_specialties WHERE version=2";
  assertThrows(DataAccessException.class,()->admin.update(row,"PSYCHIATRY",MAKER),"the same person");
  assertThrows(DataAccessException.class,()->admin.update(row,"",CHECKER),"another list than the one asked for");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.confidential_specialties"));
  assertEquals(200,store.changeConfidential(two,key(),new ConfidentialRequest("PSYCHIATRY",2L,"Agreed by another")).status());
  assertEquals("PSYCHIATRY",((Map<?,?>)store.configuration(one).get("confidential")).get("value"));
  assertEquals("stale_version",err(()->store.changeConfidential(one,key(),new ConfidentialRequest("",1L,"Older screen"))));
 }

 @Test void configurationNeedsAnIndependentApproverWhenTheHospitalAsksForOne(){
  var mk=actor(MAKER,"m17:configure","m17:approve_config");
  store.changeOnePerson(actor(CHECKER,"m17:approve_config"),key(),new OnePersonRequest(false,0L,"Two specialists here"));
  UUID act=id(store.proposeActivation(mk,key(),new ActivationRequest("DENTISTRY","PROTOCOL-REF-SYNTHETIC")));
  assertEquals("independent_approver_required",err(()->store.actOnActivation(mk,key(),act,"approve",new Action(1))));
  assertEquals("permission_denied",err(()->store.actOnActivation(actor(CHECKER,"m17:read"),key(),act,"approve",new Action(1))));
  assertEquals("duplicate_configuration",err(()->store.proposeActivation(mk,key(),new ActivationRequest("DENTISTRY","OTHER-REF"))));
  UUID path=id(store.proposePathway(mk,key(),new PathwayRequest("DENTISTRY","PATH_ONE",1,"a b c","a b c","REF-123")));
  assertEquals("independent_approver_required",err(()->store.actOnPathway(mk,key(),path,"approve",new Action(1))));
  assertEquals("stale_version",err(()->store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(5))));
  store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(1));
  assertEquals("invalid_transition",err(()->store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(2))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.pathways SET status='APPROVED',approved_by=proposed_by,version=version+1 WHERE id=?",path));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.pathways WHERE id=?",path));
 }

 @Test void fullLifecycleWithIndependentRulesAuditOutboxAndImmutability(){
  UUID path=configure("OBGYN");
  reason("COMPLETED_PATHWAY");
  UUID ep=enrol(path,"OBGYN");
  var clin=actor(CLIN,"m17:assess","m17:advance","m17:followup","m17:link","m17:close","m17:cancel","m17:read");
  assertEquals("invalid_transition",err(()->store.startTreatment(clin,key(),ep,new Action(1))),"cannot skip assessment");
  assertEquals("invalid_transition",err(()->store.close(clin,key(),ep,new CloseRequest(1,"COMPLETED_PATHWAY",null,Map.of("note","x")))));
  assertEquals("invalid_transition",err(()->store.scheduleFollowup(clin,key(),ep,new FollowupRequest(LocalDate.now(),"REVIEW"))),"follow-up only after treatment starts");
  var assessed=store.assess(clin,key(),ep,new AssessRequest("INITIAL_ASSESSMENT",Map.of("freeText","clinician authored"),null));
  assertEquals("ASSESSED",body(assessed).get("episodeStatus"));
  UUID first=id(assessed);
  var again=store.assess(clin,key(),ep,new AssessRequest("INITIAL_ASSESSMENT",Map.of("freeText","correction"),first));
  assertEquals("ASSESSED",body(again).get("episodeStatus"));
  assertEquals("stale_version",err(()->store.startTreatment(clin,key(),ep,new Action(1))));
  assertEquals("TREATMENT_FOLLOWUP",body(store.startTreatment(clin,key(),ep,new Action(2))).get("status"));
  UUID order=key();
  issue(issuer("m17_test_lab","M11"),CELL,FAC,PATIENT,ep,"M11","ORDER",order);
  store.linkOrder(clin,key(),ep,new LinkRequest("ORDER","M11",order));
  assertEquals("invalid_link",err(()->store.linkOrder(clin,key(),ep,new LinkRequest("ORDER","M17",key()))),"M17 owns no orders");
  UUID fu=id(store.scheduleFollowup(clin,key(),ep,new FollowupRequest(LocalDate.now(),"REVIEW")));
  var due=store.worklist(clin,10,null,null,true);
  assertEquals(1,due.size());assertEquals(1L,((Number)due.get(0).get("followups_due")).longValue());
  assertTrue(store.worklist(clin,10,null,null,true,null,LocalDate.now().minusDays(1)).isEmpty(),"not due on the day before");
  store.zones(FacilityZones.fixed("Africa/Douala"));
  assertEquals(LocalDate.parse("2026-12-15"),store.today(clin,java.time.Instant.parse("2026-12-14T23:30:00Z")));
  assertEquals("open_followups",err(()->store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",null,Map.of("note","x")))));
  store.resolveFollowup(clin,key(),fu,new ResolveRequest("COMPLETED"));
  assertEquals("invalid_transition",err(()->store.resolveFollowup(clin,key(),fu,new ResolveRequest("MISSED"))));
  assertEquals("closure_reason_not_configured",err(()->store.close(clin,key(),ep,new CloseRequest(3,"UNCONFIGURED_REASON",null,Map.of("note","x")))));
  assertEquals("invalid_transfer",err(()->store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",FAC,Map.of("note","x")))));
  assertEquals("CLOSED",body(store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",UUID.randomUUID(),Map.of("note","x")))).get("status"));
  assertEquals("invalid_transition",err(()->store.assess(clin,key(),ep,new AssessRequest("LATE_NOTE",Map.of("a","b"),null))));
  var detail=store.detail(clin,ep);
  assertEquals("CLOSED",detail.get("status"));assertEquals(2,((List<?>)detail.get("assessments")).size());
  assertEquals(1,((List<?>)detail.get("orderLinks")).size());
  assertEquals(4,store.transitions(clin,ep,25).size());
  int events=admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events WHERE aggregate_id=? OR aggregate_id IN(SELECT id FROM medicuria_specialty.assessments WHERE episode_id=?)",Integer.class,ep,ep);
  assertTrue(events>=6);
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events",Integer.class),
   admin.queryForObject("SELECT count(*) FROM medicuria_specialty.outbox",Integer.class),"every audit row has its outbox row");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.assessments SET kind_code='OTHER' WHERE episode_id=?",ep));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.transition_events WHERE episode_id=?",ep));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.episodes SET status='ASSESSED',version=version+1 WHERE id=?",ep),"CLOSED is terminal");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.episodes SET patient_ref=?  WHERE id=?",key(),ep));
 }

 @Test void aClosingReasonIsTakenOffTheListAndPutBack(){
  UUID path=configure("PEDIATRICS_NEONATOLOGY");
  UUID ep=enrol(path,"PEDIATRICS_NEONATOLOGY");
  reason("SWITCHED_REASON");
  var maker=actor(MAKER,"m17:configure");var clin=actor(CLIN,"m17:cancel");
  assertEquals("permission_denied",err(()->store.switchClosureReason(clin,key(),"SWITCHED_REASON",new ReasonSwitch(false))));
  assertEquals("not_found",err(()->store.switchClosureReason(maker,key(),"NO_SUCH_REASON",new ReasonSwitch(false))));
  assertEquals("invalid_transition",err(()->store.switchClosureReason(maker,key(),"SWITCHED_REASON",new ReasonSwitch(true))));
  UUID again=key();
  assertEquals(false,body(store.switchClosureReason(maker,again,"SWITCHED_REASON",new ReasonSwitch(false))).get("active"));
  assertEquals(false,body(store.switchClosureReason(maker,again,"SWITCHED_REASON",new ReasonSwitch(false))).get("active"),"the same request again changes nothing");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events WHERE action='REASON_SWITCHED_OFF' AND command_id=?",Integer.class,again));
  assertEquals("closure_reason_not_configured",err(()->store.cancel(clin,key(),ep,new CancelRequest(1,"SWITCHED_REASON"))));
  store.switchClosureReason(maker,key(),"SWITCHED_REASON",new ReasonSwitch(true));
  assertEquals("CANCELLED",body(store.cancel(clin,key(),ep,new CancelRequest(1,"SWITCHED_REASON"))).get("status"));
 }
 @Test void cancelOnlyBeforeAssessmentAndNeedsConfiguredReason(){
  UUID path=configure("PEDIATRICS_NEONATOLOGY");
  UUID ep=enrol(path,"PEDIATRICS_NEONATOLOGY");
  var clin=actor(CLIN,"m17:cancel","m17:assess");
  assertEquals("closure_reason_not_configured",err(()->store.cancel(clin,key(),ep,new CancelRequest(1,"ENROLMENT_ERROR"))));
  reason("ENROLMENT_ERROR");
  assertEquals("CANCELLED",body(store.cancel(clin,key(),ep,new CancelRequest(1,"ENROLMENT_ERROR"))).get("status"));
  UUID ep2=enrol(path,"PEDIATRICS_NEONATOLOGY");
  store.assess(clin,key(),ep2,new AssessRequest("INITIAL_ASSESSMENT",Map.of("a","b"),null));
  assertEquals("invalid_transition",err(()->store.cancel(clin,key(),ep2,new CancelRequest(2,"ENROLMENT_ERROR"))));
 }

 @Test void idempotencyScopeIsolationAndPermissions(){
  UUID path=configure("REHABILITATION");
  var nurse=actor(NURSE,"m17:enrol");UUID k=key();
  var req=new EnrolRequest(PATIENT,"REHABILITATION",path,null,CLIN,"t",LocalDate.now());
  assertEquals(id(store.enrol(nurse,k,req)),id(store.enrol(nurse,k,req)),"replay returns the stored response");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
  assertEquals("idempotency_collision",err(()->store.enrol(nurse,k,new EnrolRequest(PATIENT,"REHABILITATION",path,null,CLIN,"changed",LocalDate.now()))));
  assertEquals("idempotency_key_required",err(()->store.enrol(nurse,null,req)));
  assertEquals("permission_denied",err(()->store.enrol(actor(NURSE,"m17:read"),key(),req)));
  assertEquals("permission_denied",err(()->store.worklist(actor(NURSE,"m17:enrol"),10,null,null,null)));
  var foreign=new Actor(CLIN,CELL,UUID.randomUUID(),Set.of("m17:read"));
  assertTrue(store.worklist(foreign,10,null,null,null).isEmpty(),"other facility sees nothing");
  var otherCell=new Actor(CLIN,UUID.randomUUID(),FAC,Set.of("m17:read"));
  assertTrue(store.worklist(otherCell,10,null,null,null).isEmpty(),"other cell sees nothing");
  UUID ep=UUID.fromString((String)store.worklist(actor(CLIN,"m17:read"),10,null,null,null).get(0).get("id").toString());
  assertEquals("not_found",err(()->store.detail(foreign,ep)));
  assertEquals(0,new JdbcTemplate(ds("medicuria_specialty_runtime","m17-ci-only")).queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class),"no scope set => RLS hides everything");
  assertEquals("invalid_limit",err(()->store.worklist(actor(CLIN,"m17:read"),0,null,null,null)));
  assertEquals("invalid_status",err(()->store.worklist(actor(CLIN,"m17:read"),10,"NOPE",null,null)));
 }

 @Test void aRecordedSessionReachesBillingOnceAndACorrectionIsNotAnotherSession()throws Exception{
  UUID path=configure("CARDIOLOGY"),ep=enrol(path,"CARDIOLOGY");
  var clin=actor(CLIN,"m17:assess");UUID command=key();
  var request=new AssessRequest("FIRST_VISIT",Map.of("note","private words"),null);
  UUID session=id(store.assess(clin,command,ep,request));
  assertEquals(session,id(store.assess(clin,command,ep,request)),"a retry records nothing new");
  store.assess(clin,key(),ep,new AssessRequest("FIRST_VISIT",Map.of("note","corrected"),session));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.session_handoffs",Integer.class));
  // As in the service: the store and the relay work on one connection source, so the scope the store sets holds for what the relay reads.
  var runtime=ds("medicuria_specialty_runtime","m17-ci-only");var rt=new JdbcTemplate(runtime);
  var shared=new SpecialtyStore(rt,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),(actor,patient)->verified,"medicuria_specialty_runtime");
  var sent=new ArrayList<Map<String,Object>>();var keys=new ArrayList<UUID>();int[] answer={0};
  var now=new Instant[]{Instant.now().plusSeconds(5)};
  Clock clock=new Clock(){
   @Override public ZoneId getZone(){return ZoneOffset.UTC;}
   @Override public Clock withZone(ZoneId z){return this;}
   @Override public Instant instant(){return now[0];}
  };
  var relay=new SpecialtySessionRelay(shared,rt,(f,body,k)->{sent.add(body);keys.add(k);if(answer[0]==0)throw new java.io.IOException("down");return answer[0];},
   new SpecialtySessionRelay.Settings(key(),List.of(new SpecialtySessionRelay.Scope(CELL,FAC)),2,Duration.ofSeconds(60),Duration.ofSeconds(30),10),clock);
  assertEquals(0,relay.runOnce());assertEquals(0,relay.runOnce(),"not asked again before the pause");assertEquals(1,sent.size());
  // A right that is not given yet never loses the session.
  answer[0]=403;for(int i=0;i<4;i++){now[0]=now[0].plusSeconds(120);assertEquals(0,relay.runOnce());}
  assertEquals("PENDING",admin.queryForObject("SELECT state FROM medicuria_specialty.session_handoffs",String.class));
  // HND-10: the same rows are what a person is told about: late while it waits, nothing once it arrived.
  var told=new ArrayList<String>();
  var notices=new SpecialtySessionNotices(SpecialtySessionNotices.database(shared,rt,key()),(f,message,title,reference)->told.add(reference),List.of(new SpecialtySessionRelay.Scope(CELL,FAC)),Duration.ofMinutes(1),clock);
  assertEquals(1,notices.runOnce());assertEquals(0,notices.runOnce(),"once for the fault");assertEquals(List.of("specialty-sessions:late"),told);
  answer[0]=200;now[0]=now[0].plusSeconds(120);assertEquals(1,relay.runOnce());
  assertEquals(0,notices.runOnce());
  now[0]=now[0].plusSeconds(120);assertEquals(0,relay.runOnce());
  assertEquals(6,sent.size());assertEquals(1,new HashSet<>(keys).size(),"every try carries the same key");
  assertEquals(Set.of("sessionId","patientRef","specialtyCode","recordedAt"),sent.getLast().keySet());
  assertEquals(session.toString(),sent.getLast().get("sessionId"));assertEquals("CARDIOLOGY",sent.getLast().get("specialtyCode"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.outbox WHERE event_type='m17.session.billing_delivered'",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.session_handoffs SET state='PENDING',delivered_at=NULL"));
  // A session billing refuses twice is set aside with its reason.
  store.assess(clin,key(),ep,new AssessRequest("SECOND_VISIT",Map.of("note","x"),null));
  answer[0]=422;for(int i=0;i<3;i++){now[0]=now[0].plusSeconds(120);relay.runOnce();}
  assertEquals("M19_REFUSED_422",admin.queryForObject("SELECT last_error FROM medicuria_specialty.session_handoffs WHERE state='DEAD_LETTERED'",String.class));
  assertEquals(1,notices.runOnce());assertEquals(0,notices.runOnce());assertEquals("specialty-sessions:refused",told.getLast());
 }

 /** V111: the session is on the bill before it takes place, waits for the payment, and is one session whatever is sent again. */
 @Test void aSessionPaidFirstWaitsAndIsHandedToBillingOnce()throws Exception{
  UUID path=configure("CARDIOLOGY"),ep=enrol(path,"CARDIOLOGY");var clin=actor(CLIN,"m17:read","m17:assess");
  var runtime=ds("medicuria_specialty_runtime","m17-ci-only");var rt=new JdbcTemplate(runtime);
  var shared=new SpecialtyStore(rt,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),(actor,patient)->verified,"medicuria_specialty_runtime");
  var answer=new SpecialtyPlannedSessions.Answer[]{new SpecialtyPlannedSessions.Answer(false,null,false,true)};
  var sessions=new SpecialtyPlannedSessions(shared,rt,(SpecialtyPlannedSessions.Payment)(f,s,p)->answer[0]);
  // Off: nothing is written, and a session is recorded as before.
  assertEquals("payment_first_off",err(()->sessions.plan(clin,key(),ep)));
  shared.assess(clin,key(),ep,new AssessRequest("FIRST_VISIT",Map.of("note","x"),null));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.planned_sessions",Integer.class));
  // On: one open session, a retry makes no other.
  answer[0]=new SpecialtyPlannedSessions.Answer(true,"NOT_PAID",false,true);UUID command=key();
  UUID session=UUID.fromString((String)body(sessions.plan(clin,command,ep)).get("sessionId"));
  assertEquals(session.toString(),body(sessions.plan(clin,command,ep)).get("sessionId"));
  assertEquals("session_already_planned",err(()->sessions.plan(clin,key(),ep)));
  assertEquals("payment_required",err(()->sessions.start(clin,key(),ep,new SpecialtyPlannedSessions.StartRequest(null))));
  assertEquals("permission_denied",err(()->sessions.start(actor(NURSE,"m17:read"),key(),ep,new SpecialtyPlannedSessions.StartRequest(null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.planned_sessions SET state='STARTED'"));
  // Unpaid, and still what was found is recorded, under the reference that was charged.
  assertEquals(session,id(shared.assess(clin,key(),ep,new AssessRequest("SECOND_VISIT",Map.of("note","y"),null))));
  assertEquals("RECORDED",admin.queryForObject("SELECT state FROM medicuria_specialty.planned_sessions WHERE id=?",String.class,session));
  // Paid: it starts. Then it does not take place, and billing is told twice.
  UUID second=UUID.fromString((String)body(sessions.plan(clin,key(),ep)).get("sessionId"));
  answer[0]=new SpecialtyPlannedSessions.Answer(true,"PAID",false,true);
  assertEquals("STARTED",body(sessions.start(clin,key(),ep,new SpecialtyPlannedSessions.StartRequest(null))).get("state"));
  sessions.cancel(clin,key(),ep,new SpecialtyPlannedSessions.EndRequest("machine is down"));
  var booked=new ArrayList<String>();var taken=new ArrayList<String>();var now=new Instant[]{Instant.now().plusSeconds(5)};
  Clock clock=new Clock(){
   @Override public ZoneId getZone(){return ZoneOffset.UTC;}
   @Override public Clock withZone(ZoneId z){return this;}
   @Override public Instant instant(){return now[0];}
  };
  var billing=new SpecialtySessionRelay.Billing(){
   @Override public int post(UUID f,Map<String,Object> b,UUID k){booked.add((String)b.get("sessionId"));return 200;}
   @Override public int cancel(UUID f,Map<String,Object> b,UUID k){taken.add((String)b.get("sessionId"));return 200;}
  };
  var relay=new SpecialtySessionRelay(shared,rt,billing,new SpecialtySessionRelay.Settings(key(),List.of(new SpecialtySessionRelay.Scope(CELL,FAC)),2,Duration.ofSeconds(60),Duration.ofSeconds(30),10),clock);
  for(int i=0;i<5;i++){relay.runOnce();now[0]=now[0].plusSeconds(150);}
  assertEquals(1,Collections.frequency(booked,second.toString()));assertEquals(List.of(second.toString(),second.toString()),taken);
 }

 @Test void everyTableForcesRlsAndRuntimeRoleIsRestricted(){
  // V104-V106 add four tables V107 the statistics settings, V110 the session hand-offs, V111 the planned sessions V112 the configuration settings and V114 the confidential specialties. The full post-migration inventory must force RLS.
  assertEquals(22,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  for(String name:List.of("package_definitions","compiled_definition_installations","typed_episode_bindings","typed_clinical_records")){
   assertTrue(admin.queryForObject("SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relname=? AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity)",Boolean.class,name));
   assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_specialty_runtime',?, 'INSERT')",Boolean.class,"medicuria_specialty."+name));
  }
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_specialty_runtime','medicuria_specialty.assessments','UPDATE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_specialty_runtime','medicuria_specialty.episodes','DELETE')",Boolean.class));
  assertThrows(IllegalStateException.class,()->new SpecialtyStore(new JdbcTemplate(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds("x","y")),(a,p)->true,"postgres"));
  var superStore=new SpecialtyStore(new JdbcTemplate(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),(a,p)->true,"medicuria_specialty_runtime");
  assertEquals("db_role_denied",err(()->superStore.worklist(actor(CLIN,"m17:read"),10,null,null,null)),"a superuser connection is refused");
 }
}
