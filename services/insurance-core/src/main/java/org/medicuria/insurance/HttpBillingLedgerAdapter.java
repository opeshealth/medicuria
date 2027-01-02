package org.medicuria.insurance;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * HTTP adapter from M20's {@link BillingLedgerPort} to the M19 ledger interface
 * ({@code /api/v1/operations/M19/billing/ledger/**}). Copy this file, unchanged, into services/insurance-core and expose it as the
 * {@code BillingLedgerPort} bean when {@code medicuria.insurance.billing-ledger.base-url} is set. See docs/architecture/contracts/M19_PRINT_RELAY_LEDGER_ADAPTER_2026-11-08.md.
 *
 * FAIL CLOSED: with no base URL, no bearer-token supplier, a blank token, any transport failure, any 5xx, 401 or 403, every call throws
 * Problem("billing_ledger_unavailable") and nothing is invented. A 4xx business answer becomes Problem("billing_ledger_rejected:" + M19 code).
 * The M19 caller scope (cell, facility) and grants come ONLY from the bearer token M19 verifies; the cell/facility arguments of the port are
 * not sent and are never trusted by M19. The token must carry m19:read (charge feed) and m19:payer (settlement) and be issued by the
 * platform's verified session seam: this class neither mints nor stores credentials.
 */
public final class HttpBillingLedgerAdapter implements BillingLedgerPort {
 private static final String BASE_PATH="/api/v1/operations/M19/billing/ledger";
 private final String baseUrl;
 private final Supplier<String> bearerToken;
 private final HttpClient client;
 private final Duration timeout;
 private final JsonMapper json=JsonMapper.builder().build();

 public HttpBillingLedgerAdapter(String baseUrl,Supplier<String> bearerToken,Duration timeout){
  this.baseUrl=baseUrl==null||baseUrl.isBlank()?null:baseUrl.replaceAll("/+$","");
  this.bearerToken=bearerToken;this.timeout=timeout==null?Duration.ofSeconds(10):timeout;
  this.client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
 }
 private static InsuranceApplication.Problem unavailable(){return new InsuranceApplication.Problem("billing_ledger_unavailable");}

 private void requireConfigured(){if(baseUrl==null||bearerToken==null)throw unavailable();}

 /**
  * One request to billing. 401, 403, 5xx, a lost connection or a missing token become "billing_ledger_unavailable" (may be tried again); any other
  * refusal carries billing's own error code to the caller.
  */
 private JsonNode call(HttpRequest.Builder b){return call(b,null);}
 /** With a facility the token is asked for that facility, because a retry runs outside any request. */
 private JsonNode call(HttpRequest.Builder b,UUID facility){
  requireConfigured();
  String token;
  try{token=facility!=null&&bearerToken instanceof BillingLedgerConfig.BillingLedgerBearer s?s.forFacility(facility):bearerToken.get();}catch(RuntimeException e){throw unavailable();}
  if(token==null||token.isBlank())throw unavailable();
  try{
   HttpResponse<String> r=client.send(b.timeout(timeout).header("Authorization","Bearer "+token).header("Accept","application/json").build(),
    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
   int s=r.statusCode();
   if(s>=200&&s<300)return json.readTree(r.body());
   if(s==401||s==403||s>=500)throw unavailable();
   String code="unspecified";
   try{JsonNode n=json.readTree(r.body());if(n.hasNonNull("error"))code=n.get("error").asString();}catch(RuntimeException ignored){}
   throw new InsuranceApplication.Problem("billing_ledger_rejected:"+code);
  }catch(InterruptedException e){Thread.currentThread().interrupt();throw unavailable();}
  catch(java.io.IOException|RuntimeException e){
   if(e instanceof InsuranceApplication.Problem p)throw p;
   throw unavailable();
  }
 }

 /** Reads the charges of one visit. An answer with a missing or malformed field is refused whole, never used in part. */
 @Override public EncounterCharges chargesForEncounter(UUID cell,UUID facility,UUID encounterRef){
  if(encounterRef==null)throw new InsuranceApplication.Problem("billing_ledger_invalid_charge");
  requireConfigured();
  JsonNode n=call(HttpRequest.newBuilder(URI.create(baseUrl+BASE_PATH+"/encounters/"+encounterRef+"/charges")).GET());
  try{
   List<Charge> out=new ArrayList<>();
   for(JsonNode c:n.get("charges"))
    out.add(new Charge(UUID.fromString(c.get("chargeId").asString()),c.get("codeSystem").asString(),c.get("code").asString(),c.get("description").asString(),
     c.get("quantity").asInt(),c.get("unitMinor").asLong(),c.get("totalMinor").asLong()));
   return new EncounterCharges(n.get("currency").asString(),n.get("snapshotRef").asString(),List.copyOf(out));
  }catch(NullPointerException|IllegalArgumentException e){throw new InsuranceApplication.Problem("billing_ledger_invalid_charge");}
 }

 /** Idempotent on commandId (sent as Idempotency-Key). {@code claimId} is the M19 claimRef used when the payer share was allocated. */
 @Override public String postPayerSettlement(UUID cell,UUID facility,UUID claimId,long amountMinor,String currency,String paymentRef,UUID commandId){
  if(claimId==null||commandId==null||currency==null||paymentRef==null)throw new InsuranceApplication.Problem("billing_ledger_rejected:invalid_request");
  return settle(claimId,Map.of("amountMinor",amountMinor,"currency",currency,"paymentRef",paymentRef),commandId);
 }
 /**
  * Posts the insurer's payment of a claim to billing and returns the posting reference. The command id is the idempotency key, so a repeat gives back
  * the same posting.
  */
 @Override public String settleClaim(UUID cell,UUID facility,UUID claimId,UUID encounterRef,String payerRef,long amountMinor,String currency,String paymentRef,UUID commandId){
  if(claimId==null||commandId==null||currency==null||paymentRef==null||encounterRef==null||payerRef==null)throw new InsuranceApplication.Problem("billing_ledger_rejected:invalid_request");
  return settle(claimId,Map.of("amountMinor",amountMinor,"currency",currency,"paymentRef",paymentRef,"encounterRef",encounterRef.toString(),"payerRef",payerRef),commandId);
 }
 /** As {@link #settleClaim}, for a claim that names the patient and the visit as written on the bill. */
 @Override public String settleVisit(UUID cell,UUID facility,UUID claimId,UUID patientRef,String visitCode,String payerRef,long amountMinor,String currency,String paymentRef,UUID commandId){
  if(claimId==null||commandId==null||currency==null||paymentRef==null||patientRef==null||visitCode==null||payerRef==null)throw new InsuranceApplication.Problem("billing_ledger_rejected:invalid_request");
  return settle(claimId,Map.of("amountMinor",amountMinor,"currency",currency,"paymentRef",paymentRef,"patientRef",patientRef.toString(),"visitCode",visitCode,"payerRef",payerRef),commandId);
 }
 /** Tells billing which part of the visit the insurer is asked to pay. Returns the amount billing really allocated, in minor units. */
 @Override public long shareClaim(UUID cell,UUID facility,UUID claimId,UUID encounterRef,String payerRef,long amountMinor,String currency,UUID commandId){
  if(claimId==null||commandId==null||currency==null||encounterRef==null||payerRef==null)throw new InsuranceApplication.Problem("billing_ledger_rejected:invalid_request");
  requireConfigured();
  String body=json.writeValueAsString(Map.of("encounterRef",encounterRef.toString(),"payerRef",payerRef,"amountMinor",amountMinor,"currency",currency));
  JsonNode n=call(HttpRequest.newBuilder(URI.create(baseUrl+BASE_PATH+"/claims/"+claimId+"/shares")).header("Content-Type","application/json")
   .header("Idempotency-Key",commandId.toString()).POST(HttpRequest.BodyPublishers.ofString(body)),facility);
  if(n.hasNonNull("allocatedMinor"))return n.get("allocatedMinor").asLong();
  throw unavailable();
 }
 private String settle(UUID claimId,Map<String,Object> fields,UUID commandId){
  requireConfigured();
  String body=json.writeValueAsString(fields);
  JsonNode n=call(HttpRequest.newBuilder(URI.create(baseUrl+BASE_PATH+"/claims/"+claimId+"/settlements")).header("Content-Type","application/json")
   .header("Idempotency-Key",commandId.toString()).POST(HttpRequest.BodyPublishers.ofString(body)));
  if(n.hasNonNull("postingRef"))return n.get("postingRef").asString();
  throw unavailable();
 }

 /** Idempotent on commandId. Billing finds the live payer shares by {@code claimId} (their claimRef) and releases them to the patient. */
 @Override public ClaimRelease releaseClaim(UUID cell,UUID facility,UUID claimId,String reason,UUID commandId){
  if(claimId==null||commandId==null||reason==null)throw new InsuranceApplication.Problem("billing_ledger_rejected:invalid_request");
  requireConfigured();
  String body=json.writeValueAsString(Map.of("reason",reason));
  JsonNode n=call(HttpRequest.newBuilder(URI.create(baseUrl+BASE_PATH+"/claims/"+claimId+"/write-off")).header("Content-Type","application/json")
   .header("Idempotency-Key",commandId.toString()).POST(HttpRequest.BodyPublishers.ofString(body)));
  // An answer without the released amount is not an answer: the claim is then not closed.
  if(n.hasNonNull("releasedMinor")&&n.hasNonNull("postingRef")&&n.get("releasedMinor").asLong()>=0)
   return new ClaimRelease(n.get("releasedMinor").asLong(),n.get("postingRef").asString());
  throw unavailable();
 }
}
