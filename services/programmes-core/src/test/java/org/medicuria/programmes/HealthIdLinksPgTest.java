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
 * GET /identity/health-id-links on a disposable PostgreSQL 18.6 with the restricted runtime role and forced row-level security: only ISSUED rows come
 * back (never PENDING or FAILED), only the caller's facility, the newest issue per patient, the read permission is required and bad lists are refused.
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

 /** Seeds a request row as the admin (the worker path is tested elsewhere). */
 void row(UUID fac,UUID patient,String status,String healthId,String at){
  admin.update("INSERT INTO "+T+"health_id_requests(id,cell_id,facility_id,patient_ref,ohn_identity_ref,proofing_case_ref,language,status,health_id,link_id,requested_by,reason,updated_at) VALUES(?,?,?,?,?,?,'fr',?,?,?,?,'SYNTHETIC test',?::timestamptz)",
   UUID.randomUUID(),cell,fac,patient,UUID.randomUUID(),UUID.randomUUID(),status,healthId,healthId==null?null:UUID.randomUUID(),UUID.randomUUID(),at);
 }
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}}

 @Test void onlyIssuedRowsOfTheCallersFacilityNewestFirst(){
  UUID issued=UUID.randomUUID(),pending=UUID.randomUUID(),failed=UUID.randomUUID(),elsewhere=UUID.randomUUID();
  row(facility,issued,"ISSUED","SYN-HID-OLD","2026-12-01T08:00:00Z");
  row(facility,issued,"ISSUED","SYN-HID-NEW","2026-12-10T08:00:00Z");
  row(facility,pending,"PENDING",null,"2026-12-10T08:00:00Z");
  row(facility,failed,"FAILED",null,"2026-12-10T08:00:00Z");
  row(other,elsewhere,"ISSUED","SYN-HID-OTHER","2026-12-10T08:00:00Z");
  var got=items(hid.issuedLinks(reader,issued+","+pending+","+failed+","+elsewhere));
  assertEquals(1,got.size());
  assertEquals(issued.toString(),String.valueOf(got.getFirst().get("patientRef")));
  assertEquals("SYN-HID-NEW",got.getFirst().get("healthId"));
  assertEquals("2026-12-10T08:00:00Z",got.getFirst().get("linkedAt"));
  assertTrue(items(hid.issuedLinks(outsider,issued.toString())).isEmpty());
  assertEquals(1,items(hid.issuedLinks(outsider,elsewhere.toString())).size());
 }

 @Test void permissionAndListAreChecked(){
  assertEquals("permission_denied",code(()->hid.issuedLinks(noPerm,UUID.randomUUID().toString())));
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,"")));
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,"not-a-uuid")));
  var many=new StringJoiner(",");for(int i=0;i<101;i++)many.add(UUID.randomUUID().toString());
  assertEquals("invalid_patient_ref",code(()->hid.issuedLinks(reader,many.toString())));
 }
}
