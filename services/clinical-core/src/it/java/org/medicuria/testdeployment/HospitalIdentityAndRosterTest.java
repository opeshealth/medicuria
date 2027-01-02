package org.medicuria.testdeployment;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.testdeployment.SyntheticFixtures.*;

/** In hospital mode a person's rights come from the identity database only, the file names services, and a sign-in counts for what it was. */
final class HospitalIdentityAndRosterTest {
 @TempDir Path dir;
 private final UUID person=UUID.randomUUID(),service=UUID.randomUUID();
 private final Instant now=HospitalFixtures.CLOCK.instant();

 private static String refusal(String body){return assertThrows(SyntheticDeploymentRefused.class,()->SyntheticRoster.parseServices(Arrays.asList(body.split("\n")))).code();}
 private String line(){return HospitalFixtures.service(1,service,TENANT,FACILITY,"portal.consent.feed");}

 @Test void theFileHoldsServicesOnly(){
  assertDoesNotThrow(()->SyntheticRoster.parseServices(Arrays.asList((HospitalFixtures.HEADER+line()).split("\n"))));
  assertEquals("roster_lists_person",refusal(HospitalFixtures.HEADER+rosterLine(1,person,TENANT,FACILITY,"encounter.write","",true,true,false)),"no service name");
  assertEquals("roster_lists_person",refusal(HospitalFixtures.HEADER+line().replace("service=portal-choices-1","service=Dr Ngono")));
  assertEquals("roster_invalid:patients",refusal(HospitalFixtures.HEADER+line().replace("grant.1.patients=","grant.1.patients="+UUID.randomUUID())),"a service cares for nobody");
  assertEquals("roster_invalid:schema",refusal(SyntheticFixtures.HEADER+line()),"the file of a test deployment is not taken over as it is");
  assertEquals("roster_invalid:unknown_key:synthetic",refusal(HospitalFixtures.HEADER+"synthetic=true\n"+line()));
  assertEquals("roster_invalid:unknown_key:patientScope",refusal(HospitalFixtures.HEADER+"patientScope=listed\n"+line()));
 }
 @Test void theTestFileDoesNotKnowTheServiceLine(){
  assertTrue(assertThrows(SyntheticDeploymentRefused.class,()->SyntheticRoster.parse(Arrays.asList((SyntheticFixtures.HEADER+line()).split("\n")))).code().startsWith("roster_invalid:unknown_key:grant.1.service"));
 }
 /** Somebody who ever held a job is a person, whatever name the file gives them. Not knowing is a refusal too. */
 @Test void aServiceLineThatIsAMemberOfStaffRefusesTheStart(){
  var roster=SyntheticRoster.parseServices(Arrays.asList((HospitalFixtures.HEADER+line()).split("\n")));
  assertDoesNotThrow(()->SyntheticTestCompositionRoot.requireServicesOnly(roster,(actor,facility)->false));
  assertEquals("roster_lists_person",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticTestCompositionRoot.requireServicesOnly(roster,(actor,facility)->actor.equals(service)&&facility.equals(FACILITY))).code());
  assertEquals("staff_identity_unavailable",assertThrows(SyntheticDeploymentRefused.class,()->SyntheticTestCompositionRoot.requireServicesOnly(roster,(actor,facility)->{throw new IllegalStateException("down");})).code());
 }
 private String token(boolean mfa,String extra){
  long t=now.getEpochSecond();
  return SyntheticTestKit.mintRaw(KEY.pair().getPrivate(),"{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":\"hpl-issuer-1\"}",
   "{\"iss\":\""+HospitalFixtures.ISSUER+"\",\"aud\":\""+HospitalFixtures.AUDIENCE+"\",\"sub\":\""+person+"\",\"tenant_id\":\""+TENANT+"\",\"facility_id\":\""+FACILITY+"\",\"jti\":\"abcdefabcdef123456\",\"iat\":"+(t-5)+",\"nbf\":"+(t-5)+",\"exp\":"+(t+295)+",\"auth_time\":"+(t-5)+",\"mfa\":"+mfa+extra+"}");
 }
 private TrustedSessionAdmission admission(org.medicuria.hospital.HospitalDeploymentConfig cfg){
  UUID patient=UUID.randomUUID();
  var roster=SyntheticRoster.parseServices(Arrays.asList((HospitalFixtures.HEADER+line()).split("\n"))).withDirectory((t,f,a)->Set.of(patient))
   .withStaff((actor,tenant,facility)->actor.equals(person)?Optional.of(new SyntheticRoster.Held(Set.of("encounter.read"),true)):Optional.empty());
  return new TrustedSessionAdmission(cfg.identityVerifier(HospitalFixtures.CLOCK,now.plus(Duration.ofDays(1))),roster,cfg.issuer(),cfg.audience(),roster,cfg.singleFactorAdmitted());
 }
 @Test void aStaffIdWithAPinIsOneFactorAndIsRecordedAsOne()throws Exception{
  HospitalFixtures.needsPosix();
  var cfg=HospitalFixtures.config(HospitalFixtures.env(dir,HospitalFixtures.key()));
  var verifier=cfg.identityVerifier(HospitalFixtures.CLOCK,now.plus(Duration.ofDays(1)));
  assertFalse(verifier.verifyOpaqueBearer(token(false,"")).orElseThrow().mfa());assertTrue(verifier.verifyOpaqueBearer(token(true,"")).orElseThrow().mfa());
  var ctx=admission(cfg).admit(token(false,""),now).orElseThrow();
  assertEquals(Set.of("encounter.read"),ctx.capabilities(),"from the identity database");assertEquals(1,ctx.permittedPatientIds().size(),"the patients of the facility");
  assertTrue(admission(cfg).admit(token(false,",\"synthetic\":true"),now).isEmpty(),"a token of a test issuer is not a sign-in here");
  assertTrue(admission(cfg).admit(token(false,",\"synthetic\":false"),now).isEmpty(),"nor is a claim nobody here knows");
 }
 @Test void aHospitalThatAsksForTwoFactorsRefusesOne()throws Exception{
  HospitalFixtures.needsPosix();
  var e=HospitalFixtures.env(dir,HospitalFixtures.key());e.put("MEDICURIA_HOSPITAL_SIGN_IN_FACTORS","2");var cfg=HospitalFixtures.config(e);
  assertTrue(admission(cfg).admit(token(false,""),now).isEmpty());assertTrue(admission(cfg).admit(token(true,""),now).isPresent());
 }
}
