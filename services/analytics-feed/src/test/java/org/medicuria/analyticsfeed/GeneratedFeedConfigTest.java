package org.medicuria.analyticsfeed;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

/**
 * The feed process started with the feed.json that deploy/synthetic/init/secrets.sh writes. The generator's own shell block runs; only its mount
 * points, issuer address and database host are replaced. Generator and reader used to be tested apart, so they could disagree until a stack started.
 */
class GeneratedFeedConfigTest {
 static final Path INIT=Path.of("..","..","deploy","synthetic","init");
 static final String START="# The analytics worker obtains its own short-lived facility credential",END="} > \"$OUT/analytics-feed/feed.json\"\n";
 static final String CELL=AnalyticsFeedHttpIntegrationTest.CELL.toString(),FACILITY=AnalyticsFeedHttpIntegrationTest.FAC.toString(),PW=AnalyticsFeedHttpIntegrationTest.FEED_PW;
 @TempDir Path out;
 record Run(int exit,String stdout,String stderr){}

 static String sh(Path p){return p.toAbsolutePath().normalize().toString().replace('\\','/');}
 /** Returns feed.json exactly as generated, with the files it names beside it. */
 String generate(String issuer)throws Exception{
  String s=Files.readString(INIT.resolve("secrets.sh")).replace("\r\n","\n");
  int a=s.indexOf(START),b=s.indexOf(END);
  assertTrue(a>=0&&b>a,"secrets.sh no longer holds the feed.json generator this test runs");
  String block=s.substring(a,b+END.length());
  assertTrue(block.contains("/run/medicuria/")&&block.contains("/services/analytics-feed/config/feed-sources.json"),"mount points moved");
  String script="""
   set -eu
   OUT='%s'; ISSUER='%s'; CELL='%s'; FACILITY='%s'; ANALYTICS_FEED_SECRET='synthetic-client-secret'; FEED_READER_PW='%s'
   pw_for() { printf '%%s' "$FEED_READER_PW"; }
   uuid() { od -An -N16 -tx1 /dev/urandom | tr -d ' \\n' | sed -E 's/^(.{8})(.{4})(.{4})(.{4})/\\1-\\2-\\3-\\4-/'; }
   . '%s'
   """.formatted(sh(out),issuer,CELL,FACILITY,PW,sh(INIT.resolve("source-db.sh")))
   +block.replace("/services/analytics-feed/","./").replace("/run/medicuria/",sh(out.resolve("analytics-feed"))+"/");
  Path file=out.resolve("generate.sh");Files.writeString(file,script);
  Run r=exec(new ProcessBuilder(System.getenv().getOrDefault("SH","sh"),sh(file)));
  assertEquals(0,r.exit(),r.stderr());
  return Files.readString(out.resolve("analytics-feed/feed.json"));
 }
 Run exec(ProcessBuilder b)throws Exception{
  Path o=Files.createTempFile(out,"out",""),e=Files.createTempFile(out,"err","");
  Process p=b.redirectOutput(o.toFile()).redirectError(e.toFile()).start();
  // With no database answering, each source waits its pool's 10 seconds in turn, and there are more than 20 sources.
  if(!p.waitFor(420,TimeUnit.SECONDS)){p.destroyForcibly().waitFor();fail("process did not finish: "+Files.readString(e));}
  return new Run(p.exitValue(),Files.readString(o),Files.readString(e));
 }
 /** A separate JVM through the image's own entry point, so each call is a worker restart. */
 Run feed(String json,String mode)throws Exception{
  Path cfg=out.resolve("feed-under-test.json");Files.writeString(cfg,json);
  var b=new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","java").toString(),"-Xmx96m","-cp",System.getProperty("java.class.path"),FeedMain.class.getName(),mode);
  b.environment().put("MEDICURIA_ANALYTICS_FEED_CONFIG",cfg.toString());
  b.environment().put("MEDICURIA_ANALYTICS_FEED_SOURCES",Path.of("config","feed-sources.json").toString());
  return exec(b);
 }

 @Test void theReaderAcceptsWhatTheGeneratorWrites()throws Exception{
  String json=generate("https://oidc-synthetic.test");
  var sources=Feed.loadSources(Path.of("config","feed-sources.json"));
  for(var s:sources)assertTrue(json.contains("\"key\":\""+s.key()+"\""),s.key());
  // No database answers here: the process must get past its configuration and report each source, not stop with 78.
  Run r=feed(json.replace("//postgres:5432/","//127.0.0.1:1/"),"run-once");
  assertEquals(0,r.exit(),r.stderr());
  assertTrue(r.stdout().contains("\"failed\":"+sources.size()),r.stdout()+r.stderr());
 }
 @Test void theRetiredBearerFileContractStillStopsTheProcess()throws Exception{
  String json=generate("https://oidc-synthetic.test").replaceFirst("\"token\":\\{[^}]*}","\"token\":{\"bearerFile\":\"/feed-token/facility\"}");
  Run r=feed(json,"run-once");
  assertEquals(78,r.exit());assertTrue(r.stderr().contains("feed_config_missing_endpoint"),r.stderr());
 }
 /** Real analytics-core and PostgreSQL. The generated file is used as it is: the worker gets the source id and credential from M28. */
 @Test void aLateIssuerDelaysDeliveryAndEachRestartIsAcknowledgedOnce()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_ANALYTICS_FEED_PG_TEST")));
  var it=new AnalyticsFeedHttpIntegrationTest();var available=new AtomicBoolean();
  HttpServer issuer=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  issuer.createContext("/token",x->{
   String form=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);
   String basic="Basic "+Base64.getEncoder().encodeToString("medicuria-synthetic-analytics-feed:synthetic-client-secret".getBytes(StandardCharsets.UTF_8));
   boolean ok=available.get()&&basic.equals(x.getRequestHeaders().getFirst("Authorization"))&&form.contains("audience=medicuria-synthetic-analytics")&&form.contains("medicuria_facility="+FACILITY);
   String body="{}";
   try{if(ok)body="{\"access_token\":\""+it.token(AnalyticsFeedHttpIntegrationTest.FEED,AnalyticsFeedHttpIntegrationTest.FAC,"m28:ingest")+"\",\"expires_in\":600}";}
   catch(Exception e){throw new java.io.IOException(e);}
   byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(ok?200:503,b.length);x.getResponseBody().write(b);x.close();
  });
  issuer.start();
  try{
   it.start();it.schema();
   it.register(true);String key=it.source.key();
   String json=generate("http://127.0.0.1:"+issuer.getAddress().getPort())
    .replaceAll("jdbc:postgresql://postgres:5432/[a-z_]+",Matcher.quoteReplacement(AnalyticsFeedHttpIntegrationTest.url()))
    .replace("http://analytics-core:8098",it.base);
   assertFalse(json.contains("analyticsSourceId"),"M28 issues the id and the worker asks for it");
   it.outbox(AnalyticsFeedHttpIntegrationTest.FAC,"m32.directive.CREATE");
   Run late=feed(json,"run-once");
   assertEquals(0,late.exit(),late.stderr());assertEquals(0,it.facts(),"nothing is delivered without a token");
   available.set(true);
   Run first=feed(json,"run-once");
   assertTrue(first.stdout().contains("\"sent\":1"),first.stdout()+first.stderr());it.assertDeliveredOnce(1);
   it.outbox(AnalyticsFeedHttpIntegrationTest.FAC,"m32.directive.CREATE");
   Run restarted=feed(json,"run-once");
   assertEquals(0,restarted.exit(),restarted.stderr());it.assertDeliveredOnce(2);
   assertEquals(1,it.count("SELECT count(*) FROM medicuria_analytics_feed.cursors WHERE source_key='"+key+"' AND last_error IS NULL AND last_success_at IS NOT NULL"),"the acknowledged pass is durable");
  }finally{issuer.stop(0);it.stop();}
 }
}
