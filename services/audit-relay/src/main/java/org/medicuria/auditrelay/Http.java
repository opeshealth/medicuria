package org.medicuria.auditrelay;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Outbound HTTP: the M34 ingest call and the service token it needs. */
public final class Http {
 private Http(){}
 private static final JsonMapper JSON=JsonMapper.builder().build();

 @FunctionalInterface public interface Tokens{String token(Evidence.Scope scope)throws Exception;}

 public enum Result{DELIVERED,RETRY,AWAITING_ATTESTATION,BLOCKED}
 public record Outcome(Result result,String code){}

 /** Maps every M34 response onto a delivery state. Nothing here drops an event. */
 public static Outcome classify(int status,String error){
  if(status==201||status==200)return new Outcome(Result.DELIVERED,null);
  if(status==409&&"audit_attestation_required".equals(error))return new Outcome(Result.AWAITING_ATTESTATION,"AUDIT_ATTESTATION_REQUIRED");
  if(status==401||status==403)return new Outcome(Result.RETRY,"M34_CREDENTIAL_REJECTED");
  if(status==429||status>=500)return new Outcome(Result.RETRY,"M34_UNAVAILABLE");
  String code=error==null?"HTTP_"+status:error.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_");
  return new Outcome(Result.BLOCKED,code.length()>64?code.substring(0,64):code);
 }

 public static final class AuditClient{
  private final HttpClient http;private final URI ingest,relay;private final Tokens tokens;
  /** Calls the audit service. Redirects are never followed, so the service token stays with the configured host. */
  public AuditClient(String baseUrl,Tokens tokens){
   if(baseUrl==null||!baseUrl.matches("https?://.+"))throw new IllegalStateException("relay_audit_endpoint_not_configured");
   this.http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
   this.ingest=URI.create(baseUrl.replaceAll("/+$","")+"/api/v1/audit/ingest");
   this.relay=URI.create(baseUrl.replaceAll("/+$","")+"/api/v1/audit/relay/");this.tokens=Objects.requireNonNull(tokens);
  }
  /** Sends one signed event with an idempotency key made from its proof, so a repeat is not recorded twice. No answer means "try again". */
  public Outcome send(Evidence.Scope scope,Evidence.Envelope e,String signatureKeyId,String signature){
   String bearer;
   try{bearer=tokens.token(scope);}catch(InterruptedException x){Thread.currentThread().interrupt();return new Outcome(Result.RETRY,"TOKEN_UNAVAILABLE");}
   catch(Exception x){return new Outcome(Result.RETRY,"TOKEN_UNAVAILABLE");}
   Map<String,Object> body=new LinkedHashMap<>();
   body.put("streamId",e.streamId());body.put("sourceId",e.sourceId());body.put("sourceEventId",e.sourceEventId());
   body.put("sourceActor",e.sourceActor());body.put("subjectRef",e.subjectRef());body.put("sequence",e.sequence());
   body.put("action",e.action());body.put("outcome",e.outcome());body.put("payloadSha256",e.payloadSha256());
   body.put("proofId",e.proofId());body.put("occurredAt",e.occurredAt().toString());
   HttpRequest req=HttpRequest.newBuilder(ingest).timeout(Duration.ofSeconds(10))
    .header("Authorization","Bearer "+bearer).header("Content-Type","application/json")
    .header("Idempotency-Key",Registry.uuid("medicuria-audit-ingest|"+e.proofId()).toString())
    .header("X-Medicuria-Relay-Key-Id",signatureKeyId).header("X-Medicuria-Relay-Signature",signature)
    .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))).build();
   try{
    HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
    return classify(r.statusCode(),errorCode(r.body()));
   }catch(InterruptedException x){Thread.currentThread().interrupt();return new Outcome(Result.RETRY,"M34_UNREACHABLE");}
   catch(IOException x){return new Outcome(Result.RETRY,"M34_UNREACHABLE");}
  }
  /** Sends one report (sources or departments). Null when it was taken, otherwise a code for the log; the next report replaces it. */
  public String report(Evidence.Scope scope,String kind,Map<String,Object> body){
   try{
    HttpRequest req=HttpRequest.newBuilder(relay.resolve(kind)).timeout(Duration.ofSeconds(30))
     .header("Authorization","Bearer "+tokens.token(scope)).header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString())
     .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))).build();
    int status=http.send(req,HttpResponse.BodyHandlers.discarding()).statusCode();
    return status==200?null:"REPORT_REFUSED_"+status;
   }catch(InterruptedException x){Thread.currentThread().interrupt();return "REPORT_NOT_SENT";}
   catch(Exception x){return "REPORT_NOT_SENT";}
  }
  private static String errorCode(String body){
   try{JsonNode n=JSON.readTree(body);return n.has("error")?n.get("error").asString():null;}catch(RuntimeException x){return null;}
  }
 }

 /** OAuth2 client credentials, per scope. M34 needs grants minted for one cell and facility, and the IdP is what scopes them. */
 public static final class ClientCredentials implements Tokens{
  private record Held(String token,Instant renewAt){}
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final URI endpoint;private final String clientId,secret,audience;private final Clock clock;
  private final Map<Evidence.Scope,Held> held=new ConcurrentHashMap<>();
  /** Every value is required and the token address must be https; otherwise the relay does not start. */
  public ClientCredentials(String endpoint,String clientId,String secret,String audience,Clock clock){
   if(endpoint==null||!endpoint.startsWith("https://")||clientId==null||clientId.isBlank()||secret==null||secret.isBlank()||audience==null||audience.isBlank())
    throw new IllegalStateException("relay_token_endpoint_not_configured");
   this.endpoint=URI.create(endpoint);this.clientId=clientId;this.secret=secret;this.audience=audience;this.clock=clock;
  }
  /** One token for each hospital, kept until one minute before it ends. */
  @Override public String token(Evidence.Scope scope)throws Exception{
   Held h=held.get(scope);Instant now=clock.instant();
   if(h!=null&&now.isBefore(h.renewAt()))return h.token();
   String form="grant_type=client_credentials&audience="+enc(audience)+"&medicuria_cell="+scope.cell()+"&medicuria_facility="+scope.facility();
   HttpRequest req=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(10))
    .header("Content-Type","application/x-www-form-urlencoded")
    .header("Authorization","Basic "+Base64.getEncoder().encodeToString((enc(clientId)+":"+enc(secret)).getBytes(StandardCharsets.UTF_8)))
    .POST(HttpRequest.BodyPublishers.ofString(form)).build();
   HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
   JsonNode n=JSON.readTree(r.body());
   if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
   long ttl=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
   held.put(scope,new Held(n.get("access_token").asString(),now.plusSeconds(Math.max(0,ttl-60))));
   return n.get("access_token").asString();
  }
  private static String enc(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
 }
}
