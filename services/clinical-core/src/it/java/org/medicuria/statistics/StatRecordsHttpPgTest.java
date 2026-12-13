package org.medicuria.statistics;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import org.junit.jupiter.api.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * GET /api/v1/clinical/statistics/{area}/records over real HTTP on a REAL PostgreSQL as the restricted runtime role: the statistics:detail permission
 * (statistics:read alone is refused), a grant that lists no patient still sees the facility's records, the total equals the published figure, the
 * cursor walks every record once, refusals carry stable codes, and every answer leaves exactly one audit row that never holds a released row.
 * Synthetic patients and points only.
 */
final class StatRecordsHttpPgTest {
 private static final ZoneId ZONE=ZoneId.of("Africa/Douala");
 private static final String DETAIL="syntheticStatisticianDetail_1",READ_ONLY="syntheticStatisticianReadOnly_1",REASON="Monthly return check for the synthetic clinic";
 private static final String PATH=StatisticsHttpHandler.PATH;
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final UUID staff=UUID.randomUUID(),statistician=UUID.randomUUID(),reader=UUID.randomUUID();
 private HttpServer server;
 private final HttpClient client=HttpClient.newHttpClient();
 private UUID a,b,c;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  Instant now=Instant.now();
  // The statistician's grant lists no patient: the read is authorised by the permission, never by a patient list.
  var sessions=new TrustedSessionAdmission(
   bearer->DETAIL.equals(bearer)||READ_ONLY.equals(bearer)?Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","synthetic-audience",DETAIL.equals(bearer)?statistician:reader,
    f.tenant,f.fac,now.minusSeconds(60),now.plusSeconds(600),true,false)):Optional.empty(),
   identity->Optional.of(new TrustedSessionAdmission.Privileges(identity.actor().equals(statistician)?Set.of(StatisticsHttpHandler.READ,StatisticsHttpHandler.DETAIL):Set.of(StatisticsHttpHandler.READ),
    Set.of(),true,true)),"synthetic-issuer","synthetic-audience",(id,at)->true);
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext(PATH,new StatisticsHttpHandler(new BearerAdmission(sessions),f::scoped,Clock.systemUTC(),StatisticsAreas.all()));
  server.start();

  UUID opd1=point("OPD1","Synthetic general clinic"),opd2=point("OPD2","Synthetic child clinic");
  a=patient("SYNTHETIC-NAME-A","female",LocalDate.of(1990,1,1));
  b=patient("SYNTHETIC-NAME-B","male",LocalDate.of(2000,5,5));
  c=patient("SYNTHETIC-NAME-C","male",LocalDate.of(1970,7,7));
  entry(a,opd1,"2026-03-10T08:00");
  entry(b,opd2,"2026-03-10T09:00");
  entry(c,opd2,"2026-03-11T10:00");
 }
 @AfterEach void stop(){if(server!=null)server.stop(0);}

 // ------------------------------------------------------------------ fixtures

 private Timestamp at(String local){return Timestamp.from(LocalDateTime.parse(local).atZone(ZONE).toInstant());}
 private void sql(String sql,Object...v)throws SQLException{try(Connection k=SafetyPgFixture.admin()){SafetyPgFixture.exec(k,sql,v);}}
 private UUID point(String code,String name)throws SQLException{
  UUID id=UUID.randomUUID();
  String token=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);
  sql("INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   f.tenant,f.fac,id,UUID.randomUUID(),code,name,"Point synthétique",token,staff,at("2026-02-01T06:00"),staff,at("2026-02-01T06:00"));
  return id;
 }
 private UUID patient(String name,String sex,LocalDate dob)throws SQLException{
  UUID p=f.patient(f.tenant,f.fac);
  sql("INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES(?,?,?,?,?,?,?,?,?,?)",
   f.tenant,p,f.fac,name,dob,null,"KNOWN","fr",at("2026-01-05T09:00"),sex);
  return p;
 }
 private void entry(UUID patient,UUID point,String queued)throws SQLException{
  sql("INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,encounter_id,queued_at,started_at,ended_at,end_reason,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   f.tenant,f.fac,UUID.randomUUID(),patient,point,"REGISTRATION","WAITING",false,null,at(queued),null,null,null,staff,staff,at(queued));
 }

 private HttpResponse<String> get(String token,String pathAndQuery)throws Exception{
  var r=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+pathAndQuery)).header("Authorization","Bearer "+token).GET().build();
  return client.send(r,HttpResponse.BodyHandlers.ofString());
 }
 private static String enc(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
 private static String query(String indicator,String breakdown,String reason,String extra){
  return "?indicator="+enc(indicator)+(breakdown==null?"":"&breakdown="+enc(breakdown))+"&from=2026-03-01&to=2026-03-31&zone="+enc(ZONE.getId())
   +(reason==null?"":"&reason="+enc(reason))+(extra==null?"":extra);
 }
 private static void is(HttpResponse<String> r,int status,String code){
  assertEquals(status,r.statusCode(),r::body);
  if(code!=null)assertTrue(r.body().contains("\"code\":\""+code+"\"")&&r.body().contains("\"error\":\""+code+"\""),r::body);
  assertTrue(r.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
 }
 private static long total(String body){Matcher m=Pattern.compile("\"total\":([0-9]+)").matcher(body);assertTrue(m.find(),body);return Long.parseLong(m.group(1));}
 private static String cursor(String body){Matcher m=Pattern.compile("\"nextCursor\":(null|\"([^\"]+)\")").matcher(body);assertTrue(m.find(),body);return m.group(2);}
 private static int rows(String body){Matcher m=Pattern.compile("\"recordType\":").matcher(body);int n=0;while(m.find())n++;return n;}
 /** The value the aggregate publishes for this indicator and breakdown, read through the aggregate route. */
 private long published(String area,String indicator,String breakdownInner)throws Exception{
  var r=get(DETAIL,PATH+"/"+area+"?from=2026-03-01&to=2026-03-31&zone="+enc(ZONE.getId()));
  assertEquals(200,r.statusCode(),r::body);
  Matcher m=Pattern.compile("\\{\"indicator\":\""+Pattern.quote(indicator)+"\",\"breakdown\":\\{"+Pattern.quote(breakdownInner)+"\\},\"value\":\"([0-9]+)\"").matcher(r.body());
  assertTrue(m.find(),()->indicator+" {"+breakdownInner+"} is not published: "+r.body());
  return Long.parseLong(m.group(1));
 }
 private record Audit(String outcome,String code,String indicator,String breakdown,String reason,Long total,int rows,boolean continued,UUID actor,LocalDate from,LocalDate to,String zone){}
 private List<Audit> audits()throws SQLException{
  List<Audit> out=new ArrayList<>();
  try(Connection k=SafetyPgFixture.admin();PreparedStatement s=k.prepareStatement("SELECT outcome,answer_code,indicator,breakdown,reason,total_rows,row_count,continued,actor_id,period_from,period_to,zone"
   +" FROM statistics_record_read_audit WHERE tenant_id=? AND facility_id=? ORDER BY occurred_at,audit_id")){
   s.setObject(1,f.tenant);s.setObject(2,f.fac);
   try(ResultSet r=s.executeQuery()){
    while(r.next()){long t=r.getLong(6);Long total=r.wasNull()?null:t;
     out.add(new Audit(r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),total,r.getInt(7),r.getBoolean(8),r.getObject(9,UUID.class),r.getObject(10,LocalDate.class),r.getObject(11,LocalDate.class),r.getString(12)));}
   }
  }
  return out;
 }

 // ------------------------------------------------------------------ tests

 @Test void theRecordsBehindAFigureArePagedAndEqualTheFigure()throws Exception{
  var first=get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,"&limit=2"));
  is(first,200,null);
  String body=first.body();
  assertTrue(body.startsWith("{\"area\":\"outpatient\",\"indicator\":\"outpatient.visits_queued\",\"breakdown\":{},\"from\":\"2026-03-01\",\"to\":\"2026-03-31\",\"zone\":\"Africa/Douala\",\"total\":3,\"rows\":["),body);
  assertEquals(published("outpatient","outpatient.visits_queued",""),total(body),"the total is the published figure");
  assertEquals(2,rows(body));
  assertTrue(body.contains("\"patientName\":\"SYNTHETIC-NAME-A\"")&&body.contains("\"place\":\"Synthetic general clinic\"")&&body.contains("\"recordType\":\"queue_entry\""),body);
  assertTrue(body.contains("\"patientId\":\""+a+"\"")&&body.contains("\"healthId\":null")&&body.contains("\"sex\":\"female\"")&&body.contains("\"ageYears\":36"),body);
  assertTrue(body.contains("\"occurredAt\":\""+at("2026-03-10T08:00").toInstant()+"\""),body);
  String next=cursor(body);
  assertNotNull(next);

  var second=get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,"&limit=2&cursor="+enc(next)));
  is(second,200,null);
  assertEquals(3,total(second.body()),"the total is the whole figure on every page");
  assertEquals(1,rows(second.body()));
  assertTrue(second.body().contains("\"patientId\":\""+c+"\""));
  assertNull(cursor(second.body()),"the last page has no cursor");

  // A breakdown narrows the records exactly as it narrows the figure.
  var clinic=get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued","{\"clinic\":\"OPD2\"}",REASON,null));
  is(clinic,200,null);
  assertEquals(published("outpatient","outpatient.visits_queued","\"clinic\":\"OPD2\""),total(clinic.body()));
  assertEquals(2,total(clinic.body()));
  assertTrue(clinic.body().contains("\"breakdown\":{\"clinic\":\"OPD2\"}"));
  assertFalse(clinic.body().contains(a.toString()),"a person outside the breakdown is not listed");

  var audit=audits();
  assertEquals(3,audit.size(),"one audit row per answer");
  for(Audit r:audit){
   assertEquals("RELEASED",r.outcome());assertEquals("ok",r.code());assertEquals(statistician,r.actor());assertEquals(REASON,r.reason());
   assertEquals("outpatient.visits_queued",r.indicator());assertEquals(LocalDate.of(2026,3,1),r.from());assertEquals(LocalDate.of(2026,3,31),r.to());assertEquals("Africa/Douala",r.zone());
  }
  assertEquals(new Audit("RELEASED","ok","outpatient.visits_queued","{}",REASON,3L,2,false,statistician,LocalDate.of(2026,3,1),LocalDate.of(2026,3,31),"Africa/Douala"),audit.get(0));
  assertEquals(1,audit.get(1).rows());assertTrue(audit.get(1).continued(),"a further page is marked as a continuation");
  assertEquals("{\"clinic\":\"OPD2\"}",audit.get(2).breakdown());assertEquals(2L,audit.get(2).total());
  // The audit names the figure and the count, never a released row.
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM statistics_record_read_audit WHERE tenant_id=? AND (row_to_json(statistics_record_read_audit)::text LIKE '%SYNTHETIC-NAME%'"
   +" OR row_to_json(statistics_record_read_audit)::text LIKE ? OR row_to_json(statistics_record_read_audit)::text LIKE ?)",f.tenant,"%"+a+"%","%"+c+"%"));
 }

 @Test void permissionAndRefusalsAreAnsweredAndAudited()throws Exception{
  // statistics:read alone is not enough.
  is(get(READ_ONLY,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,null)),403,"permission_denied");
  // The reason is required, 10 to 200 characters.
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,null,null)),400,"reason_required");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,"too short",null)),400,"reason_required");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,"x".repeat(201),null)),400,"reason_required");
  // Fields outside the contract, malformed fields.
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,"&patientId="+a)),400,"invalid_request");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued","{\"patient\":\"x\"}",REASON,null)),400,"invalid_breakdown");
  // Two sexes only: a third sex value is refused, it is never a group of records.
  for(String third:List.of("unknown","other","intersex","U"))
   is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued","{\"sex\":\""+third+"\"}",REASON,null)),400,"invalid_breakdown");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,"&cursor=AAAA")),400,"invalid_cursor");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,"&limit=201")),400,"invalid_limit");
  is(get(DETAIL,PATH+"/outpatient/records"+query("Outpatient visits",null,REASON,null)),400,"invalid_indicator");
  // Figures with no records behind them: a plain reason, no rows.
  is(get(DETAIL,PATH+"/pharmacy/records"+query("pharmacy.dispensed",null,REASON,null)),404,"unknown_area");
  var rate=get(DETAIL,PATH+"/inpatient/records"+query("inpatient.bed_occupancy_rate",null,REASON,null));
  is(rate,404,"records_not_available");
  assertTrue(rate.body().contains("\"message\":\""),rate.body());
  is(get(DETAIL,PATH+"/inpatient/records"+query("outpatient.visits_queued",null,REASON,null)),404,"records_not_available");
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued","{\"ward\":\"MED\"}",REASON,null)),404,"records_not_available");
  var triage=get(DETAIL,PATH+"/triage/records"+query("triage.arrivals",null,REASON,null));
  is(triage,404,"restricted_source");
  assertTrue(triage.body().toLowerCase(Locale.ROOT).contains("restricted source"),triage.body());
  for(var r:List.of(rate,triage))assertFalse(r.body().contains("\"rows\""));

  var audit=audits();
  assertEquals(18,audit.size(),"every refusal is audited");
  assertEquals("DENIED",audit.get(0).outcome());assertEquals("permission_denied",audit.get(0).code());assertEquals(reader,audit.get(0).actor());
  assertEquals("outpatient.visits_queued",audit.get(0).indicator(),"a refusal still records what was asked");
  assertEquals(REASON,audit.get(0).reason());
  assertEquals("reason_required",audit.get(1).code());assertNull(audit.get(1).reason());
  assertEquals("too short",audit.get(2).reason(),"a short reason is kept as typed");
  assertNull(audit.get(3).reason(),"a reason that cannot be stored is not stored");
  for(int i=1;i<13;i++)assertEquals("INVALID",audit.get(i).outcome());
  for(int i=13;i<18;i++)assertEquals("NOT_AVAILABLE",audit.get(i).outcome());
  for(int i=6;i<10;i++)assertEquals("invalid_breakdown",audit.get(i).code(),"a third sex value is refused and audited");
  assertEquals("restricted_source",audit.get(17).code());
  for(Audit r:audit){assertNull(r.total());assertEquals(0,r.rows());}
 }

 @Test void theAuditIsAppendOnlyAndUnreadableToTheService()throws Exception{
  is(get(DETAIL,PATH+"/outpatient/records"+query("outpatient.visits_queued",null,REASON,null)),200,null);
  assertEquals(1,audits().size());
  // The runtime role can neither read nor change an audit row; nobody can change or delete one.
  var who=f.who(Set.of(StatisticsHttpHandler.DETAIL));
  try(Connection k=f.scoped(who).open();Statement s=k.createStatement()){
   SQLException e=assertThrows(SQLException.class,()->s.executeQuery("SELECT count(*) FROM statistics_record_read_audit"));
   assertEquals("42501",e.getSQLState());
   k.rollback();
  }
  try(Connection k=SafetyPgFixture.admin();Statement s=k.createStatement()){
   assertThrows(SQLException.class,()->s.executeUpdate("UPDATE statistics_record_read_audit SET reason='changed afterwards' WHERE tenant_id='"+f.tenant+"'"));
   assertThrows(SQLException.class,()->s.executeUpdate("DELETE FROM statistics_record_read_audit WHERE tenant_id='"+f.tenant+"'"));
  }
  // The runtime role cannot write an audit row in another person's name.
  try(Connection k=f.scoped(who).open();PreparedStatement s=k.prepareStatement("INSERT INTO statistics_record_read_audit(tenant_id,facility_id,audit_id,request_id,actor_id,occurred_at,outcome,answer_code,row_count)"
   +" VALUES(?,?,?,?,?,now(),'DENIED','permission_denied',0)")){
   s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,UUID.randomUUID());s.setObject(4,UUID.randomUUID());s.setObject(5,UUID.randomUUID());
   SQLException e=assertThrows(SQLException.class,s::executeUpdate);
   assertEquals("42501",e.getSQLState());
   k.rollback();
  }
  assertEquals(1,audits().size());
 }
}
