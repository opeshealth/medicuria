package org.medicuria.integrationmanagement;

import static org.medicuria.integrationmanagement.OutboundPayloads.delivered;
import static org.medicuria.integrationmanagement.OutboundPayloads.permanent;
import static org.medicuria.integrationmanagement.OutboundPayloads.transientFailure;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Delivers one FHIR R4 JSON resource, or a transaction/batch Bundle, over HTTP.
 * Every create is idempotent on retry: a single resource must carry an identifier (sent as If-None-Exist) and every
 * Bundle entry must be a PUT or a conditional POST, otherwise the delivery is refused before any network call.
 * Only a partner-supplied resource location or id counts as an acknowledgement. Redirects are never followed.
 */
public final class FhirR4HttpOutboundAdapter implements OutboundAdapter{
 public static final String CODE="HTTP_FHIR_R4";
 private static final String FHIR_JSON="application/fhir+json; fhirVersion=4.0";
 private static final int MAX_RESPONSE=1<<20;
 private static final Pattern RESOURCE_TYPE=Pattern.compile("[A-Z][A-Za-z]{1,63}");
 private static final Pattern LOCATION=Pattern.compile(
  "([A-Z][A-Za-z]{1,40}/[A-Za-z0-9.-]{1,64}(?:/_history/[A-Za-z0-9.-]{1,16})?)/?$");
 private static final Pattern ID=Pattern.compile("[A-Za-z0-9.-]{1,64}");

 public record Endpoint(String baseUrl,String bearerToken,Integer timeoutMs){}
 private record Target(URI base,String bearer,Duration timeout){}

 private final Map<String,Target> targets;
 private final OutboundPayloadSource source;
 private final HttpClient client;
 private final JsonMapper json=JsonMapper.builder().build();

 /** Checks every address at start-up. Redirects are never followed, so the access token stays with the configured host. */
 public FhirR4HttpOutboundAdapter(Map<String,Endpoint> endpoints,OutboundPayloadSource source,boolean allowLoopbackPlaintext){
  if(source==null)throw new IllegalStateException("m35_payload_source_required");
  if(endpoints==null||endpoints.isEmpty())throw new IllegalStateException("m35_fhir_endpoints_required");
  this.source=source;
  this.targets=endpoints.entrySet().stream().collect(java.util.stream.Collectors.toUnmodifiableMap(
   Map.Entry::getKey,e->target(e.getValue(),allowLoopbackPlaintext)));
  this.client=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
   .connectTimeout(Duration.ofSeconds(10)).build();
 }
 /** One partner's address. It must be https; plain http is allowed only on this machine, for tests. */
 private static Target target(Endpoint e,boolean allowLoopbackPlaintext){
  if(e==null||e.baseUrl()==null||e.bearerToken()==null||e.bearerToken().isBlank())
   throw new IllegalStateException("m35_fhir_endpoint_incomplete");
  if(e.bearerToken().matches(".*[\\r\\n].*"))throw new IllegalStateException("m35_fhir_endpoint_incomplete");
  URI uri=URI.create(e.baseUrl().replaceAll("/+$",""));
  boolean https="https".equals(uri.getScheme());
  boolean localPlain="http".equals(uri.getScheme())&&allowLoopbackPlaintext&&OutboundPayloads.loopback(uri.getHost());
  if(!(https||localPlain)||uri.getHost()==null||uri.getRawUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null)
   throw new IllegalStateException("m35_fhir_endpoint_insecure");
  int timeout=e.timeoutMs()==null?15000:e.timeoutMs();
  if(timeout<1||timeout>120000)throw new IllegalStateException("m35_fhir_timeout_invalid");
  return new Target(uri,e.bearerToken(),Duration.ofMillis(timeout));
 }

 @Override public String code(){return CODE;}

 /**
  * Sends one record or bundle to the partner. It is sent only in a form the partner can recognise when it comes twice. A time-out is tried again later;
  * a wrong content is not.
  */
 @Override public Result send(Request request){
  Target target=targets.get(request.partnerCode());
  if(target==null)return permanent("ENDPOINT_NOT_CONFIGURED");
  OutboundPayloads.Loaded loaded=OutboundPayloads.load(source,request);
  if(loaded.failure()!=null)return loaded.failure();
  JsonNode root;
  try{root=json.readTree(loaded.bytes());}
  catch(JacksonException e){return permanent("FHIR_PAYLOAD_INVALID");}
  String type=text(root.path("resourceType"));
  if(!root.isObject()||!RESOURCE_TYPE.matcher(type).matches())return permanent("FHIR_PAYLOAD_INVALID");
  boolean bundle=type.equals("Bundle");
  HttpRequest.Builder http=HttpRequest.newBuilder()
   .uri(URI.create(target.base()+(bundle?"":"/"+type))).timeout(target.timeout())
   .header("Content-Type",FHIR_JSON).header("Accept",FHIR_JSON)
   .header("Authorization","Bearer "+target.bearer())
   .header("X-Request-Id",request.messageId().toString());
  int entries=0;
  if(bundle){
   String refusal=checkBundle(root);
   if(refusal!=null)return permanent(refusal);
   entries=root.path("entry").size();
  }else{
   JsonNode identifier=firstIdentifier(root);
   if(identifier==null)return permanent("FHIR_IDENTIFIER_REQUIRED");
   http.header("If-None-Exist","identifier="+URLEncoder.encode(
    text(identifier.path("system"))+"|"+text(identifier.path("value")),StandardCharsets.UTF_8));
  }
  http.POST(HttpRequest.BodyPublishers.ofByteArray(loaded.bytes()));
  try{
   HttpResponse<InputStream> response=client.send(http.build(),HttpResponse.BodyHandlers.ofInputStream());
   byte[] body;
   try(InputStream in=response.body()){body=in.readNBytes(MAX_RESPONSE+1);}
   if(body.length>MAX_RESPONSE)return permanent("FHIR_RESPONSE_TOO_LARGE");
   return interpret(response,body,bundle,entries);
  }catch(java.net.http.HttpTimeoutException e){return transientFailure("FHIR_TIMEOUT");}
  catch(IOException e){return transientFailure("FHIR_TRANSPORT_ERROR");}
  catch(InterruptedException e){
   Thread.currentThread().interrupt();
   return transientFailure("FHIR_INTERRUPTED");
  }
 }
 /** Every entry of a bundle must be safe to send twice; otherwise the bundle is refused. */
 private static String checkBundle(JsonNode root){
  String kind=text(root.path("type"));
  if(!kind.equals("transaction")&&!kind.equals("batch"))return "FHIR_BUNDLE_TYPE_UNSUPPORTED";
  JsonNode entries=root.path("entry");
  if(!entries.isArray()||entries.isEmpty())return "FHIR_PAYLOAD_INVALID";
  for(JsonNode entry:entries){
   JsonNode req=entry.path("request");
   String method=text(req.path("method"));
   if(text(req.path("url")).isBlank())return "FHIR_PAYLOAD_INVALID";
   boolean idempotent=method.equals("PUT")||(method.equals("POST")&&!text(req.path("ifNoneExist")).isBlank());
   if(!idempotent)return "FHIR_BUNDLE_NOT_IDEMPOTENT";
  }
  return null;
 }
 private static JsonNode firstIdentifier(JsonNode root){
  for(JsonNode id:root.path("identifier"))
   if(!text(id.path("system")).isBlank()&&!text(id.path("value")).isBlank())return id;
  return null;
 }
 /** Delivered means the partner answered with success and a reference to what it saved. Success without a reference is a failure. */
 private Result interpret(HttpResponse<?> response,byte[] body,boolean bundle,int entries){
  int status=response.statusCode();
  if(status<200||status>=300)return failure(status);
  JsonNode root=null;
  try{if(body.length>0)root=json.readTree(body);}
  catch(JacksonException e){root=null;}
  if(bundle)return interpretBundle(root,entries);
  String location=response.headers().firstValue("Location")
   .or(()->response.headers().firstValue("Content-Location")).orElse("");
  String ack=ack(location);
  if(ack==null&&root!=null)ack=ack(text(root.path("resourceType"))+"/"+text(root.path("id")));
  return ack==null?permanent("FHIR_ACK_MISSING"):delivered(ack);
 }
 /** Every entry must have succeeded. A bundle accepted in part is a failure that a person must look at. */
 private static Result interpretBundle(JsonNode root,int entries){
  if(root==null||!"Bundle".equals(text(root.path("resourceType"))))return permanent("FHIR_ACK_MISSING");
  String kind=text(root.path("type"));
  if(!kind.equals("transaction-response")&&!kind.equals("batch-response"))return permanent("FHIR_ACK_MISSING");
  JsonNode items=root.path("entry");
  if(!items.isArray()||items.size()!=entries)return permanent("FHIR_BUNDLE_RESPONSE_MISMATCH");
  String ack=null;
  for(JsonNode item:items){
   if(!text(item.path("response").path("status")).matches("2\\d\\d(\\s.*)?"))
    return permanent("FHIR_BATCH_PARTIAL_FAILURE");
   if(ack==null)ack=ack(text(item.path("response").path("location")));
  }
  String id=text(root.path("id"));
  if(ack==null&&ID.matcher(id).matches())ack="Bundle:"+id;
  return ack==null?permanent("FHIR_ACK_MISSING"):delivered(ack);
 }
 private static Result failure(int status){
  if(status==408||status==425||status==429||status==500||status==502||status==503||status==504)
   return transientFailure("FHIR_HTTP_"+status);
  if(status==401||status==403)return permanent("FHIR_AUTH_REJECTED");
  if(status==412)return permanent("FHIR_CONDITIONAL_CONFLICT");
  return permanent("FHIR_HTTP_"+status);
 }
 private static String ack(String location){
  if(location==null||location.isBlank())return null;
  String path=location;
  int query=path.indexOf('?');
  if(query>=0)path=path.substring(0,query);
  Matcher m=LOCATION.matcher(path);
  return m.find()?m.group(1).replace('/',':'):null;
 }
 private static String text(JsonNode node){return node!=null&&node.isString()?node.stringValue():"";}
}
