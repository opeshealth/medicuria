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
 * and time. Empty means "HR could not be read" (no address configured, no token, or any failure): the inbox then says HR is unavailable,
 * never that nothing is waiting.
 */
@Component
public class HrPendingDecisions {
 static final int MAX_BODY=262_144;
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

 public Optional<List<Map<String,Object>>> pending(String hrToken){
  if(base==null||hrToken==null||hrToken.isBlank()||hrToken.length()>16000)return Optional.empty();
  try{
   String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
   HttpResponse<InputStream> r=http.send(HttpRequest.newBuilder(URI.create(root+"/api/v1/hr/pending-decisions")).timeout(timeout).GET()
    .header("Authorization","Bearer "+hrToken.strip()).header("Accept","application/json").build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=r.body()){
    if(r.statusCode()!=200||!r.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT).startsWith("application/json"))return Optional.empty();
    byte[] body=in.readNBytes(MAX_BODY+1);
    if(body.length>MAX_BODY)return Optional.empty();
    JsonNode n=json.readTree(new String(body,StandardCharsets.UTF_8));
    if(n==null||!n.path("items").isArray())return Optional.empty();
    List<Map<String,Object>> out=new ArrayList<>();
    for(JsonNode i:n.path("items")){
     Map<String,Object> m=new LinkedHashMap<>();
     for(String k:List.of("source","kind","id","title","who","since","decidePermission","periodId"))if(i.hasNonNull(k))m.put(k,i.path(k).asString());
     if(i.hasNonNull("version"))m.put("version",i.path("version").asLong());
     if(i.hasNonNull("days"))m.put("days",i.path("days").asString());
     m.put("source","M24");
     out.add(m);
    }
    return Optional.of(out);
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Optional.empty();}
  catch(Exception e){return Optional.empty();}
 }
}
