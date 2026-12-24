package org.medicuria.portal;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.portal.Rules.Problem;

/**
 * M32 consent check before a document or result is released to the patient portal (drawing 21, Release to patient).
 * portal-core reads privacy-core GET /api/v1/privacy/authorization/evaluate?subject=&purpose=&recipient=&operation=
 * (contracts/openapi/medicuria-m32-privacy-v1.yaml, evaluateConsent) with a short-lived service token for the one facility; the service
 * client needs m32:policy_evaluate, and m32:case_create for a patient's request for a copy of the record (RecordCopyRequests). Connection: MEDICURIA_PORTAL_PRIVACY_BASE_URL, _TOKEN_ENDPOINT, _CLIENT_ID, _CLIENT_SECRET, _AUDIENCE
 * (all or none). The directive codes asked for are installation settings: MEDICURIA_PORTAL_RELEASE_CONSENT_PURPOSE (default PATIENT_ACCESS),
 * _RECIPIENT (default PATIENT_PORTAL), _OPERATION (default RELEASE).
 * Fails closed: without a connection, on any error, timeout or unexpected answer the release request is refused
 * (consent_check_unavailable); when privacy-core answers allowed=false it is refused with consent_not_given. Nothing is guessed.
 * Called before the portal database transaction opens.
 */
public final class PrivacyReleaseConsent implements PatientPorts.ReleaseConsentSource {
 private static final List<String> KEYS=List.of("BASE_URL","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET","AUDIENCE");
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private static final String CODE="[A-Z][A-Z0-9_]{1,63}";
 private record Scope(UUID cell,UUID facility){}
 private record Token(String value,Instant renewAt){}
 private final Map<String,String> connection;private final Clock clock;private final HttpClient http;
 private final String purpose,recipient,operation;
 private final Map<Scope,Token> tokens=new ConcurrentHashMap<>();

 PrivacyReleaseConsent(Map<String,String> connection,Clock clock,HttpClient http,String purpose,String recipient,String operation){
  this.connection=connection;this.clock=clock;this.http=http;this.purpose=purpose;this.recipient=recipient;this.operation=operation;
 }
 /** Empty when no connection is configured; refuses to start when it is only partly configured, not https, or a code is malformed. */
 public static Optional<PrivacyReleaseConsent> from(Map<String,String> env,Clock clock){
  Map<String,String> c=new HashMap<>();
  for(String k:KEYS){String v=env.get("MEDICURIA_PORTAL_PRIVACY_"+k);if(v!=null&&!v.isBlank())c.put(k,v.strip());}
  if(c.isEmpty())return Optional.empty();
  if(c.size()!=KEYS.size()||!https(c.get("BASE_URL"))||!https(c.get("TOKEN_ENDPOINT")))throw new IllegalStateException("privacy_connection_invalid");
  String p=code(env,"PURPOSE","PATIENT_ACCESS"),r=code(env,"RECIPIENT","PATIENT_PORTAL"),o=code(env,"OPERATION","RELEASE");
  return Optional.of(new PrivacyReleaseConsent(Map.copyOf(c),clock,
   HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build(),p,r,o));
 }
 private static String code(Map<String,String> env,String key,String fallback){
  String v=env.getOrDefault("MEDICURIA_PORTAL_RELEASE_CONSENT_"+key,fallback).strip();
  if(!v.matches(CODE))throw new IllegalStateException("release_consent_code_invalid");
  return v;
 }
 private static boolean https(String url){
  URI u=URI.create(url);
  return u.getHost()!=null&&u.getRawUserInfo()==null&&("https".equals(u.getScheme())||"http".equals(u.getScheme())&&"127.0.0.1".equals(u.getHost()));
 }
 /** Refuses unless the privacy service says that this use of the patient's data is allowed. No answer or a broken answer also refuses. */
 @Override public void require(UUID cell,UUID facility,UUID subject){
  if(cell==null||facility==null||subject==null)throw new Problem("consent_check_unavailable");
  boolean allowed;
  try{allowed=read(new Scope(cell,facility),subject);}
  catch(InterruptedException e){Thread.currentThread().interrupt();throw new Problem("consent_check_unavailable");}
  catch(IOException|RuntimeException e){throw new Problem("consent_check_unavailable");}
  if(!allowed)throw new Problem("consent_not_given");
 }
 /** Asks the privacy service for the decision on this patient, purpose, recipient and operation. */
 private boolean read(Scope s,UUID subject)throws IOException,InterruptedException{
  Instant now=clock.instant();
  String url=connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/privacy/authorization/evaluate?subject="+subject
   +"&purpose="+q(purpose)+"&recipient="+q(recipient)+"&operation="+q(operation);
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(3))
   .header("Authorization","Bearer "+token(s,now)).header("Accept","application/json").header("Cache-Control","no-store").GET().build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),4096));
  if(r.statusCode()==401)tokens.remove(s);
  if(r.statusCode()!=200)throw new IOException("privacy_status");
  return parse(r.body());
 }
 /** Opens the ACCESS case of one request for a copy; the request id is the idempotency key, so asking again returns the same case. */
 UUID openCopyCase(UUID cell,UUID facility,UUID subject,UUID requestId)throws IOException,InterruptedException{
  Scope s=new Scope(cell,facility);
  Map<String,Object> body=Map.of("subjectRef",subject.toString(),"category","ACCESS","reason","COPY_ASKED_ON_THE_PATIENT_PORTAL");
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/privacy/cases")).timeout(Duration.ofSeconds(5))
   .header("Authorization","Bearer "+token(s,clock.instant())).header("Content-Type","application/json").header("Accept","application/json")
   .header("Idempotency-Key",requestId.toString()).POST(HttpRequest.BodyPublishers.ofByteArray(JSON.writeValueAsBytes(body))).build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),4096));
  if(r.statusCode()==401||r.statusCode()==403)tokens.remove(s);
  if(r.statusCode()!=201)throw new IOException("privacy_status");
  JsonNode n=JSON.readTree(r.body());
  if(n==null||!n.hasNonNull("id"))throw new IOException("privacy_answer");
  return UUID.fromString(n.get("id").asString());
 }
 /** Only a literal boolean "allowed" is accepted; anything else is an unexpected answer (fails closed). */
 static boolean parse(byte[] body){
  JsonNode n=JSON.readTree(body);
  JsonNode a=n==null?null:n.get("allowed");
  if(a==null||!a.isBoolean())throw new IllegalArgumentException("privacy_answer");
  return a.booleanValue();
 }
 private static String q(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /** The service token for this hospital, kept until one minute before it ends. */
 private String token(Scope s,Instant now)throws IOException,InterruptedException{
  Token t=tokens.get(s);
  if(t!=null&&now.isBefore(t.renewAt()))return t.value();
  HttpResponse<byte[]> r=http.send(HttpRequest.newBuilder(URI.create(connection.get("TOKEN_ENDPOINT"))).timeout(Duration.ofSeconds(3)).header("Content-Type","application/x-www-form-urlencoded")
   .header("Authorization","Basic "+Base64.getEncoder().encodeToString((q(connection.get("CLIENT_ID"))+":"+q(connection.get("CLIENT_SECRET"))).getBytes(StandardCharsets.UTF_8)))
   .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+q(connection.get("AUDIENCE"))+"&medicuria_cell="+s.cell()+"&medicuria_facility="+s.facility())).build(),
   HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),16384));
  if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
  JsonNode n=JSON.readTree(r.body());
  if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
  long life=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
  Token fresh=new Token(n.get("access_token").asString(),now.plusSeconds(Math.max(0,life-60)));
  tokens.put(s,fresh);
  return fresh.value();
 }

 /** Always made: without a configured connection the source refuses every release (fail closed). */
 @Configuration(proxyBeanMethods=false)
 public static class Wiring {
  @Bean PatientPorts.ReleaseConsentSource privacyReleaseConsent(Clock clock){
   return from(System.getenv(),clock).<PatientPorts.ReleaseConsentSource>map(x->x).orElse(PatientPorts.ReleaseConsentSource.UNAVAILABLE);
  }
 }
}
