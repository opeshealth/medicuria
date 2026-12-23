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
import java.util.function.Function;
import javax.net.ssl.SSLContext;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.pharmacy.Domain.Actor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * GET /api/v1/operations/M19/billing/payment-states (contract medicuria-operations-m19-billing-v1) with the acting person's exchanged token, so billing
 * checks that person's own right. Used only when {@value #BASE_URL_ENV} is configured, https only; the exchange settings are those of the release authority.
 * Nothing is remembered: a payment is seen by the next question.
 */
final class HttpMedicinePayments implements MedicinePayments {
 static final String BASE_URL_ENV="MEDICURIA_M13_M19_BASE_URL",AUDIENCE_ENV="MEDICURIA_M13_M19_AUDIENCE";
 private static final int MAX_BODY=256*1024;
 private final URI base;private final HttpClient client;private final ServiceTokenExchange exchange;private final JsonMapper json;

 HttpMedicinePayments(URI base,HttpClient client,ServiceTokenExchange exchange,JsonMapper json){this.base=base;this.client=client;this.exchange=exchange;this.json=json;}

 /** No base URL: not connected. A base URL with anything else missing or unsafe stops startup, like the release authority. */
 static MedicinePayments select(Function<String,String> env,Clock clock,JsonMapper json,String issuer){
  String url=env.apply(BASE_URL_ENV);
  if(url==null||url.isBlank())return NONE;
  var c=HttpReleaseAuthority.config(k->HttpReleaseAuthority.BASE_URL_ENV.equals(k)?url:HttpReleaseAuthority.AUDIENCE_ENV.equals(k)?env.apply(AUDIENCE_ENV):env.apply(k)).orElseThrow();
  if(!(JwtDecoders.fromIssuerLocation(issuer) instanceof NimbusJwtDecoder decoder))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
  decoder.setJwtValidator(Platform.Security.validator(issuer,c.audience()));
  try{
   HttpClient client=HttpClient.newBuilder().sslContext(SSLContext.getDefault()).version(HttpClient.Version.HTTP_1_1).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(3)).build();
   return new HttpMedicinePayments(c.base(),client,ServiceTokenExchange.forPlatform(client,c.tokenEndpoint(),c.audience(),c.clientId(),c.clientSecret(),c.maxLoginAgeSeconds(),decoder,clock,json),json);
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 @Override public Answer read(Actor actor,List<UUID> refs,List<UUID> patients){
  if(refs.isEmpty())return new Answer(Map.of(),Set.of());
  try{
   String token=exchange.tokenFor(actor);
   Map<UUID,String> states=new HashMap<>();Set<UUID> later=new HashSet<>();
   for(int i=0;i<refs.size();i+=MOST)ask(token,refs.subList(i,Math.min(refs.size(),i+MOST)),List.of(),states,later);
   for(int i=0;i<patients.size();i+=MOST)ask(token,refs.subList(0,1),patients.subList(i,Math.min(patients.size(),i+MOST)),states,later);
   return new Answer(states,later);
  }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(IOException|RuntimeException e){
   System.getLogger(HttpMedicinePayments.class.getName()).log(System.Logger.Level.WARNING,"payment_states_unavailable "+e.getClass().getSimpleName());
   return null;
  }
 }
 private void ask(String token,List<UUID> refs,List<UUID> patients,Map<UUID,String> states,Set<UUID> later)throws IOException,InterruptedException{
  StringBuilder q=new StringBuilder("/api/v1/operations/M19/billing/payment-states?kind=MEDICINE");
  refs.forEach(r->q.append("&ref=").append(r));patients.forEach(p->q.append("&patient=").append(p));
  HttpRequest request=HttpRequest.newBuilder(base.resolve(q.toString())).timeout(Duration.ofSeconds(4)).header("Authorization","Bearer "+token).header("Accept","application/json").GET().build();
  HttpResponse<InputStream> response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
  byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
  if(response.statusCode()!=200||raw.length>MAX_BODY)throw new IOException("status");
  JsonNode n=json.readTree(raw);
  if(!n.path("items").isArray()||!n.path("paysLater").isArray())throw new IOException("shape");
  for(JsonNode x:n.path("items")){
   String state=x.path("paymentState").asString("");
   if(!STATES.contains(state))throw new IOException("shape");
   UUID ref=UUID.fromString(x.path("ref").asString(""));
   states.put(ref,state);
   if(x.path("paysLater").asBoolean(false))later.add(ref);
  }
  for(JsonNode x:n.path("paysLater"))later.add(UUID.fromString(x.asString("")));
  // Billing could not ask who is admitted or an emergency: such a patient must not be refused, so an unpaid medicine is then not answered for.
  if(!n.path("paysLaterKnown").asBoolean(true)&&refs.stream().anyMatch(r->!SETTLED.contains(states.getOrDefault(r,"NOT_CHARGED"))))throw new IOException("emergency_unknown");
 }
}
