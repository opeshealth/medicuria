package org.medicuria.portal;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.LongSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Has the hospital switched the patient portal (M18) off? Staff lose their m18 rights at the sign-in issuer; a patient's token carries no module right,
 * so the portal itself asks the sign-in service (GET /internal/modules-off, contracts/openapi/medicuria-staff-signin-v1.yaml) and closes the way
 * m18.portalOpen closes it (PatientStore.touchSession). The answer is kept for a few seconds. When it cannot be read, the last known one stays; before
 * the first one the module counts as on.
 * Deployment values, both or none: MEDICURIA_PORTAL_SIGNIN_ORIGIN (for example http://staff-signin:8095) and MEDICURIA_PORTAL_SIGNIN_SECRET_FILE.
 */
public final class PortalModuleSwitch {
 /** The question PatientStore asks. Without a connection the module counts as on. */
 @FunctionalInterface public interface Source {
  boolean off();
  Source NOT_CONNECTED=()->false;
 }
 private static final Logger LOG=LoggerFactory.getLogger(PortalModuleSwitch.class);
 private static final String MODULE="M18";
 private static final long KEEP_NANOS=Duration.ofSeconds(5).toNanos();
 private static final int MAX_BODY=65536;
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private final URI list;private final Path secret;private final HttpClient http;private final LongSupplier nanos;
 private final ReentrantLock asking=new ReentrantLock();
 private volatile boolean off,asked,silent;private volatile long askedAt;

 PortalModuleSwitch(URI origin,Path secret,HttpClient http,LongSupplier nanos){this.list=origin.resolve("/internal/modules-off");this.secret=secret;this.http=http;this.nanos=nanos;}
 /** Empty when no connection is configured; refuses to start when it is only partly configured. */
 static Optional<PortalModuleSwitch> from(Map<String,String> env,LongSupplier nanos){
  String origin=env.getOrDefault("MEDICURIA_PORTAL_SIGNIN_ORIGIN","").strip(),file=env.getOrDefault("MEDICURIA_PORTAL_SIGNIN_SECRET_FILE","").strip();
  if(origin.isEmpty()&&file.isEmpty())return Optional.empty();
  if(file.isEmpty()||!origin.matches("https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?"))throw new IllegalStateException("portal_signin_connection_invalid");
  return Optional.of(new PortalModuleSwitch(URI.create(origin),Path.of(file),
   HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build(),nanos));
 }
 private boolean fresh(){return asked&&nanos.getAsLong()-askedAt<KEEP_NANOS;}
 /** The state in force. One request asks for all; the others go on with the last known answer, and wait only for the very first one. */
 boolean off(){
  if(fresh())return off;
  if(asked){if(!asking.tryLock())return off;}else asking.lock();
  try{if(!fresh())ask();return off;}finally{asking.unlock();}
 }
 /** One read. Anything but a complete list changes nothing, and is logged once until the list can be read again. */
 private void ask(){
  try{
   HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(list).timeout(Duration.ofSeconds(2)).header("Accept","application/json")
    .header("Authorization","Bearer "+Files.readString(secret,StandardCharsets.UTF_8).strip()).GET().build(),
    HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),MAX_BODY));
   if(r.statusCode()!=200)throw new IOException("status_"+r.statusCode());
   off=listed(r.body());silent=false;
  }catch(InterruptedException e){Thread.currentThread().interrupt();}
  catch(IOException|RuntimeException e){
   if(!silent)LOG.warn("the list of switched-off modules could not be read from the sign-in service, the last known state stays: {}",e.getClass().getSimpleName());
   silent=true;
  }
  askedAt=nanos.getAsLong();asked=true;
 }
 /** Is the portal in the list? Half a list is refused, so it never opens or closes anything. */
 static boolean listed(byte[] body){
  JsonNode n=JSON.readTree(body),ids=n==null?null:n.get("off");
  if(ids==null||!ids.isArray()||!n.hasNonNull("version"))throw new IllegalArgumentException("modules_off_answer");
  boolean found=false;
  for(JsonNode id:ids){if(!id.isString())throw new IllegalArgumentException("modules_off_answer");found|=MODULE.equals(id.asString());}
  return found;
 }

 @Configuration(proxyBeanMethods=false)
 public static class Wiring {
  @Bean Source portalModuleSwitch(){return from(System.getenv(),System::nanoTime).<Source>map(s->s::off).orElse(Source.NOT_CONNECTED);}
 }
}
