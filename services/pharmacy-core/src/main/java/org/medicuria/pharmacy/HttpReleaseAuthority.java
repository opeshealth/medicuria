package org.medicuria.pharmacy;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.Domain.Violation;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * HTTP adapter for the M08 release ticket contract (docs/architecture/contracts/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Selected only when {@value #BASE_URL_ENV} is configured, https only and with no default; otherwise {@link ReleaseAuthority.Unavailable} refuses.
 * Each call carries the acting user's exchanged token ({@link ServiceTokenExchange}). A 4xx is a definite refusal and keeps M08's code. A 5xx, a transport failure or an unreadable reply is
 * {@link ReleaseAuthority.OutcomeUnknown}: M08 may have committed, so it is never read as "no" and never as success. There are no automatic retries; the stable command id makes a caller's retry a replay.
 */
final class HttpReleaseAuthority implements ReleaseAuthority {
 static final String BASE_URL_ENV="MEDICURIA_M13_M08_BASE_URL",AUDIENCE_ENV="MEDICURIA_M13_M08_AUDIENCE",TOKEN_ENDPOINT_ENV="MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT",
  CLIENT_ID_ENV="MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_ID",CLIENT_SECRET_ENV="MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_SECRET";
 private static final String PREFIX="/api/v1/medication";
 private static final int MAX_BODY=65536,MAX_LIST=16*1024*1024;
 private static final Pattern CODE=Pattern.compile("^[a-z][a-z0-9_]{2,63}$"),DIGEST=Pattern.compile("^[0-9a-f]{64}$"),AUDIENCE=Pattern.compile("^[A-Za-z0-9_.:/-]{3,180}$");

 record Config(URI base,String audience,URI tokenEndpoint,String clientId,String clientSecret,String maxLoginAgeSeconds){
  @Override public String toString(){return "Config["+base+"]";}
 }

 /** Empty when no base URL is set. A base URL with anything else missing or unsafe stops startup: a half-configured release path must be noticed, not silently degraded. */
 static Optional<Config> config(Function<String,String> env){
  String base=env.apply(BASE_URL_ENV);
  if(base==null||base.isBlank())return Optional.empty();
  String audience=env.apply(AUDIENCE_ENV),endpoint=env.apply(TOKEN_ENDPOINT_ENV),id=env.apply(CLIENT_ID_ENV),secret=env.apply(CLIENT_SECRET_ENV);
  if(audience==null||!AUDIENCE.matcher(audience).matches()||id==null||id.isBlank()||secret==null||secret.length()<16)throw new IllegalStateException("m08_release_adapter_not_configured");
  return Optional.of(new Config(origin(base),audience,https(endpoint),id,secret,env.apply("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS")));
 }
 /** Accepts a plain https address only: no user, query or fragment. */
 private static URI https(String value){
  try{
   URI u=value==null?null:new URI(value);
   if(u==null||!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null)throw new IllegalStateException("m08_release_adapter_https_required");
   return u;
  }catch(java.net.URISyntaxException e){throw new IllegalStateException("m08_release_adapter_https_required");}
 }
 /** Scheme, host and optional port only; the contract fixes the path. */
 private static URI origin(String value){
  URI u=https(value);
  String path=u.getRawPath();
  if(path!=null&&!path.isEmpty()&&!path.equals("/"))throw new IllegalStateException("m08_release_adapter_https_required");
  return URI.create("https://"+u.getRawAuthority());
 }

 /** Without configuration the release authority is unavailable, so nothing can be released. A wrong configuration stops the start. */
 static ReleaseAuthority select(Function<String,String> env,PharmacyModuleGate gate,Clock clock,JsonMapper json,String issuer){
  Optional<Config> config=config(env);
  if(config.isEmpty())return new ReleaseAuthority.Unavailable();
  if(!(JwtDecoders.fromIssuerLocation(issuer) instanceof NimbusJwtDecoder decoder))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
  decoder.setJwtValidator(Platform.Security.exchangedTokenValidator(issuer,config.get().audience()));
  try{return new HttpReleaseAuthority(config.get(),SSLContext.getDefault(),decoder,gate,clock,json);}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 private final URI base;private final HttpClient client;private final ServiceTokenExchange exchange;private final PharmacyModuleGate gate;private final Clock clock;private final JsonMapper json;

 HttpReleaseAuthority(Config config,SSLContext tls,JwtDecoder exchangedTokenDecoder,PharmacyModuleGate gate,Clock clock,JsonMapper json){
  this.base=config.base();this.gate=gate;this.clock=clock;this.json=json;
  this.client=HttpClient.newBuilder().sslContext(tls).version(HttpClient.Version.HTTP_1_1).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(5)).build();
  this.exchange=new ServiceTokenExchange(client,config.tokenEndpoint(),config.audience(),config.clientId(),config.clientSecret(),config.maxLoginAgeSeconds(),exchangedTokenDecoder,clock,json);
 }

 record Reply(int status,JsonNode body){}
 private static OutcomeUnknown malformed(){return new OutcomeUnknown("malformed_response");}

 /**
  * One call with a token exchanged for this person. No answer means the outcome is unknown, never that it was refused. An oversized or unreadable
  * answer is not used.
  */
 private Reply send(Actor actor,String method,String path,Map<String,Object> body){
  gate.require();
  String token=exchange.tokenFor(actor);
  HttpRequest.Builder request=HttpRequest.newBuilder(base.resolve(PREFIX+path)).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+token).header("Accept","application/json");
  if(body==null)request.GET();
  else request.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body),StandardCharsets.UTF_8));
  HttpResponse<InputStream> response;
  byte[] raw;
  try{
   response=client.send(request.build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw new OutcomeUnknown("interrupted");}
  catch(IOException e){throw new OutcomeUnknown("transport_failure");}
  if(raw.length>MAX_BODY)throw malformed();
  JsonNode parsed;
  try{parsed=json.readTree(raw);}catch(JacksonException e){parsed=null;}
  int status=response.statusCode();
  if(status==200||status==201){if(parsed==null||!parsed.isObject())throw malformed();return new Reply(status,parsed);}
  return new Reply(status,parsed);
 }

 /**
  * Turns a non-success into a refusal or an unknown. Any code outside the contract's shape is still "no release".
  * M08's own refusal codes pass through unchanged, including interaction_review_required (the pharmacy has not reviewed the drug interaction screening of this order version)
  * and interaction_contraindicated (an interaction in the approved list stops the order): the pharmacy screen explains each in EN/FR.
  */
 static RuntimeException failure(Reply r){
  String code=r.body()==null?"":r.body().path("code").asString("");
  if(r.status()>=400&&r.status()<500){
   if(r.status()==401)return new Violation("identity_denied");
   return new Violation(CODE.matcher(code).matches()?code:"release_refused");
  }
  return new OutcomeUnknown(CODE.matcher(code).matches()?code:"unexpected_status");
 }
 /** Same call, where every status but 200 and 201 is a failure. */
 private Reply expectOk(Actor actor,String method,String path,Map<String,Object> body){
  Reply r=send(actor,method,path,body);
  if(r.status()!=200&&r.status()!=201)throw failure(r);
  return r;
 }

 private static Map<String,Object> q(Quantity v){return Db.m("value",v.value().toPlainString(),"unitSystem",v.unitSystem(),"unitCode",v.unitCode());}
 private static UUID uuid(JsonNode n,String field){
  String s=n.path(field).asString("");
  try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw malformed();}
 }
 private static long number(JsonNode n,String field){
  if(!n.path(field).isIntegralNumber())throw malformed();
  return n.path(field).asLong();
 }
 private static Instant instant(JsonNode n,String field){
  try{return Instant.parse(n.path(field).asString(""));}catch(DateTimeParseException e){throw malformed();}
 }
 private static String digest(JsonNode n){
  String s=n.path("reservationDigest").asString("");
  if(!DIGEST.matcher(s).matches())throw malformed();
  return s;
 }

 /** Reads the decision strictly: a refusal must carry its code and an authorisation must not. */
 private static Decision decision(JsonNode n){
  Outcome outcome=switch(n.path("decision").asString("")){
   case "AUTHORIZED_FOR_HANDOVER"->Outcome.AUTHORIZED;
   case "DENIED"->Outcome.DENIED;
   default->throw malformed();
  };
  String denial=n.path("denialCode").isString()?n.path("denialCode").asString():null;
  if((outcome==Outcome.DENIED)==(denial==null)||(denial!=null&&!CODE.matcher(denial).matches()))throw malformed();
  return new Decision(uuid(n,"decisionId"),uuid(n,"ticketId"),uuid(n,"dispenseId"),outcome,number(n,"safetyRevision"),denial);
 }

 @Override public void preflight(Actor actor){gate.require();exchange.tokenFor(actor);}

 private static final Set<String> ALLERGY_STATES=Set.of("HAS_ALLERGIES","NO_KNOWN_ALLERGIES","NOT_ASSESSED");
 /** GET /api/v1/clinical/patients/{id}/allergies on the same clinical service, with the acting user's exchanged token. Any failure is UNKNOWN. */
 @Override public String allergyState(Actor actor,UUID patient){return allergyRead(actor,patient).state();}
 @Override public AllergyRead allergyRead(Actor actor,UUID patient){
  try{
   gate.require();
   String token=exchange.tokenFor(actor);
   HttpRequest request=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients/"+patient+"/allergies")).timeout(Duration.ofSeconds(3))
    .header("Authorization","Bearer "+token).header("Accept","application/json").GET().build();
   HttpResponse<InputStream> response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
   byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
   if(response.statusCode()!=200||raw.length>MAX_BODY)return AllergyRead.UNKNOWN;
   JsonNode n=json.readTree(raw);
   String state=n==null?"":n.path("assessmentState").asString("");
   if(!ALLERGY_STATES.contains(state))return AllergyRead.UNKNOWN;
   if(!patient.toString().equals(n.path("patientId").asString("")))return AllergyRead.UNKNOWN;
   // The last change: the newest allergy entry in force. A review that adds nothing is not a change.
   Instant changed=null;
   for(JsonNode entry:n.path("entries"))changed=later(changed,entry.path("recordedAt").asString(""));
   return new AllergyRead(state,changed);
  }catch(InterruptedException e){Thread.currentThread().interrupt();return AllergyRead.UNKNOWN;}
  catch(RuntimeException|IOException e){return AllergyRead.UNKNOWN;}
 }
 /** The later of the two times; a time that cannot be read is left out and never hides the allergy state. */
 private static Instant later(Instant known,String text){
  try{Instant t=Instant.parse(text);return known==null||t.isAfter(known)?t:known;}catch(java.time.format.DateTimeParseException e){return known;}
 }

 /** One read of the medication service with the acting user's exchanged token. */
 private HttpRequest read(Actor actor,String path){
  return HttpRequest.newBuilder(base.resolve(PREFIX+path)).timeout(Duration.ofSeconds(5))
   .header("Authorization","Bearer "+exchange.tokenFor(actor)).header("Accept","application/json").GET().build();
 }
 /** GET /api/v1/medication/interaction-list with the acting user's exchanged token. Anything but one whole, well-formed list refuses. */
 @Override public InteractionList interactionList(Actor actor){
  gate.require();
  HttpRequest request=read(actor,"/interaction-list");
  try{
   HttpResponse<InputStream> response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
   byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_LIST+1);}
   if(response.statusCode()!=200||raw.length>MAX_LIST)throw unreadList();
   JsonNode n=json.readTree(raw);
   String status=n.path("status").asString("");
   if("NOT_CONFIGURED".equals(status))return new InteractionList(false,null,List.of(),List.of());
   if(!"CONFIGURED".equals(status)||!n.path("contentVersion").isIntegralNumber()||!n.path("pairs").isArray()||!n.path("overrideReasonCodes").isArray())throw unreadList();
   List<InteractionPair> pairs=new ArrayList<>();
   for(JsonNode p:n.path("pairs")){
    String action=p.path("action").asString("");
    if(!INTERACTION_ACTIONS.contains(action))throw unreadList();
    pairs.add(new InteractionPair(side(p.path("a")),side(p.path("b")),p.path("severity").asString(""),p.path("code").asString(""),action));
   }
   List<String> reasons=new ArrayList<>();
   for(JsonNode r:n.path("overrideReasonCodes"))reasons.add(r.asString(""));
   return new InteractionList(true,n.path("contentVersion").asLong(),List.copyOf(pairs),List.copyOf(reasons));
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw unreadList();}
  catch(IOException|JacksonException e){throw unreadList();}
 }
 private static final Set<String> INTERACTION_ACTIONS=Set.of("BLOCK","OVERRIDE_REQUIRED","INFORM");
 private static Violation unreadList(){return new Violation("substitute_check_unavailable");}
 private static Set<String> side(JsonNode ids){
  Set<String> out=new HashSet<>();
  for(JsonNode id:ids)out.add(id.asString("").toUpperCase(Locale.ROOT));
  if(!ids.isArray()||out.isEmpty()||!out.stream().allMatch(MedicineCodes::isEntryId))throw unreadList();
  return out;
 }

 /** GET /api/v1/medication/orders/{id} with the acting user's exchanged token. Only the status is used: 200 is yes, 403 and 404 are no, anything else refuses. */
 @Override public boolean prescriptionVisible(Actor actor,UUID order){
  gate.require();
  HttpRequest request=read(actor,"/orders/"+order);
  int status;
  try{status=client.send(request,HttpResponse.BodyHandlers.discarding()).statusCode();}
  catch(InterruptedException e){Thread.currentThread().interrupt();throw new Violation("release_authority_unavailable");}
  catch(IOException e){throw new Violation("release_authority_unavailable");}
  if(status==200)return true;
  if(status==403||status==404)return false;
  throw new Violation(status==401?"identity_denied":"release_authority_unavailable");
 }

 /** GET /api/v1/medication/orders/{id}/prescription (contract medicuria-m08-pharmacy-prescription-v1): its paysLater only. */
 @Override public Boolean paysLater(Actor actor,UUID order){
  try{
   gate.require();
   HttpResponse<InputStream> response=client.send(read(actor,"/orders/"+order+"/prescription"),HttpResponse.BodyHandlers.ofInputStream());
   byte[] raw;try(InputStream in=response.body()){raw=in.readNBytes(MAX_BODY+1);}
   if(response.statusCode()!=200||raw.length>MAX_BODY)return null;
   JsonNode later=json.readTree(raw).path("paysLater");
   return later.isBoolean()?later.asBoolean():null;
  }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(IOException|RuntimeException e){return null;}
 }

 @Override public Ticket requestTicket(Actor actor,TicketRequest r){
  Reply reply=expectOk(actor,"POST","/orders/"+r.orderRef()+"/release-tickets",Db.m("commandId",r.commandId().toString(),"dispenseId",r.dispenseId().toString(),"orderVersion",r.orderVersion(),
   "patientId",r.patientRef().toString(),"reservationDigest",r.reservationDigest(),"proposedQuantity",q(r.quantity())));
  JsonNode t=reply.body();
  JsonNode quantity=t.path("quantity");
  BigDecimal value;
  try{value=new BigDecimal(quantity.path("value").asString(""));}catch(NumberFormatException e){throw malformed();}
  if(!r.quantity().unitSystem().equals(quantity.path("unitSystem").asString(""))||!r.quantity().unitCode().equals(quantity.path("unitCode").asString("")))throw new Violation("unit_mismatch");
  if(value.compareTo(r.quantity().value())!=0)throw new Violation("release_ticket_invalid");
  return new Ticket(uuid(t,"ticketId"),uuid(t,"dispenseId"),number(t,"safetyRevision"),number(t,"orderVersion"),digest(t),instant(t,"expiresAt"));
 }

 @Override public Decision consume(Actor actor,ConsumeRequest r){
  Reply reply=expectOk(actor,"POST","/release-tickets/"+r.ticketId()+"/consume",Db.m("commandId",r.commandId().toString(),"dispenseId",r.dispenseId().toString(),"orderVersion",r.orderVersion(),"reservationDigest",r.reservationDigest()));
  return decision(reply.body());
 }

 /** Contract 4.3: 404 is ABSENT, anything else that is not an answer is unknown. */
 @Override public Lookup lookup(Actor actor,UUID dispenseId){
  Reply reply=send(actor,"GET","/release-decisions/by-dispense/"+dispenseId,null);
  if(reply.status()==404)return new Lookup(LookupState.ABSENT,null);
  if(reply.status()!=200)throw failure(reply);
  JsonNode ticket=reply.body().path("ticket"),found=reply.body().path("decision");
  if(!dispenseId.equals(uuid(ticket,"dispenseId")))throw malformed();
  if(!found.isObject()){
   if(reply.body().path("stop").isObject())return new Lookup(LookupState.STOP_REQUESTED,null);
   return new Lookup(instant(ticket,"expiresAt").isAfter(clock.instant())?LookupState.PENDING:LookupState.EXPIRED,null);
  }
  Decision d=decision(found);
  if(!dispenseId.equals(d.dispenseId())||!d.ticketId().equals(uuid(ticket,"ticketId")))throw malformed();
  if(reply.body().path("stop").isObject()&&d.outcome()==Outcome.AUTHORIZED)return new Lookup(LookupState.STOP_REQUESTED,d);
  return new Lookup(d.outcome()==Outcome.AUTHORIZED?LookupState.AUTHORIZED:LookupState.DENIED,d);
 }

 @Override public String handoverRefusal(Actor actor,UUID dispenseId){
  try{
   Reply reply=send(actor,"GET","/release-decisions/by-dispense/"+dispenseId,null);
   if(reply.status()!=200||!dispenseId.equals(uuid(reply.body().path("ticket"),"dispenseId")))return null;
   if(reply.body().path("patientDeceased").asBoolean(false))return "patient_deceased";
   return reply.body().path("stop").isObject()?"stop_requested":null;
  }catch(RuntimeException unknown){return null;}
 }

 @Override public void confirmHandover(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,Quantity quantity){
  confirmHandover(actor,commandId,ticketId,dispenseId,handedOverBy,occurredAt,quantity,null);
 }
 @Override public void confirmHandover(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,Quantity quantity,ProductGiven given){
  Map<String,Object> body=Db.m("commandId",commandId.toString(),"dispenseId",dispenseId.toString(),"handedOverBy",handedOverBy.toString(),"occurredAt",occurredAt.toString(),"dispensedQuantity",q(quantity));
  if(given!=null)body.put("productGiven",Db.m("medicationDisplay",given.name(),"doseValue",given.doseValue().toPlainString(),"doseUnitCode",given.doseUnitCode()));
  expectOk(actor,"POST","/release-tickets/"+ticketId+"/handover-confirmation",body);
 }

 @Override public void resolveStop(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,boolean occurred,UUID resolvedBy){
  settle(actor,commandId,ticketId,dispenseId,occurred?"HANDOVER_OCCURRED":"HANDOVER_DID_NOT_OCCUR",resolvedBy);
 }
 @Override public void givenInError(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID recordedBy){settle(actor,commandId,ticketId,dispenseId,"GIVEN_IN_ERROR",recordedBy);}
 @Override public void questionAsked(Actor actor,UUID question,UUID order){
  JsonNode receipt=expectOk(actor,"POST","/orders/"+order+"/pharmacy-questions",Db.m("commandId",question.toString())).body();
  if(!question.equals(uuid(receipt,"questionId")))throw malformed();
 }
 /** Ends the undecided ticket of stock that was put back. The receipt must be a denial of the same ticket and dispense. */
 @Override public void reservationReleased(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId){
  Decision receipt=decision(expectOk(actor,"POST","/release-tickets/"+ticketId+"/reservation-release",Db.m("commandId",commandId.toString(),"dispenseId",dispenseId.toString())).body());
  if(receipt.outcome()!=Outcome.DENIED||!ticketId.equals(receipt.ticketId())||!dispenseId.equals(receipt.dispenseId()))throw malformed();
 }
 /** Reports how a stop was settled after the release. The receipt must name the same ticket, dispense and outcome. */
 private void settle(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,String outcome,UUID resolvedBy){
  JsonNode receipt=expectOk(actor,"POST","/release-tickets/"+ticketId+"/stop-resolution",Db.m("commandId",commandId.toString(),"dispenseId",dispenseId.toString(),"outcome",outcome,"resolvedBy",resolvedBy.toString())).body();
  if(!ticketId.equals(uuid(receipt,"ticketId"))||!dispenseId.equals(uuid(receipt,"dispenseId"))||!outcome.equals(receipt.path("resolution").asString("")))throw malformed();
 }
}
