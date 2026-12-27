package org.medicuria.security;
import java.time.*;import java.util.*;
/**
 * A session is refused when it was revoked. When revocation cannot be checked nobody gets in, but that is "unavailable" (503) and not "signed out" (401). Plain program with a main method;
 * needs no database.
 */
public final class SessionEpochFenceTest{
 static int n=0;static void ok(boolean x){if(!x)throw new AssertionError("fence "+n);n++;}
 private static boolean unavailable(Runnable r){try{r.run();return false;}catch(AdmissionUnavailable e){return true;}}
 public static void main(String[] args){
  var now=Instant.parse("2026-10-30T00:00:00Z");UUID a=UUID.randomUUID(),t=UUID.randomUUID(),f=UUID.randomUUID();
  var identity=new TrustedSessionAdmission.VerifiedIdentity("issuer","audience",a,t,f,now.minusSeconds(10),now.plusSeconds(200),true,false);
  TrustedSessionAdmission.IdentityVerifier valid=token->Optional.of(identity);
  TrustedSessionAdmission.PrivilegeSource grants=id->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("patient:read"),Set.of(),true,true));
  var down=new TrustedSessionAdmission(valid,grants,"issuer","audience",SessionEpochFence.unavailable());
  ok(unavailable(()->down.admit("EXAMPLE_MOCK_TOKEN__",now)));
  var revoked=new TrustedSessionAdmission(valid,grants,"issuer","audience",(id,at)->false);
  ok(revoked.admit("EXAMPLE_MOCK_TOKEN__",now).isEmpty());
  var current=new TrustedSessionAdmission(valid,grants,"issuer","audience",(id,at)->id.actor().equals(a)&&at.equals(now));
  ok(current.admit("EXAMPLE_MOCK_TOKEN__",now).isPresent());ok(current.admit("EXAMPLE_MOCK_TOKEN__",now.plusSeconds(1)).isEmpty());
  var throwsFence=new TrustedSessionAdmission(valid,grants,"issuer","audience",(id,at)->{throw new IllegalStateException("revocation store down");});
  ok(unavailable(()->throwsFence.admit("EXAMPLE_MOCK_TOKEN__",now)));
  var rightsDown=new TrustedSessionAdmission(valid,id->{throw new IllegalStateException("rights store down");},"issuer","audience",(id,at)->true);
  ok(unavailable(()->rightsDown.admit("EXAMPLE_MOCK_TOKEN__",now)));
  // The session is judged first: an ended one is refused even while the rights cannot be read.
  ok(rightsDown.admit("EXAMPLE_MOCK_TOKEN__",now.plusSeconds(300)).isEmpty());
  System.out.println("PASS P03-B0012: "+n+" session freshness fence assertions (test claims only)");
 }
}
