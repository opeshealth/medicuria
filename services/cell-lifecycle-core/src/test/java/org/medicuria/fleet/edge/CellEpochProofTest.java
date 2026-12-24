package org.medicuria.fleet.edge;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/**
 * The proof sent with a forwarded request is bound to hospital, installation, epoch, method, path, query, token and
 * body, and cannot be replayed. Needs no database.
 */
class CellEpochProofTest {
 private static final UUID A=UUID.fromString("00000000-0000-4000-8000-000000000011");
 private static final UUID B=UUID.fromString("00000000-0000-4000-8000-000000000022");
 private static final UUID FACILITY=UUID.fromString("00000000-0000-4000-8000-000000000090");
 private static final String ROUTE="hospital-one.example";
 private static final String METHOD="POST";
 private static final String PATH="/api/v1/clinical/encounters/42";
 private static final String QUERY="kind=triage";
 private static final String JWT="synthetic-independent-verified-bearer-token";
 private static final byte[] PAYLOAD="{\"synthetic\":true}".getBytes(StandardCharsets.UTF_8);
 private static final Instant NOW=Instant.parse("2026-11-07T20:00:00Z");
 private static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
 private static final byte[] KEY="test-only-cell-proof-key-not-a-real-secret-123456789".getBytes(StandardCharsets.UTF_8);
 private final CellEpochProof.Binding local=new CellEpochProof.Binding(ROUTE,A,FACILITY,5,9);
 private final AtomicInteger calls=new AtomicInteger();
 private final ConcurrentHashMap<String,Boolean> nonces=new ConcurrentHashMap<>();
 private final AtomicReference<CellEpochProof.Binding> current=new AtomicReference<>(local);

 private CellEpochProof.Issuer issuer(){
  return new CellEpochProof.Issuer("epoch-key-01",KEY,CLOCK);
 }
 private CellEpochProof.Guard guard(Clock clock){
  return new CellEpochProof.Guard(Map.of("epoch-key-01",KEY),clock,
    (cell,nonce,expiry)->nonces.putIfAbsent(cell+":"+nonce,Boolean.TRUE)==null,
    new CellEpochProof.FencedTransaction(){
     @Override public <T> T withinFence(CellEpochProof.Binding binding,Callable<T> operation)
         throws Exception{
      if(!current.get().equals(binding))
       throw new CellEpochProof.Denied("cell_fence_stale");
      return operation.call();
     }
    });
 }
 private String sign(){return issuer().issue(local,METHOD,PATH,QUERY,JWT,PAYLOAD);}
 private String perform(CellEpochProof.Guard guard,String proof,CellEpochProof.Binding b,
  String method,String path,String query,String jwt,byte[] body){
  return guard.execute(proof,b,method,path,query,jwt,body,
   ()->{calls.incrementAndGet();return "accepted";});
 }
 private void reject(String code,Runnable r){
  var ex=assertThrows(CellEpochProof.Denied.class,r::run);
  assertEquals(code,ex.getMessage());
 }
 @Test void proofBindsHospitalFacilityCellEpochMethodPathQueryJwtAndPayload(){
  String proof=sign();
  assertTrue(proof.startsWith("e1."));
  assertFalse(proof.contains(JWT));
  assertFalse(proof.contains(ROUTE));
  assertEquals("accepted",perform(guard(CLOCK),proof,local,METHOD,PATH,QUERY,JWT,PAYLOAD));
  assertEquals(1,calls.get());
 }
 @Test void refusesReplayForSameCellEvenWithinEightSecondValidity(){
  var verifier=guard(CLOCK);String proof=sign();
  assertEquals("accepted",perform(verifier,proof,local,METHOD,PATH,QUERY,JWT,PAYLOAD));
  reject("cell_proof_replay",()->perform(verifier,proof,local,METHOD,PATH,QUERY,JWT,PAYLOAD));
  assertEquals(1,calls.get());
 }
 @Test void rejectsDifferentHospitalCellAndFacilityBindings(){
  String proof=sign();
  for(var binding:new CellEpochProof.Binding[]{
   new CellEpochProof.Binding("hospital-two.example",A,FACILITY,5,9),
   new CellEpochProof.Binding(ROUTE,B,FACILITY,5,9),
   new CellEpochProof.Binding(ROUTE,A,UUID.randomUUID(),5,9),
   new CellEpochProof.Binding(ROUTE,A,FACILITY,6,9),
   new CellEpochProof.Binding(ROUTE,A,FACILITY,5,10)
  }){
   reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,binding,
      METHOD,PATH,QUERY,JWT,PAYLOAD));
  }
  assertEquals(0,calls.get());
 }
 @Test void rejectsTamperedBodyOrModifiedJwtWithoutExecutingCommand(){
  String proof=sign();
  reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,local,
    METHOD,PATH,QUERY,"substituted-verified-token",PAYLOAD));
  reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,local,
    METHOD,PATH,QUERY,JWT,"{}".getBytes(StandardCharsets.UTF_8)));
  assertEquals(0,calls.get());
 }
 @Test void rejectsWrongMethodPathOrQuery(){
  String proof=sign();
  reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,local,
    "DELETE",PATH,QUERY,JWT,PAYLOAD));
  reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,local,
    METHOD,"/api/v1/clinical/encounters/43",QUERY,JWT,PAYLOAD));
  reject("cell_proof_binding_mismatch",()->perform(guard(CLOCK),proof,local,
    METHOD,PATH,"kind=other",JWT,PAYLOAD));
  assertEquals(0,calls.get());
 }
 @Test void staleProofAfterEpochSwitchIsRejectedEvenWithValidSignature(){
  String proof=sign();
  current.set(new CellEpochProof.Binding(ROUTE,A,FACILITY,6,10));
  reject("cell_fence_stale",()->perform(guard(CLOCK),proof,local,
    METHOD,PATH,QUERY,JWT,PAYLOAD));
  assertEquals(0,calls.get());
 }
 @Test void rejectsForgedHmacAndMalformedProofs(){
  String proof=sign();
  char last=proof.charAt(proof.length()-1);
  String bad=proof.substring(0,proof.length()-1)+(last=='A'?'E':'A');
  reject("invalid_cell_proof_signature",()->perform(guard(CLOCK),bad,local,
    METHOD,PATH,QUERY,JWT,PAYLOAD));
  for(String raw:new String[]{null,"","e1.AAA.AAA","e1.%%%."+ "a".repeat(43),
   "e1."+"x".repeat(4000)+"."+"a".repeat(43)}){
   reject("invalid_cell_proof",()->perform(guard(CLOCK),raw,local,
    METHOD,PATH,QUERY,JWT,PAYLOAD));
  }
  assertEquals(0,calls.get());
 }
 @Test void rejectsWrongKeyAndUnknownKeyId(){
  String proof=sign();
  byte[] other=KEY.clone();other[0]^=1;
  var badVerifier=new CellEpochProof.Guard(Map.of("epoch-key-01",other),CLOCK,
    (c,n,e)->true,new CellEpochProof.FencedTransaction(){
     @Override public <T> T withinFence(CellEpochProof.Binding b,Callable<T> op)throws Exception{
      return op.call();
     }
    });
  reject("invalid_cell_proof_signature",()->perform(badVerifier,proof,local,
    METHOD,PATH,QUERY,JWT,PAYLOAD));
 }
 @Test void rejectsExpiredAndFutureProofs(){
  String proof=sign();
  for(int delta:new int[]{-30,20}){
   Clock off=Clock.fixed(NOW.plusSeconds(delta),ZoneOffset.UTC);
   reject("cell_proof_expired",()->perform(guard(off),proof,local,
     METHOD,PATH,QUERY,JWT,PAYLOAD));
  }
  assertEquals(0,calls.get());
 }
 @Test void replayStoreOutageAndFenceLeaseErrorsFailClosed(){
  String proof=sign();
  var broken=new CellEpochProof.Guard(Map.of("epoch-key-01",KEY),CLOCK,
    (cell,nonce,expires)->{throw new IllegalStateException("postgres down");},
    new CellEpochProof.FencedTransaction(){
     @Override public <T> T withinFence(CellEpochProof.Binding b,Callable<T> op)throws Exception{
      return op.call();
     }
    });
  reject("cell_fence_unavailable",()->perform(broken,proof,local,
    METHOD,PATH,QUERY,JWT,PAYLOAD));
  assertEquals(0,calls.get());
 }
 @Test void rejectsInvalidRequestBeforeCryptographicOrDatabaseAccess(){
  String proof=sign();
  reject("invalid_cell_proof_request",()->perform(guard(CLOCK),proof,local,
    "TRACE",PATH,QUERY,JWT,PAYLOAD));
  reject("invalid_cell_proof_request",()->perform(guard(CLOCK),proof,local,
    METHOD,"/api/v1/../admin",QUERY,JWT,PAYLOAD));
  reject("invalid_cell_proof_request",()->perform(guard(CLOCK),proof,local,
    METHOD,PATH,QUERY,JWT,new byte[CellEdgeForwarder.MAX_REQUEST_BYTES+1]));
  assertEquals(0,calls.get());
 }
 @Test void secretIsClonedNotReferencedForLaterMutation(){
  byte[] mutable=KEY.clone();
  var signer=new CellEpochProof.Issuer("epoch-key-01",mutable,CLOCK);
  Arrays.fill(mutable,(byte)0);
  String proof=signer.issue(local,METHOD,PATH,QUERY,JWT,PAYLOAD);
  assertEquals("accepted",perform(guard(CLOCK),proof,local,METHOD,PATH,QUERY,JWT,PAYLOAD));
 }
}
