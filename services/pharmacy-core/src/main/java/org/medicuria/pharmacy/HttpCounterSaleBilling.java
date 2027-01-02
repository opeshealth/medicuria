package org.medicuria.pharmacy;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.Domain.Violation;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * /api/v1/operations/M19/billing/counter-sales with the acting person's exchanged token, so billing checks that person's own right (m19:counter_sale). The
 * address and the exchange are those of the payment question ({@link HttpMedicinePayments}), https only.
 */
final class HttpCounterSaleBilling implements CounterSaleBilling {
 private static final String PATH="/api/v1/operations/M19/billing/counter-sales";
 private static final int MAX_BODY=1024*1024;
 /** No answer about the sale: a gateway, or a service that asks to come back later. */
 private static final Set<Integer> DOWN=Set.of(408,429,502,503,504);
 private static final Set<String> STATES=Set.of(NOT_PAID,PART_PAID,PAID,CANCELLED);
 private static final Pattern CODE=Pattern.compile("^[a-z][a-z0-9_]{2,79}$"),PRODUCT=Pattern.compile("^[A-Z0-9_.-]{1,80}$");
 private final URI base;private final HttpClient client;private final ServiceTokenExchange exchange;private final JsonMapper json;
 HttpCounterSaleBilling(URI base,HttpClient client,ServiceTokenExchange exchange,JsonMapper json){this.base=base;this.client=client;this.exchange=exchange;this.json=json;}

 /** No base URL: not connected. A base URL with anything else missing or unsafe stops startup, like the payment question. */
 static CounterSaleBilling select(Function<String,String> env,Clock clock,JsonMapper json,String issuer){
  String url=env.apply(HttpMedicinePayments.BASE_URL_ENV);
  if(url==null||url.isBlank())return NONE;
  var c=HttpReleaseAuthority.config(k->HttpReleaseAuthority.BASE_URL_ENV.equals(k)?url:HttpReleaseAuthority.AUDIENCE_ENV.equals(k)?env.apply(HttpMedicinePayments.AUDIENCE_ENV):env.apply(k)).orElseThrow();
  if(!(JwtDecoders.fromIssuerLocation(issuer) instanceof NimbusJwtDecoder decoder))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
  decoder.setJwtValidator(Platform.Security.validator(issuer,c.audience()));
  try{
   HttpClient client=HttpClient.newBuilder().sslContext(SSLContext.getDefault()).version(HttpClient.Version.HTTP_1_1).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(HttpMedicinePayments.CONNECT).build();
   return new HttpCounterSaleBilling(c.base(),client,ServiceTokenExchange.forPlatform(client,c.tokenEndpoint(),c.audience(),c.clientId(),c.clientSecret(),c.maxLoginAgeSeconds(),decoder,clock,json),json);
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 @Override public boolean connected(){return true;}
 @Override public Bill tell(Actor actor,UUID sale,String customerName,String customerPhone,List<Line> lines){
  Map<String,Object> body=new LinkedHashMap<>();
  body.put("saleId",sale.toString());
  if(customerName!=null)body.put("customerName",customerName);
  if(customerPhone!=null)body.put("customerPhone",customerPhone);
  body.put("lines",lines);
  Bill bill=ask(actor,sale,"POST",PATH,body,sale);
  if(bill==null)throw new Violation(UNAVAILABLE);
  return bill;
 }
 @Override public Bill read(Actor actor,UUID sale){return ask(actor,sale,"GET",PATH+"/"+sale,null,null);}
 @Override public Map<UUID,Bill> readAll(Actor actor,List<UUID> sales){
  if(sales.isEmpty())return Map.of();
  if(sales.size()>TOGETHER)throw new IllegalArgumentException("too many sales in one question");
  JsonNode n=send(actor,"GET",PATH+"?ids="+String.join(",",sales.stream().map(UUID::toString).toList()),null,null);
  if(n==null)throw new Violation(UNAVAILABLE);
  return bills(sales,n);
 }
 @Override public Bill cancel(Actor actor,UUID sale,String reason){return ask(actor,sale,"POST",PATH+"/"+sale+"/cancel",Map.of("reason",reason),null);}

 private Bill ask(Actor actor,UUID sale,String method,String path,Map<String,Object> body,UUID key){
  JsonNode n=send(actor,method,path,body,key);
  return n==null?null:bill(sale,n);
 }
 /** Null for a 404 that names no bill. An answer that is not understood counts as no answer: the same question may be asked again. */
 private JsonNode send(Actor actor,String method,String path,Map<String,Object> body,UUID key){
  String token;
  try{token=exchange.tokenFor(actor);}
  catch(Violation v){throw new Violation("service_access_denied".equals(v.code())?NOT_ALLOWED:"identity_denied".equals(v.code())?"identity_denied":UNAVAILABLE);}
  HttpRequest.Builder q=HttpRequest.newBuilder(base.resolve(path)).timeout(HttpMedicinePayments.ANSWER).header("Authorization","Bearer "+token).header("Accept","application/json");
  if(key!=null)q.header("Idempotency-Key",key.toString());
  if(body==null)q.method(method,HttpRequest.BodyPublishers.noBody());
  else q.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
  int status;JsonNode n;
  try{
   HttpResponse<InputStream> response=client.send(q.build(),HttpResponse.BodyHandlers.ofInputStream());
   byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
   status=response.statusCode();
   if(DOWN.contains(status)||raw.length>MAX_BODY)throw new Violation(UNAVAILABLE);
   n=raw.length==0?json.createObjectNode():json.readTree(raw);
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw new Violation(UNAVAILABLE);}
  catch(IOException|JacksonException e){throw new Violation(UNAVAILABLE);}
  if(status==200||status==201)return n;
  String error=n.path("error").asString("");
  if(status==404&&"not_found".equals(error))return null;
  if(status==401||status==403)throw new Violation(NOT_ALLOWED);
  if(status<400||status>=500||!CODE.matcher(error).matches())throw new Violation(UNAVAILABLE);
  List<String> products=new ArrayList<>();
  for(JsonNode p:n.path("productCodes"))if(PRODUCT.matcher(p.asString("")).matches())products.add(p.asString(""));
  throw new Violation(error,products);
 }
 /** {items:[...]}: only the sales that were asked for; one that is not understood is left out and does not hide the others. */
 static Map<UUID,Bill> bills(List<UUID> sales,JsonNode n){
  if(!n.path("items").isArray())throw new Violation(UNAVAILABLE);
  Map<String,UUID> asked=new HashMap<>();
  for(UUID sale:sales)asked.put(sale.toString(),sale);
  Map<UUID,Bill> out=new HashMap<>();
  for(JsonNode item:n.path("items")){
   UUID sale=asked.get(item.path("saleId").asString("").toLowerCase(Locale.ROOT));
   if(sale==null)continue;
   try{out.put(sale,bill(sale,item));}catch(Violation notUnderstood){/* left out: billing.reached says so */}
  }
  return out;
 }
 static Bill bill(UUID sale,JsonNode n){
  String state=n.path("state").asString("");
  if(!sale.toString().equalsIgnoreCase(n.path("saleId").asString(""))||!STATES.contains(state))throw new Violation(UNAVAILABLE);
  List<Priced> lines=new ArrayList<>();
  for(JsonNode l:n.path("lines"))lines.add(new Priced(l.path("lineNo").asInt(0),minor(l.path("unitPriceMinor")),minor(l.path("totalMinor"))));
  return new Bill(state,text(n.path("invoiceId")),text(n.path("invoiceNumber")),text(n.path("currency")),minor(n.path("totalMinor")),List.copyOf(lines),n.path("cancellationAsked").isBoolean()&&n.path("cancellationAsked").booleanValue());
 }
 /** Billing sends the number of a bill as a JSON number, and its id as a text: both are kept as text. */
 private static String text(JsonNode v){String s=v.isIntegralNumber()?v.bigIntegerValue().toString():v.isString()?v.asString(""):"";return s.isBlank()?null:s.length()>80?s.substring(0,80):s;}
 private static Long minor(JsonNode v){return v.isIntegralNumber()?v.asLong():null;}
}
