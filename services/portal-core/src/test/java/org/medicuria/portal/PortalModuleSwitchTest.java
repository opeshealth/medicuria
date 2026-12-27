package org.medicuria.portal;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

/** The portal follows the hospital's switch of M18, and keeps the last known state while the sign-in service is silent. Needs no database. */
class PortalModuleSwitchTest {
 private static final String ON="{\"version\":4,\"off\":[\"M08\"],\"prefixes\":{},\"kept\":{}}",OFF="{\"version\":3,\"off\":[\"M08\",\"M18\"],\"prefixes\":{},\"kept\":{}}";
 @TempDir Path dir;
 private HttpServer server;private PortalModuleSwitch portal;
 private volatile int status=200;private volatile String body=ON;private volatile String caller;
 private final AtomicInteger reads=new AtomicInteger();private final AtomicLong nanos=new AtomicLong();
 @BeforeEach void start()throws Exception{
  Path secret=Files.writeString(dir.resolve("secret"),"test-only-secret\n");
  server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  server.createContext("/internal/modules-off",x->{
   reads.incrementAndGet();caller=x.getRequestHeaders().getFirst("Authorization");
   byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();});
  server.start();
  portal=PortalModuleSwitch.from(Map.of("MEDICURIA_PORTAL_SIGNIN_ORIGIN","http://127.0.0.1:"+server.getAddress().getPort(),
   "MEDICURIA_PORTAL_SIGNIN_SECRET_FILE",secret.toString()),nanos::get).orElseThrow();
 }
 @AfterEach void stop(){server.stop(0);}
 private void later(){nanos.addAndGet(6_000_000_000L);}
 @Test void followsTheSwitchWithinSecondsAndAsksOncePerFewSeconds(){
  assertFalse(portal.off());assertEquals("Bearer test-only-secret",caller);
  body=OFF;
  assertFalse(portal.off());assertEquals(1,reads.get());
  later();assertTrue(portal.off());
  body=ON;later();assertFalse(portal.off());
 }
 @Test void aListThatCannotBeReadKeepsTheLastKnownState(){
  body=OFF;assertTrue(portal.off());
  status=503;body="{\"error\":\"unavailable\"}";later();assertTrue(portal.off());
  status=200;body="{\"version\":5}";later();assertTrue(portal.off());
  server.stop(0);later();assertTrue(portal.off());
 }
 @Test void beforeTheFirstAnswerThePortalCountsAsOn(){
  status=503;assertFalse(portal.off());
  status=200;body=OFF;later();assertTrue(portal.off());
 }
 @Test void noConnectionMeansNoSwitchAndAPartialOneRefusesToStart(){
  assertTrue(PortalModuleSwitch.from(Map.of(),nanos::get).isEmpty());
  assertThrows(IllegalStateException.class,()->PortalModuleSwitch.from(Map.of("MEDICURIA_PORTAL_SIGNIN_ORIGIN","http://staff-signin:8095"),nanos::get));
  assertThrows(IllegalStateException.class,()->PortalModuleSwitch.from(Map.of("MEDICURIA_PORTAL_SIGNIN_SECRET_FILE","x"),nanos::get));
  assertThrows(IllegalStateException.class,()->PortalModuleSwitch.from(Map.of("MEDICURIA_PORTAL_SIGNIN_ORIGIN","http://u:p@staff-signin","MEDICURIA_PORTAL_SIGNIN_SECRET_FILE","x"),nanos::get));
 }
}
