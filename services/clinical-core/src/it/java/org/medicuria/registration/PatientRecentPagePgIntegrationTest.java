package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Reception Patients list (PatientIdentityJdbc.recentPage, GET /api/v1/clinical/patients?order=recent) on REAL PostgreSQL 18.6
 * as the restricted runtime role: newest registration first, keyset paging without gaps or repeats, the status filter,
 * facility isolation through row-level security and the patient:read permission. Synthetic data only.
 */
final class PatientRecentPagePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> REG=Set.of("patient:register","patient:read","patient:identity-review");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();

 private TrustedAccessContext who(UUID facility,Set<String> caps){return new TrustedAccessContext(tenant,facility,UUID.randomUUID(),caps,Set.of());}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"R1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"R2-"+fac2);
  }
 }
 /** Registers one synthetic patient at the given time (the registration audit row carries that time). */
 private UUID register(TrustedAccessContext a,String name,Instant at)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,at);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,at).state());
  return cmd.patientId();
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}

 @Test void newestRegistrationFirstPagedAndFacilityScoped()throws Exception{
  ready();fixtures();
  var desk=who(fac,REG);
  List<UUID> made=new ArrayList<>();
  for(int i=0;i<5;i++)made.add(register(desk,"Recent Synthetic "+i,now.minusSeconds(50-i*10))); // later i = registered later
  register(who(fac2,REG),"Other Facility Synthetic",now); // newest overall, but another facility
  var svc=new PatientIdentityJdbc(scoped(desk));

  var first=svc.recentPage(desk,2,null,null);
  assertEquals(List.of(made.get(4).toString(),made.get(3).toString()),items(first).stream().map(m->m.get("patientId")).toList(),"newest first, own facility only");
  var row=items(first).get(0);
  assertEquals("Recent Synthetic 4",row.get("legalName"));assertEquals("1990-05-17",row.get("dateOfBirth"));
  assertEquals("PROVISIONAL",row.get("identityStatus"));assertEquals("female",row.get("administrativeSex"));assertNotNull(row.get("registeredAt"));
  String cursor=(String)first.get("nextCursor");assertNotNull(cursor);
  assertFalse(new String(Base64.getUrlDecoder().decode(cursor)).contains("Synthetic"),"the cursor carries no name");

  List<String> all=new ArrayList<>(items(first).stream().map(m->(String)m.get("patientId")).toList());
  while(cursor!=null){var p=svc.recentPage(desk,2,cursor,null);items(p).forEach(m->all.add((String)m.get("patientId")));cursor=(String)p.get("nextCursor");}
  List<String> expected=new ArrayList<>(made.stream().map(UUID::toString).toList());Collections.reverse(expected);
  assertEquals(expected,all,"keyset paging walks every registration once, in order");

  assertEquals(5,items(svc.recentPage(desk,25,null,"PROVISIONAL")).size());
  assertEquals(0,items(svc.recentPage(desk,25,null,"VERIFIED")).size());

  var other=who(fac2,REG);
  assertEquals(1,items(new PatientIdentityJdbc(scoped(other)).recentPage(other,25,null,null)).size(),"the other facility sees only its own");

  var noRead=who(fac,Set.of("patient:register"));
  assertThrows(PatientIdentityJdbc.Refused.class,()->new PatientIdentityJdbc(scoped(noRead)).recentPage(noRead,25,null,null),"patient:read is required");
  assertEquals("invalid_cursor",assertThrows(PatientIdentityJdbc.Refused.class,()->svc.recentPage(desk,25,"AAAAAAAAAAAAAAAAAAAAAAAA",null)).code());
  assertEquals("invalid_limit",assertThrows(PatientIdentityJdbc.Refused.class,()->svc.recentPage(desk,101,null,null)).code());
 }

 // Synthetic envelope and HMAC keys, as in PatientAttributePgIntegrationTest.
 private static final javax.crypto.SecretKey AES=new javax.crypto.spec.SecretKeySpec(new byte[32],"AES");
 private static final org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver RES=new org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "syn-attr-1";}public javax.crypto.SecretKey activeKey(){return AES;}public javax.crypto.SecretKey resolve(String id){if(!"syn-attr-1".equals(id))throw new SecurityException();return AES;}};
 private static final PatientAttributeKeys KEYS=new PatientAttributeKeys(){public org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver envelope(){return RES;}public byte[] hmacKey(){byte[] k=new byte[32];Arrays.fill(k,(byte)9);return k;}};
 private PatientAttributeService attrs(TrustedAccessContext a){return new PatientAttributeService(scoped(a),KEYS,5);}

 /** primaryPhones: newest active contact per patient, own facility only, attribute-read required, empty without keys. */
 @Test void phonesForTheRecentList()throws Exception{
  ready();fixtures();
  Set<String> caps=new HashSet<>(REG);caps.addAll(Set.of(PatientAttributeService.READ,PatientAttributeService.WRITE,PatientAttributeService.CODE_PROPOSE,PatientAttributeService.CODE_DECIDE));
  var maker=who(fac,caps);var checker=who(fac,caps);
  var p=attrs(maker).propose(maker,UUID.randomUUID(),"CONTACT_USE","SYN.MOBILE","Mobile","Mobile",false,"TEST_SETUP",now);
  attrs(checker).decide(checker,UUID.randomUUID(),p.codeId(),true,"TEST_APPROVED",now);
  UUID withPhone=register(maker,"Phone Synthetic",now.minusSeconds(20)),noPhone=register(maker,"No Phone Synthetic",now.minusSeconds(10));
  attrs(maker).add(maker,UUID.randomUUID(),withPhone,"CONTACT","SYN.MOBILE",null,Map.of("value","+237 600 000 001"),now.minusSeconds(5));
  attrs(maker).add(maker,UUID.randomUUID(),withPhone,"CONTACT","SYN.MOBILE",null,Map.of("value","+237 600 000 002"),now);

  var phones=attrs(maker).primaryPhones(maker,List.of(withPhone,noPhone),now);
  assertEquals("+237 600 000 002",phones.get(withPhone),"the newest active contact wins");
  assertFalse(phones.containsKey(noPhone),"no contact, no entry");
  // The phone joins the list page under the same ids recentPage returns.
  var ids=items(new PatientIdentityJdbc(scoped(maker)).recentPage(maker,25,null,null)).stream().map(m->UUID.fromString((String)m.get("patientId"))).toList();
  assertTrue(ids.containsAll(List.of(withPhone,noPhone)));

  var other=who(fac2,caps);
  assertTrue(attrs(other).primaryPhones(other,List.of(withPhone),now).isEmpty(),"another facility sees no phone (RLS and facility filter)");
  var noAttr=who(fac,REG);
  assertEquals("permission_denied",assertThrows(PatientIdentityJdbc.Refused.class,()->attrs(noAttr).primaryPhones(noAttr,List.of(withPhone),now)).code());
  assertTrue(new PatientAttributeService(scoped(maker),PatientAttributeKeys.UNCONFIGURED,5).primaryPhones(maker,List.of(withPhone),now).isEmpty(),"no keys, no phones");
 }
}
