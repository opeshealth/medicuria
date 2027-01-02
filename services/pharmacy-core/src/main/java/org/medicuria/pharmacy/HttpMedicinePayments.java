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
 /** How long a call to billing may take, also for the bill of a counter sale ({@link HttpCounterSaleBilling}). */
 static final Duration CONNECT=Duration.ofSeconds(3),ANSWER=Duration.ofSeconds(4);
 private final URI base;private final HttpClient client;private final ServiceTokenExchange exchange;private final JsonMapper json;
 /** What the log said last about the payment question: one line each time the answer changes. */
 private final java.util.concurrent.atomic.AtomicReference<String> said=new java.util.concurrent.atomic.AtomicReference<>();
 /** Billing is up and answered with a status that is no answer. */
 private static final class Refused extends RuntimeException{Refused(int status){super("refused ("+status+")",null,false,false);}}

 HttpMedicinePayments(URI base,HttpClient client,ServiceTokenExchange exchange,JsonMapper json){this.base=base;this.client=client;this.exchange=exchange;this.json=json;}

 /** No base URL: not connected. A base URL with anything else missing or unsafe stops startup, like the release authority. */
 static MedicinePayments select(Function<String,String> env,Clock clock,JsonMapper json,String issuer){
  String url=env.apply(BASE_URL_ENV);
  if(url==null||url.isBlank())return NONE;
  var c=HttpReleaseAuthority.config(k->HttpReleaseAuthority.BASE_URL_ENV.equals(k)?url:HttpReleaseAuthority.AUDIENCE_ENV.equals(k)?env.apply(AUDIENCE_ENV):env.apply(k)).orElseThrow();
  if(!(JwtDecoders.fromIssuerLocation(issuer) instanceof NimbusJwtDecoder decoder))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
  decoder.setJwtValidator(Platform.Security.validator(issuer,c.audience()));
  try{
   HttpClient client=HttpClient.newBuilder().sslContext(SSLContext.getDefault()).version(HttpClient.Version.HTTP_1_1).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(CONNECT).build();
   var payments=new HttpMedicinePayments(c.base(),client,ServiceTokenExchange.forPlatform(client,c.tokenEndpoint(),c.audience(),c.clientId(),c.clientSecret(),c.maxLoginAgeSeconds(),decoder,clock,json),json);
   Thread.ofVirtual().name("payment-question").start(payments::checkAtStart);
   return payments;
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 private void say(String line){
  if(!line.equals(said.getAndSet(line)))System.getLogger(HttpMedicinePayments.class.getName()).log("answered".equals(line)?System.Logger.Level.INFO:System.Logger.Level.WARNING,"payment question: "+line);
 }
 /** Billing takes the question only from a member of staff, and nobody is signed in at start: only the address is tried, where 401 is the right answer. */
 private void checkAtStart(){
  try{
   for(int i=0;i<60;i++){
    try{
     int status=client.send(question(PATH).GET().build(),HttpResponse.BodyHandlers.discarding()).statusCode();
     if(!DOWN.contains(status)){say(status==401?"address found, the first question of a member of staff proves the rest":"refused ("+status+")");return;}
    }catch(IOException e){/* not started yet */}
    if(i==0)say("no answer yet, asked again");
    Thread.sleep(10_000);
   }
   say("no answer, medicines are given without a payment");
  }catch(InterruptedException e){Thread.currentThread().interrupt();}
 }
 private static final String PATH="/api/v1/operations/M19/billing/payment-states?kind=MEDICINE";
 private static final Set<Integer> DOWN=Set.of(502,503,504);
 /** What the token exchange says when the sign-in service is down; every other refusal of it is an answer. */
 private static final String NO_TOKEN="service_token_unavailable";

 @Override public Answer read(Actor actor,List<UUID> refs,List<UUID> patients){
  if(refs.isEmpty())return new Answer(Map.of(),Set.of());
  try{
   String token=exchange.tokenFor(actor);
   Map<UUID,String> states=new HashMap<>();Set<UUID> later=new HashSet<>();boolean known=true;
   for(int i=0;i<refs.size();i+=MOST)known&=ask(token,refs.subList(i,Math.min(refs.size(),i+MOST)),List.of(),states,later);
   for(int i=0;i<patients.size();i+=MOST)known&=ask(token,refs.subList(0,1),patients.subList(i,Math.min(patients.size(),i+MOST)),states,later);
   say(known?"answered":"answered, but not who is admitted or an emergency");
   return new Answer(states,later,known);
  }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(IOException e){say("no answer, medicines are given without a payment");return null;}
  catch(RuntimeException e){
   if(e instanceof Domain.Violation v&&NO_TOKEN.equals(v.code())){say("no token, medicines are given without a payment");return null;}
   // Up, and no payment confirmed: the medicine waits, unless the patient is admitted or an emergency.
   say(e instanceof Refused?e.getMessage():e instanceof Domain.Violation v?"refused ("+v.code()+")":"not understood");
   return new Answer(Map.of(),Set.of(),false);
  }
 }
 private HttpRequest.Builder question(String path){return HttpRequest.newBuilder(base.resolve(path)).timeout(ANSWER);}
 /** False when billing could not say who pays later. */
 private boolean ask(String token,List<UUID> refs,List<UUID> patients,Map<UUID,String> states,Set<UUID> later)throws IOException,InterruptedException{
  StringBuilder q=new StringBuilder(PATH);
  refs.forEach(r->q.append("&ref=").append(r));patients.forEach(p->q.append("&patient=").append(p));
  HttpRequest request=question(q.toString()).header("Authorization","Bearer "+token).header("Accept","application/json").GET().build();
  HttpResponse<InputStream> response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
  byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
  if(DOWN.contains(response.statusCode()))throw new IOException("status");
  if(response.statusCode()!=200)throw new Refused(response.statusCode());
  if(raw.length>MAX_BODY)throw new IllegalStateException("shape");
  JsonNode n=json.readTree(raw);
  if(!n.path("items").isArray()||!n.path("paysLater").isArray())throw new IllegalStateException("shape");
  for(JsonNode x:n.path("items")){
   String state=x.path("paymentState").asString("");
   if(!STATES.contains(state))throw new IllegalStateException("shape");
   UUID ref=UUID.fromString(x.path("ref").asString(""));
   states.put(ref,state);
   if(x.path("paysLater").asBoolean(false))later.add(ref);
  }
  for(JsonNode x:n.path("paysLater"))later.add(UUID.fromString(x.asString("")));
  return n.path("paysLaterKnown").asBoolean(true);
 }
}
