package org.medicuria.content;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.content.Db.Reply;
import org.medicuria.content.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Hospital stock list (drugs, imaging, laboratory) against real PostgreSQL 18.x: restricted non-owner runtime role,
 * forced RLS, institutional no-delete triggers. Opt-in: MEDICURIA_CONTENT_PG_TEST=1. All reference rows are SYNTHETIC.
 */
class StockListPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_content_runtime",runtimePassword="m30-ci-only";
 JdbcTemplate admin,runtime;StockListService svc;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),otherFacility=UUID.randomUUID();
 Actor manager,otherManager,orderer,nobody;

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_CONTENT_PG_TEST")),"set MEDICURIA_CONTENT_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_CONTENT_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_CONTENT_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_CONTENT_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_CONTENT_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_content_runtime') THEN CREATE ROLE medicuria_content_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_content CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m30_clinical_content.sql","V002__m30_retirement.sql","V005__m30_national_drug_reference.sql",
     "V006__m30_national_imaging_reference.sql","V007__m30_national_lab_reference.sql","V008__m30_reference_categories.sql","V009__m30_operations_reference_and_loinc.sql"))s.execute(Files.readString(Path.of("db","migration",f)));
   s.execute("INSERT INTO medicuria_content.national_drug_reference(ref_code,release_label,source_kind,inn_fr,strength,form,source_record_id) VALUES "+
     "('LNME-SYN1','SYN-1','LNME','Paracétamol','500 mg','Comprimé','S1'),('LNME-SYN2','SYN-1','LNME','Amoxicilline','250 mg/5 ml','Poudre pour suspension buvable','S2')");
   s.execute("INSERT INTO medicuria_content.national_imaging_reference(ref_code,release_label,exam_en,exam_fr,modality,entry_kind,source_count,source_record_ids) VALUES "+
     "('IMG-SYN1','SYN-1','Abdominal ultrasound','Échographie abdominale','Ultrasound','exam',1,'{S1}')");
   s.execute("INSERT INTO medicuria_content.national_lab_reference(ref_code,release_label,test_fr,test_en,discipline_fr,source_kinds,source_count,source_record_ids) VALUES "+
     "('LAB-SYN1','SYN-1','Créatinine','Creatinine','Biochimie','{SYN}',1,'{S1}'),('LAB-SYN2','SYN-1','N.F.S.','Complete blood count (CBC)','Hématologie','{SYN}',1,'{S2}')");
   s.execute("INSERT INTO medicuria_content.national_operations_reference(ref_code,release_label,ref_kind,label_en,label_fr,category) VALUES "+
     "('OPS-SYN1','SYN-1','SERVICE','Cardiology','Cardiologie','Appointment service'),('OPS-SYN2','SYN-1','FEE_LABEL','GP consultation','Consultation de médecine générale','Consultations')");
   s.execute("INSERT INTO medicuria_content.national_lab_loinc_candidate(candidate_id,lab_ref_code,loinc_code,loinc_version,loinc_display_en,mapping_status) VALUES "+
     "('LC-SYN1','LAB-SYN1','0000-0','SYN','Synthetic creatinine candidate','candidate_for_local_review')");
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);
  runtime=new JdbcTemplate(rds);
  svc=new StockListService(new Db(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),"medicuria_content_runtime"));
  manager=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.STOCK_MANAGE));
  otherManager=new Actor(UUID.randomUUID(),cell,otherFacility,Set.of(Perm.STOCK_MANAGE));
  orderer=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.CATALOGUE_READ));
  nobody=new Actor(UUID.randomUUID(),cell,facility,Set.of());
 }
 static UUID k(){return UUID.randomUUID();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}

 @Test void todayIsTheHospitalsDay(){
  var at=new StockListService(new Db(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime.getDataSource()),
   Clock.fixed(Instant.parse("2026-12-14T23:30:00Z"),ZoneOffset.UTC),"medicuria_content_runtime"));
  assertEquals(LocalDate.parse("2026-12-14"),at.today(manager),"without a zone, UTC");
  at.zones(FacilityZones.fixed("Africa/Douala"));
  assertEquals(LocalDate.parse("2026-12-15"),at.today(manager));
 }
 @Test void labSelectionIsOfferedToOrderersOfThisFacilityOnly(){
  ok(svc.selectLab(manager,k(),new StockListService.ImagingSelection(List.of("LAB-SYN1"),null)));
  assertEquals(List.of("LAB-SYN1"),svc.offeredLab(orderer).stream().map(x->x.get("refCode")).toList());
  assertTrue(svc.offeredLab(otherManager).isEmpty(),"another facility must not see this facility's tests");
  Map<String,Object> page=svc.lab(manager,"creat",null,null,0,25);
  assertEquals(1L,((Number)page.get("selectedCount")).longValue());
  assertEquals("NO_ERROR",code(()->svc.selectLab(manager,k(),new StockListService.ImagingSelection(null,List.of("LAB-SYN1")))));
  assertTrue(svc.offeredLab(orderer).isEmpty(),"removed test is no longer offered");
  assertEquals("REMOVED",admin.queryForObject("SELECT status FROM medicuria_content.facility_lab_selections WHERE ref_code='LAB-SYN1'",String.class),"removal keeps the row");
 }
 @Test void permissionsAndUnknownCodesFailClosed(){
  assertThrows(RuntimeException.class,()->svc.lab(orderer,null,null,null,0,25));
  assertThrows(RuntimeException.class,()->svc.offeredLab(nobody));
  assertEquals("unknown_reference",code(()->svc.selectLab(manager,k(),new StockListService.ImagingSelection(List.of("LAB-NOPE"),null))));
  assertEquals("unknown_reference",code(()->svc.selectImaging(manager,k(),new StockListService.ImagingSelection(List.of("IMG-NOPE"),null))));
 }
 @Test void categoryFiltersBrowseOnly(){
  admin.update("UPDATE medicuria_content.national_lab_reference SET category_key='LAB-CAT-BIO',category_en='Clinical biochemistry',category_fr='Biochimie clinique',subcategory_key='LAB-SUB-RENAL',subcategory_en='Renal',subcategory_fr='Rénal' WHERE ref_code='LAB-SYN1'");
  admin.update("UPDATE medicuria_content.national_drug_reference SET category_key='MC-1',category_en='Analgesics',category_fr='Antalgiques',category_basis='LNME' WHERE ref_code='LNME-SYN1'");
  assertEquals(1L,((Number)svc.lab(manager,null,null,null,"LAB-SUB-RENAL",0,25).get("total")).longValue());
  assertEquals(1L,((Number)svc.lab(manager,null,null,null,"LAB-CAT-BIO",0,25).get("total")).longValue());
  assertEquals(1L,((Number)svc.browse(manager,null,null,null,null,"MC-1",0,25).get("total")).longValue());
  assertEquals("invalid_category",code(()->svc.lab(manager,null,null,null,"bad key!",0,25)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_content.national_drug_reference SET category_basis='GUESS' WHERE ref_code='LNME-SYN2'"));
 }
 @Test void operationsSelectionsAreKindScopedAndFacilityScoped(){
  ok(svc.selectOperations(manager,k(),new StockListService.ImagingSelection(List.of("OPS-SYN1","OPS-SYN2"),null)));
  assertEquals(List.of("OPS-SYN1"),svc.offeredOperations(orderer,"SERVICE").stream().map(x->x.get("refCode")).toList());
  assertEquals(List.of("OPS-SYN2"),svc.offeredOperations(orderer,"FEE_LABEL").stream().map(x->x.get("refCode")).toList());
  assertTrue(svc.offeredOperations(otherManager,"SERVICE").isEmpty());
  assertEquals("invalid_kind",code(()->svc.offeredOperations(orderer,"PRICE")));
  assertEquals(1L,((Number)svc.operations(manager,"SERVICE","cardio",null,null,0,25).get("total")).longValue());
  assertThrows(DataAccessException.class,()->admin.execute("DELETE FROM medicuria_content.facility_operations_selections"));
  assertThrows(DataAccessException.class,()->admin.execute("DELETE FROM medicuria_content.national_lab_loinc_candidate"));
 }
 @Test void labRowsCarryLoincCandidatesForReviewOnly(){
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)svc.lab(manager,"creat",null,null,0,25).get("items");
  @SuppressWarnings("unchecked") List<Map<String,Object>> c=(List<Map<String,Object>>)items.get(0).get("loincCandidates");
  assertEquals("0000-0",c.get(0).get("loincCode"));assertEquals("candidate_for_local_review",c.get(0).get("mappingStatus"));
 }
 @Test void imagingOfferedCarriesDicomModality(){
  ok(svc.selectImaging(manager,k(),new StockListService.ImagingSelection(List.of("IMG-SYN1"),null)));
  Map<String,Object> x=svc.offeredImaging(orderer).get(0);
  assertEquals("US",x.get("modalityCode"));
 }
 @Test void drugUploadMatchesAndSelectsWithoutActivation(){
  Map<String,Object> res=svc.match(manager,new StockListService.MatchRequest(List.of(new StockListService.LineIn("Paracetamol 500mg comprimé",null,null,null))));
  assertEquals(1,((Number)res.get("confident")).intValue());
  ok(svc.select(manager,k(),new StockListService.SelectionRequest(List.of(new StockListService.Pick("LNME-SYN1","UPLOAD","Paracetamol 500mg comprimé")),null)));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_content.national_drug_reference WHERE active_for_clinical_use",Integer.class));
 }
 @Test void institutionalRowsCannotBeDeleted(){
  ok(svc.selectLab(manager,k(),new StockListService.ImagingSelection(List.of("LAB-SYN2"),null)));
  ok(svc.selectImaging(manager,k(),new StockListService.ImagingSelection(List.of("IMG-SYN1"),null)));
  for(String t:List.of("facility_lab_selections","facility_imaging_selections")){
   assertThrows(DataAccessException.class,()->runtime.execute("DELETE FROM medicuria_content."+t),"runtime holds no DELETE on "+t);
   assertThrows(DataAccessException.class,()->admin.execute("DELETE FROM medicuria_content."+t),"admin delete without explicit decision is refused on "+t);
  }
  for(String t:List.of("national_lab_reference","national_imaging_reference","national_drug_reference")){
   assertThrows(DataAccessException.class,()->admin.execute("TRUNCATE medicuria_content."+t+" CASCADE"),"truncate refused on "+t);
   assertThrows(DataAccessException.class,()->admin.execute("DELETE FROM medicuria_content."+t),"delete refused on "+t);
  }
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_content.national_lab_reference",Integer.class));
 }
 @Test void namedAdministratorDecisionAllowsDelete()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  try(Connection c=ads.getConnection()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){
    s.execute("SELECT set_config('medicuria.institutional_delete_by','synthetic-admin-decision',true)");
    assertEquals(1,s.executeUpdate("DELETE FROM medicuria_content.national_lab_reference WHERE ref_code='LAB-SYN2'"));
   }
   c.rollback();
  }
 }
}
