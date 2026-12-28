package org.medicuria.security;
import java.time.Instant;import java.util.*;import java.util.concurrent.atomic.AtomicInteger;
/**
 * A token becomes a trusted session only after identity, issuer, audience and permissions are verified. Plain program
 * with a main method; needs no database.
 */
public class TrustedSessionAdmissionTest {
 static int n;static void ok(boolean b,String m){if(!b)throw new AssertionError(m);n++;}
 public static void main(String[] args){
  var now=Instant.parse("2026-10-29T20:00:00Z");var actor=UUID.randomUUID();var tenant=UUID.randomUUID();var facility=UUID.randomUUID();
  var valid=new TrustedSessionAdmission.VerifiedIdentity("https://id.example.invalid","medicuria-clinical",actor,tenant,facility,now.minusSeconds(2),now.plusSeconds(120),true,false);
  var calls=new AtomicInteger();var token="synthetic_opaque_token";
  TrustedSessionAdmission.PrivilegeSource grant=c->{calls.incrementAndGet();return Optional.of(new TrustedSessionAdmission.Privileges(Set.of("patient:read"),Set.of(UUID.randomUUID()),true,true));};
  var service=new TrustedSessionAdmission(t->Optional.of(valid),grant,valid.issuer(),valid.audience());
  ok(service.admit(token,now).isPresent(),"verified identity admitted");
  ok(calls.get()==1,"privileges queried after validation");
  ok(service.admit("bad",now).isEmpty(),"short token denied");
  ok(service.admit(token,null).isEmpty(),"clock required");
  var otherIssuer=new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity("https://evil.invalid",valid.audience(),actor,tenant,facility,now,now.plusSeconds(20),true,false)),grant,valid.issuer(),valid.audience());
  ok(otherIssuer.admit(token,now).isEmpty(),"issuer pin");
  var otherAudience=new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity(valid.issuer(),"other",actor,tenant,facility,now,now.plusSeconds(20),true,false)),grant,valid.issuer(),valid.audience());
  ok(otherAudience.admit(token,now).isEmpty(),"audience pin");
  var noMfa=new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity(valid.issuer(),valid.audience(),actor,tenant,facility,now,now.plusSeconds(20),false,false)),grant,valid.issuer(),valid.audience());
  ok(noMfa.admit(token,now).isEmpty(),"MFA required");
  var revoked=new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity(valid.issuer(),valid.audience(),actor,tenant,facility,now,now.plusSeconds(20),true,true)),grant,valid.issuer(),valid.audience());
  ok(revoked.admit(token,now).isEmpty(),"revocation denied");
  ok(service.admit(token,now.plusSeconds(300)).isEmpty(),"expired denied");
  ok(service.admit(token,now.minusSeconds(30)).isEmpty(),"not-yet-issued denied");
  var noGrant=new TrustedSessionAdmission(t->Optional.of(valid),c->Optional.empty(),valid.issuer(),valid.audience());
  ok(noGrant.admit(token,now).isEmpty(),"missing privileges denied");
  var offShift=new TrustedSessionAdmission(t->Optional.of(valid),c->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("patient:read"),Set.of(),true,false)),valid.issuer(),valid.audience());
  ok(offShift.admit(token,now).isEmpty(),"off shift denied");
  var failure=new TrustedSessionAdmission(t->{throw new IllegalStateException("secret");},grant,valid.issuer(),valid.audience());
  boolean unavailable=false;try{failure.admit(token,now);}catch(AdmissionUnavailable e){unavailable=true;}
  ok(unavailable,"a verifier that fails lets nobody in and does not call the session ended");
  ok(calls.get()==1,"invalid identities never query grants");
  // One object that is both the fence and the source of rights is asked once: its privilege answer already refuses whom the fence refuses.
  var fenceAsked=new AtomicInteger();var rightsAsked=new AtomicInteger();var held=new boolean[]{true};
  var both=new TrustedSessionAdmission.FencedPrivilegeSource(){
   @Override public Optional<TrustedSessionAdmission.Privileges> forVerifiedIdentity(TrustedSessionAdmission.VerifiedIdentity i){
    rightsAsked.incrementAndGet();return held[0]?Optional.of(new TrustedSessionAdmission.Privileges(Set.of("patient:read"),Set.of(),true,true)):Optional.empty();}
   @Override public boolean current(TrustedSessionAdmission.VerifiedIdentity i,Instant at){fenceAsked.incrementAndGet();return held[0];}
  };
  var once=new TrustedSessionAdmission(t->Optional.of(valid),both,valid.issuer(),valid.audience(),both);
  ok(once.admit(token,now).isPresent(),"fenced source admits");
  ok(rightsAsked.get()==1&&fenceAsked.get()==0,"the rights of a fenced source are read once per request");
  held[0]=false;
  ok(once.admit(token,now).isEmpty(),"a person the fenced source no longer holds is refused at the next request");
  // A separate fence is still asked, also beside a fenced source: only the same object is trusted to have answered already.
  held[0]=true;var apart=new AtomicInteger();
  var split=new TrustedSessionAdmission(t->Optional.of(valid),both,valid.issuer(),valid.audience(),(i,at)->{apart.incrementAndGet();return false;});
  ok(split.admit(token,now).isEmpty()&&apart.get()==1,"a separate fence still decides");
  System.out.println("PASS: "+n+" session admission assertions (verifier stub, NO OIDC signature test)");
 }
}
