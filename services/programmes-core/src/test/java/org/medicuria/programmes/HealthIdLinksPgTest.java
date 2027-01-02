package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * GET /identity/health-id-links on a disposable PostgreSQL 18.6 with the restricted runtime role and forced row-level security: a link says
 * LINKED only after the second person decided it, an issued number that waits is PROPOSED, only the caller's facility, the read permission is required and bad lists are refused.
 * Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1. All records and Health IDs are SYNTHETIC.
 */
class HealthIdLinksPgTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 JdbcTemplate admin;HealthIds hid;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),other=UUID.randomUUID();
 Actor reader,outsider,noPerm;

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  var db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),R);
  hid=new HealthIds(db,null,null); // OHN client and governance are not used by the read
  reader=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.IDENTITY_READ));
  outsider=new Actor(UUID.randomUUID(),cell,other,Set.of(Perm.IDENTITY_READ));
  noPerm=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ));
 }

 /** Seeds a link as the admin (the two-person path is tested elsewhere). */
 void link(UUID fac,UUID patient,String issuer,String status,String healthId){
  admin.update("INSERT INTO "+T+"identity_links(id,cell_id,facility_id,patient_ref,issuer,external_identifier,assurance,evidence_refs,reason,status,proposed_by,decided_by,created_at,decided_at) VALUES(?,?,?,?,?,?,'ISSUER_CONFIRMED',ARRAY['SYNTHETIC'],'SYNTHETIC test',?,?,?,'2026-12-01T08:00:00Z'::timestamptz,?::timestamptz)",
   UUID.randomUUID(),cell,fac,patient,issuer,healthId,status,UUID.randomUUID(),status.equals("PROPOSED")?null:UUID.randomUUID(),status.equals("PROPOSED")?null:"2026-12-10T08:00:00Z");
 }
 /** Seeds a request row as the admin (the worker path is tested elsewhere). */
 void row(UUID fac,UUID patient,String status,String healthId,String at){
  admin.update("INSERT INTO "+T+"health_id_requests(id,cell_id,facility_id,patient_ref,ohn_identity_ref,proofing_case_ref,language,status,health_id,link_id,requested_by,reason,updated_at) VALUES(?,?,?,?,?,?,'fr',?,?,?,?,'SYNTHETIC test',?::timestamptz)",
   UUID.randomUUID(),cell,fac,patient,UUID.randomUUID(),UUID.randomUUID(),status,healthId,healthId==null?null:UUID.randomUUID(),UUID.randomUUID(),at);
 }
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}}

 @Test void aLinkIsLinkedOnlyAfterItsSecondPersonDecided(){
  UUID linked=UUID.randomUUID(),waiting=UUID.randomUUID(),leaving=UUID.randomUUID(),refused=UUID.randomUUID(),gone=UUID.randomUUID(),issuedOnly=UUID.randomUUID(),card=UUID.randomUUID(),elsewhere=UUID.randomUUID();
  link(facility,linked,"OHN","LINKED","SYN-HID-1");
  link(facility,waiting,"OHN","PROPOSED","SYN-HID-2");row(facility,waiting,"ISSUED","SYN-HID-2","2026-12-10T08:00:00Z");
  link(facility,leaving,"OHN","UNLINK_PROPOSED","SYN-HID-3");
  link(facility,refused,"OHN","REJECTED","SYN-HID-4");
  link(facility,gone,"OHN","UNLINKED","SYN-HID-5");
  row(facility,issuedOnly,"ISSUED","SYN-HID-6","2026-12-10T08:00:00Z");
  link(facility,card,"INSURER","LINKED","SYN-CARD-7");
  link(other,elsewhere,"OHN","LINKED","SYN-HID-8");
  var got=new HashMap<String,Map<String,Object>>();
  for(var x:items(hid.issuedLinks(reader,String.join(",",java.util.stream.Stream.of(linked,waiting,leaving,refused,gone,issuedOnly,card,elsewhere).map(UUID::toString).toList()))))got.put(String.valueOf(x.get("patientRef")),x);
  assertEquals(Set.of(linked.toString(),waiting.toString(),leaving.toString()),got.keySet());
  assertEquals("LINKED",got.get(linked.toString()).get("status"));
  assertEquals("SYN-HID-1",got.get(linked.toString()).get("healthId"));
  assertEquals("2026-12-10T08:00:00Z",got.get(linked.toString()).get("linkedAt"));
  assertEquals("PROPOSED",got.get(waiting.toString()).get("status"),"an issued number whose link waits is not linked");
  assertEquals("LINKED",got.get(leaving.toString()).get("status"),"still linked until the removal is approved");
  assertTrue(items(hid.issuedLinks(outsider,linked.toString())).isEmpty());
  assertEquals(1,items(hid.issuedLinks(outsider,elsewhere.toString())).size());
 }

 /** The desk's own right reads only while the hospital's setting is on; off is an empty answer that says so. The full right is not bound by it. */
 @Test void theDeskReadsOnlyWhileTheSettingIsOn(){
  UUID p=UUID.randomUUID();link(facility,p,"OHN","LINKED","SYN-HID-9");
  var desk=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.HEALTH_ID_READ));
  var on=hid.issuedLinks(desk,p.toString());
  assertEquals(Boolean.TRUE,on.get("shown"));assertEquals("SYN-HID-9",items(on).get(0).get("healthId"));
  admin.update("INSERT INTO "+T+"facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,'reception_reads_health_id','0'::jsonb,?)",cell,facility,UUID.randomUUID());
  var off=hid.issuedLinks(desk,p.toString());
  assertEquals(Boolean.FALSE,off.get("shown"));assertTrue(items(off).isEmpty());
  assertEquals(1,items(hid.issuedLinks(reader,p.toString())).size(),"the full right is not bound by the desk's setting");
 }

 @Test void permissionAndListAreChecked(){
  assertEquals("permission_denied",code(()->hid.issuedLinks(noPerm,UUID.randomUUID().toString())));
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,"")));
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,"not-a-uuid")));
  var many=new StringJoiner(",");for(int i=0;i<101;i++)many.add(UUID.randomUUID().toString());
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,many.toString())));
 }
}
