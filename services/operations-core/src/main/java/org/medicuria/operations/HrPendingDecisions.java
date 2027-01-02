package org.medicuria.operations;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Service-to-service read of the HR items waiting for the viewer's decision: GET {MEDICURIA_OPERATIONS_HR_BASE_URL}/api/v1/hr/pending-decisions
 * (hr-payroll-core PendingDecisionsApi), sent with the viewer's own HR token, so HR applies the viewer's own HR permissions and
 * independence rules. Called outside any database transaction. https only (plain http for loopback tests), no redirects, bounded body
 * and time. It also reads the person's own departments, for their stock request unit. Empty means "HR could not be read" (no address configured, no token, or any failure): the inbox then says HR is unavailable,
 * never that nothing is waiting.
 */
@Component
public class HrPendingDecisions {
 /** A month of pay changes for the whole staff waits in one answer: too small a bound would make the inbox say that HR is unavailable. */
 static final int MAX_BODY=1_048_576,MAX_DIRECTORY=2_097_152;
 private final URI base;private final JsonMapper json;private final HttpClient http;private final Duration timeout;
 /** timeoutMs: deployment setting MEDICURIA_OPERATIONS_HR_TIMEOUT_MS (a network bound, not a hospital choice), 1 to 10000. */
 public HrPendingDecisions(@Value("${MEDICURIA_OPERATIONS_HR_BASE_URL:}") String base,JsonMapper json,@Value("${MEDICURIA_OPERATIONS_HR_TIMEOUT_MS:4000}") long timeoutMs){
  if(timeoutMs<1||timeoutMs>10000)throw new IllegalArgumentException("invalid_timeout");
  this.json=json;this.timeout=Duration.ofMillis(timeoutMs);
  URI b=null;
  if(base!=null&&!base.isBlank()){
   URI u=URI.create(base.strip());
   String scheme=u.getScheme()==null?"":u.getScheme().toLowerCase(Locale.ROOT),host=u.getHost();
   boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
   if(host==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null)throw new IllegalArgumentException("invalid_hr_base_uri");
   if(!(scheme.equals("https")||(scheme.equals("http")&&loopback)))throw new IllegalArgumentException("https_required");
   b=u;
  }
  this.base=b;
  this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
 }

 /**
  * The departments the staff register gives the signed-in person: GET /api/v1/hr/me/departments with their own HR token. The token must name
  * the same person as the operations token ({@code actor}); HR checks its signature. Empty: HR could not be read, never "no department".
  */
 public Optional<List<StockRequestService.Department>> departments(UUID actor,String hrToken){
  if(!subjectIs(actor,hrToken))return Optional.empty();
  return read("/api/v1/hr/me/departments",hrToken).map(items->{
   List<StockRequestService.Department> out=new ArrayList<>();
   for(JsonNode i:items)if(i.hasNonNull("name"))
    out.add(new StockRequestService.Department(i.path("code").asString(""),i.path("name").asString(),i.hasNonNull("nameFr")?i.path("nameFr").asString():null,"HEAD".equals(i.path("role").asString(""))));
   return out;
  });
 }
 /**
  * The names of the staff by their sign-in identity: GET /api/v1/hr/staff-names with the person's own HR token: the read every member of
  * staff may use (name and job only), so a cashier's paper names the cashier. Empty: HR could not be read. The list is longer than the others (up to 2,000 people), so it has its own bound.
  */
 public Optional<Map<UUID,String>> staffNames(UUID actor,String hrToken){
  if(!subjectIs(actor,hrToken))return Optional.empty();
  return read("/api/v1/hr/staff-names",hrToken,MAX_DIRECTORY).map(items->{
   Map<UUID,String> out=new HashMap<>();
   for(JsonNode i:items){
    // HR writes its fields as displayName and userRef (its Db.row), like every other answer read here.
    String name=i.path("displayName").asString("").strip();
    if(name.isEmpty()||!i.hasNonNull("userRef"))continue;
    try{out.put(UUID.fromString(i.path("userRef").asString()),name);}catch(IllegalArgumentException notAnAccount){/* a person without a sign-in signs no paper */}
   }
   return out;
  });
 }
 private boolean subjectIs(UUID actor,String token){
  if(actor==null||token==null)return false;
  try{
   String[] part=token.strip().split("\\.");
   return part.length==3&&actor.toString().equalsIgnoreCase(json.readTree(new String(Base64.getUrlDecoder().decode(part[1]),StandardCharsets.UTF_8)).path("sub").asString(""));
  }catch(Exception e){return false;}
 }

 /** The HR items waiting for the owner of this token. Empty when HR could not be read, which is not the same as an empty list. */
 public Optional<List<Map<String,Object>>> pending(String hrToken){
  return read("/api/v1/hr/pending-decisions",hrToken).map(items->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(JsonNode i:items){
    Map<String,Object> m=new LinkedHashMap<>();
    for(String k:List.of("source","kind","id","title","who","since","decidePermission","periodId"))if(i.hasNonNull(k))m.put(k,i.path(k).asString());
    for(String k:DETAILS)if(i.hasNonNull(k))m.put(k,plain(i.path(k)));
    if(i.hasNonNull("version"))m.put("version",i.path("version").asLong());
    if(i.hasNonNull("days"))m.put("days",i.path("days").asString());
    m.put("source","M24");
    out.add(m);
   }
   return out;
  });
 }
 /** What the director needs to decide without opening HR. A field HR did not send stays out, so the page can tell "not known" from zero or no. */
 private static final List<String> DETAILS=List.of("requestedBy","requestedByName","amount","currency","reason","post","record","refusable","ownPayUnknown");
 /** Numbers and booleans keep their type; an amount with decimals stays exact. */
 private static Object plain(JsonNode v){
  if(v.isBoolean())return v.asBoolean();
  if(v.isIntegralNumber()&&v.canConvertToLong())return v.asLong();
  return v.isNumber()?v.decimalValue():v.asString();
 }
 /** The items of one HR answer, or empty when it could not be read. */
 private Optional<JsonNode> read(String path,String hrToken){return read(path,hrToken,MAX_BODY);}
 private Optional<JsonNode> read(String path,String hrToken,int max){
  if(base==null||hrToken==null||hrToken.isBlank()||hrToken.length()>16000)return Optional.empty();
  try{
   String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
   HttpResponse<InputStream> r=http.send(HttpRequest.newBuilder(URI.create(root+path)).timeout(timeout).GET()
    .header("Authorization","Bearer "+hrToken.strip()).header("Accept","application/json").build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=r.body()){
    if(r.statusCode()!=200||!r.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT).startsWith("application/json"))return Optional.empty();
    byte[] body=in.readNBytes(max+1);
    if(body.length>max)return Optional.empty();
    JsonNode n=json.readTree(new String(body,StandardCharsets.UTF_8));
    return n==null||!n.path("items").isArray()?Optional.empty():Optional.of(n.path("items"));
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Optional.empty();}
  catch(Exception e){return Optional.empty();}
 }
}
