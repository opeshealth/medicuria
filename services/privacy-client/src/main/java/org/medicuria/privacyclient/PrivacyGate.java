package org.medicuria.privacyclient;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Enforces M32 authorization/evaluate at a read, disclosure or export path. Only an explicit allowed=true passes.
 * Which purpose, recipient and operation apply to a path is governed policy, supplied by deployment configuration
 * and never defaulted here: an unmapped path is refused.
 */
@FunctionalInterface
public interface PrivacyGate {
 /** path is a stable key such as nutrition.patient.read. Throws {@link Denied} unless M32 allows it. */
 void require(Evaluation evaluation);

 record Evaluation(UUID cell,UUID facility,UUID subject,String path){
  public Evaluation{
   Objects.requireNonNull(cell);Objects.requireNonNull(facility);Objects.requireNonNull(subject);Objects.requireNonNull(path);
  }
 }
 record PathPolicy(String purpose,String recipient,String operation){}

 /** consent_denied: M32 answered no. consent_unavailable and consent_not_configured: no answer, so refused as well. */
 final class Denied extends RuntimeException{
  private final String code;
  public Denied(String code){super(code,null,false,false);this.code=code;}
  public String code(){return code;}
 }

 static PrivacyGate notConfigured(){return e->{throw new Denied("consent_not_configured");};}

 @FunctionalInterface interface Tokens{String token(UUID cell,UUID facility)throws Exception;}

 /**
  * Deployment switch. Enforcement changes care-read and disclosure behaviour and awaits a clinical and legal decision, so it applies
  * only when MEDICURIA_M32_ENFORCEMENT_ENABLED is exactly "true"; otherwise this gate is inert and existing behaviour is unchanged.
  * Once switched on, {@link #fromEnvironment} fails closed.
  */
 static PrivacyGate forDeployment(Map<String,String> env){
  return "true".equals(env.get("MEDICURIA_M32_ENFORCEMENT_ENABLED"))?fromEnvironment(env):e->{};
 }

 /** Any missing setting yields a gate that refuses everything, so a service stays up without disclosing anything. */
 static PrivacyGate fromEnvironment(Map<String,String> env){
  String base=env.get("MEDICURIA_PRIVACY_BASE_URL"),policy=env.get("MEDICURIA_PRIVACY_POLICY_FILE"),endpoint=env.get("MEDICURIA_PRIVACY_TOKEN_ENDPOINT"),
   client=env.get("MEDICURIA_PRIVACY_CLIENT_ID"),secretFile=env.get("MEDICURIA_PRIVACY_CLIENT_SECRET_FILE"),audience=env.get("MEDICURIA_PRIVACY_AUDIENCE");
  if(base==null||policy==null||endpoint==null||client==null||secretFile==null||audience==null)return notConfigured();
  try{
   Map<String,PathPolicy> paths=loadPolicy(Path.of(policy));
   if(paths.isEmpty())return notConfigured();
   return new Http(base,paths,new ClientCredentials(endpoint,client,Files.readString(Path.of(secretFile),StandardCharsets.UTF_8).strip(),audience,Clock.systemUTC()));
  }catch(IOException|RuntimeException e){return notConfigured();}
 }
 static Map<String,PathPolicy> loadPolicy(Path file)throws IOException{
  JsonNode root=JsonMapper.builder().build().readTree(Files.readString(file,StandardCharsets.UTF_8));
  Map<String,PathPolicy> out=new HashMap<>();
  root.properties().forEach(e->out.put(e.getKey(),new PathPolicy(e.getValue().get("purpose").asString(),e.getValue().get("recipient").asString(),e.getValue().get("operation").asString())));
  return Map.copyOf(out);
 }

 final class Http implements PrivacyGate{
  private static final JsonMapper JSON=JsonMapper.builder().build();
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final String base;private final Map<String,PathPolicy> policy;private final Tokens tokens;
  public Http(String baseUrl,Map<String,PathPolicy> policy,Tokens tokens){
   if(baseUrl==null||!baseUrl.matches("https?://.+"))throw new IllegalStateException("privacy_endpoint_not_configured");
   this.base=baseUrl.replaceAll("/+$","");this.policy=Map.copyOf(policy);this.tokens=Objects.requireNonNull(tokens);
  }
  private static String q(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
  /**
   * Asks the privacy service whether this use of the patient's data is allowed. A path without a rule, no answer or an unclear answer counts as a
   * refusal.
   */
  @Override public void require(Evaluation e){
   PathPolicy p=policy.get(e.path());
   if(p==null)throw new Denied("consent_not_configured");
   HttpResponse<String> r;
   try{
    URI uri=URI.create(base+"/api/v1/privacy/authorization/evaluate?subject="+e.subject()+"&purpose="+q(p.purpose())+"&recipient="+q(p.recipient())+"&operation="+q(p.operation()));
    r=http.send(HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(3)).header("Authorization","Bearer "+tokens.token(e.cell(),e.facility())).GET().build(),HttpResponse.BodyHandlers.ofString());
   }catch(InterruptedException x){Thread.currentThread().interrupt();throw new Denied("consent_unavailable");}
   catch(Exception x){throw new Denied("consent_unavailable");}
   if(r.statusCode()!=200)throw new Denied("consent_unavailable");
   JsonNode allowed;
   try{allowed=JSON.readTree(r.body()).get("allowed");}catch(RuntimeException x){throw new Denied("consent_unavailable");}
   if(allowed==null||!allowed.isBoolean())throw new Denied("consent_unavailable");
   if(!allowed.asBoolean())throw new Denied("consent_denied");
  }
 }

 /** OAuth2 client credentials, per cell and facility, because M32 evaluates inside the scope carried by the token. */
 final class ClientCredentials implements Tokens{
  private record Held(String token,Instant renewAt){}
  private static final JsonMapper JSON=JsonMapper.builder().build();
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final URI endpoint;private final String client,secret,audience;private final Clock clock;
  private final Map<String,Held> held=new ConcurrentHashMap<>();
  /** Every value is required and the token address must be https; otherwise the calling service does not start. */
  public ClientCredentials(String endpoint,String client,String secret,String audience,Clock clock){
   if(endpoint==null||!endpoint.startsWith("https://")||client==null||client.isBlank()||secret==null||secret.isBlank()||audience==null||audience.isBlank())
    throw new IllegalStateException("privacy_token_endpoint_not_configured");
   this.endpoint=URI.create(endpoint);this.client=client;this.secret=secret;this.audience=audience;this.clock=clock;
  }
  private static String q(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
  /** One token for each hospital, kept until one minute before it ends. */
  @Override public String token(UUID cell,UUID facility)throws Exception{
   String key=cell+"|"+facility;Held h=held.get(key);Instant now=clock.instant();
   if(h!=null&&now.isBefore(h.renewAt()))return h.token();
   HttpRequest req=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(3)).header("Content-Type","application/x-www-form-urlencoded")
    .header("Authorization","Basic "+Base64.getEncoder().encodeToString((q(client)+":"+q(secret)).getBytes(StandardCharsets.UTF_8)))
    .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+q(audience)+"&medicuria_cell="+cell+"&medicuria_facility="+facility)).build();
   HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
   JsonNode n=JSON.readTree(r.body());
   if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
   long ttl=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
   held.put(key,new Held(n.get("access_token").asString(),now.plusSeconds(Math.max(0,ttl-60))));
   return n.get("access_token").asString();
  }
 }
}
