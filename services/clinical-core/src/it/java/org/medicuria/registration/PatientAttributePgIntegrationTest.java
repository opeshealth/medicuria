package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M01 encrypted attributes, governed codes and keyed search on REAL PostgreSQL as the restricted runtime role. Codes and identifiers are synthetic test values, not a vocabulary. */
final class PatientAttributePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));Assumptions.assumeTrue(System.getenv("MEDICURIA_CC_TEST_INDEXER_USER")!=null);}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static Connection indexerConn()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_INDEXER_USER"),env("MEDICURIA_CC_TEST_INDEXER_PASSWORD"));}
 private static final Set<String> ALL=Set.of("patient:update","patient:register","patient:identity-review","patient:read",PatientAttributeService.READ,PatientAttributeService.WRITE,PatientAttributeService.SEARCH,PatientAttributeService.CODE_PROPOSE,PatientAttributeService.CODE_DECIDE);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private static final byte[] HMAC=new byte[32];static{Arrays.fill(HMAC,(byte)9);}
 private static final SecretKey AES=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver RES=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "syn-attr-1";}public SecretKey activeKey(){return AES;}public SecretKey resolve(String id){if(!"syn-attr-1".equals(id))throw new SecurityException();return AES;}};
 private static final PatientAttributeKeys KEYS=new PatientAttributeKeys(){public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return RES;}public byte[] hmacKey(){return HMAC.clone();}};
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void fixtures()throws SQLException{try(Connection c=admin()){
  exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
  exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
  exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"F1-"+fac);
  exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"F2-"+fac2);
 }}
 private TrustedAccessContext who(UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),caps,Set.of());}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private RegistrationJdbc.Connections indexerScoped(TrustedAccessContext a){return ()->{Connection c=indexerConn();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private PatientAttributeService svc(TrustedAccessContext a){return new PatientAttributeService(scoped(a),KEYS,5);}
 /** For a test about what a search finds, with more searches than the limit of svc. */
 private PatientAttributeService searcher(TrustedAccessContext a){return new PatientAttributeService(scoped(a),KEYS,50);}
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var d=new RegistrationDraft(name,LocalDate.of(1991,4,3),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],d,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,now).state());return cmd.patientId();
 }
 private String code(PatientAttributeService.CodeResult r){return r.status();}
 private void activate(TrustedAccessContext maker,TrustedAccessContext checker,String kind,String c,boolean issuer){
  var p=svc(maker).propose(maker,UUID.randomUUID(),kind,c,"Synthetic","Synthetique",issuer,"TEST_SETUP",now);
  assertEquals("ACTIVE",code(svc(checker).decide(checker,UUID.randomUUID(),p.codeId(),true,"TEST_APPROVED",now)));
 }
 private static String refused(org.junit.jupiter.api.function.Executable e){return assertThrows(PatientIdentityJdbc.Refused.class,e).code();}
 private static String utf(byte[] b){return new String(b,java.nio.charset.StandardCharsets.ISO_8859_1);}

 @Test void noSeedRowsAndEveryTableIsForcedRlsForARestrictedNonOwnerRole()throws Exception{
  ready();
  assertEquals(0L,count("SELECT count(*) FROM patient_attribute_codes WHERE tenant_id=?",tenant));
  for(String t:List.of("patient_attribute_codes","patient_identity_attributes","patient_attribute_events","patient_search_audit"))
   assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname=? AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)<>?",t,env("MEDICURIA_CC_TEST_DB_USER")),t);
  assertEquals(0L,count("SELECT count(*) FROM pg_roles WHERE rolname=? AND (rolsuper OR rolbypassrls)",env("MEDICURIA_CC_TEST_DB_USER")));
  fixtures();var a=who(fac,ALL);
  assertEquals(9,svc(a).codes(a).size(),"the standard list is usable from installation");
  assertEquals(List.of(),svc(a).codes(a).stream().filter(m->!Boolean.TRUE.equals(m.get("installed"))).toList(),"nothing else is pre-configured");
  try(Connection c=runtime()){c.setAutoCommit(false);try(ResultSet r=c.createStatement().executeQuery("SELECT count(*) FROM patient_identity_attributes")){r.next();assertEquals(0,r.getLong(1),"no scope, no rows");}}
 }

 @Test void identifierNeedsActiveGovernedCodeAndIsCiphertextAtRest()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Attr Patient");
  Map<String,String> v=Map.of("value","SYN-VALUE-77123");
  assertEquals("code_not_active",refused(()->svc(a).add(a,UUID.randomUUID(),p,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now)),"empty configuration refuses");
  var prop=svc(a).propose(a,UUID.randomUUID(),"IDENTIFIER_SYSTEM","SYN.SYSTEM","Synthetic","Synthetique",true,"TEST_SETUP",now);
  assertEquals("code_not_active",refused(()->svc(a).add(a,UUID.randomUUID(),p,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now)),"a proposal is not active");
  assertEquals("maker_checker_same_person",refused(()->svc(a).decide(a,UUID.randomUUID(),prop.codeId(),true,"TEST_APPROVED",now)));
  assertEquals("ACTIVE",svc(b).decide(b,UUID.randomUUID(),prop.codeId(),true,"TEST_APPROVED",now).status());
  assertEquals("issuer_required",refused(()->svc(a).add(a,UUID.randomUUID(),p,"IDENTIFIER","SYN.SYSTEM",null,v,now)));
  UUID cmd=UUID.randomUUID();
  var added=svc(a).add(a,cmd,p,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now);assertFalse(added.replayed());
  var replay=svc(a).add(a,cmd,p,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now);assertTrue(replay.replayed());assertEquals(added.attributeId(),replay.attributeId());
  assertEquals("command_id_reused",refused(()->svc(a).add(a,cmd,p,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",Map.of("value","OTHER"),now)));
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_attributes WHERE tenant_id=?",tenant));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='patient_attribute'",tenant));
  svc(a).add(a,UUID.randomUUID(),p,"ALIAS",null,null,Map.of("value","Synthetic Alias Name"),now);
  svc(a).add(a,UUID.randomUUID(),p,"ADDRESS",null,null,Map.of("line1","1 Synthetic Road","locality","Testville"),now);
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT row_to_json(x)::text,envelope FROM patient_identity_attributes x WHERE tenant_id=?")){s.setObject(1,tenant);
   try(ResultSet r=s.executeQuery()){int n=0;while(r.next()){n++;String row=r.getString(1),raw=utf(r.getBytes(2));for(String secret:List.of("SYN-VALUE-77123","SYN ISSUER","Synthetic Alias","Synthetic Road","Testville")){assertFalse(row.contains(secret),secret);assertFalse(raw.contains(secret),secret);}}assertEquals(3,n);}}
  var items=svc(a).list(a,p,now);assertEquals(3,items.size());
  @SuppressWarnings("unchecked")var f=(Map<String,Object>)items.stream().filter(i->"IDENTIFIER".equals(i.get("kind"))).findFirst().orElseThrow().get("fields");
  assertEquals("SYN-VALUE-77123",f.get("value"));assertEquals("SYN ISSUER",f.get("issuer"));
  assertEquals(1L,count("SELECT count(*) FROM patient_attribute_events WHERE tenant_id=? AND event_kind='READ'",tenant),"each decrypting read is recorded");
  UUID other=register(a,"Other Patient");
  assertEquals("identifier_in_use",refused(()->svc(a).add(a,UUID.randomUUID(),other,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now)));
  assertEquals("invalid_value",refused(()->svc(a).add(a,UUID.randomUUID(),p,"ALIAS",null,null,Map.of("value","bad\u0007control"),now)));
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
   SQLException e=assertThrows(SQLException.class,()->exec(c,"UPDATE patient_identity_attributes SET envelope=decode('00','hex') WHERE attribute_id=?",added.attributeId()));assertEquals("42501",e.getSQLState());}
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);
   SQLException e=assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_identity_attributes WHERE attribute_id=?",added.attributeId()));assertEquals("42501",e.getSQLState());}
  UUID rc=UUID.randomUUID();assertFalse(svc(a).retire(a,rc,added.attributeId(),"ENTERED_IN_ERROR",now));assertTrue(svc(a).retire(a,rc,added.attributeId(),"ENTERED_IN_ERROR",now));
  assertFalse(svc(a).add(a,UUID.randomUUID(),other,"IDENTIFIER","SYN.SYSTEM","SYN ISSUER",v,now).replayed(),"a retired identifier may be recorded again");
 }

 /** Setting m01.registration.defaultAttributeCodes: usable from installation; removed only when a different person rejects the proposal, never proposed twice. */
 @Test void standardCodesWorkFromInstallationAndRemovingOneNeedsAnotherPerson()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Default Codes");UUID command=UUID.randomUUID();
  var none=who(fac,Set.of(PatientAttributeService.READ));
  assertEquals("permission_denied",refused(()->svc(none).proposeDefaults(none,UUID.randomUUID(),"HOSPITAL_SETUP",now)));
  var made=svc(a).proposeDefaults(a,command,"HOSPITAL_SETUP",now);assertEquals(9,made.size());
  assertEquals(made,svc(a).proposeDefaults(a,command,"HOSPITAL_SETUP",now),"a retry after a lost reply answers the same proposals");
  assertEquals(List.of(),svc(a).proposeDefaults(a,UUID.randomUUID(),"HOSPITAL_SETUP",now),"a second press proposes nothing twice");
  assertEquals(9L,count("SELECT count(*) FROM patient_attribute_codes WHERE tenant_id=? AND status='PROPOSED'",tenant));
  assertEquals(9L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND operation='settings.attribute_code_proposed'",tenant),"one audit row for each code, none for a retry");
  assertFalse(svc(a).add(a,UUID.randomUUID(),p,"CONTACT","PHONE",null,Map.of("value","600000001"),now).replayed(),"usable before anyone decides");
  UUID phone=UUID.fromString((String)made.stream().filter(m->"PHONE".equals(m.get("code"))).findFirst().orElseThrow().get("codeId"));
  assertEquals("maker_checker_same_person",refused(()->svc(a).decide(a,UUID.randomUUID(),phone,false,"TEST_REJECTED",now)));
  UUID reject=UUID.randomUUID();assertEquals("REJECTED",svc(b).decide(b,reject,phone,false,"TEST_REJECTED",now).status());
  var again=svc(b).decide(b,reject,phone,false,"TEST_REJECTED",now);assertEquals("REJECTED",again.status());assertTrue(again.replayed(),"a retry answers the same");
  assertEquals("already_decided",refused(()->svc(b).decide(b,UUID.randomUUID(),phone,true,"TEST_APPROVED",now)));
  assertEquals("code_not_active",refused(()->svc(a).add(a,UUID.randomUUID(),p,"CONTACT","PHONE",null,Map.of("value","600000002"),now)),"the hospital removed it");
 }

 /** V1360, REG-16: the child's record names the parent's record; brothers and sisters are found together; a wrong link is retired, never edited. */
 @Test void aChildIsLinkedToTheParentsRecordAndSiblingsAreFoundTogether()throws Exception{
  ready();fixtures();var a=who(fac,ALL);
  UUID mother=register(a,"Synthetic Mother"),one=register(a,"Synthetic Child One"),two=register(a,"Synthetic Child Two"),cmd=UUID.randomUUID();
  var link=svc(a).add(a,cmd,one,"PARENT",null,null,Map.of("value",mother.toString()),now);
  assertTrue(svc(a).add(a,cmd,one,"PARENT",null,null,Map.of("value",mother.toString()),now).replayed(),"a retry links once");
  svc(a).add(a,UUID.randomUUID(),two,"PARENT",null,null,Map.of("value",mother.toString()),now);
  assertEquals("conflict",refused(()->svc(a).add(a,UUID.randomUUID(),one,"PARENT",null,null,Map.of("value",mother.toString()),now)));
  assertEquals("conflict",refused(()->svc(a).add(a,UUID.randomUUID(),mother,"PARENT",null,null,Map.of("value",one.toString()),now)),"a parent is not the child's child");
  assertEquals("invalid_value",refused(()->svc(a).add(a,UUID.randomUUID(),one,"PARENT",null,null,Map.of("value",one.toString()),now)));
  assertEquals("not_found",refused(()->svc(a).add(a,UUID.randomUUID(),one,"PARENT",null,null,Map.of("value",UUID.randomUUID().toString()),now)));
  var family=svc(a).family(a,one,now);
  assertEquals(Set.of("PARENT "+mother,"SIBLING "+two),family.stream().map(m->m.get("relation")+" "+m.get("patientId")).collect(java.util.stream.Collectors.toSet()));
  assertEquals(2,svc(a).family(a,mother,now).stream().filter(m->"CHILD".equals(m.get("relation"))).count());
  assertTrue(svc(a).list(a,one,now).stream().noneMatch(m->"PARENT".equals(m.get("kind"))),"the link is not shown as a value");
  svc(a).retire(a,UUID.randomUUID(),link.attributeId(),"ENTERED_IN_ERROR",now);
  assertEquals(0,svc(a).family(a,one,now).size());
 }

 @Test void nameAloneAndBirthDateAloneFindTheFacilitysPatients()throws Exception{
  ready();fixtures();var a=who(fac,ALL);UUID p=register(a,"MBARGA \u00c9ric Test"),longer=register(a,"Eric Mbarga Test Junior");register(a,"Other Person");
  var named=searcher(a).searchByName(a,"eric  mbarga-test",now);
  assertEquals(List.of(p.toString(),longer.toString()),named.stream().map(m->m.get("patientId")).toList(),"same name first, whatever the order, case and accents");
  assertEquals(List.of("SAME_NAME","NAME_CONTAINS"),named.stream().map(m->m.get("basis")).toList());
  assertEquals(2,searcher(a).searchByName(a,"arga",now).size(),"a part of a word, wherever it stands");assertEquals(2,searcher(a).searchByName(a,"mb%ga",now).size(),"punctuation parts two words, it is no wildcard");
  // The start of the record reference is a range of the key: the patient is found, the next block is not (V1699 keeps the name key).
  assertEquals(List.of(p.toString()),searcher(a).searchByRecordPrefix(a,p.toString().substring(0,8).toUpperCase(java.util.Locale.ROOT),now).stream().map(m->m.get("patientId")).toList());
  assertEquals(3,searcher(a).searchByBirthDate(a,LocalDate.of(1991,4,3),now).size());
  assertEquals(List.of(),searcher(a).searchByBirthDate(a,LocalDate.of(1991,4,4),now));
  var far=who(fac2,ALL);
  assertEquals(List.of(),searcher(far).searchByName(far,"Mbarga",now));assertEquals(List.of(),searcher(far).searchByBirthDate(far,LocalDate.of(1991,4,3),now));
  assertEquals("invalid_lookup",refused(()->searcher(a).searchByName(a," ",now)));
  var none=who(fac,Set.of("patient:read"));assertEquals("permission_denied",refused(()->searcher(none).searchByName(none,"Mbarga",now)));
  assertEquals(1L,count("SELECT count(*) FROM patient_search_audit WHERE tenant_id=? AND outcome='DENIED'",tenant));
 }

 /** The drawn change history: old name, date of birth, sex and phone, and who verified on what evidence; and the possible duplicates. */
 @Test void changeHistoryGivesTheOldValuesAndDuplicatesGiveTheirBasis()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Old Name"),same=register(a,"Another Name");
  activate(a,b,"CONTACT_USE","PHONE",false);activate(a,b,"CONTACT_USE","NEXT_OF_KIN_PHONE",false);
  svc(a).add(a,UUID.randomUUID(),p,"CONTACT","PHONE",null,Map.of("value","+237 600 000 001"),now);
  svc(a).add(a,UUID.randomUUID(),p,"CONTACT","NEXT_OF_KIN_PHONE",null,Map.of("value","600000009"),now);
  svc(a).add(a,UUID.randomUUID(),same,"CONTACT","PHONE",null,Map.of("value","600000001"),now);
  var registry=new PatientIdentityJdbc(scoped(a));Instant later=now.plusSeconds(60);
  registry.changeDemographics(a,UUID.randomUUID(),p,1,new RegistrationDraft("New Name",LocalDate.of(1992,5,4),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.MALE),false,"NAME_UPDATE",later);
  svc(a).add(a,UUID.randomUUID(),p,"CONTACT","PHONE",null,Map.of("value","600000002"),later.plusSeconds(60));
  var phones=svc(a).phoneHistory(a,p,now);assertEquals(List.of("+237 600 000 001","600000002"),phones.stream().map(PatientAttributeService.PhoneRecord::value).toList(),"never the next of kin's");
  var items=registry.changeHistory(a,p,phones,true);assertEquals(List.of("DETAILS_CHANGED","PHONE_CHANGED"),items.stream().map(m->m.get("kind")).toList());
  var old=items.get(0);assertEquals("Old Name",old.get("legalName"));assertEquals("1991-04-03",old.get("dateOfBirth"));assertEquals("female",old.get("administrativeSex"));
  assertEquals("+237 600 000 001",old.get("phone"));assertEquals("NAME_UPDATE",old.get("reasonCode"));assertEquals(a.actorId().toString(),old.get("actorId"));
  assertEquals("+237 600 000 001",items.get(1).get("phone"),"the number that was replaced");
  assertNull(registry.changeHistory(a,p,null,false).get(0).get("phone"),"not readable is empty, not invented");
  var far=who(fac2,ALL);assertEquals("not_found",refused(()->new PatientIdentityJdbc(scoped(far)).changeHistory(far,p,null,false)));
  var none=who(fac,Set.of("patient:search"));assertEquals("permission_denied",refused(()->new PatientIdentityJdbc(scoped(none)).changeHistory(none,p,null,false)));
  // Duplicates: a new record with the same birth date and sex as `same`, and the same phone.
  UUID third=register(a,"Third Name");
  assertEquals(List.of("SAME_BIRTH_DATE_AND_SEX"),registry.possibleDuplicates(a,third,20).stream().filter(m->same.toString().equals(m.get("patientId"))).map(m->m.get("basis")).toList());
  svc(a).add(a,UUID.randomUUID(),third,"CONTACT","PHONE",null,Map.of("value","237600000001"),now);
  assertTrue(svc(a).samePhone(a,third,20,now).stream().anyMatch(m->same.toString().equals(m.get("patientId"))&&"SAME_PHONE".equals(m.get("basis"))),"the same number with and without the country code");
 }

 /** V1696: a phone and an old file number are found by their keyed token, with or without the country code and punctuation; a row from before it is still found. */
 @Test void phoneAndOldFileNumberAreFoundByTheirKeyedToken()throws Exception{
  ready();fixtures();var a=who(fac,ALL);UUID p=register(a,"Token Patient"),before=register(a,"Earlier Patient"),far=register(who(fac2,ALL),"Far Patient");
  svc(a).add(a,UUID.randomUUID(),p,"CONTACT","PHONE",null,Map.of("value","+237 611 222 333"),now);
  svc(a).add(a,UUID.randomUUID(),p,"IDENTIFIER","OLD_FILE_NUMBER",null,Map.of("value","OLD-26-00017"),now);
  var b=who(fac2,ALL);svc(b).add(b,UUID.randomUUID(),far,"CONTACT","PHONE",null,Map.of("value","611222333"),now);
  assertEquals(2L,count("SELECT count(*) FROM patient_identity_attributes WHERE tenant_id=? AND patient_id=? AND octet_length(search_token)=32",tenant,p));
  assertEquals(2L,count("SELECT count(DISTINCT search_token) FROM patient_identity_attributes WHERE tenant_id=? AND attribute_kind='CONTACT'",tenant),"the same number has another token in another facility");
  for(String typed:List.of("611222333","00237611222333"))assertEquals(List.of(p.toString()),svc(a).searchByPhone(a,typed,now).stream().map(m->m.get("patientId")).toList(),typed);
  assertEquals(List.of(),svc(a).searchByPhone(a,"699222333",now));
  assertEquals(List.of(p.toString()),svc(a).searchByFileNumber(a,"old 26/00017",now).stream().map(m->m.get("patientId")).toList());
  // A row of the earlier service version: sealed, without a token.
  UUID row=svc(a).add(a,UUID.randomUUID(),before,"CONTACT","PHONE",null,Map.of("value","655444333"),now).attributeId();
  try(Connection c=admin()){c.setAutoCommit(false);exec(c,"ALTER TABLE patient_identity_attributes DISABLE TRIGGER USER");exec(c,"UPDATE patient_identity_attributes SET search_token=NULL WHERE attribute_id=?",row);exec(c,"ALTER TABLE patient_identity_attributes ENABLE TRIGGER USER");c.commit();}
  var fresh=who(fac,ALL);assertEquals(List.of(before.toString()),svc(fresh).searchByPhone(fresh,"655444333",now).stream().map(m->m.get("patientId")).toList());
 }

 @Test void wrongRoleCrossFacilityAndRetiredCodeAreRefused()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Scope Patient");
  activate(a,b,"CONTACT_USE","syn.use",false);
  var added=svc(a).add(a,UUID.randomUUID(),p,"CONTACT","syn.use",null,Map.of("value","synthetic contact"),now);
  var none=who(fac,Set.of("patient:read"));
  assertEquals("permission_denied",refused(()->svc(none).add(none,UUID.randomUUID(),p,"CONTACT","syn.use",null,Map.of("value","x"),now)));
  assertEquals("permission_denied",refused(()->svc(none).list(none,p,now)));
  assertEquals("permission_denied",refused(()->svc(none).propose(none,UUID.randomUUID(),"CONTACT_USE","x","a","b",false,"TEST_SETUP",now)));
  assertEquals("permission_denied",refused(()->svc(none).codes(none)));
  var far=who(fac2,ALL);
  assertEquals("not_found",refused(()->svc(far).list(far,p,now)));
  assertEquals("not_found",refused(()->svc(far).add(far,UUID.randomUUID(),p,"ALIAS",null,null,Map.of("value","x"),now)));
  assertEquals("not_found",refused(()->svc(far).retire(far,UUID.randomUUID(),added.attributeId(),"ENTERED_IN_ERROR",now)));
  assertEquals(List.of(),svc(far).codes(far).stream().filter(m->!Boolean.TRUE.equals(m.get("installed"))).toList(),"configuration is per facility");
  var codes=svc(a).codes(a).stream().filter(m->!Boolean.TRUE.equals(m.get("installed"))).toList();UUID cid=UUID.fromString((String)codes.get(0).get("codeId"));
  assertEquals("maker_checker_same_person",refused(()->svc(b).retireCode(b,UUID.randomUUID(),cid,"NO_LONGER_USED",now)),"the approver cannot also retire");
  UUID retire=UUID.randomUUID();assertEquals("RETIRED",svc(a).retireCode(a,retire,cid,"NO_LONGER_USED",now).status());
  assertEquals("RETIRED",svc(a).retireCode(a,retire,cid,"NO_LONGER_USED",now).status(),"a retry answers the same");
  assertEquals("conflict",refused(()->svc(a).retireCode(a,UUID.randomUUID(),cid,"NO_LONGER_USED",now)),"another command cannot retire it again");
  assertEquals("not_found",refused(()->svc(far).retireCode(far,retire,cid,"NO_LONGER_USED",now)),"another facility never sees the code");
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE command_id=? AND actor_id=? AND module='M01' AND operation='settings.attribute_code_retired' AND detail_code='no_longer_used'",retire,a.actorId()));
  assertEquals("code_not_active",refused(()->svc(a).add(a,UUID.randomUUID(),p,"CONTACT","syn.use",null,Map.of("value","y"),now)));
  try(Connection c=admin()){SQLException e=assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_attribute_codes WHERE code_id=?",cid));assertEquals("42501",e.getSQLState());}
 }

 @Test void concurrentSameCommandAppliesOnceAndConcurrentSameIdentifierHasOneOwner()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Race One"),q=register(a,"Race Two");
  activate(a,b,"IDENTIFIER_SYSTEM","SYN.RACE",false);
  var pool=Executors.newFixedThreadPool(8);UUID cmd=UUID.randomUUID();List<Future<PatientAttributeService.Added>> fs=new ArrayList<>();
  for(int i=0;i<8;i++)fs.add(pool.submit(()->svc(a).add(a,cmd,p,"ALIAS",null,null,Map.of("value","Same Alias"),now)));
  Set<UUID> ids=new HashSet<>();for(var f:fs)ids.add(f.get().attributeId());
  assertEquals(1,ids.size());assertEquals(1L,count("SELECT count(*) FROM patient_identity_attributes WHERE tenant_id=? AND attribute_kind='ALIAS'",tenant));
  List<Future<String>> race=new ArrayList<>();
  for(int i=0;i<8;i++){UUID target=i%2==0?p:q;race.add(pool.submit(()->{try{svc(a).add(a,UUID.randomUUID(),target,"IDENTIFIER","SYN.RACE",null,Map.of("value","RACE-1"),now);return "ok";}catch(PatientIdentityJdbc.Refused r){return r.code();}}));}
  int ok=0;for(var f:race){String r=f.get();if(r.equals("ok"))ok++;else assertEquals("identifier_in_use",r);}
  pool.shutdown();assertEquals(1,ok);
 }

 /** V1387: the limit per person and minute is the hospital's own setting, 120 until an administrator changes it, and it can never be off. */
 @Test void theSearchLimitIsAHospitalSettingWithinItsRange()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var admin=who(fac,Set.of(ReceptionSettings.CHANGE));
  for(int i=0;i<31;i++)new PatientAttributeService(scoped(a),KEYS).searchByName(a,"Nobody Here",now);   // the former fixed limit was 30
  var d=ReceptionSettings.DEFAULT;assertEquals(120,d.patientSearchesPerMinute());
  for(String bad:List.of("0","29","601","","off","1000"))
   assertEquals("invalid_settings",refused(()->ReceptionSettings.change(scoped(admin),admin,UUID.randomUUID(),limited(d,bad),"HOSPITAL_POLICY",now)),bad);
  assertEquals("permission_denied",refused(()->ReceptionSettings.change(scoped(a),who(fac,Set.of()),UUID.randomUUID(),limited(d,"600"),"HOSPITAL_POLICY",now)));
  ReceptionSettings.change(scoped(admin),admin,UUID.randomUUID(),limited(d,"30"),"HOSPITAL_POLICY",now);
  assertEquals("rate_limited",refused(()->new PatientAttributeService(scoped(a),KEYS).searchByName(a,"Nobody Here",now)));
  assertEquals(1L,count("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='RATE_LIMITED'",a.actorId()));
 }
 private static ReceptionSettings limited(ReceptionSettings d,String perMinute){
  return new ReceptionSettings(0,d.pointBlocks(),d.pointFloors(),d.pointDepartments(),d.defaultRegistrationLanguage(),null,null,null,null,null,Map.of("patientSearchesPerMinute",perMinute));
 }

 @Test void unconfiguredKeysAndRateLimitRefuseAndAreAudited()throws Exception{
  ready();fixtures();var a=who(fac,ALL);UUID p=register(a,"No Key");
  var noKeys=new PatientAttributeService(scoped(a),PatientAttributeKeys.UNCONFIGURED,5);
  assertEquals("attributes_not_configured",refused(()->noKeys.add(a,UUID.randomUUID(),p,"ALIAS",null,null,Map.of("value","x"),now)));
  assertEquals("attributes_not_configured",refused(()->noKeys.list(a,p,now)));
  assertEquals("search_not_configured",refused(()->noKeys.search(a,"No Key",LocalDate.of(1991,4,3),now)));
  var noLimit=new PatientAttributeService(scoped(a),KEYS,0);
  assertEquals("search_not_configured",refused(()->noLimit.search(a,"No Key",LocalDate.of(1991,4,3),now)));
  var shortKey=new PatientAttributeService(scoped(a),new PatientAttributeKeys(){public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return RES;}public byte[] hmacKey(){return new byte[8];}},5);
  assertEquals("search_not_configured",refused(()->shortKey.search(a,"No Key",LocalDate.of(1991,4,3),now)));
  assertEquals(3L,count("SELECT count(*) FROM patient_search_audit WHERE tenant_id=? AND outcome='NOT_CONFIGURED'",tenant));
  assertEquals(0L,count("SELECT count(*) FROM patient_identity_attributes WHERE tenant_id=?",tenant));
 }

 @Test void searchUsesTheKeyedIndexIsScopedBoundedAuditedAndRateLimitedUnderConcurrency()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var idx=who(fac,Set.of(PatientLookupIndexer.CAPABILITY));
  UUID p=register(a,"Search Target"),w=register(a,"Other Person");register(a,"Madonna");
  var run=new PatientLookupIndexRunner(indexerScoped(idx),HMAC).run(idx,null,100);
  assertEquals(3,run.examined());assertEquals(2,run.indexed());assertEquals(1,run.notIndexable());
  assertEquals(1,new PatientLookupIndexRunner(indexerScoped(idx),HMAC).run(idx,null,100).examined(),"only the weak identity remains unindexed");
  LocalDate d=LocalDate.of(1991,4,3);
  var hit=svc(a).search(a,"search  TARGET",d,now);assertEquals(1,hit.size());assertEquals(p.toString(),hit.get(0).get("patientId"));
  assertEquals(0,svc(a).search(a,"Search Target",d.plusDays(1),now).size());
  assertEquals("invalid_lookup",refused(()->svc(a).search(a,"Single",d,now)));
  assertEquals("invalid_lookup",refused(()->svc(a).search(a,"Search Target",null,now)));
  var none=who(fac,Set.of("patient:read"));
  assertEquals("permission_denied",refused(()->svc(none).search(none,"Search Target",d,now)));
  assertEquals(1L,count("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='DENIED'",none.actorId()));
  var far=who(fac2,ALL);assertEquals(0,svc(far).search(far,"Search Target",d,now).size(),"other facility sees nothing");
  assertEquals(1L,count("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='EXECUTED' AND ?=ANY(result_patient_ids)",a.actorId(),p));
  assertEquals(0L,count("SELECT count(*) FROM patient_search_audit x WHERE tenant_id=? AND row_to_json(x)::text ILIKE '%search target%'",tenant),"search text is not stored");
  new PatientIdentityJdbc(scoped(a)).changeDemographics(a,UUID.randomUUID(),w,1,new RegistrationDraft("Renamed Person",d,null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE),false,"NAME_UPDATE",now);
  var b=who(fac,ALL);assertEquals(0,svc(b).search(b,"Other Person",d,now).size(),"a stale index row is not returned");
  var limited=who(fac,ALL);var pool=Executors.newFixedThreadPool(10);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<10;i++)fs.add(pool.submit(()->{try{svc(limited).search(limited,"Search Target",d,now);return "ok";}catch(PatientIdentityJdbc.Refused r){return r.code();}}));
  int ok=0,lim=0;for(var f:fs){String r=f.get();if(r.equals("ok"))ok++;else{assertEquals("rate_limited",r);lim++;}}
  pool.shutdown();assertEquals(5,ok,"exactly the configured number");assertEquals(5,lim);
  assertEquals(5L,count("SELECT count(*) FROM patient_search_audit WHERE actor_id=? AND outcome='RATE_LIMITED'",limited.actorId()));
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);SQLException e=assertThrows(SQLException.class,()->exec(c,"UPDATE patient_search_audit SET outcome='DENIED'"));assertEquals("42501",e.getSQLState());}
  var wrong=who(fac,ALL);assertThrows(PatientLookupIndexer.Refused.class,()->new PatientLookupIndexRunner(indexerScoped(wrong),HMAC).run(wrong,null,10));
 }

 /** M01/P01: identity documents need attribute-read AND care scope; they carry type with labels, reference, issuer and steward, and every read is recorded. */
 @Test void identityDocumentsArePermissionCheckedCareScopedAndRecorded()throws Exception{
  ready();fixtures();var a=who(fac,ALL);var b=who(fac,ALL);UUID p=register(a,"Document Patient");
  activate(a,b,"IDENTIFIER_SYSTEM","SYN.CARD",true);
  activate(a,b,"CONTACT_USE","syn.phone",false);
  svc(a).add(a,UUID.randomUUID(),p,"IDENTIFIER","SYN.CARD","SYN AUTHORITY",Map.of("value","SYN-DOC-4410"),now);
  svc(a).add(a,UUID.randomUUID(),p,"CONTACT","syn.phone",null,Map.of("value","synthetic contact"),now);
  var outside=who(fac,ALL);
  assertEquals("outside_care_scope",refused(()->svc(outside).identityDocuments(outside,p,now)),"attribute-read alone is not enough");
  var treating=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),ALL,Set.of(p));
  var noRead=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("patient:read"),Set.of(p));
  assertEquals("permission_denied",refused(()->svc(noRead).identityDocuments(noRead,p,now)),"care scope alone is not enough");
  long reads=count("SELECT count(*) FROM patient_attribute_events WHERE tenant_id=? AND event_kind='READ'",tenant);
  var docs=svc(treating).identityDocuments(treating,p,now);
  assertEquals(1,docs.size(),"contacts are not identity documents");
  var d=docs.get(0);
  assertEquals("SYN.CARD",d.get("type"));assertEquals("Synthetic",d.get("typeLabelEn"));assertEquals("Synthetique",d.get("typeLabelFr"));
  assertEquals("SYN-DOC-4410",d.get("reference"));assertEquals("SYN AUTHORITY",d.get("issuer"));
  assertEquals(a.actorId().toString(),d.get("stewardId"),"the steward is the person who recorded the document");assertNotNull(d.get("recordedAt"));
  assertEquals(reads+1,count("SELECT count(*) FROM patient_attribute_events WHERE tenant_id=? AND event_kind='READ'",tenant),"the read is recorded");
  var far=new TrustedAccessContext(tenant,fac2,UUID.randomUUID(),ALL,Set.of(p));
  assertEquals("not_found",refused(()->svc(far).identityDocuments(far,p,now)),"another facility sees nothing even with the id in scope");
  svc(a).retire(a,UUID.randomUUID(),UUID.fromString((String)d.get("attributeId")),"ENTERED_IN_ERROR",now);
  assertEquals(List.of(),svc(treating).identityDocuments(treating,p,now),"a retired document is not shown");
 }
}
