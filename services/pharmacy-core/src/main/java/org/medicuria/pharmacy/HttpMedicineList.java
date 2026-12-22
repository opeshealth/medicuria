package org.medicuria.pharmacy;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import javax.net.ssl.SSLContext;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.pharmacy.Domain.Actor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * GET /api/v1/content/formulary (contract medicuria-m30-content-v1) with the acting person's exchanged token, so M30 checks that person's own right to read the list.
 * Used only when {@value #BASE_URL_ENV} is configured, https only; the token exchange settings are the ones of the release authority.
 * The list holds no patient data. One whole reading is shared by the facility for a minute; a failed reading is tried again after 15 seconds.
 */
final class HttpMedicineList implements MedicineList {
 static final String BASE_URL_ENV="MEDICURIA_M13_M30_BASE_URL",AUDIENCE_ENV="MEDICURIA_M13_M30_AUDIENCE";
 private static final int PAGE=100,MAX_PAGES=400,MAX_BODY=4*1024*1024;
 private static final long KEEP_MILLIS=60_000,RETRY_MILLIS=15_000;
 private record Scope(UUID cell,UUID facility){}
 private record Held(List<MedicineCodes.Entry> entries,long until){}

 private final URI base;private final HttpClient client;private final ServiceTokenExchange exchange;private final Clock clock;private final JsonMapper json;
 private final Map<Scope,Held> held=new ConcurrentHashMap<>();

 HttpMedicineList(URI base,HttpClient client,ServiceTokenExchange exchange,Clock clock,JsonMapper json){this.base=base;this.client=client;this.exchange=exchange;this.clock=clock;this.json=json;}

 /** No base URL: not connected. A base URL with anything else missing or unsafe stops startup, like the release authority. */
 static MedicineList select(Function<String,String> env,Clock clock,JsonMapper json,String issuer){
  String url=env.apply(BASE_URL_ENV);
  if(url==null||url.isBlank())return NONE;
  // The same checks as the release authority: https origin, audience, client id and secret.
  var c=HttpReleaseAuthority.config(k->HttpReleaseAuthority.BASE_URL_ENV.equals(k)?url:HttpReleaseAuthority.AUDIENCE_ENV.equals(k)?env.apply(AUDIENCE_ENV):env.apply(k)).orElseThrow();
  if(!(JwtDecoders.fromIssuerLocation(issuer) instanceof NimbusJwtDecoder decoder))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
  decoder.setJwtValidator(Platform.Security.validator(issuer,c.audience()));
  try{
   HttpClient client=HttpClient.newBuilder().sslContext(SSLContext.getDefault()).version(HttpClient.Version.HTTP_1_1).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(5)).build();
   return new HttpMedicineList(c.base(),client,ServiceTokenExchange.forPlatform(client,c.tokenEndpoint(),c.audience(),c.clientId(),c.clientSecret(),c.maxLoginAgeSeconds(),decoder,clock,json),clock,json);
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 @Override public boolean connected(){return true;}
 @Override public List<MedicineCodes.Entry> entries(Actor actor){
  Scope scope=new Scope(actor.cell(),actor.facility());
  long now=clock.millis();
  Held hit=held.get(scope);
  if(hit!=null&&hit.until()>now)return hit.entries();
  String token;
  // A person who may not read the list, or whose token cannot be exchanged, says nothing about the list itself: not remembered for the others.
  try{token=exchange.tokenFor(actor);}
  catch(RuntimeException e){return null;}
  List<MedicineCodes.Entry> list;
  try{list=read(token);}
  catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(Refused e){return null;}
  catch(RuntimeException|IOException e){
   System.getLogger(HttpMedicineList.class.getName()).log(System.Logger.Level.WARNING,"medicines_list_unavailable "+e.getClass().getSimpleName());
   list=null;
  }
  held.put(scope,new Held(list,clock.millis()+(list==null?RETRY_MILLIS:KEEP_MILLIS)));
  return list;
 }
 private static final class Refused extends RuntimeException {private static final long serialVersionUID=1L;}

 /** Every page. The count must agree with the total the list states; a list that changed while it was read is not used. */
 private List<MedicineCodes.Entry> read(String token)throws IOException,InterruptedException{
  Map<String,MedicineCodes.Entry> out=new LinkedHashMap<>();
  for(int page=0;page<MAX_PAGES;page++){
   HttpRequest request=HttpRequest.newBuilder(base.resolve("/api/v1/content/formulary?size="+PAGE+"&page="+page)).timeout(Duration.ofSeconds(5)).header("Authorization","Bearer "+token).header("Accept","application/json").GET().build();
   HttpResponse<InputStream> response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
   byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
   if(response.statusCode()==401||response.statusCode()==403)throw new Refused();
   if(response.statusCode()!=200||raw.length>MAX_BODY)throw new IOException("status");
   JsonNode n=json.readTree(raw),items=n.path("items");
   if(!items.isArray()||!n.path("total").isIntegralNumber())throw new IOException("shape");
   for(JsonNode e:items){MedicineCodes.Entry x=entry(e);out.put(x.id(),x);}
   if(items.size()<PAGE||out.size()>=n.path("total").asLong()){
    if(out.size()!=n.path("total").asLong())throw new IOException("changed");
    return List.copyOf(out.values());
   }
  }
  throw new IOException("too_long");
 }
 private static MedicineCodes.Entry entry(JsonNode e)throws IOException{
  String id=e.path("id").asString("").toUpperCase(Locale.ROOT),key=e.path("entryKey").asString(""),code=e.path("productCode").asString("").toUpperCase(Locale.ROOT),status=e.path("status").asString("");
  if(!MedicineCodes.isEntryId(id)||key.isEmpty()||code.isEmpty()||status.isEmpty())throw new IOException("shape");
  boolean approved="APPROVED".equals(status);
  // A withdrawn draft was never in force; a withdrawn entry that had been approved still names its approver.
  boolean once=approved||"SUPERSEDED".equals(status)||"WITHDRAWN".equals(status)&&e.hasNonNull("approverId");
  return new MedicineCodes.Entry(id,key,code,e.path("formulation").asString("").strip(),e.path("route").asString(""),approved,once);
 }
}
