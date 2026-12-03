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
 private static final Path SERVICES=Path.of("..");
 private Map<String,String> auditTables()throws Exception{
  Map<String,String> out=new TreeMap<>();
  try(Stream<Path> files=Files.walk(SERVICES)){
   for(Path f:files.filter(p->p.toString().replace('\\','/').contains("/db/migration/")&&p.toString().endsWith(".sql")&&!p.toString().replace('\\','/').contains("/audit-relay/")).toList()){
    Matcher m=TABLE.matcher(Files.readString(f,StandardCharsets.UTF_8));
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
  var tables=auditTables();
  for(var s:sources().sources()){
   String body=tables.get(s.table());assertNotNull(body,s.table());
   for(String c:s.columns())assertTrue(Pattern.compile("(^|[\\s,(])"+c+"\\s",Pattern.MULTILINE).matcher(body).find(),s.table()+"."+c);
  }
 }
 @Test void rejectsMappingsThatCouldInjectSql(){
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t; DROP TABLE x","id","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a.b","c.d")));
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t","id\"","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a.b","c.d")));
  assertThrows(IllegalArgumentException.class,()->new Registry.Source("a.b","svc","t","id","a","act",null,null,"o",null,Map.of(),List.of("c","f"),List.of("a'b","c.d")));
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
