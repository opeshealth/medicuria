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
 * The patient portal's link to the one document store (operations-core, contracts/openapi/medicuria-operations-document-store-v1.yaml,
 * owner portal-message). Module to module: the portal's own service client (client credentials for the one facility) calls the
 * operations service; that client's operations workforce grant holds documents:read, documents:attach and documents:patient_portal_read only. The portal checks that
 * the thread is the patient's own BEFORE any call ({@link PatientStore}); the operations service checks permission, facility, size, type
 * and hash. Settings MEDICURIA_PORTAL_DOCUMENTS_BASE_URL, _TOKEN_ENDPOINT, _CLIENT_ID, _CLIENT_SECRET, _AUDIENCE: all or none. Without
 * them the patient's upload answers 503 document_store_not_configured; nothing is kept elsewhere.
 */
public final class PortalDocumentStore implements PortalDocumentPort {
 public record FileBytes(String contentDisposition,byte[] content){}
 private static final List<String> KEYS=List.of("BASE_URL","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET","AUDIENCE");
 private static final Set<String> PASS_THROUGH=Set.of("invalid_document","document_too_large","document_type_refused","content_digest_mismatch",
  "idempotency_collision","not_found","document_integrity_failed","document_store_not_configured","document_store_unavailable");
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private record Scope(UUID cell,UUID facility){}
 private record Token(String value,Instant renewAt){}
 private final Map<String,String> connection;private final Clock clock;private final HttpClient http;
 private final Map<Scope,Token> tokens=new ConcurrentHashMap<>();
 PortalDocumentStore(Map<String,String> connection,Clock clock,HttpClient http){this.connection=connection;this.clock=clock;this.http=http;}

 /** Reads the connection to the document store. No settings means no file exchange; a half-filled connection stops the start-up. */
 public static Optional<PortalDocumentStore> from(Map<String,String> env,Clock clock){
  Map<String,String> c=new HashMap<>();
  for(String k:KEYS){String v=env.get("MEDICURIA_PORTAL_DOCUMENTS_"+k);if(v!=null&&!v.isBlank())c.put(k,v.strip());}
  if(c.isEmpty())return Optional.empty();
  if(c.size()!=KEYS.size()||!allowed(c.get("BASE_URL"))||!allowed(c.get("TOKEN_ENDPOINT")))throw new IllegalStateException("documents_connection_invalid");
  return Optional.of(new PortalDocumentStore(Map.copyOf(c),clock,
   HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build()));
 }
 /** https, or plain http inside the hospital's own compose network (service name, no dots) or loopback. */
 static boolean allowed(String url){
  URI u=URI.create(url);
  if(u.getHost()==null||u.getRawUserInfo()!=null)return false;
  return "https".equals(u.getScheme())||"http".equals(u.getScheme())&&("127.0.0.1".equals(u.getHost())||!u.getHost().contains("."));
 }
 private String base(){return connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/operations/documents";}
 private static String q(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}

 /** Saves one file of a conversation. The command id makes a retry the same stored file. */
 @Override public Map<String,Object> store(UUID cell,UUID facility,UUID thread,UUID commandId,String fileName,String mediaType,String base64,String sha256){
  Map<String,Object> body=new LinkedHashMap<>();
  body.put("commandId",commandId.toString());body.put("owner","portal-message");body.put("subject",thread.toString());
  body.put("fileName",fileName);body.put("mediaType",mediaType);body.put("contentBase64",base64);body.put("contentSha256",sha256);
  return json(send(new Scope(cell,facility),b->b.uri(URI.create(base())).timeout(Duration.ofSeconds(30)).header("Content-Type","application/json")
   .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))),262144));
 }
 @Override public Map<String,Object> list(UUID cell,UUID facility,UUID thread){
  return json(send(new Scope(cell,facility),b->b.uri(URI.create(base()+"?owner=portal-message&subject="+q(thread.toString()))).timeout(Duration.ofSeconds(5)).GET(),1048576));
 }
 @Override public FileBytes file(UUID cell,UUID facility,UUID document){
  var r=send(new Scope(cell,facility),b->b.uri(URI.create(base()+"/"+document+"/file")).timeout(Duration.ofSeconds(30)).GET(),20*1048576);
  return new FileBytes(r.headers().firstValue("Content-Disposition").orElse("attachment"),r.body());
 }
 /** Reads need documents:patient_portal_read for the portal's service client (contracts/openapi/medicuria-m31-portal-documents-v1.yaml). */
 private String archive(){return connection.get("BASE_URL").replaceAll("/+$","")+"/api/v1/operations/M31/portal-documents";}
 @Override public List<Map<String,Object>> signed(UUID cell,UUID facility,UUID subject){
  Object rows=json(send(new Scope(cell,facility),b->b.uri(URI.create(archive()+"?patient="+subject)).timeout(Duration.ofSeconds(5)).GET(),1048576)).get("documents");
  if(!(rows instanceof List<?> list))throw new Problem("document_store_unavailable");
  List<Map<String,Object>> out=new ArrayList<>();
  for(Object r:list)if(r instanceof Map<?,?> m){@SuppressWarnings("unchecked") var row=(Map<String,Object>)m;out.add(row);}
  return out;
 }
 @Override public Map<String,Object> signed(UUID cell,UUID facility,UUID subject,UUID document){
  try{return json(send(new Scope(cell,facility),b->b.uri(URI.create(archive()+"/"+document+"?patient="+subject)).timeout(Duration.ofSeconds(5)).GET(),900000));}
  // "Not found" here is about the page, not about the patient's access: the portal must not sign the patient out for it.
  catch(Problem p){throw "not_found".equals(p.code())?new Problem("document_store_unavailable"):p;}
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> json(HttpResponse<byte[]> r){
  try{return JSON.readValue(r.body(),Map.class);}catch(RuntimeException e){throw new Problem("document_store_unavailable");}
 }
 /** One call to the document store. Only the listed refusal codes reach the patient; anything else becomes "document_store_unavailable". */
 private HttpResponse<byte[]> send(Scope s,java.util.function.Function<HttpRequest.Builder,HttpRequest.Builder> req,long maxBytes){
  try{
   HttpResponse<byte[]> r=http.send(req.apply(HttpRequest.newBuilder()).header("Authorization","Bearer "+token(s,clock.instant()))
    .header("Accept","application/json, application/octet-stream").header("Cache-Control","no-store").build(),
    HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),maxBytes));
   if(r.statusCode()==401)tokens.remove(s);
   if(r.statusCode()==200||r.statusCode()==201)return r;
   String code="document_store_unavailable";
   try{JsonNode n=JSON.readTree(r.body());if(n.hasNonNull("error")&&PASS_THROUGH.contains(n.get("error").asString()))code=n.get("error").asString();}catch(RuntimeException ignored){}
   throw new Problem(code);
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw new Problem("document_store_unavailable");}
  catch(IOException e){throw new Problem("document_store_unavailable");}
 }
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

 @Configuration(proxyBeanMethods=false)
 public static class Wiring {
  @Bean PortalDocumentPort portalDocumentStore(Clock clock){return from(System.getenv(),clock).<PortalDocumentPort>map(x->x).orElse(PortalDocumentPort.UNAVAILABLE);}
 }
}
