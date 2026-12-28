package org.medicuria.production;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * HTTP adapter for the M32 evaluate endpoint (GET /api/v1/privacy/authorization/evaluate). Only an explicit {@code allowed=true} is a positive answer.
 * Which purpose, recipient and operation apply to a capability is governed policy supplied by the deployment in a file of
 * {@code capability|purpose|recipient|operation} lines; nothing is defaulted, and an unmapped capability is refused without calling M32.
 * A capability may have several lines: they are asked in the order of the file and the first positive answer counts. {@code blocked=true} (the patient
 * refused care access or took the consent back) refuses at once, whatever another line would say; so does a line that cannot be answered.
 * The call authenticates as this service with a client-credentials token for the M32 audience and the actor's own facility.
 */
public final class M32HttpConsentEvidencePort implements ConsentEvidencePort {
 private static final java.util.regex.Pattern TOKEN=java.util.regex.Pattern.compile("\"access_token\"\\s*:\\s*\"([A-Za-z0-9_.~-]{16,8192})\""),EXPIRES=java.util.regex.Pattern.compile("\"expires_in\"\\s*:\\s*([0-9]{1,6})");
 private record Policy(String purpose,String recipient,String operation){}
 private record Cached(String token,Instant until){}
 private final URI base,tokenEndpoint;private final String clientId,clientSecret,audience;private final Map<String,List<Policy>> policy;private final HttpClient http;
 private final Map<UUID,Cached> tokens=new ConcurrentHashMap<>();

 M32HttpConsentEvidencePort(URI base,URI tokenEndpoint,String clientId,String clientSecret,String audience,Map<String,List<Policy>> policy,HttpClient http){
  this.base=base;this.tokenEndpoint=tokenEndpoint;this.clientId=clientId;this.clientSecret=clientSecret;this.audience=audience;this.policy=Map.copyOf(policy);this.http=http;
 }
 private static String encode(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 /** The service token of one facility, kept until shortly before it expires. */
 private String token(UUID facility,Instant now)throws IOException,InterruptedException{
  var c=tokens.get(facility);
  if(c!=null&&c.until().isAfter(now))return c.token();
  String form="grant_type=client_credentials&client_id="+encode(clientId)+"&client_secret="+encode(clientSecret)+"&audience="+encode(audience)+"&medicuria_facility="+encode(facility.toString());
  var response=http.send(HttpRequest.newBuilder(tokenEndpoint).timeout(Duration.ofSeconds(4)).header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.ofByteArray());
  if(response.statusCode()!=200)throw new IOException("m32 token refused");
  // A token can exceed the bounded registry JSON parser's string limit, so its two members are matched exactly.
  String body=new String(response.body(),StandardCharsets.UTF_8);
  var t=TOKEN.matcher(body);var n=EXPIRES.matcher(body);
  if(!t.find()||!n.find())throw new IOException("m32 token malformed");
  long lifetime=Long.parseLong(n.group(1));
  if(lifetime<60)throw new IOException("m32 token too short");
  tokens.put(facility,new Cached(t.group(1),now.plusSeconds(Math.min(lifetime-30,600))));
  return t.group(1);
 }
 private static final Reply REFUSED=new Reply(Optional.empty(),false);
 /** Asks M32. Every failure is an empty answer, which refuses; a positive answer holds for 60 seconds. */
 @Override public Optional<Decision> evaluate(TrustedAccessContext actor,UUID patient,String capability,Instant now){return reply(actor,patient,capability,now).decision();}
 /** The same question. M32 always answers a decision with 200, so another status, no reply or an unreadable one is "unanswered", not a refusal. */
 @Override public Reply reply(TrustedAccessContext actor,UUID patient,String capability,Instant now){
  var lines=policy.get(capability);
  if(lines==null||actor==null||patient==null||now==null)return REFUSED;
  try{
   for(Policy p:lines){
   String query="subject="+patient+"&purpose="+encode(p.purpose())+"&recipient="+encode(p.recipient())+"&operation="+encode(p.operation());
   var request=HttpRequest.newBuilder(base.resolve("/api/v1/privacy/authorization/evaluate?"+query)).timeout(Duration.ofSeconds(4)).header("Accept","application/json").header("Authorization","Bearer "+token(actor.facilityId(),now)).GET().build();
   var response=http.send(request,HttpResponse.BodyHandlers.ofByteArray());
   if(response.statusCode()!=200)return Reply.UNANSWERED;
   var body=PatientRegistryHttpHandler.parse(response.body());
   if(Boolean.TRUE.equals(body.get("blocked")))return REFUSED;
   if(Boolean.TRUE.equals(body.get("allowed")))return new Reply(Optional.of(new Decision(true,true,now.plusSeconds(60))),false);
   }
   return REFUSED;
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Reply.UNANSWERED;}
  catch(IOException|RuntimeException e){return Reply.UNANSWERED;}
 }

 /** Reads the capability lines of the policy file. A wrong or repeated line refuses the whole file. */
 static Map<String,List<Policy>> loadPolicy(Path file)throws IOException{
  Map<String,List<Policy>> out=new HashMap<>();
  for(String raw:Files.readAllLines(file,StandardCharsets.UTF_8)){
   String line=raw.strip();
   if(line.isEmpty()||line.startsWith("#"))continue;
   String[] f=line.split("\\|",-1);
   if(f.length!=4||Arrays.stream(f).anyMatch(String::isBlank))throw new IOException("invalid m32 policy line");
   var line4=new Policy(f[1],f[2],f[3]);var of=out.computeIfAbsent(f[0],k->new ArrayList<>());
   if(of.contains(line4)||of.size()>=4)throw new IOException("invalid m32 policy line");
   of.add(line4);
  }
  return out;
 }
 private static URI https(String value){
  URI u=URI.create(value);
  if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null)throw new IllegalArgumentException("https url required");
  return u;
 }

 /** Selected with MEDICURIA_M32_PROVIDER=m32-http. Every setting is required: a missing one refuses start-up rather than silently allowing or denying. */
 public static final class Factory implements ConsentEvidencePort.Factory {
  @Override public String name(){return "m32-http";}
  /** Builds the port from the environment. Every value is required and redirects are never followed. */
  @Override public ConsentEvidencePort create(Map<String,String> env){
   try{
    var policy=loadPolicy(Path.of(req(env,"MEDICURIA_M32_POLICY_FILE")));
    if(policy.isEmpty())throw new IllegalArgumentException("empty m32 policy");
    return new M32HttpConsentEvidencePort(https(req(env,"MEDICURIA_M32_BASE_URL")),https(req(env,"MEDICURIA_M32_TOKEN_ENDPOINT")),req(env,"MEDICURIA_M32_CLIENT_ID"),
     Files.readString(Path.of(req(env,"MEDICURIA_M32_CLIENT_SECRET_FILE")),StandardCharsets.UTF_8).strip(),req(env,"MEDICURIA_M32_AUDIENCE"),policy,
     HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER).build());
   }catch(IOException e){throw new IllegalArgumentException("m32 configuration unreadable",e);}
  }
  private static String req(Map<String,String> env,String key){String v=env.get(key);if(v==null||v.isBlank())throw new IllegalArgumentException(key);return v;}
 }
}
