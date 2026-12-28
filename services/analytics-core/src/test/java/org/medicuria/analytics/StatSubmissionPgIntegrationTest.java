package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.sql.Connection;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.BeanDefinitionBuilder;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.StatReportService.*;
import org.medicuria.analytics.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Assigned report forms, the facility identity written at the signature, the DHIS2 data value set with its manual-upload record, and reading a large
 * report in pages, on real PostgreSQL (restricted non-owner runtime role, forced RLS). Opt-in: MEDICURIA_ANALYTICS_PG_TEST=1.
 * Every figure, identifier, form and name here is a SYNTHETIC fixture; none is a hospital statistic or a real DHIS2 identifier.
 */
class StatSubmissionPgIntegrationTest {
 static final String RT="medicuria_analytics_runtime",RT_PW="m28-ci-only",S="medicuria_analytics.";
 static String url,adminUrl,adminUser,adminPassword;
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;StatReportService stats;FacilitySettings settings;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID();
 static final LocalDate OCT1=LocalDate.parse("2026-10-01"),OCT31=LocalDate.parse("2026-10-31");
 // synthetic DHIS2 identifiers: 11 letters and digits, starting with a letter
 static final String DE_ADM="deAdmiss001",DE_DIS="deDischa001",COC_MED="cocMedicin1",COC_SUR="cocSurgery1",DE_DEATHS="deDeaths001",DE_TRANS="deTransf001",
  DE_OTHER="deOther0001",DE_BED="deBedDays01",ORG="ouSynthFac1",DATA_SET="dsSynthRma1";
 class People {
  final UUID cellId,facility;final Actor preparer,approver,submitter,reopener,reader,designer,administrator;
  People(UUID cellId,UUID facility){
   this.cellId=cellId;this.facility=facility;
   preparer=actor(Perm.STAT_PREPARE,Perm.STAT_READ);approver=actor(Perm.STAT_APPROVE,Perm.STAT_READ);submitter=actor(Perm.STAT_SUBMIT,Perm.STAT_READ);
   reopener=actor(Perm.STAT_REOPEN,Perm.STAT_READ);reader=actor(Perm.STAT_READ);designer=actor(Perm.STAT_TEMPLATE_MANAGE,Perm.STAT_READ);
   administrator=actor(Perm.SOURCE_MANAGE,Perm.REPORT_READ);
  }
  Actor actor(String... grants){return new Actor(UUID.randomUUID(),cellId,facility,Set.of(grants));}
 }
 People p;

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_ANALYTICS_PG_TEST")),"set MEDICURIA_ANALYTICS_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_ANALYTICS_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_ANALYTICS_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+RT+"') THEN CREATE ROLE "+RT+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RT_PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_analytics CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var migrations=Files.list(Path.of("db","migration"))){
   for(Path migration:migrations.filter(path->path.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(migration));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RT,RT_PW);
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,RT,"UTC");
  stats=new StatReportService(db);settings=new FacilitySettings(db);
  p=new People(cell,UUID.randomUUID());
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 static Violation violation(Runnable r){try{r.run();}catch(Violation v){return v;}return fail("no refusal");}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> m,String key){return (List<Map<String,Object>>)m.get(key);}
 @SuppressWarnings("unchecked") static Map<String,Object> map(Object o){return (Map<String,Object>)o;}

 // ---------------------------------------------------------------- synthetic form and figures
 static Map<String,Object> bi(String en,String fr){return Db.m("en",en,"fr",fr);}
 static Map<String,Object> row(String id,String indicator,String element){
  Map<String,Object> r=Db.m("id",id,"label",bi("Synthetic "+id,"Fictif "+id),"source",Db.m("area","inpatient","indicator",indicator));
  if(element!=null)r.put("dhis2",Db.m("dataElement",element));
  return r;
 }
 /** Eight cells: seven mapped to DHIS2 (one of them without a source), one unmapped. */
 static Map<String,Object> layout(String key,String revision){
  return Db.m("key",key,"version",revision,"title",bi("Synthetic monthly form","Formulaire mensuel fictif"),"official",false,
   "note",bi("Synthetic fixture, not an official form","Jeu d'essai fictif, pas un formulaire officiel"),
   "facilityFields",List.of(Db.m("id","facility_name","label",bi("Health facility","Formation sanitaire"))),
   "sections",List.of(Db.m("id","inpatient","title",bi("Inpatient","Hospitalisation"),"rows",List.of(
    row("inp_admissions","inpatient.admissions",DE_ADM),
    Db.m("id","inp_discharges","label",bi("Discharges","Sorties"),"source",Db.m("area","inpatient","indicator","inpatient.discharges"),"columns",List.of(
     Db.m("id","med","label",bi("Medicine","Médecine"),"breakdown",Db.m("ward","MED"),"dhis2",Db.m("dataElement",DE_DIS,"categoryOptionCombo",COC_MED)),
     Db.m("id","sur","label",bi("Surgery","Chirurgie"),"breakdown",Db.m("ward","SUR"),"dhis2",Db.m("dataElement",DE_DIS,"categoryOptionCombo",COC_SUR)))),
    row("inp_deaths","inpatient.deaths",DE_DEATHS),
    row("inp_transfers","inpatient.transfers",DE_TRANS),
    Db.m("id","inp_other","label",bi("Other","Autre"),"source",null,"dhis2",Db.m("dataElement",DE_OTHER)),
    row("inp_readmissions","inpatient.readmissions",null),
    row("inp_bed_days","inpatient.bed_days",DE_BED)))),
   "signatures",List.of(Db.m("role",bi("Prepared by","Établi par"))));
 }
 /** Saved figures in both shapes the service reads: the older {indicator, breakdown} and the web app's {indicatorKey, dims, status}. */
 static Map<String,Object> figures(String transfers){
  return Db.m("area","inpatient","digest","synthetic","rows",List.of(
   Db.m("indicator","inpatient.admissions","breakdown",Map.of(),"value","120"),
   Db.m("indicatorKey","inpatient.discharges","indicator","Discharges","breakdown","ward=MED","dims",Map.of("ward","MED"),"value","41","status","OBSERVED"),
   Db.m("indicatorKey","inpatient.deaths","indicator","Deaths","breakdown","","dims",Map.of(),"value","","status","MISSING"),
   Db.m("indicatorKey","inpatient.transfers","indicator","Transfers","breakdown","","dims",Map.of(),"value",transfers,"status","OBSERVED"),
   Db.m("indicatorKey","inpatient.readmissions","indicator","Readmissions","breakdown","","dims",Map.of(),"value","3","status","OBSERVED"),
   Db.m("indicatorKey","inpatient.bed_days","indicator","Bed days","breakdown","","dims",Map.of(),"value","n/a","status","OBSERVED")));
 }
 UUID template(String type,String revision){
  return id(body(ok(stats.createTemplate(p.designer,k(),new TemplateRequest(type,"Synthetic form "+revision,revision,layout("synthetic-form",revision))))));
 }
 Map<String,Object> activate(UUID template,String month){return body(ok(stats.activate(p.designer,k(),template,new ActivationRequest(month))));}
 Map<String,Object> setting(String key){
  return list(settings.view(p.administrator),"settings").stream().filter(s->key.equals(s.get("key"))).findFirst().orElseThrow();
 }
 /** The same figures, read while the hospital counted the patients present at midnight. */
 static Map<String,Object> counted(Map<String,Object> content){Map<String,Object> m=new LinkedHashMap<>(content);m.put("censusMethod","MIDNIGHT");return m;}
 /** Setting stat_report_needs_second_person: 1 (shipped) refuses the preparer in the service and in PostgreSQL; 0 lets them sign, and the stamp says so. */
 @Test void thePreparerSignsOnlyWhereTheHospitalAllowsIt(){
  Actor alone=new Actor(p.preparer.id(),p.preparer.cell(),p.preparer.facility(),Set.of(Perm.STAT_APPROVE));
  Map<String,Object> d=body(ok(stats.create(p.preparer,k(),new CreateRequest("DAILY_CENSUS",OCT1,OCT1,"census","1",null,figures("1")))));
  Map<String,Object> r=body(ok(stats.ready(p.preparer,k(),id(d),new ReadyRequest(ver(d)))));
  assertEquals("approver_must_be_independent",code(()->stats.decide(alone,k(),id(d),new Decision(ver(r),true,null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET status='APPROVED',approved_by=prepared_by,approved_at=now(),identity='{}'::jsonb,single_person_allowed=true,version=version+1 WHERE id=?",id(d)));
  set("stat_report_needs_second_person",0);
  assertEquals("APPROVED",body(ok(stats.decide(alone,k(),id(d),new Decision(ver(r),true,null)))).get("status"));
  assertEquals(true,admin.queryForObject("SELECT single_person_allowed FROM "+S+"stat_reports WHERE id=?",Boolean.class,id(d)));
  // switched back on: the signed report stays signed and can still be recorded as sent
  set("stat_report_needs_second_person",1);
  assertEquals("SUBMITTED",body(ok(stats.submit(p.submitter,k(),id(d),new Submission(ver(r)+1,"EMAIL","District",null)))).get("status"));
 }
 /** Every person of the hospital may read how the patients are counted. */
 @Test void theWayPatientsAreCountedIsReadWithoutARight(){
  Actor any=new Actor(UUID.randomUUID(),p.preparer.cell(),p.preparer.facility(),Set.of());
  assertEquals(Map.of("censusMethod","EXACT_TIME","paperWards",List.of()),settings.counting(any));
  set("stat_census_method","MIDNIGHT");
  assertEquals(Map.of("censusMethod","MIDNIGHT","paperWards",List.of()),settings.counting(any));
 }
 void set(String key,Object value){
  Reply r=ok(settings.change(p.administrator,k(),key,new FacilitySettings.Change(value,ver(setting(key)),"Synthetic hospital configuration")));
  // Switching off a second person takes effect only when another administrator agrees (V017).
  if(r.status()==202)ok(settings.decide(p.actor(Perm.SOURCE_MANAGE),k(),key,new FacilitySettings.SettingDecision(open(key),"APPROVE",null)));
 }
 @SuppressWarnings("unchecked") UUID open(String key){return UUID.fromString(String.valueOf(((Map<String,Object>)setting(key).get("proposal")).get("proposalId")));}
 /** V017: a rule that asks for a second person is switched off by two people, in the service and in PostgreSQL; switched on by one. */
 @Test void switchingOffASecondPersonTakesTwoPeople(){
  String key="paper_total_needs_second_person";
  var off=new FacilitySettings.Change(0,0L,"One statistician works alone");
  assertEquals(202,ok(settings.change(p.administrator,k(),key,off)).status());
  assertEquals(1L,((Number)setting(key).get("value")).longValue(),"still on until another person agrees");
  assertEquals("setting_proposal_open",code(()->settings.change(p.administrator,k(),key,off)));
  UUID asked=open(key);
  assertEquals("approver_must_be_independent",code(()->settings.decide(p.administrator,k(),key,new FacilitySettings.SettingDecision(asked,"APPROVE",null))));
  Actor other=p.actor(Perm.SOURCE_MANAGE,Perm.REPORT_READ);
  assertEquals("invalid_setting_value",code(()->settings.decide(other,k(),key,new FacilitySettings.SettingDecision(asked,"REJECT",null))));
  ok(settings.decide(other,k(),key,new FacilitySettings.SettingDecision(asked,"REJECT","Two people work here")));
  assertEquals(1L,((Number)setting(key).get("value")).longValue());assertNull(setting(key).get("proposal"));
  ok(settings.change(p.administrator,k(),key,off));
  ok(settings.decide(other,k(),key,new FacilitySettings.SettingDecision(open(key),"APPROVE",null)));
  assertEquals(0L,((Number)setting(key).get("value")).longValue());
  assertEquals(200,ok(settings.change(p.administrator,k(),key,new FacilitySettings.Change(1,ver(setting(key)),"A second person arrived"))).status());
  assertEquals(1L,((Number)setting(key).get("value")).longValue());
 }
 Map<String,Object> draft(String type,LocalDate start,LocalDate end,UUID template,Map<String,Object> content){
  return body(ok(stats.create(p.preparer,k(),new CreateRequest(type,start,end,null,null,null,content,template))));
 }
 Map<String,Object> signed(String type,LocalDate start,LocalDate end,UUID template,Map<String,Object> content){
  Map<String,Object> d=draft(type,start,end,template,content);
  Map<String,Object> r=body(ok(stats.ready(p.preparer,k(),id(d),new ReadyRequest(ver(d)))));
  return body(ok(stats.decide(p.approver,k(),id(d),new Decision(ver(r),true,null))));
 }

 // ---------------------------------------------------------------- 1. templates
 @Test void aFormVersionIsAppendOnlyAndTheVersionInForceDependsOnThePeriod(){
  TemplateRequest first=new TemplateRequest("RMA_MONTHLY","Synthetic monthly form","2026.1",layout("synthetic-form","2026.1"));
  assertEquals("permission_denied",code(()->stats.createTemplate(p.preparer,k(),first)));
  Reply created=ok(stats.createTemplate(p.designer,k(),first));
  Map<String,Object> v1=body(created);UUID one=id(v1);
  assertEquals(201,created.status());assertEquals("DRAFT",v1.get("status"));assertEquals("2026.1",v1.get("revision"));assertEquals("synthetic-form",v1.get("templateKey"));
  assertEquals(8,((Number)v1.get("cells")).intValue());assertEquals(7,((Number)v1.get("mappedCells")).intValue());
  assertTrue(((String)v1.get("layoutSha256")).matches("[0-9a-f]{64}"));assertFalse(v1.containsKey("layout"),"a list or command reply carries no layout");
  assertEquals(List.of(),v1.get("activations"));
  // the same revision again is refused and names the existing version
  Violation again=violation(()->stats.createTemplate(p.designer,k(),first));
  assertEquals("template_exists",again.code());assertEquals(List.of(one.toString()),again.details());
  // what is refused before anything is stored
  Map<String,Object> extra=layout("synthetic-form","2026.9");extra.put("script","x");
  Violation shape=violation(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY","Synthetic","2026.9",extra)));
  assertEquals("invalid_template_layout",shape.code());assertTrue(shape.details().stream().anyMatch(d->d.contains("script")),shape.details().toString());
  assertTrue(shape.details().size()<=20);
  assertEquals("invalid_template_layout",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY","Synthetic","2026.8",layout("synthetic-form","2026.1")))),
   "the version inside the layout is the revision");
  assertEquals("invalid_template_layout",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY","Synthetic","2026.8",List.of(1)))));
  assertEquals("invalid_template",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY"," ","2026.8",layout("synthetic-form","2026.8")))));
  assertEquals("invalid_template",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY","Synthetic","bad revision",layout("synthetic-form","bad revision")))));
  assertEquals("invalid_report_type",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("WHATEVER","Synthetic","2026.8",layout("synthetic-form","2026.8")))));
  Map<String,Object> huge=layout("synthetic-form","2026.7");
  map(list(map(((List<?>)huge.get("sections")).getFirst()),"rows").getFirst()).put("printHint","x".repeat(600*1024));
  assertEquals("template_too_large",code(()->stats.createTemplate(p.designer,k(),new TemplateRequest("RMA_MONTHLY","Synthetic","2026.7",huge))));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_templates"));
  // nothing is in force until a version is activated
  assertEquals("no_active_template",code(()->stats.activeTemplate(p.reader,"RMA_MONTHLY","2026-10-01")));
  for(String bad:Arrays.asList("2026-13","1999-12","2026-10-01","October",null))
   assertEquals("invalid_effective_from",code(()->stats.activate(p.designer,k(),one,new ActivationRequest(bad))),String.valueOf(bad));
  assertEquals("permission_denied",code(()->stats.activate(p.reader,k(),one,new ActivationRequest("2026-09"))));
  assertEquals("not_found",code(()->stats.activate(p.designer,k(),UUID.randomUUID(),new ActivationRequest("2026-09"))));
  Map<String,Object> active=activate(one,"2026-09");
  assertEquals("ACTIVE",active.get("status"));assertEquals("2026-09",list(active,"activations").getFirst().get("effectiveFrom"));
  // a second version is scheduled from December; the first stays in force until then and stays readable after
  UUID two=template("RMA_MONTHLY","2026.2");
  assertEquals("DRAFT",stats.getTemplate(p.reader,two).get("status"));
  assertEquals("SCHEDULED",activate(two,"2026-12").get("status"));
  assertEquals("ACTIVE",stats.getTemplate(p.reader,one).get("status"));
  Map<String,Object> october=stats.activeTemplate(p.reader,"RMA_MONTHLY","2026-10-01");
  assertEquals(one,id(october));assertEquals("2026-09",october.get("effectiveFrom"));assertEquals("synthetic-form",map(october.get("layout")).get("key"));
  assertEquals(two,id(stats.activeTemplate(p.reader,"RMA_MONTHLY","2026-12")));
  assertEquals(two,id(stats.activeTemplate(p.reader,"RMA_MONTHLY","2027-03-01")));
  assertEquals("no_active_template",code(()->stats.activeTemplate(p.reader,"RMA_MONTHLY","2026-08-01")));
  assertEquals("no_active_template",code(()->stats.activeTemplate(p.reader,"MAPE_WEEKLY","2026-10-01")),"a form is assigned per report type");
  assertEquals("invalid_period",code(()->stats.activeTemplate(p.reader,"RMA_MONTHLY","October")));
  assertEquals("invalid_report_type",code(()->stats.activeTemplate(p.reader,null,"2026-10")));
  // lists: newest first, without layouts; a single version carries its layout
  Map<String,Object> listed=stats.listTemplates(p.reader,"RMA_MONTHLY");
  assertEquals(2L,((Number)listed.get("total")).longValue());
  assertEquals(List.of(two,one),list(listed,"items").stream().map(StatSubmissionPgIntegrationTest::id).toList());
  assertTrue(list(listed,"items").stream().noneMatch(i->i.containsKey("layout")));
  assertEquals(0L,((Number)stats.listTemplates(p.reader,"ANNUAL").get("total")).longValue());
  assertEquals("invalid_report_type",code(()->stats.listTemplates(p.reader,null)));
  assertEquals("2026.1",map(stats.getTemplate(p.reader,one).get("layout")).get("version"));
  assertEquals("permission_denied",code(()->stats.getTemplate(p.actor(Perm.STAT_PREPARE),one)));
  // in December the second version is in force, the first was superseded
  clock.now=Instant.parse("2026-12-05T06:00:00Z");
  assertEquals("SUPERSEDED",stats.getTemplate(p.reader,one).get("status"));assertEquals("ACTIVE",stats.getTemplate(p.reader,two).get("status"));
  // append-only, for the database owner too
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_templates SET form_name='changed' WHERE id=?",one));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_templates WHERE id=?",one));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_template_activations SET effective_from=DATE '2026-01-01'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_template_activations"));
  assertEquals(List.of("CREATE","ACTIVATE"),admin.queryForList("SELECT action FROM "+S+"audit_events WHERE aggregate_type='STAT_TEMPLATE' AND aggregate_id=? ORDER BY aggregate_version",String.class,one));
  // another facility sees nothing
  People other=new People(cell,UUID.randomUUID());
  assertEquals(0L,((Number)stats.listTemplates(other.reader,"RMA_MONTHLY").get("total")).longValue());
  assertEquals("not_found",code(()->stats.getTemplate(other.reader,one)));
  assertEquals("no_active_template",code(()->stats.activeTemplate(other.reader,"RMA_MONTHLY","2026-10-01")));
  assertEquals("not_found",code(()->stats.activate(other.designer,k(),one,new ActivationRequest("2026-10"))));
 }

 // ---------------------------------------------------------------- 2. report template and identity snapshot
 @Test void aReportKeepsItsFormVersionAndTheIdentityWrittenAtItsSignature(){
  UUID one=template("RMA_MONTHLY","2026.1"),two=template("RMA_MONTHLY","2026.2");
  activate(one,"2026-09");activate(two,"2026-12");
  // a version not in force for the period is refused and the one in force is named
  Violation notInForce=violation(()->draft("RMA_MONTHLY",OCT1,OCT31,two,figures("0")));
  assertEquals("template_not_in_force",notInForce.code());assertEquals(List.of(one.toString()),notInForce.details());
  assertEquals("invalid_template",code(()->stats.create(p.preparer,k(),new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"other-form",null,null,figures("0"),one))));
  assertEquals("invalid_template",code(()->stats.create(p.preparer,k(),new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"synthetic-form","2026.2",null,figures("0"),one))));
  assertEquals("not_found",code(()->draft("RMA_MONTHLY",OCT1,OCT31,UUID.randomUUID(),figures("0"))));
  Map<String,Object> d=draft("RMA_MONTHLY",OCT1,OCT31,one,figures("0"));
  assertEquals(one,d.get("templateId"));assertEquals("synthetic-form",d.get("templateKey"));assertEquals("2026.1",d.get("templateVersion"));
  assertNull(stats.get(p.reader,id(d)).get("identity"),"no identity before the signature");
  assertEquals(6,((Number)stats.get(p.reader,id(d)).get("totalRows")).intValue());
  // the hospital fills in part of its identity; empty settings stay null in the report
  set("stat_facility_name_on_reports","Synthetic district hospital");set("stat_facility_code","SYN-0001");set("stat_approver_title","Head of the statistics office");
  set("stat_dhis2_org_unit",ORG);
  Map<String,Object> r=body(ok(stats.ready(p.preparer,k(),id(d),new ReadyRequest(ver(d)))));
  Map<String,Object> a=body(ok(stats.decide(p.approver,k(),id(d),new Decision(ver(r),true,null))));
  Map<String,Object> identity=map(stats.get(p.reader,id(d)).get("identity"));
  assertEquals("Synthetic district hospital",identity.get("facilityNameOnReports"));assertEquals("SYN-0001",identity.get("facilityCode"));
  assertEquals("Head of the statistics office",identity.get("approverTitle"));assertEquals(ORG,identity.get("dhis2OrgUnit"));
  assertNull(identity.get("district"));assertNull(identity.get("dhis2DatasetRma"));assertEquals("EXACT_TIME",identity.get("censusMethod"));
  assertEquals(clock.now.toString(),identity.get("snapshotAt"));
  assertEquals(Set.of("facilityCode","facilityNameOnReports","district","region","dhis2OrgUnit","dhis2DatasetRma","preparerTitle","approverTitle","submitterTitle",
   "surveillanceFocalPerson","censusMethod","snapshotAt"),identity.keySet());
  // a later change of a setting, or a newer form in force for the period, alters nothing in the signed report
  set("stat_facility_name_on_reports","Renamed synthetic hospital");set("stat_census_method","MIDNIGHT");
  activate(two,"2026-10");
  Map<String,Object> after=stats.get(p.reader,id(d));
  assertEquals(identity,after.get("identity"));assertEquals(one,after.get("templateId"));assertEquals(ver(a),ver(after));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET identity='{}'::jsonb,version=version+1 WHERE id=?",id(d)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_reports SET template_id=?,version=version+1 WHERE id=?",two,id(d)));
  // a revision keeps the form of the report it corrects, and is given the identity in force at its own signature
  Map<String,Object> rev=body(ok(stats.revise(p.reopener,k(),id(d),new RevisionRequest(ver(a),"Late discharge recorded after closing",counted(figures("1")),null))));
  assertEquals(one,rev.get("templateId"));
  Map<String,Object> revReady=body(ok(stats.ready(p.preparer,k(),id(rev),new ReadyRequest(ver(rev)))));
  ok(stats.decide(p.approver,k(),id(rev),new Decision(ver(revReady),true,null)));
  Map<String,Object> revIdentity=map(stats.get(p.reader,id(rev)).get("identity"));
  assertEquals("Renamed synthetic hospital",revIdentity.get("facilityNameOnReports"));assertEquals("MIDNIGHT",revIdentity.get("censusMethod"));
  assertEquals("Synthetic district hospital",map(stats.get(p.reader,id(d)).get("identity")).get("facilityNameOnReports"),"the superseded copy keeps its own");
  // a returned report has no identity
  Map<String,Object> ad=draft("RMA_MONTHLY",LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"),two,figures("0"));
  Map<String,Object> adReady=body(ok(stats.ready(p.preparer,k(),id(ad),new ReadyRequest(ver(ad)))));
  ok(stats.decide(p.approver,k(),id(ad),new Decision(ver(adReady),false,"Totals do not match the ward registers")));
  assertNull(stats.get(p.reader,id(ad)).get("identity"));
  // without content: everything else, the identity and the row count included
  Map<String,Object> head=stats.get(p.reader,id(d),false);
  assertFalse(head.containsKey("content"));assertEquals(6,((Number)head.get("totalRows")).intValue());assertNotNull(head.get("identity"));assertNotNull(head.get("revisions"));
  // a report of the flat table still works as before
  Map<String,Object> flat=body(ok(stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1",null,Map.of("summary","x")))));
  assertNull(flat.get("templateId"));assertNull(stats.get(p.reader,id(flat)).get("totalRows"));
 }

 @Test void identitySettingsAreReadByTheStatisticianAndOnlyTakeSafeValues(){
  Map<String,Object> view=settings.view(p.reader);
  assertEquals(Boolean.FALSE,view.get("canEdit"));
  Map<String,Object> code=list(view,"settings").stream().filter(s->"stat_facility_code".equals(s.get("key"))).findFirst().orElseThrow();
  assertEquals("TEXT",code.get("type"));assertEquals("",code.get("value"));assertEquals("",code.get("default"));assertNotNull(code.get("pattern"));
  Map<String,Object> census=list(view,"settings").stream().filter(s->"stat_census_method".equals(s.get("key"))).findFirst().orElseThrow();
  assertEquals("CHOICE",census.get("type"));assertEquals(List.of("EXACT_TIME","MIDNIGHT"),census.get("options"));assertEquals("EXACT_TIME",census.get("value"));
  assertEquals("permission_denied",code(()->settings.view(p.actor(Perm.STAT_PREPARE))));
  assertEquals("permission_denied",code(()->settings.change(p.reader,k(),"stat_facility_code",new FacilitySettings.Change("SYN-1",0L,"Synthetic hospital configuration"))));
  for(Object bad:Arrays.asList("<b>x</b>","https://dhis2.example/api",12,"x".repeat(12)))
   assertEquals("invalid_setting_value",code(()->settings.change(p.administrator,k(),"stat_dhis2_org_unit",new FacilitySettings.Change(bad,0L,"Synthetic hospital configuration"))),String.valueOf(bad));
  assertEquals("invalid_setting_value",code(()->settings.change(p.administrator,k(),"stat_census_method",new FacilitySettings.Change("NOON",0L,"Synthetic hospital configuration"))));
  set("stat_district","District d'essai (nord)");
  assertEquals("District d'essai (nord)",setting("stat_district").get("value"));
  set("stat_district","  ");
  assertEquals("",setting("stat_district").get("value"),"a text setting may be emptied again");
  assertEquals(2L,ver(setting("stat_district")));
  assertEquals(2L,count("SELECT count(*) FROM "+S+"facility_setting_history WHERE setting_key='stat_district'"));
 }

 // ---------------------------------------------------------------- 3. DHIS2 data value set
 @Test void theDataValueSetSendsOnlyMappedSavedFiguresAndNeverAZeroForAMissingOne(){
  UUID one=template("RMA_MONTHLY","2026.1");activate(one,"2026-09");
  Map<String,Object> d=draft("RMA_MONTHLY",OCT1,OCT31,one,figures("0"));
  Violation unsigned=violation(()->stats.dhis2(p.reader,id(d)));
  assertEquals("report_not_signed",unsigned.code());assertEquals(1,unsigned.details().size());
  Map<String,Object> r=body(ok(stats.ready(p.preparer,k(),id(d),new ReadyRequest(ver(d)))));
  assertEquals("report_not_signed",code(()->stats.dhis2(p.reader,id(d))));
  ok(stats.decide(p.approver,k(),id(d),new Decision(ver(r),true,null)));
  // the hospital settings are needed, and are read as they are now
  assertEquals("dhis2_org_unit_missing",code(()->stats.dhis2(p.reader,id(d))));
  set("stat_dhis2_org_unit",ORG);
  assertEquals("dhis2_data_set_missing",code(()->stats.dhis2(p.reader,id(d))));
  set("stat_dhis2_dataset_rma",DATA_SET);
  Map<String,Object> file=stats.dhis2(p.reader,id(d));
  Map<String,Object> set=map(file.get("dataValueSet"));
  assertEquals(DATA_SET,set.get("dataSet"));assertEquals(ORG,set.get("orgUnit"));assertEquals("202610",set.get("period"));assertEquals("2026-11-07",set.get("completeDate"));
  assertEquals(List.of(Db.m("dataElement",DE_ADM,"value","120"),Db.m("dataElement",DE_DIS,"categoryOptionCombo",COC_MED,"value","41"),Db.m("dataElement",DE_TRANS,"value","0")),
   set.get("dataValues"),"a real zero is sent; nothing else is invented");
  assertEquals(3,((Number)file.get("sent")).intValue());
  assertEquals(List.of(Db.m("sectionId","inpatient","rowId","inp_readmissions","columnId","value")),file.get("unmapped"));
  Map<String,String> reasons=new LinkedHashMap<>();
  for(Map<String,Object> o:list(file,"omitted"))reasons.put(o.get("rowId")+"/"+o.get("columnId"),(String)o.get("reason"));
  assertEquals(Map.of("inp_discharges/sur","NO_FIGURE","inp_deaths/value","MISSING","inp_other/value","NO_SOURCE","inp_bed_days/value","NOT_A_NUMBER"),reasons);
  String canonical="{\"completeDate\":\"2026-11-07\",\"dataSet\":\""+DATA_SET+"\",\"dataValues\":[{\"dataElement\":\""+DE_ADM+"\",\"value\":\"120\"},"+
   "{\"categoryOptionCombo\":\""+COC_MED+"\",\"dataElement\":\""+DE_DIS+"\",\"value\":\"41\"},{\"dataElement\":\""+DE_TRANS+"\",\"value\":\"0\"}],"+
   "\"orgUnit\":\""+ORG+"\",\"period\":\"202610\"}";
  assertEquals(Db.sha(canonical),file.get("payloadSha256"),"the hash of the canonical JSON of the data value set");
  assertEquals(one.toString(),file.get("templateId"));assertEquals("2026.1",file.get("templateRevision"));assertEquals("APPROVED",file.get("status"));
  // a report without an assigned form, another report type and another facility
  Map<String,Object> flat=body(ok(stats.create(p.preparer,k(),new CreateRequest("DAILY_CENSUS",OCT1,OCT1,"census","1",null,figures("0")))));
  Map<String,Object> flatReady=body(ok(stats.ready(p.preparer,k(),id(flat),new ReadyRequest(ver(flat)))));
  ok(stats.decide(p.approver,k(),id(flat),new Decision(ver(flatReady),true,null)));
  assertEquals("dhis2_template_missing",code(()->stats.dhis2(p.reader,id(flat))));
  UUID weekly=template("MAPE_WEEKLY","1");activate(weekly,"2026-01");
  Map<String,Object> week=signed("MAPE_WEEKLY",LocalDate.parse("2026-10-26"),LocalDate.parse("2026-11-01"),weekly,figures("2"));
  assertEquals("dhis2_data_set_missing",code(()->stats.dhis2(p.reader,id(week))),"the data set of the weekly report is not set");
  set("stat_dhis2_dataset_mape","mBcDeFgHiJ7");
  assertEquals("mBcDeFgHiJ7",((Map<?,?>)stats.dhis2(p.reader,id(week)).get("dataValueSet")).get("dataSet"),"each type is sent to its own data set");
  assertEquals("permission_denied",code(()->stats.dhis2(p.actor(Perm.STAT_PREPARE),id(d))));
  assertEquals("not_found",code(()->stats.dhis2(new People(cell,UUID.randomUUID()).reader,id(d))));
 }

 // ---------------------------------------------------------------- 4. transmissions
 @Test void aManualUploadIsRecordedAgainstTheExactPayloadAndItsOutcomeIsAppendOnly(){
  UUID one=template("RMA_MONTHLY","2026.1");activate(one,"2026-09");
  set("stat_dhis2_org_unit",ORG);set("stat_dhis2_dataset_rma",DATA_SET);
  Map<String,Object> a=signed("RMA_MONTHLY",OCT1,OCT31,one,figures("0"));UUID report=id(a);
  String sha=(String)stats.dhis2(p.reader,report).get("payloadSha256");
  assertEquals("permission_denied",code(()->stats.transmit(p.reader,k(),report,new TransmissionRequest(sha))));
  assertEquals("invalid_transmission",code(()->stats.transmit(p.submitter,k(),report,new TransmissionRequest("ABC"))));
  assertEquals("invalid_transmission",code(()->stats.transmit(p.submitter,k(),report,new TransmissionRequest(sha.toUpperCase(Locale.ROOT)))));
  Violation changed=violation(()->stats.transmit(p.submitter,k(),report,new TransmissionRequest("0".repeat(64))));
  assertEquals("payload_changed",changed.code());assertEquals(List.of(sha),changed.details());
  UUID key=k();
  Reply queued=ok(stats.transmit(p.submitter,key,report,new TransmissionRequest(sha)));
  Map<String,Object> t=body(queued);UUID tid=id(t);
  assertEquals(201,queued.status());assertEquals("MANUAL_UPLOAD",t.get("channel"));assertEquals("QUEUED",t.get("status"));assertEquals(3,((Number)t.get("dataValues")).intValue());
  assertEquals(sha,t.get("payloadSha256"));assertEquals(1,((Number)t.get("revisionNo")).intValue());assertEquals(p.submitter.id(),t.get("createdBy"));assertEquals(1,list(t,"events").size());
  Reply replayed=stats.transmit(p.submitter,key,report,new TransmissionRequest(sha));
  assertEquals(201,replayed.status());assertEquals(tid,id(body(replayed)),"a retry with the same key records nothing more");
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_report_transmissions"));
  // outcomes follow the state machine; each one is a new event
  for(OutcomeRequest bad:List.of(new OutcomeRequest("QUEUED",null,null,null,null,null),new OutcomeRequest("DONE",null,null,null,null,null),
    new OutcomeRequest("REJECTED"," ",null,null,null,null),new OutcomeRequest("FAILED",null,null,null,null,null),new OutcomeRequest("ACCEPTED",null,-1,null,null,null),
    new OutcomeRequest("ACCEPTED",null,1.5,null,null,null),new OutcomeRequest("ACCEPTED",null,null,null,null,1_000_001),new OutcomeRequest("ACCEPTED","x".repeat(1001),null,null,null,null)))
   assertEquals("invalid_outcome",code(()->stats.outcome(p.submitter,k(),report,tid,bad)),bad.toString());
  assertEquals("permission_denied",code(()->stats.outcome(p.reader,k(),report,tid,new OutcomeRequest("SENT",null,null,null,null,null))));
  assertEquals("not_found",code(()->stats.outcome(p.submitter,k(),report,UUID.randomUUID(),new OutcomeRequest("SENT",null,null,null,null,null))));
  Map<String,Object> sent=body(ok(stats.outcome(p.submitter,k(),report,tid,new OutcomeRequest("SENT","Uploaded, import running",null,null,null,null))));
  assertEquals("SENT",sent.get("status"));assertEquals("Uploaded, import running",sent.get("responseSummary"));
  assertEquals("invalid_transition",code(()->stats.outcome(p.submitter,k(),report,tid,new OutcomeRequest("SENT",null,null,null,null,null))));
  Map<String,Object> accepted=body(ok(stats.outcome(p.submitter,k(),report,tid,new OutcomeRequest("ACCEPTED","Import summary: 3 imported",3,0,0,0))));
  assertEquals("ACCEPTED",accepted.get("status"));assertEquals(3,((Number)accepted.get("imported")).intValue());assertEquals(0,((Number)accepted.get("ignored")).intValue());
  assertEquals(List.of("QUEUED","SENT","ACCEPTED"),list(accepted,"events").stream().map(e->e.get("status")).toList());
  assertEquals(t.get("createdAt"),accepted.get("createdAt"));
  assertEquals("invalid_transition",code(()->stats.outcome(p.submitter,k(),report,tid,new OutcomeRequest("FAILED","Too late",null,null,null,null))),"a final outcome is final");
  // the report itself does not change: its submission is recorded with the existing command
  Map<String,Object> still=stats.get(p.reader,report);
  assertEquals("APPROVED",still.get("status"));assertEquals(ver(a),ver(still));
  // a second attempt, then a setting changes and the downloaded file no longer matches
  UUID second=id(body(ok(stats.transmit(p.submitter,k(),report,new TransmissionRequest(sha)))));
  ok(stats.outcome(p.submitter,k(),report,second,new OutcomeRequest("REJECTED","Conflict: period locked in DHIS2",null,null,3,null)));
  Map<String,Object> listed=stats.listTransmissions(p.reader,report);
  assertEquals(2L,((Number)listed.get("total")).longValue());
  assertEquals(List.of(second,tid),list(listed,"items").stream().map(StatSubmissionPgIntegrationTest::id).toList(),"newest first");
  assertEquals("REJECTED",list(listed,"items").getFirst().get("status"));
  set("stat_dhis2_org_unit","ouSynthFac2");
  assertEquals("payload_changed",code(()->stats.transmit(p.submitter,k(),report,new TransmissionRequest(sha))));
  // append-only for the database owner too, and an outcome cannot skip the queue
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+S+"stat_report_transmissions SET status='ACCEPTED' WHERE id=?",second));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+S+"stat_report_transmissions WHERE attempt_id=?",second));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO "+S+"stat_report_transmissions(id,cell_id,facility_id,report_id,attempt_id,seq,revision_no,payload_sha256,channel,status,data_values,actor_id) "+
   "VALUES (gen_random_uuid(),?,?,?,?,4,1,?,'MANUAL_UPLOAD','ACCEPTED',3,gen_random_uuid())",cell,p.facility,report,second,sha));
  // another facility sees nothing and can record nothing
  People other=new People(cell,UUID.randomUUID());
  assertEquals("not_found",code(()->stats.listTransmissions(other.reader,report)));
  assertEquals("not_found",code(()->stats.transmit(other.submitter,k(),report,new TransmissionRequest(sha))));
  assertEquals("not_found",code(()->stats.outcome(other.submitter,k(),report,tid,new OutcomeRequest("SENT",null,null,null,null,null))));
  assertEquals(List.of("QUEUE","OUTCOME","OUTCOME"),admin.queryForList("SELECT action FROM "+S+"audit_events WHERE aggregate_type='STAT_TRANSMISSION' AND aggregate_id=? ORDER BY aggregate_version",String.class,tid));
 }

 @Test void aSupersededOrEmptyReportIsNotTransmitted(){
  UUID one=template("RMA_MONTHLY","2026.1");activate(one,"2026-09");
  set("stat_dhis2_org_unit",ORG);set("stat_dhis2_dataset_rma",DATA_SET);
  Map<String,Object> a=signed("RMA_MONTHLY",OCT1,OCT31,one,figures("0"));UUID report=id(a);
  String sha=(String)stats.dhis2(p.reader,report).get("payloadSha256");
  Map<String,Object> rev=body(ok(stats.revise(p.reopener,k(),report,new RevisionRequest(ver(a),"Late transfer recorded after closing",figures("1"),null))));
  Map<String,Object> revReady=body(ok(stats.ready(p.preparer,k(),id(rev),new ReadyRequest(ver(rev)))));
  ok(stats.decide(p.approver,k(),id(rev),new Decision(ver(revReady),true,null)));
  assertEquals("SUPERSEDED",stats.get(p.reader,report).get("status"));
  assertEquals("report_superseded",code(()->stats.transmit(p.submitter,k(),report,new TransmissionRequest(sha))));
  assertEquals(sha,stats.dhis2(p.reader,report).get("payloadSha256"),"a superseded report can still be read");
  Map<String,Object> revised=stats.dhis2(p.reader,id(rev));
  assertEquals(2,((Number)revised.get("revisionNo")).intValue());
  assertTrue(list(map(revised.get("dataValueSet")),"dataValues").contains(Db.m("dataElement",DE_TRANS,"value","1")));
  assertEquals(201,ok(stats.transmit(p.submitter,k(),id(rev),new TransmissionRequest((String)revised.get("payloadSha256")))).status());
  // a report whose mapped cells have no figure has nothing to send
  Map<String,Object> empty=signed("RMA_MONTHLY",LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"),one,
   Db.m("rows",List.of(Db.m("indicatorKey","inpatient.admissions","dims",Map.of(),"value","","status","NOT_CAPTURED"))));
  Map<String,Object> nothing=stats.dhis2(p.reader,id(empty));
  assertEquals(0,((Number)nothing.get("sent")).intValue());
  assertEquals("NOT_CAPTURED",list(nothing,"omitted").getFirst().get("reason"));
  assertEquals("nothing_to_send",code(()->stats.transmit(p.submitter,k(),id(empty),new TransmissionRequest((String)nothing.get("payloadSha256")))));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_report_transmissions"));
 }

 @Test void aDhis2DownloadIsRecordedAsADeliveryEventOfItsOwnKindOnlyForAReport(){
  ReportService reports=new ReportService(db);
  UUID one=template("RMA_MONTHLY","2026.1");activate(one,"2026-09");
  Map<String,Object> a=signed("RMA_MONTHLY",OCT1,OCT31,one,figures("0"));UUID report=id(a);
  ok(reports.recordOutput(p.reader,k(),new ReportService.OutputRequest("EXPORT_DHIS2","STAT_REPORT",null,null,null,null,3,null,report)));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"stat_report_outputs WHERE report_id=? AND kind='EXPORT_DHIS2' AND revision_no=1 AND row_count=3",report));
  assertEquals(1L,count("SELECT count(*) FROM "+S+"audit_events WHERE aggregate_type='STAT_REPORT' AND aggregate_id=? AND action='EXPORT_DHIS2'",report));
  assertEquals(1L,((Number)map(stats.get(p.reader,report).get("outputs")).get("exported")).longValue());
  assertEquals(ver(a),ver(stats.get(p.reader,report)),"taking the file out changes nothing in the report");
  // the kind belongs to a statistical report and to nothing else
  for(ReportService.OutputRequest bad:List.of(new ReportService.OutputRequest("EXPORT_DHIS2","DASHBOARD",null,null,null,null,1),
    new ReportService.OutputRequest("EXPORT_DHIS2","STAT_AREA",null,null,OCT1,OCT31,1,"inpatient",null)))
   assertEquals("invalid_output",code(()->reports.recordOutput(p.reader,k(),bad)),bad.toString());
  // the database accepts the new kind and still refuses others
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO "+S+"stat_report_outputs(id,cell_id,facility_id,report_id,kind,revision_no,content_sha256,row_count,actor_id) "+
   "VALUES (gen_random_uuid(),?,?,?,'EXPORT_DOCX',1,repeat('0',64),1,gen_random_uuid())",cell,p.facility,report));
 }

 // ---------------------------------------------------------------- 5. large reports in pages
 @Test void theFiguresOfALargeReportAreReadInPagesAgainstOneVersion(){
  List<Map<String,Object>> rows=new ArrayList<>();
  for(int i=0;i<1205;i++)rows.add(Db.m("indicator","inpatient.admissions","breakdown",Map.of("ward","W"+i),"value",String.valueOf(i)));
  Map<String,Object> d=body(ok(stats.create(p.preparer,k(),new CreateRequest("RMA_MONTHLY",OCT1,OCT31,"flat-table","1",null,Db.m("area","inpatient","digest","synthetic","rows",rows)))));
  Map<String,Object> all=stats.content(p.reader,id(d),null,null);
  assertEquals(1205,((Number)all.get("totalRows")).intValue());assertEquals(0,((Number)all.get("offset")).intValue());assertEquals(1205,((Number)all.get("limit")).intValue());
  assertEquals(rows,all.get("rows"));assertEquals(Map.of("area","inpatient","digest","synthetic"),all.get("content"),"every other key, never the rows");
  assertEquals(d.get("contentSha256"),all.get("contentSha256"));assertEquals(ver(d),ver(all));assertEquals(1,((Number)all.get("revisionNo")).intValue());
  List<Object> joined=new ArrayList<>();
  for(int offset=0;offset<1205;offset+=500){
   Map<String,Object> page=stats.content(p.reader,id(d),offset,500);
   assertEquals(1205,((Number)page.get("totalRows")).intValue());assertEquals(ver(d),ver(page));
   joined.addAll((List<?>)page.get("rows"));
  }
  assertEquals(rows,joined);
  assertEquals(205,((List<?>)stats.content(p.reader,id(d),1000,500).get("rows")).size());
  assertEquals(List.of(),stats.content(p.reader,id(d),5000,10).get("rows"));
  Map<String,Object> defaults=stats.content(p.reader,id(d),null,10);
  assertEquals(0,((Number)defaults.get("offset")).intValue());assertEquals(10,((List<?>)defaults.get("rows")).size());
  assertEquals(500,((List<?>)stats.content(p.reader,id(d),0,null).get("rows")).size());
  for(int[] bad:new int[][]{{-1,10},{0,0},{0,2001}})assertEquals("invalid_pagination",code(()->stats.content(p.reader,id(d),bad[0],bad[1])));
  // a content without a list of rows is returned whole
  Map<String,Object> flat=body(ok(stats.create(p.preparer,k(),new CreateRequest("ANNUAL",LocalDate.parse("2025-01-01"),LocalDate.parse("2025-12-31"),"annual","1",null,Map.of("summary","x")))));
  Map<String,Object> whole=stats.content(p.reader,id(flat),0,10);
  assertEquals(0,((Number)whole.get("totalRows")).intValue());assertEquals(List.of(),whole.get("rows"));assertEquals(Map.of("summary","x"),whole.get("content"));
  // the head of the report without its figures
  Map<String,Object> head=stats.get(p.reader,id(d),false);
  assertFalse(head.containsKey("content"));assertEquals(1205,((Number)head.get("totalRows")).intValue());
  assertEquals("permission_denied",code(()->stats.content(p.actor(Perm.STAT_PREPARE),id(d),null,null)));
  assertEquals("not_found",code(()->stats.content(new People(cell,UUID.randomUUID()).reader,id(d),0,10)));
 }

 // ---------------------------------------------------------------- 6. the HTTP routes bind the documented JSON
 @Test void theNewHttpRoutesBindTheDocumentedJson()throws Exception{
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);
  var trusted=generator.generateKeyPair();
  String issuer=SignedTokenTest.ISSUER,audience=SignedTokenTest.AUDIENCE;
  NimbusJwtDecoder decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)trusted.getPublic()).build();
  decoder.setJwtValidator(Platform.Security.validators(issuer,audience));
  SpringApplication app=new SpringApplication(Platform.class);
  app.setDefaultProperties(Map.of("MEDICURIA_ANALYTICS_PORT","0","server.address","127.0.0.1","MEDICURIA_ANALYTICS_JDBC_URL",url,"MEDICURIA_ANALYTICS_DB_USERNAME",RT,
   "MEDICURIA_ANALYTICS_DB_PASSWORD",RT_PW,"MEDICURIA_ANALYTICS_FACILITY_ZONE","UTC","spring.main.banner-mode","off"));
  app.addInitializers(context->context.addBeanFactoryPostProcessor(factory->{
   BeanDefinitionRegistry registry=(BeanDefinitionRegistry)factory;
   registry.removeBeanDefinition("hrJwtDecoder");
   registry.registerBeanDefinition("hrJwtDecoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,()->decoder).getBeanDefinition());
  }));
  JsonMapper json=JsonMapper.builder().build();
  try(var context=app.run();var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()){
   String base="http://127.0.0.1:"+((WebServerApplicationContext)context).getWebServer().getPort()+"/api/v1/analytics";
   Instant now=Instant.now();
   String designer=SignedTokenTest.token(trusted,issuer,audience,now,p.designer),statistician=SignedTokenTest.token(trusted,issuer,audience,now,p.preparer);
   String head=SignedTokenTest.token(trusted,issuer,audience,now,p.actor(Perm.STAT_APPROVE,Perm.STAT_SUBMIT,Perm.STAT_READ));
   String manager=SignedTokenTest.token(trusted,issuer,audience,now,p.administrator);
   String create=json.writeValueAsString(Db.m("reportType","RMA_MONTHLY","formName","Synthetic monthly form","revision","2026.1","layout",layout("synthetic-form","2026.1")));
   HttpResponse<String> made=http(client,base+"/stat-templates",designer,create);
   assertEquals(201,made.statusCode(),made.body());
   assertEquals("no-store",made.headers().firstValue("cache-control").orElseThrow());
   String template=(String)json.readValue(made.body(),Map.class).get("id");
   HttpResponse<String> twice=http(client,base+"/stat-templates",designer,create);
   assertEquals(409,twice.statusCode());assertTrue(twice.body().contains("\"template_exists\""),twice.body());assertTrue(twice.body().contains(template));
   assertEquals(400,http(client,base+"/stat-templates",designer,create.replace("\"reportType\"","\"title\":\"x\",\"reportType\"")).statusCode(),"an unknown field is refused");
   assertEquals(403,http(client,base+"/stat-templates",statistician,create.replace("2026.1","2026.5")).statusCode());
   HttpResponse<String> none=http(client,base+"/stat-templates/active?reportType=RMA_MONTHLY&period=2026-10-01",statistician,null);
   assertEquals(404,none.statusCode());assertTrue(none.body().contains("\"no_active_template\""));
   assertEquals(201,http(client,base+"/stat-templates/"+template+"/activation",designer,"{\"effectiveFrom\":\"2000-01\"}").statusCode());
   HttpResponse<String> active=http(client,base+"/stat-templates/active?reportType=RMA_MONTHLY&period=2026-10-01",statistician,null);
   assertEquals(200,active.statusCode(),active.body());assertTrue(active.body().contains("\"effectiveFrom\":\"2000-01\""));assertTrue(active.body().contains("\"layout\":{"));
   assertTrue(http(client,base+"/stat-templates?reportType=RMA_MONTHLY",statistician,null).body().contains("\"total\":1"));
   assertEquals(200,http(client,base+"/stat-templates/"+template,statistician,null).statusCode());
   String report=json.writeValueAsString(Db.m("reportType","RMA_MONTHLY","periodStart","2026-10-01","periodEnd","2026-10-31","cutoffAt","2020-01-01T00:00:00Z",
    "content",figures("0"),"templateId",template));
   HttpResponse<String> created=http(client,base+"/stat-reports",statistician,report);
   assertEquals(201,created.statusCode(),created.body());assertTrue(created.body().contains("\"templateId\":\""+template+"\""));
   String id=(String)json.readValue(created.body(),Map.class).get("id");
   HttpResponse<String> unsigned=http(client,base+"/stat-reports/"+id+"/dhis2",statistician,null);
   assertEquals(409,unsigned.statusCode());assertTrue(unsigned.body().contains("\"report_not_signed\""));
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/ready",statistician,"{\"expectedVersion\":1}").statusCode());
   assertEquals(200,http(client,base+"/stat-reports/"+id+"/decision",head,"{\"expectedVersion\":2,\"approve\":true,\"note\":null}").statusCode());
   // the statistician reads the hospital settings; the administrator sets the DHIS2 identifiers
   HttpResponse<String> settingsRead=http(client,base+"/facility-settings",statistician,null);
   assertEquals(200,settingsRead.statusCode());assertTrue(settingsRead.body().contains("\"stat_dhis2_org_unit\""));
   assertEquals(200,http(client,base+"/facility-settings/stat_dhis2_org_unit",manager,"{\"value\":\""+ORG+"\",\"expectedVersion\":0,\"reason\":\"Synthetic hospital configuration\"}").statusCode());
   assertEquals(200,http(client,base+"/facility-settings/stat_dhis2_dataset_rma",manager,"{\"value\":\""+DATA_SET+"\",\"expectedVersion\":0,\"reason\":\"Synthetic hospital configuration\"}").statusCode());
   HttpResponse<String> file=http(client,base+"/stat-reports/"+id+"/dhis2",statistician,null);
   assertEquals(200,file.statusCode(),file.body());assertTrue(file.body().contains("\"period\":\"202610\""));
   String sha=(String)json.readValue(file.body(),Map.class).get("payloadSha256");
   HttpResponse<String> queued=http(client,base+"/stat-reports/"+id+"/transmission",head,"{\"payloadSha256\":\""+sha+"\"}");
   assertEquals(201,queued.statusCode(),queued.body());assertTrue(queued.body().contains("\"MANUAL_UPLOAD\""));
   String tid=(String)json.readValue(queued.body(),Map.class).get("id");
   HttpResponse<String> outcome=http(client,base+"/stat-reports/"+id+"/transmission/"+tid+"/outcome",head,
    "{\"status\":\"ACCEPTED\",\"responseSummary\":\"Import summary: 3 imported\",\"imported\":3,\"updated\":0,\"ignored\":0,\"deleted\":0}");
   assertEquals(200,outcome.statusCode(),outcome.body());
   assertTrue(http(client,base+"/stat-reports/"+id+"/transmissions",statistician,null).body().contains("\"ACCEPTED\""));
   HttpResponse<String> page=http(client,base+"/stat-reports/"+id+"/content?offset=0&limit=2",statistician,null);
   assertEquals(200,page.statusCode(),page.body());assertTrue(page.body().contains("\"totalRows\":6"));
   assertEquals(422,http(client,base+"/stat-reports/"+id+"/content?offset=0&limit=5000",statistician,null).statusCode());
   HttpResponse<String> headOnly=http(client,base+"/stat-reports/"+id+"?withContent=false",statistician,null);
   assertEquals(200,headOnly.statusCode());assertFalse(headOnly.body().contains("\"content\":"));assertTrue(headOnly.body().contains("\"identity\":{"));
   assertTrue(http(client,base+"/stat-reports/"+id,statistician,null).body().contains("\"content\":{"));
  }
 }
 private static HttpResponse<String> http(HttpClient client,String url,String token,String body)throws Exception{
  HttpRequest.Builder request=HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10));
  if(token!=null)request.header("Authorization","Bearer "+token);
  if(body!=null)request.header("Content-Type","application/json").header("Idempotency-Key",k().toString()).POST(HttpRequest.BodyPublishers.ofString(body));
  return client.send(request.build(),HttpResponse.BodyHandlers.ofString());
 }
}
