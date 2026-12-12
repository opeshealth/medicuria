package org.medicuria.parity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.parity.ParityCorpus.Case;
import org.medicuria.parity.ParityCorpus.Probe;
import org.medicuria.parity.ParityCorpus.Reply;

/**
 * Sends the raw corpus to the JDK web server and to the Spring Boot host in the same run and compares the answers
 * (docs/engineering/clinical-core-spring-boot-migration.md, section 4). No database: see {@link ParityCorpus}.
 *
 * <p>Compared exactly whenever a handler answered on both runtimes: status, body bytes and the listed headers; of {@code X-Request-ID} only that it is
 * present and server-made. A request that a web server answered by itself, on either runtime, is not compared: the pair is printed for the reviewer and
 * the test only requires that both runtimes refused it, that is, on neither did a handler let it through.
 */
final class RuntimeParityIT {
 /** Section 4: the eight headers of ClinicalResponse, Content-Length, the two test-stack headers, Allow, Set-Cookie, Location. */
 private static final List<String> COMPARED=List.of("content-type","cache-control","pragma","x-content-type-options","referrer-policy",
  "content-security-policy","cross-origin-resource-policy","content-length",ParityCorpus.SYNTHETIC_HEADER.toLowerCase(java.util.Locale.ROOT),
  ParityCorpus.MODE_HEADER.toLowerCase(java.util.Locale.ROOT),"allow","set-cookie","location");
 private static final String REQUEST_ID="x-request-id",UUID_SHAPE="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

 private static ClinicalTestServer jdk,spring;
 private static final Probe jdkProbe=new Probe(),springProbe=new Probe();

 @BeforeAll static void start()throws IOException{
  jdk=ClinicalTestServer.start(ClinicalTestServer.Runtime.JDK,ParityCorpus.contexts(jdkProbe));
  spring=ClinicalTestServer.start(ClinicalTestServer.Runtime.SPRING,ParityCorpus.contexts(springProbe));
 }
 @AfterAll static void stop(){
  if(jdk!=null)jdk.close();
  if(spring!=null)spring.close();
 }

 /** One answer, and whether a handler saw the request and whether it passed every check. */
 private record Seen(Reply reply,boolean handled,boolean accepted){
  /** Refused: no handler let it through. Either the web server answered by itself, or the handler answered 4xx or 5xx, or nothing was answered. */
  boolean refused(){return !accepted&&(!handled||reply.status()==-1||reply.status()>=400);}
  String describe(){return (handled?"handler: ":"web server: ")+reply.describe();}
 }
 private static Seen exchange(ClinicalTestServer server,Probe probe,Case c)throws IOException{
  int handled=probe.handled.get(),accepted=probe.accepted.get();
  Reply reply=ParityCorpus.send(server.port(),c);
  return new Seen(reply,probe.handled.get()>handled,probe.accepted.get()>accepted);
 }

 /**
  * Requests HTTP/1.1 says a server must answer 400 (RFC 9112, section 3.2: no Host, or more than one). Tomcat does. The JDK server on
  * Java 25 hands them to the handler, which then treats them as any other request. Named one by one: any other request that only one
  * runtime refuses still fails this test. No caller of this service sends such a request (the web application and the peer services
  * use HTTP clients that always send exactly one Host).
  */
 private static final java.util.Set<String> REFUSED_BY_TOMCAT_AS_HTTP_REQUIRES=java.util.Set.of("triage command: no Host header","triage command: Host twice");

 @Test void everyRequestOfTheCorpusGetsTheSameAnswerFromBothRuntimes()throws IOException{
  List<String> blocking=new ArrayList<>(),answeredByAWebServer=new ArrayList<>(),noted=new ArrayList<>(),stricter=new ArrayList<>();
  int compared=0;
  for(Case c:ParityCorpus.cases()){
   Seen j=exchange(jdk,jdkProbe,c),s=exchange(spring,springProbe,c);
   if(j.reply().status()==-2||s.reply().status()==-2){
    blocking.add(c.name()+": no answer in time. JDK "+j.describe()+" | Spring "+s.describe());
    continue;
   }
   if(c.expected()!=0&&j.handled()&&j.reply().status()!=c.expected())
    blocking.add(c.name()+": the corpus expects "+c.expected()+" from the handler, the JDK runtime gave "+j.describe());
   if(j.handled()&&s.handled()){
    compared++;
    for(String difference:differences(j,s))blocking.add(c.name()+": "+difference+". JDK "+j.describe()+" | Spring "+s.describe());
    if(j.reply().interim()!=s.reply().interim())
     noted.add(c.name()+": 100 Continue before the answer on "+(j.reply().interim()?"the JDK runtime only":"the Spring runtime only"));
   }else{
    answeredByAWebServer.add(c.name()+"\n      JDK    "+j.describe()+"\n      Spring "+s.describe());
    if(REFUSED_BY_TOMCAT_AS_HTTP_REQUIRES.contains(c.name())){
     stricter.add(c.name()+"\n      JDK    "+j.describe()+"\n      Spring "+s.describe());
     if(s.handled()||s.accepted()||s.reply().status()!=400)blocking.add(c.name()+": the Spring runtime must answer 400 before any handler. Spring "+s.describe());
    }else if(!j.refused()||!s.refused())blocking.add(c.name()+": refused by one runtime, not by the other. JDK "+j.describe()+" | Spring "+s.describe());
   }
  }
  System.out.println("[parity] "+ParityCorpus.cases().size()+" requests sent to both runtimes; "+compared+" answered by a handler on both and compared exactly.");
  print("answered by a web server before any handler on at least one runtime (not compared; both must refuse; for the reviewer to sign)",answeredByAWebServer);
  print("refused by the Spring runtime only, as HTTP/1.1 requires (the JDK server on Java 25 passes them to the handler; for the reviewer to sign)",stricter);
  print("differences outside the comparison",noted);
  print("BLOCKING differences",blocking);
  assertTrue(compared>=100,"the corpus must reach the handlers on both runtimes, compared only "+compared);
  assertTrue(blocking.isEmpty(),blocking.size()+" blocking difference(s) between the runtimes:\n"+String.join("\n",blocking));
 }

 private static List<String> differences(Seen j,Seen s){
  List<String> d=new ArrayList<>();
  Reply a=j.reply(),b=s.reply();
  if(a.status()!=b.status())d.add("status "+a.status()+" against "+b.status());
  if(j.accepted()!=s.accepted())d.add("passed every check on one runtime only");
  if(a.truncated()!=b.truncated())d.add("answer cut short on one runtime only");
  if(!Arrays.equals(a.body(),b.body()))d.add("body differs ("+a.body().length+" bytes against "+b.body().length+")");
  for(String name:COMPARED){
   List<String> left=a.headers().getOrDefault(name,List.of()),right=b.headers().getOrDefault(name,List.of());
   if(!left.equals(right))d.add("header "+name+" "+left+" against "+right);
  }
  List<String> left=a.headers().getOrDefault(REQUEST_ID,List.of()),right=b.headers().getOrDefault(REQUEST_ID,List.of());
  if(left.size()!=right.size()||!left.stream().allMatch(v->v.matches(UUID_SHAPE))||!right.stream().allMatch(v->v.matches(UUID_SHAPE)))
   d.add("header "+REQUEST_ID+" "+left+" against "+right);
  return d;
 }
 private static void print(String title,List<String> lines){
  System.out.println("[parity] "+title+": "+lines.size());
  for(String line:lines)System.out.println("[parity]   - "+line);
 }

 /** The JDK server answers a path under no context by itself; on the Spring runtime the prefix router gives the same answer. */
 @Test void aPathUnderNoPrefixGetsTheSameNotFoundFromBothRuntimes()throws IOException{
  for(String method:List.of("GET","POST")){
   Case c=new ParityCorpus.Request(method,"/nowhere").named("no prefix",404);
   Seen j=exchange(jdk,jdkProbe,c),s=exchange(spring,springProbe,c);
   assertEquals(404,j.reply().status());
   assertEquals(404,s.reply().status());
   assertEquals(new String(j.reply().body(),StandardCharsets.ISO_8859_1),new String(s.reply().body(),StandardCharsets.ISO_8859_1));
   assertEquals(j.reply().headers().get("content-type"),s.reply().headers().get("content-type"));
   assertEquals(j.reply().headers().get("content-length"),s.reply().headers().get("content-length"));
   assertTrue(!j.handled()&&!s.handled(),"no clinical handler may see a path under no prefix");
  }
 }

 /** Not parity: where Tomcat's limits are lower than the JDK server's. The Spring runtime must refuse; the pair is printed for the reviewer. */
 @Test void theSpringRuntimeRefusesWhatExceedsItsOwnLimits()throws IOException{
  List<String> pairs=new ArrayList<>();
  for(Case c:ParityCorpus.limits()){
   Seen j=exchange(jdk,jdkProbe,c),s=exchange(spring,springProbe,c);
   pairs.add(c.name()+"\n      JDK    "+j.describe()+"\n      Spring "+s.describe());
   assertTrue(s.refused(),c.name()+": "+s.describe());
  }
  print("limits that differ between the runtimes (for the reviewer to sign)",pairs);
 }

 /** The record file used to compare whole journeys between two runs: one JSON line per request a handler received. */
 @Test void theRecorderWritesOneLinePerRequest(@TempDir Path directory)throws IOException{
  Path file=directory.resolve("http.jsonl");
  String before=System.getProperty(ClinicalTestServer.RECORD_PROPERTY);
  System.setProperty(ClinicalTestServer.RECORD_PROPERTY,file.toString());
  try{
   for(ClinicalTestServer.Runtime runtime:ClinicalTestServer.Runtime.values()){
    try(ClinicalTestServer server=ClinicalTestServer.start(runtime,ParityCorpus.contexts(new Probe()))){
     assertEquals(401,ParityCorpus.send(server.port(),ParityCorpus.command().remove("Authorization").named("recorded",401)).status());
    }
   }
  }finally{
   if(before==null)System.clearProperty(ClinicalTestServer.RECORD_PROPERTY);else System.setProperty(ClinicalTestServer.RECORD_PROPERTY,before);
  }
  List<String> lines=Files.readAllLines(file,StandardCharsets.UTF_8);
  assertEquals(2,lines.size(),"one line per runtime");
  String mask="\"x-request-id\":\""+UUID_SHAPE+"\"";
  assertEquals(lines.get(0).replaceAll(mask,"\"x-request-id\":\"\""),lines.get(1).replaceAll(mask,"\"x-request-id\":\"\""),"the same exchange is recorded the same way on both runtimes");
  String line=lines.get(0);
  for(Map.Entry<String,String> field:Map.of("method","\"POST\"","path","\""+ParityCorpus.COMMANDS+"\"","status","401",
    "requestBody","\"\"","responseBody","\"{\\\"status\\\":401,\\\"code\\\":\\\"authentication_required\\\"}\"").entrySet())
   assertTrue(line.contains("\""+field.getKey()+"\":"+field.getValue()),field.getKey()+" in "+line);
  assertTrue(line.contains("\"responseHeaders\":{")&&line.contains("\"content-type\":\"application/json; charset=utf-8\""),line);
 }
}
