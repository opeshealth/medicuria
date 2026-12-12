package org.medicuria.charts;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.charts.ClinicalChartsJdbc.Kind;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** V500/R500 bedside charts on a REAL PostgreSQL 18.6 as the restricted runtime role (FORCE RLS). Synthetic data only. */
final class ClinicalChartsPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> NURSE=Set.of("bed:read","bed:manage","bed:assign",ClinicalChartsJdbc.READ,ClinicalChartsJdbc.RECORD);
 private static final Set<String> SISTER=Set.of("bed:read",ClinicalChartsJdbc.READ,ClinicalChartsJdbc.RECORD,ClinicalChartsJdbc.VOID);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);

 private static synchronized void overlay()throws Exception{
  try(Connection c=admin();ResultSet r=c.createStatement().executeQuery("SELECT 1 FROM pg_policies WHERE policyname='chart_fluid_entries_select'")){
   if(!r.next())c.createStatement().execute(Files.readString(Path.of("db/runtime-authority/R500__clinical_charts_runtime_scope.sql")));
  }
 }
 private void ready()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));overlay();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"C1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"C2-"+fac2);
  }
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private TrustedAccessContext who(UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),caps,Set.of());}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ClinicalChartsJdbc svc(TrustedAccessContext a){return new ClinicalChartsJdbc(scoped(a));}
 private static void refused(String code,Runnable r){var e=assertThrows(ClinicalChartsJdbc.Refused.class,r::run);assertEquals(code,e.code());}
 private UUID patient(UUID facility,LocalDate dob)throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,facility);
   if(dob!=null)exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,date_of_birth,birth_information_status,recorded_at) VALUES(?,?,?,?,'KNOWN',now())",tenant,p,facility,dob);
  }
  return p;
 }
 private record Stay(UUID patient,UUID encounter){}
 /** A patient in a bed: the encounter holds a bed for the patient now. */
 private Stay inBed(TrustedAccessContext a)throws Exception{
  var beds=new BedOccupancyJdbc(scoped(a));
  UUID w=beds.createWard(a,"C"+Integer.toHexString(new Random().nextInt()&0xffffff).toUpperCase(),"Maternity",now);
  UUID bed=beds.addBed(a,w,"B1",now);UUID p=patient(a.facilityId(),null),e=UUID.randomUUID();
  beds.assign(a,UUID.randomUUID(),bed,e,p,now);
  return new Stay(p,e);
 }
 private static Map<String,Object> body(Object...kv){Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private Map<String,Object> fluid(UUID p,String dir,String route,long ml,Instant at){return body("patientId",p.toString(),"direction",dir,"routeCode",route,"volumeMl",ml,"occurredAt",at.toString());}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Map<String,Object> m,String k){return (List<Map<String,Object>>)m.get(k);}
 @SuppressWarnings("unchecked") private static Map<String,Object> map(Object o){return (Map<String,Object>)o;}

 @Test void fluidBalanceTotalsAreArithmeticAndVoidedEntriesDoNotCount()throws Exception{
  ready();var n=who(fac,NURSE);var s=inBed(n);
  Instant h=now.minus(Duration.ofHours(2)).truncatedTo(java.time.temporal.ChronoUnit.HOURS);
  UUID cmd=UUID.randomUUID();
  var first=svc(n).recordFluid(n,s.encounter(),cmd,fluid(s.patient(),"INTAKE","IV",1000,h.plusSeconds(60)),now);assertFalse(first.replayed());
  assertTrue(svc(n).recordFluid(n,s.encounter(),cmd,fluid(s.patient(),"INTAKE","IV",1000,h.plusSeconds(60)),now).replayed(),"same key, same content: replay");
  refused("command_id_reused",()->svc(n).recordFluid(n,s.encounter(),cmd,fluid(s.patient(),"INTAKE","IV",900,h.plusSeconds(60)),now));
  svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"OUTPUT","URINE",350,h.plusSeconds(600)),now);
  var wrong=svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"OUTPUT","DRAIN",2000,h.plusSeconds(900)),now);
  svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","ORAL",200,h.plus(Duration.ofMinutes(70))),now);
  assertFalse(svc(n).voidRecord(n,Kind.FLUID,wrong.id(),UUID.randomUUID(),"Charted against the wrong drain",now));
  var chart=svc(n).fluidBalance(n,s.encounter(),h,h.plus(Duration.ofHours(2)),now);
  var rows=list(chart,"hours");
  assertEquals(2,rows.size());
  assertEquals(1000L,rows.get(0).get("intakeMl"));assertEquals(350L,rows.get(0).get("outputMl"));assertEquals(650L,rows.get(0).get("balanceMl"));
  assertEquals(200L,rows.get(1).get("intakeMl"));assertEquals(1200L,rows.get(1).get("running24hIntakeMl"));assertEquals(850L,rows.get(1).get("running24hBalanceMl"));
  assertEquals(850L,map(chart.get("windowTotals")).get("balanceMl"));
  assertEquals(4,list(chart,"entries").size(),"the voided entry is still listed");
  assertEquals(1L,list(chart,"entries").stream().filter(e->Boolean.TRUE.equals(e.get("voided"))).count());
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='chart.voided'",wrong.id()));
 }

 @Test void fluidEntriesAreBoundedAndNeedThePatientsBed()throws Exception{
  ready();var n=who(fac,NURSE);var s=inBed(n);
  for(long ml:List.of(0L,5001L,-5L))refused("invalid_input",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","IV",ml,now),now));
  refused("invalid_input",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","URINE",100,now),now));
  refused("invalid_input",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"OUTPUT","IV",100,now),now));
  refused("invalid_input",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","IV",100,now.plus(Duration.ofHours(1))),now));
  refused("invalid_request",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),body("patientId",s.patient().toString(),"direction","INTAKE","routeCode","IV","volumeMl",5000L,"occurredAt",now.toString(),"tenantId",tenant.toString()),now));
  assertFalse(svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","IV",5000,now),now).replayed(),"5000 ml is the upper bound");
  UUID other=patient(fac,null);
  refused("encounter_patient_mismatch",()->svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(other,"INTAKE","IV",100,now),now));
  refused("encounter_not_in_bed",()->svc(n).recordFluid(n,UUID.randomUUID(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","IV",100,now),now));
  var reader=who(fac,Set.of("bed:read",ClinicalChartsJdbc.READ));
  refused("permission_denied",()->svc(reader).recordFluid(reader,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","IV",100,now),now));
  refused("permission_denied",()->svc(who(fac,Set.of())).fluidBalance(who(fac,Set.of()),s.encounter(),null,null,now));
  refused("invalid_input",()->svc(n).fluidBalance(n,s.encounter(),now.minus(Duration.ofDays(8)),now,now));
  // another facility sees nothing of this encounter
  var away=who(fac2,NURSE);
  assertTrue(list(svc(away).fluidBalance(away,s.encounter(),null,null,now),"entries").isEmpty());
 }

 @Test void voidIsOnceWithAReasonAndOnlyByTheRecorderOrAVoider()throws Exception{
  ready();var n=who(fac,NURSE);var s=inBed(n);
  var e=svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","ORAL",150,now),now);
  var colleague=who(fac,NURSE);
  refused("permission_denied",()->svc(colleague).voidRecord(colleague,Kind.FLUID,e.id(),UUID.randomUUID(),"Not mine to void",now));
  refused("invalid_reason",()->svc(n).voidRecord(n,Kind.FLUID,e.id(),UUID.randomUUID()," x ",now));
  var sister=who(fac,SISTER);UUID cmd=UUID.randomUUID();
  assertFalse(svc(sister).voidRecord(sister,Kind.FLUID,e.id(),cmd,"Duplicate of an earlier entry",now));
  assertTrue(svc(sister).voidRecord(sister,Kind.FLUID,e.id(),cmd,"Duplicate of an earlier entry",now),"replay");
  refused("already_voided",()->svc(n).voidRecord(n,Kind.FLUID,e.id(),UUID.randomUUID(),"Second void",now));
  refused("not_found",()->svc(sister).voidRecord(sister,Kind.FLUID,UUID.randomUUID(),UUID.randomUUID(),"Nothing here",now));
  try(Connection c=admin()){
   var x=assertThrows(SQLException.class,()->exec(c,"DELETE FROM chart_fluid_entries WHERE entry_id=?",e.id()));assertEquals("55000",x.getSQLState());
   x=assertThrows(SQLException.class,()->exec(c,"UPDATE chart_fluid_entries SET void_reason='rewritten' WHERE entry_id=?",e.id()));assertEquals("55000",x.getSQLState());
  }
  var g=svc(n).recordFluid(n,s.encounter(),UUID.randomUUID(),fluid(s.patient(),"INTAKE","ORAL",150,now),now);
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,n);
   var x=assertThrows(SQLException.class,()->exec(c,"UPDATE chart_fluid_entries SET volume_ml=10 WHERE entry_id=?",g.id()));
   assertEquals("42501",x.getSQLState(),"the runtime may update the void columns only");c.rollback();
  }
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,n);
   var x=assertThrows(SQLException.class,()->exec(c,"UPDATE chart_fluid_entries SET voided_at=now(),voided_by=?,void_reason='on behalf',void_command_id=? WHERE entry_id=?",UUID.randomUUID(),UUID.randomUUID(),g.id()));
   assertEquals("42501",x.getSQLState(),"a void is always in the bound actor's name");c.rollback();
  }
 }

 @Test void woundRegisterAndAssessmentsArePerPatient()throws Exception{
  ready();var n=who(fac,NURSE);UUID p=patient(fac,null);
  var w=svc(n).recordWound(n,p,UUID.randomUUID(),body("site","Sacrum","woundType","PRESSURE_INJURY","onsetOn","2026-12-01"),now);
  refused("invalid_input",()->svc(n).recordWound(n,p,UUID.randomUUID(),body("site","Heel","woundType","BITE"),now));
  svc(n).assessWound(n,w.id(),UUID.randomUUID(),body("assessedAt",now.toString(),"lengthMm",42L,"widthMm",30L,"depthMm",5L,"exudate","MODERATE","tissueType","SLOUGH","dressing","Hydrocolloid","nextDressingDue",now.plus(Duration.ofDays(2)).toString(),"photoRef",UUID.randomUUID().toString()),now);
  refused("invalid_input",()->svc(n).assessWound(n,w.id(),UUID.randomUUID(),body("assessedAt",now.toString(),"lengthMm",2001L),now));
  refused("invalid_input",()->svc(n).assessWound(n,w.id(),UUID.randomUUID(),body("assessedAt",now.toString()),now));
  var hist=svc(n).wounds(n,p);
  assertEquals(1,list(hist,"wounds").size());
  assertEquals(42L,list(map(list(hist,"wounds").get(0)),"assessments").get(0).get("lengthMm"));
  svc(n).voidRecord(n,Kind.WOUND,w.id(),UUID.randomUUID(),"Wrong patient selected",now);
  refused("record_voided",()->svc(n).assessWound(n,w.id(),UUID.randomUUID(),body("assessedAt",now.toString(),"exudate","LOW"),now));
  var away=who(fac2,NURSE);
  refused("not_found",()->svc(away).wounds(away,p));
  refused("not_found",()->svc(away).assessWound(away,w.id(),UUID.randomUUID(),body("assessedAt",now.toString(),"exudate","LOW"),now));
 }

 @Test void growthKeepsRawValuesWithoutZScores()throws Exception{
  ready();var n=who(fac,NURSE);UUID p=patient(fac,LocalDate.now().minusMonths(8));
  svc(n).recordGrowth(n,p,UUID.randomUUID(),body("measuredAt",now.toString(),"weightKg",new BigDecimal("7.85"),"lengthCm",new BigDecimal("68.5"),"lengthPosition","LYING","headCircumferenceCm",new BigDecimal("43.0"),"muacCm",new BigDecimal("13.4")),now);
  refused("invalid_input",()->svc(n).recordGrowth(n,p,UUID.randomUUID(),body("measuredAt",now.toString()),now));
  refused("invalid_input",()->svc(n).recordGrowth(n,p,UUID.randomUUID(),body("measuredAt",now.toString(),"weightKg",new BigDecimal("0.1")),now));
  refused("invalid_input",()->svc(n).recordGrowth(n,p,UUID.randomUUID(),body("measuredAt",now.toString(),"lengthCm",new BigDecimal("68.55")),now));
  refused("invalid_input",()->svc(n).recordGrowth(n,p,UUID.randomUUID(),body("measuredAt",now.toString(),"weightKg",8L,"lengthPosition","LYING"),now));
  var g=svc(n).growth(n,p);
  assertEquals("NOT_AVAILABLE",g.get("zScores"));
  var row=list(g,"measurements").get(0);
  assertEquals(0,new BigDecimal("7.85").compareTo((BigDecimal)row.get("weightKg")));
  assertEquals(0,new BigDecimal("68.5").compareTo((BigDecimal)row.get("lengthCm")));
 }

 @Test void immunisationDueListOnlyExistsOnceTheFacilitySetsASchedule()throws Exception{
  ready();var n=who(fac,NURSE);UUID p=patient(fac,LocalDate.ofInstant(now,ZoneOffset.UTC).minusDays(50));
  Map<String,Object> dose=body("vaccineCode","PENTA","doseNumber",1L,"administeredOn",LocalDate.ofInstant(now,ZoneOffset.UTC).toString(),"lotNumber","L123","siteCode","LEFT_THIGH","routeCode","IM","adverseEventNoted",false);
  svc(n).recordDose(n,p,UUID.randomUUID(),dose,now);
  refused("dose_already_recorded",()->svc(n).recordDose(n,p,UUID.randomUUID(),dose,now));
  refused("invalid_input",()->svc(n).recordDose(n,p,UUID.randomUUID(),body("vaccineCode","PENTA","doseNumber",2L,"administeredOn","2026-01-01","lotNumber","L1","siteCode","LEFT_THIGH","routeCode","IM","adverseEventNoted",false,"adverseEventNote","Fever"),now));
  var rec=svc(n).immunisations(n,p,now);
  assertEquals(false,rec.get("scheduleConfigured"));assertTrue(list(rec,"outstanding").isEmpty(),"no schedule, no due doses");
  refused("permission_denied",()->svc(n).addScheduleItem(n,UUID.randomUUID(),body("vaccineCode","PENTA","vaccineDisplay","Pentavalent","doseNumber",2L,"dueAgeDays",70L),now));
  var admin=who(fac,Set.of(ClinicalChartsJdbc.READ,ClinicalChartsJdbc.SCHEDULE));
  svc(admin).addScheduleItem(admin,UUID.randomUUID(),body("vaccineCode","PENTA","vaccineDisplay","Pentavalent","doseNumber",1L,"dueAgeDays",42L),now);
  svc(admin).addScheduleItem(admin,UUID.randomUUID(),body("vaccineCode","OPV","vaccineDisplay","Oral polio","doseNumber",1L,"dueAgeDays",42L,"overdueAfterDays",14L),now);
  svc(admin).addScheduleItem(admin,UUID.randomUUID(),body("vaccineCode","PCV","vaccineDisplay","Pneumococcal","doseNumber",1L,"dueAgeDays",42L,"overdueAfterDays",2L),now);
  var item=svc(admin).addScheduleItem(admin,UUID.randomUUID(),body("vaccineCode","PENTA","vaccineDisplay","Pentavalent","doseNumber",2L,"dueAgeDays",70L),now);
  refused("schedule_item_exists",()->svc(admin).addScheduleItem(admin,UUID.randomUUID(),body("vaccineCode","PENTA","vaccineDisplay","Penta","doseNumber",2L,"dueAgeDays",71L),now));
  rec=svc(n).immunisations(n,p,now);
  Map<String,String> status=new HashMap<>();for(var d:list(rec,"outstanding"))status.put((String)d.get("vaccineCode")+d.get("doseNumber"),(String)d.get("status"));
  assertEquals(Map.of("OPV1","DUE","PCV1","OVERDUE","PENTA2","UPCOMING"),status,"PENTA 1 was given; due at 42 days, the child is 50 days old");
  svc(admin).voidRecord(admin,Kind.SCHEDULE_ITEM,item.id(),UUID.randomUUID(),"Retired by the vaccination committee",now);
  assertEquals(3,svc(n).schedule(n).size());
  // the schedule belongs to the facility
  assertTrue(svc(who(fac2,Set.of(ClinicalChartsJdbc.READ))).schedule(who(fac2,Set.of(ClinicalChartsJdbc.READ))).isEmpty());
 }

 @Test void partographSeriesLinesAndDelivery()throws Exception{
  ready();var n=who(fac,NURSE);var s=inBed(n);
  var labour=svc(n).openLabour(n,s.encounter(),UUID.randomUUID(),body("patientId",s.patient().toString()),now);
  refused("labour_open_exists",()->svc(n).openLabour(n,s.encounter(),UUID.randomUUID(),body("patientId",s.patient().toString()),now));
  Instant t0=now.minus(Duration.ofHours(5));
  svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",t0.toString(),"cervixCm",3L,"fetalHeartRate",140L,"liquor","INTACT"),now);
  var bad=svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",t0.plus(Duration.ofHours(1)).toString(),"cervixCm",8L),now);
  svc(n).voidRecord(n,Kind.PARTOGRAPH,bad.id(),UUID.randomUUID(),"Entered on the wrong mother",now);
  svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",t0.plus(Duration.ofHours(2)).toString(),"cervixCm",4L,"descentFifths",3L,"contractionsPer10Min",3L,"contractionSeconds",40L,
   "maternalPulse",88L,"systolicBp",120L,"diastolicBp",80L,"temperatureC",new BigDecimal("37.2"),"oxytocinUnitsPerLitre",new BigDecimal("2.5"),"oxytocinDropsPerMin",10L,"moulding","NONE"),now);
  refused("invalid_input",()->svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",now.toString(),"cervixCm",11L),now));
  refused("invalid_input",()->svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",now.toString(),"systolicBp",120L),now));
  refused("invalid_input",()->svc(n).recordPartograph(n,labour.id(),UUID.randomUUID(),body("observedAt",now.toString()),now));
  var full=svc(n).labour(n,labour.id());
  assertEquals(3,list(full,"observations").size());
  var lines=map(full.get("partographLines"));
  @SuppressWarnings("unchecked") var alert=(List<Map<String,Object>>)lines.get("alertLine");
  @SuppressWarnings("unchecked") var action=(List<Map<String,Object>>)lines.get("actionLine");
  Instant start=t0.plus(Duration.ofHours(2));
  assertEquals(start.toString(),alert.get(0).get("at"),"the voided 8 cm reading does not start the line");
  assertEquals(start.plus(Duration.ofHours(6)).toString(),alert.get(1).get("at"));
  assertEquals(start.plus(Duration.ofHours(4)).toString(),action.get(0).get("at"));
  Map<String,Object> birth=body("bornAt",now.toString(),"modeCode","SPONTANEOUS_VAGINAL","outcome","LIVE_BIRTH","sex","FEMALE","attendantId",n.actorId().toString(),
   "birthWeightG",3200L,"apgar1",8L,"apgar5",9L,"apgar10",10L,"placentaComplete",true,"bloodLossMl",300L,"perineum","FIRST_DEGREE");
  svc(n).recordDelivery(n,labour.id(),UUID.randomUUID(),birth,now);
  refused("baby_already_recorded",()->svc(n).recordDelivery(n,labour.id(),UUID.randomUUID(),birth,now));
  Map<String,Object> twin=new LinkedHashMap<>(birth);twin.put("babyNumber",2L);twin.put("apgar1",11L);
  refused("invalid_input",()->svc(n).recordDelivery(n,labour.id(),UUID.randomUUID(),twin,now));
  twin.put("apgar1",7L);twin.put("outcome","BORN_ALIVE");
  refused("invalid_input",()->svc(n).recordDelivery(n,labour.id(),UUID.randomUUID(),twin,now));
  assertEquals(1,list(svc(n).labour(n,labour.id()),"deliveries").size());
  var away=who(fac2,NURSE);
  refused("not_found",()->svc(away).labour(away,labour.id()));
  refused("permission_denied",()->svc(who(fac,Set.of(ClinicalChartsJdbc.READ))).recordDelivery(who(fac,Set.of(ClinicalChartsJdbc.READ)),labour.id(),UUID.randomUUID(),birth,now));
 }

 @Test void theTablesForceRowLevelSecurity()throws Exception{
  ready();
  for(String t:List.of("chart_fluid_entries","chart_wounds","chart_wound_assessments","chart_growth_measurements","immunisation_schedule_items","chart_immunisations","chart_labour_episodes","chart_partograph_observations","chart_deliveries")){
   assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname=? AND relrowsecurity AND relforcerowsecurity",t),t);
   assertEquals(0L,count("SELECT count(*) FROM "+t+" WHERE facility_id=?",fac),"seeded empty: "+t);
  }
 }
}
