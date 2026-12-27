package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** Reads the real migrations: a new audit table anywhere fails this until it is mapped or excluded with a reason. */
class SourceRegistryCoverageTest {
 private static final Pattern TABLE=Pattern.compile("CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s+([a-z_.0-9]*(?:audit|setting_history)[a-z_.0-9]*)\\s*\\((.*?)\\n?\\s*\\);",Pattern.CASE_INSENSITIVE|Pattern.DOTALL);
 /** Any table, for the columns of a mapped one: an event table may be mapped whatever its name. */
 private static final Pattern ANY_TABLE=Pattern.compile("CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s+([a-z_.0-9]+)\\s*\\((.*?)\\n?\\s*\\);",Pattern.CASE_INSENSITIVE|Pattern.DOTALL);
 private static final Path SERVICES=Path.of("..");
 private Map<String,String> auditTables()throws Exception{return tables(TABLE);}
 private Map<String,String> tables(Pattern pattern)throws Exception{
  Map<String,String> out=new TreeMap<>();
  try(Stream<Path> files=Files.walk(SERVICES)){
   for(Path f:files.filter(p->p.toString().replace('\\','/').contains("/db/migration/")&&p.toString().endsWith(".sql")&&!p.toString().replace('\\','/').contains("/audit-relay/")).toList()){
    Matcher m=pattern.matcher(Files.readString(f,StandardCharsets.UTF_8));
    while(m.find())out.merge(m.group(1),m.group(2),(a,b)->a+"\n"+b);
   }
  }
  return out;
 }
 private Registry.Sources sources(){return Registry.load(Path.of("config","sources.json"));}
 @Test void everyAuditTableIsMappedOrExplicitlyExcluded()throws Exception{
  var reg=sources();Set<String> mapped=new TreeSet<>();reg.sources().forEach(s->mapped.add(s.table()));
  Set<String> unaccounted=new TreeSet<>(auditTables().keySet());
  unaccounted.removeAll(mapped);unaccounted.removeAll(reg.excluded().keySet());
  assertEquals(Set.of(),unaccounted,"audit tables with no relay decision");
  assertTrue(mapped.size()>=20,"expected the full mapped set");
 }
 @Test void mappedColumnsExistInTheRealTables()throws Exception{
  var tables=tables(ANY_TABLE);
  for(var s:sources().sources()){
   Path view=Path.of("config","source-views",s.key()+".sql");
   if(Files.exists(view)){
    String sql=Files.readString(view,StandardCharsets.UTF_8);
    assertTrue(sql.contains("VIEW "+s.table()+" WITH (security_invoker=true)"),s.table());
    assertTrue(sql.contains("GRANT SELECT ON "+s.table()+" TO medicuria_audit_relay_reader;"),s.table());
    String select=sql.substring(sql.indexOf("VIEW "+s.table()));
    for(String c:s.columns())assertTrue(Pattern.compile("\\b"+c+"\\b").matcher(select).find(),s.table()+"."+c);
    continue;
   }
   String body=tables.get(s.table());assertNotNull(body,s.table());
   for(String c:s.columns())assertTrue(Pattern.compile("(^|[\\s,(])"+c+"\\s",Pattern.MULTILINE).matcher(body).find(),s.table()+"."+c);
  }
 }
 @Test void theReaderNeverGetsTheReasonOfASignInNorASecret()throws Exception{
  String sql=Files.readString(Path.of("config","source-views","m33.signin.sql"),StandardCharsets.UTF_8);
  assertTrue(sql.contains("GRANT SELECT(cell_id,staff_id,user_ref) ON medicuria_signin.credentials"));
  assertFalse(Pattern.compile("GRANT[^;]*(reason|_hash)",Pattern.CASE_INSENSITIVE).matcher(sql).find());
  String view=sql.substring(sql.indexOf("CREATE OR REPLACE VIEW"),sql.indexOf(" FROM medicuria_signin.audit a"));
  assertFalse(view.contains("reason")||view.contains("staff_id"),"the feed carries neither");
 }
 @Test void extraGrantsFollowTheGeneratedOnes()throws Exception{
  var hr=sources().sources().stream().filter(s->s.key().equals("m24.hr")).findFirst().orElseThrow();
  String sql=RelayMain.authority(Path.of("config"),hr);
  assertTrue(sql.startsWith(Registry.authoritySql(hr,"medicuria_audit_relay_reader")));
  assertTrue(sql.contains("ON medicuria_hr.staff TO medicuria_audit_relay_reader"));
  assertFalse(Pattern.compile("GRANT[^;]*(name|reason|email|phone)").matcher(sql).find(),"no name of a member of staff");
 }
 @Test void rejectsMappingsThatCouldInjectSql(){
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t; DROP TABLE x","id","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a.b","c.d")));
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t","id\"","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a.b","c.d")));
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t","id","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a'b","c.d")));
 }
 @Test void theActionOfASettingChangeNamesTheSetting(){
  var reg=sources().sources();
  var ops=reg.stream().filter(s->s.key().equals("ops.facility-settings")).findFirst().orElseThrow();
  var hr=reg.stream().filter(s->s.key().equals("m24.hr")).findFirst().orElseThrow();
  assertEquals("t.module_id::text||'_'||t.setting_key::text",ops.setting().sql());
  assertEquals("CASE WHEN t.aggregate_type='SETTING' THEN t.details->>'key' END",hr.setting().sql());
  assertEquals("SETTING_CHANGE__M22_EXPIRY_WARNING_DAYS",Evidence.action(Evidence.settingAction(ops,ops.fixedAction(),"M22_expiry_warning_days")));
  assertEquals("SETTING_PROPOSE__MIN_REST_HOURS",Evidence.action(Evidence.settingAction(hr,"PROPOSE","min_rest_hours")));
  // Any other row of the same source keeps its own action, and the longest key still gives a code M34 takes.
  assertEquals("STAFF_CREATE",Evidence.settingAction(hr,"STAFF_CREATE",null));
  assertEquals(64,Evidence.action(Evidence.settingAction(ops,ops.fixedAction(),"M22_"+"k".repeat(60))).length());
 }
 @Test void rejectsASettingMappingThatCouldInjectSql(){
  assertThrows(IllegalArgumentException.class,()->new Registry.Setting("details","key'",null,null,null,null));
  assertThrows(IllegalArgumentException.class,()->new Registry.Setting("details","key","aggregate_type","X' OR '1'='1",null,null));
  assertThrows(IllegalArgumentException.class,()->new Registry.Setting("details","key","aggregate_type",null,null,null));
 }
 @Test void actionNormalisationMatchesM34AndRefusesUnusableCodes(){
  assertEquals("PATIENT_READ",Evidence.action("patient:read"));
  assertEquals("A_B",Evidence.action("a.b"));
  assertThrows(IllegalArgumentException.class,()->Evidence.action("1x"));
  assertThrows(IllegalArgumentException.class,()->Evidence.action(null));
 }
 @Test void unmappedSourceOutcomeIsRefusedNotAssumedSuccessful(){
  var s=new Registry.Source("a.b","svc","t","id","a","act",null,null,"o","out",Map.of("OK","SUCCESS"),List.of("c","f"),List.of("a.b","c.d"));
  assertEquals("SUCCESS",Evidence.outcome(s,"OK"));
  assertThrows(IllegalArgumentException.class,()->Evidence.outcome(s,"MAYBE"));
 }
 @Test void everyM34ResponseMapsToAStateAndNothingIsDropped(){
  assertEquals(Http.Result.DELIVERED,Http.classify(201,null).result());
  assertEquals(Http.Result.AWAITING_ATTESTATION,Http.classify(409,"audit_attestation_required").result());
  assertEquals(Http.Result.BLOCKED,Http.classify(409,"stale_source_sequence").result());
  assertEquals(Http.Result.BLOCKED,Http.classify(422,"invalid_code").result());
  assertEquals(Http.Result.RETRY,Http.classify(401,null).result());
  assertEquals(Http.Result.RETRY,Http.classify(503,null).result());
 }
 @Test void unconfiguredRelayFailsClosed(){
  assertThrows(IllegalStateException.class,()->new Http.AuditClient(null,s->"t"));
  assertThrows(IllegalStateException.class,()->new Http.ClientCredentials("http://not-tls","c","s","a",java.time.Clock.systemUTC()));
  assertThrows(IllegalArgumentException.class,()->new Evidence.Signer("k",null));
 }
}
