package org.medicuria.testdeployment;

import java.nio.file.Path;
import java.security.PrivateKey;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.security.AdmissionUnavailable;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.testdeployment.SyntheticFixtures.*;

/** The synthetic verifier accepts exactly the pinned synthetic issuer's signed token and nothing else; the roster is closed and fail-closed. */
final class SyntheticIdentityAndRosterTest {
 @TempDir Path dir;
 private final Instant now=Instant.parse("2026-11-08T12:00:00Z");
 private final Clock clock=Clock.fixed(now,ZoneOffset.UTC);
 private final UUID actor=UUID.randomUUID(),patient=UUID.randomUUID();
 private PrivateKey priv=KEY.pair().getPrivate();
 private SyntheticDeploymentConfig cfg;private SyntheticTestIdentityVerifier verifier;private SyntheticRoster roster;private TrustedSessionAdmission admission;

 @BeforeEach void setUp()throws Exception{
  Path r=rosterFile(dir,HEADER+rosterLine(1,actor,TENANT,FACILITY,"encounter.write,bed:read",patient.toString(),true,true,false));
  cfg=SyntheticDeploymentConfig.fromEnvironment(env(r));
  verifier=new SyntheticTestIdentityVerifier(cfg,clock,now.plus(Duration.ofDays(31)));
  roster=SyntheticRoster.load(r);
  admission=new TrustedSessionAdmission(verifier,roster,cfg.issuer(),cfg.audience(),roster);
 }
 private String token(){return SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,actor,TENANT,FACILITY,now.minusSeconds(5),300);}
 private String payload(String iss,String aud,String sub,String extra,boolean mfa,boolean synthetic,long iat,long exp){
  return "{\"iss\":\""+iss+"\",\"aud\":\""+aud+"\",\"sub\":\""+sub+"\",\"tenant_id\":\""+TENANT+"\",\"facility_id\":\""+FACILITY+"\",\"jti\":\"abcdefabcdef123456\",\"iat\":"+iat+",\"nbf\":"+iat+",\"exp\":"+exp+",\"auth_time\":"+iat+",\"mfa\":"+mfa+",\"synthetic\":"+synthetic+extra+"}";
 }
 private String hdr(String alg,String typ,String kid){return "{\"alg\":\""+alg+"\",\"typ\":\""+typ+"\",\"kid\":\""+kid+"\"}";}
 private long t(long delta){return now.getEpochSecond()+delta;}
 /** A payload whose sign-in time differs from the time of the token. */
 private String good0(long iat,long exp,long signedIn){return payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,iat,exp).replace("\"auth_time\":"+iat,"\"auth_time\":"+signedIn);}
 private String good(String extra,boolean mfa,boolean synthetic,long iat,long exp){return SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),payload(ISSUER,AUDIENCE,actor.toString(),extra,mfa,synthetic,iat,exp));}

 @Test void aTokenFromThePinnedSyntheticIssuerIsAdmittedWithRosterPrivilegesOnly()throws Exception{
  Optional<TrustedAccessContext> ctx=admission.admit(token(),now);
  assertTrue(ctx.isPresent());
  assertEquals(actor,ctx.get().actorId());assertEquals(TENANT,ctx.get().tenantId());assertEquals(FACILITY,ctx.get().facilityId());
  assertEquals(Set.of("encounter.write","bed:read"),ctx.get().capabilities());assertEquals(Set.of(patient),ctx.get().permittedPatientIds());
 }
 @Test void everythingExceptThePinnedSignerIsRefused()throws Exception{
  assertTrue(admission.admit(null,now).isEmpty());
  assertTrue(admission.admit("not-a-jwt-but-long-enough",now).isEmpty());
  // alg none / HS256 / other typ / other kid / extra header member
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("none","at+jwt",KEY.kid()),payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"alg none");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("HS256","at+jwt",KEY.kid()),payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"alg HS256");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","JWT",KEY.kid()),payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"typ");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt","synthetic-test-kid-9999"),payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"kid");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,"{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":\""+KEY.kid()+"\",\"jku\":\"https://x.invalid\"}",payload(ISSUER,AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"jku header");
  // a different RSA key under the pinned kid (a real issuer's token, or an attacker's)
  assertTrue(admission.admit(SyntheticTestKit.mint(OTHER_KEY.pair().getPrivate(),KEY.kid(),ISSUER,AUDIENCE,actor,TENANT,FACILITY,now.minusSeconds(5),300),now).isEmpty(),"signature by another key");
  // tampered payload keeps the old signature
  String[] p=token().split("\\.");String forged=p[0]+"."+Base64.getUrlEncoder().withoutPadding().encodeToString(payload(ISSUER,AUDIENCE,UUID.randomUUID().toString(),"",true,true,t(-5),t(295)).getBytes())+"."+p[2];
  assertTrue(admission.admit(forged,now).isEmpty(),"payload swapped under an old signature");
 }
 @Test void claimsAreCheckedStrictly()throws Exception{
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),payload("https://accounts.google.com",AUDIENCE,actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"real issuer claim, even validly signed by the pinned key");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),payload(ISSUER,"medicuria-clinical-prod",actor.toString(),"",true,true,t(-5),t(295))),now).isEmpty(),"audience");
  assertTrue(admission.admit(good("",true,false,t(-5),t(295)),now).isEmpty(),"synthetic:false");
  assertTrue(admission.admit(good("",false,true,t(-5),t(295)),now).isPresent(),"mfa:false is the truth for a staff ID and PIN");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),good0(t(-5),t(295),t(-7200))),now).isPresent(),"signed in two hours ago, token is new");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),good0(t(-5),t(295),t(-86401))),now).isEmpty(),"signed in more than a day ago");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),good0(t(-5),t(295),t(-5)).replace("\"mfa\":true","\"mfa\":\"yes\"")),now).isEmpty(),"mfa must be true or false");
  assertTrue(admission.admit(good(",\"role\":\"admin\"",true,true,t(-5),t(295)),now).isEmpty(),"unknown claim");
  assertTrue(admission.admit(good("",true,true,t(-1000),t(-700)),now).isEmpty(),"expired");
  assertTrue(admission.admit(good("",true,true,t(600),t(900)),now).isEmpty(),"issued in the future");
  assertTrue(admission.admit(good("",true,true,t(-5),t(-5)+4000),now).isEmpty(),"lifetime above one hour");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),payload(ISSUER,AUDIENCE,actor.toString().toUpperCase(),"",true,true,t(-5),t(295))),now).isEmpty(),"non-canonical actor id");
  assertTrue(admission.admit(SyntheticTestKit.mintRaw(priv,hdr("RS256","at+jwt",KEY.kid()),payload(ISSUER,AUDIENCE,"not-a-uuid","",true,true,t(-5),t(295))),now).isEmpty());
  assertTrue(admission.admit(token(),now.plusSeconds(600)).isEmpty(),"after expiry");
 }
 /** A module the hospital switched off: the token names what to take away, the roster stays as it is, and the longest beginning decides. */
 @Test void aSwitchedOffModuleTakesItsRightsAndNoOthers()throws Exception{
  var r=SyntheticRoster.parse(Arrays.asList((HEADER+rosterLine(1,actor,TENANT,FACILITY,"bed:read,lab:order,medication:administer,medication:prescribe",patient.toString(),true,true,false)).split("\n")));
  var adm=new TrustedSessionAdmission(verifier,r,cfg.issuer(),cfg.audience(),r);
  var ctx=adm.admit(good(",\"medicuria_modules_off\":\"lab: medication: !medication:administer\"",true,true,t(-5),t(295)),now).orElseThrow();
  assertEquals(Set.of("bed:read","medication:administer"),ctx.capabilities());assertEquals(Set.of(patient),ctx.permittedPatientIds());
  assertEquals(Set.of("bed:read","lab:order","medication:prescribe"),adm.admit(good(",\"medicuria_modules_off\":\"medication:administer\"",true,true,t(-5),t(295)),now).orElseThrow().capabilities());
  assertEquals(4,adm.admit(token(),now).orElseThrow().capabilities().size(),"switched on again: the next token has no claim");
  assertEquals(Set.of(),adm.admit(good(",\"medicuria_modules_off\":\"bed: lab: medication:\"",true,true,t(-5),t(295)),now).orElseThrow().capabilities(),"signed in, without a right");
  assertTrue(adm.admit(good(",\"medicuria_modules_off\":\""+"lab: ".repeat(119)+"lab:\"",true,true,t(-5),t(295)),now).isPresent(),"a long list is still read");
  for(String bad:List.of("\"\"","\"LAB\"","\"lab:  bed:\"","true"))assertTrue(adm.admit(good(",\"medicuria_modules_off\":"+bad,true,true,t(-5),t(295)),now).isEmpty(),bad);
 }
 @Test void theJobsOfThePersonStandOnTheContextAndGiveNoRight()throws Exception{
  var plain=admission.admit(token(),now).orElseThrow();assertEquals(Set.of(),plain.jobs());
  var named=admission.admit(good(",\"medicuria_jobs\":[\"JOB_NURSE\",\"JOB_LABORATORY_SCIENTIST\"]",true,true,t(-5),t(295)),now).orElseThrow();
  assertEquals(Set.of("JOB_NURSE","JOB_LABORATORY_SCIENTIST"),named.jobs());assertEquals(plain.capabilities(),named.capabilities());
  assertTrue(admission.admit(good(",\"medicuria_modules_off\":\"lab:\",\"medicuria_jobs\":[\"JOB_NURSE\"]",true,true,t(-5),t(295)),now).isPresent(),"beside the list of switched-off modules");
  for(String bad:List.of("\"JOB_NURSE\"","[]","[\"job\"]","[\"JOB_NURSE\",\"JOB_NURSE\"]","[true]"))
   assertTrue(admission.admit(good(",\"medicuria_jobs\":"+bad,true,true,t(-5),t(295)),now).isEmpty(),bad);
 }
 @Test void aRotatedOutKeyIsRefusedAfterItsValidityWindow()throws Exception{
  var short_=new SyntheticTestIdentityVerifier(cfg,clock,now.plusSeconds(1));
  assertTrue(short_.verifyOpaqueBearer(token()).isPresent());
  var expired=new SyntheticTestIdentityVerifier(cfg,clock,now.minusSeconds(1));
  assertTrue(expired.verifyOpaqueBearer(token()).isEmpty());
 }
 @Test void aSignedTokenForAnUnlistedRevokedOrInactiveActorIsStillRefused()throws Exception{
  UUID stranger=UUID.randomUUID();
  assertTrue(admission.admit(SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,stranger,TENANT,FACILITY,now.minusSeconds(5),300),now).isEmpty(),"not on the roster");
  assertTrue(admission.admit(SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,actor,UUID.randomUUID(),FACILITY,now.minusSeconds(5),300),now).isEmpty(),"roster entry is tenant-exact");
  assertTrue(admission.admit(SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,actor,TENANT,UUID.randomUUID(),now.minusSeconds(5),300),now).isEmpty(),"roster entry is facility-exact");
  UUID revoked=UUID.randomUUID(),off=UUID.randomUUID(),noShift=UUID.randomUUID();
  var r=SyntheticRoster.parse(Arrays.asList((HEADER+rosterLine(1,revoked,TENANT,FACILITY,"bed:read","",true,true,true)+rosterLine(2,off,TENANT,FACILITY,"bed:read","",false,true,false)+rosterLine(3,noShift,TENANT,FACILITY,"bed:read","",true,false,false)).split("\n")));
  var adm=new TrustedSessionAdmission(verifier,r,cfg.issuer(),cfg.audience(),r);
  for(UUID a:List.of(revoked,off,noShift))assertTrue(adm.admit(SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,a,TENANT,FACILITY,now.minusSeconds(5),300),now).isEmpty(),a.toString());
 }
 /** A retired job leaves its line with no permission: it gives nothing and the service still starts with everybody else. */
 @Test void aLineWithoutPermissionsIsSkippedAndTheOthersStay()throws Exception{
  UUID retired=UUID.randomUUID();
  var r=SyntheticRoster.parse(Arrays.asList((HEADER+rosterLine(1,retired,TENANT,FACILITY,"","",true,true,true)+rosterLine(2,actor,TENANT,FACILITY,"","",true,true,false)+rosterLine(3,actor,TENANT,FACILITY,"bed:read","",true,true,false)).split("\n")));
  var adm=new TrustedSessionAdmission(verifier,r,cfg.issuer(),cfg.audience(),r);
  assertTrue(adm.admit(SyntheticTestKit.mint(priv,KEY.kid(),ISSUER,AUDIENCE,retired,TENANT,FACILITY,now.minusSeconds(5),300),now).isEmpty());
  assertEquals(Set.of("bed:read"),adm.admit(token(),now).orElseThrow().capabilities());
 }
 @Test void theVerifierCannotBeBuiltForARealLookingIssuer()throws Exception{
  var env=env(rosterFile(dir,HEADER+rosterLine(1,actor,TENANT,FACILITY,"bed:read","",true,true,false)));
  var good=SyntheticDeploymentConfig.fromEnvironment(env);
  assertNotNull(new SyntheticTestIdentityVerifier(good,clock,now.plusSeconds(60)));
  assertThrows(SyntheticDeploymentRefused.class,()->SyntheticDeploymentConfig.requireSyntheticIssuer("https://accounts.google.com"));
 }

 @Test void theRosterIsClosedAndRefusesAnythingAmbiguous()throws Exception{
  String ok=rosterLine(1,actor,TENANT,FACILITY,"bed:read","",true,true,false);
  assertDoesNotThrow(()->SyntheticRoster.parse(Arrays.asList((HEADER+ok).split("\n"))));
  String[][] bad={
   {"schema=other\nsynthetic=true\n"+ok,"schema"},{"schema=medicuria.synthetic-roster.v1\n"+ok,"synthetic_marker"},{"schema=medicuria.synthetic-roster.v1\nsynthetic=false\n"+ok,"synthetic_marker"},
   {HEADER+ok+ok.replace("grant.1.","grant.2."),"duplicate_actor"},{HEADER+ok+"grant.1.revoked=true\n","duplicate:grant.1.revoked"},
   {HEADER+ok.replace("bed:read","*"),"capability"},{HEADER+ok.replace("bed:read","bed:*"),"capability"},{HEADER+ok.replace("bed:read","BED READ"),"capability"},{HEADER+ok.replace("bed:read","bed:read,"),"capability"},
   {HEADER+ok+"role=admin\n","unknown_key:role"},{HEADER+ok+"grant.1.password=x\n","unknown_key:grant.1.password"},{HEADER+ok.replace(actor.toString(),"nope"),"uuid"},
   {HEADER+ok.replace("facilityActive=true","facilityActive=yes"),"boolean"},{HEADER+ok.replace("grant.1.revoked=false\n",""),"missing:revoked"},{HEADER,"size"},{HEADER+"garbage line\n","line"}};
  for(String[] b:bad){
   var e=assertThrows(SyntheticDeploymentRefused.class,()->SyntheticRoster.parse(Arrays.asList(b[0].split("\n"))),b[1]);
   assertTrue(e.code().startsWith("roster_invalid:"+b[1]),e.code()+" vs "+b[1]);
  }
 }
 @Test void syntheticConsentEvidenceExistsOnlyForAListedPatientAndAHeldCapability()throws Exception{
  var ctx=admission.admit(token(),now).orElseThrow();var src=roster.evidence(clock);
  var proof=src.resolve(ctx,patient,"encounter.write",now);
  assertTrue(proof.isPresent());assertEquals(patient,proof.get().patientId());assertEquals(actor,proof.get().actorId());
  assertTrue(proof.get().expiresAt().isBefore(now.plusSeconds(120)),"evidence is short-lived");
  assertTrue(src.resolve(ctx,UUID.randomUUID(),"encounter.write",now).isEmpty(),"another patient: IDOR");
  assertTrue(src.resolve(ctx,patient,"encounter.admission.approve",now).isEmpty(),"capability the roster did not grant");
  assertTrue(src.resolve(ctx,patient,"encounter.provision",now).isEmpty());
 }
 /** patientScope=facility-registered: a care grant also covers patients registered later; a grant without patients, and the default file, do not. */
 @Test void aCareGrantCanCoverEveryPatientRegisteredAtItsFacility()throws Exception{
  UUID later=UUID.randomUUID(),clerk=UUID.randomUUID();
  String care=rosterLine(1,actor,TENANT,FACILITY,"encounter.write",patient.toString(),true,true,false),desk=rosterLine(2,clerk,TENANT,FACILITY,"patient:register","",true,true,false);
  var id=new TrustedSessionAdmission.VerifiedIdentity(ISSUER,AUDIENCE,actor,TENANT,FACILITY,now.minusSeconds(5),now.plusSeconds(300),true,false);
  var deskId=new TrustedSessionAdmission.VerifiedIdentity(ISSUER,AUDIENCE,clerk,TENANT,FACILITY,now.minusSeconds(5),now.plusSeconds(300),true,false);
  SyntheticRoster.PatientDirectory registry=(t,f,a)->{assertEquals(TENANT,t);assertEquals(FACILITY,f);return Set.of(later);};
  var listed=SyntheticRoster.parse(Arrays.asList((HEADER+care+desk).split("\n"))).withDirectory(registry);
  assertFalse(listed.facilityScope());
  assertEquals(Set.of(patient),listed.forVerifiedIdentity(id).orElseThrow().patientIds(),"without the key the file is the only source");
  var open=SyntheticRoster.parse(Arrays.asList((HEADER+"patientScope=facility-registered\n"+care+desk).split("\n")));
  assertEquals(Set.of(patient),open.forVerifiedIdentity(id).orElseThrow().patientIds(),"no registry attached: listed patients only");
  open=open.withDirectory(registry);
  assertEquals(Set.of(patient,later),open.forVerifiedIdentity(id).orElseThrow().patientIds());
  assertEquals(Set.of(),open.forVerifiedIdentity(deskId).orElseThrow().patientIds(),"a grant that lists no patient gets no clinical scope");
  var broken=open.withDirectory((t,f,a)->{throw new IllegalStateException("registry down");});
  assertThrows(AdmissionUnavailable.class,()->broken.forVerifiedIdentity(id),"registry unreadable: 503, never a patient who seems not to exist");
  var e=assertThrows(SyntheticDeploymentRefused.class,()->SyntheticRoster.parse(Arrays.asList((HEADER+"patientScope=everyone\n"+care).split("\n"))));
  assertTrue(e.code().startsWith("roster_invalid:patientScope"),e.code());
 }
 @Test void registryPostureFollowsTheRosterAndRefusesUnlistedRevokedOrInactiveActors()throws Exception{
  UUID good=UUID.randomUUID(),revoked=UUID.randomUUID(),off=UUID.randomUUID();
  var r=SyntheticRoster.parse(Arrays.asList((HEADER+rosterLine(1,good,TENANT,FACILITY,"patient:register","",true,true,false)+rosterLine(2,revoked,TENANT,FACILITY,"patient:register","",true,true,true)+rosterLine(3,off,TENANT,FACILITY,"patient:register","",false,false,false)).split("\n")));
  Instant now=Instant.now();
  java.util.function.Function<UUID,TrustedAccessContext> ctx=a->new TrustedAccessContext(TENANT,FACILITY,a,Set.of("patient:register"),Set.of());
  assertTrue(r.facilityActive(ctx.apply(good))&&r.shiftValid(ctx.apply(good),now)&&r.grantsCurrent(ctx.apply(good),now));
  assertFalse(r.facilityActive(ctx.apply(revoked))||r.shiftValid(ctx.apply(revoked),now)||r.grantsCurrent(ctx.apply(revoked),now),"revoked");
  assertFalse(r.facilityActive(ctx.apply(off))||r.shiftValid(ctx.apply(off),now),"inactive facility and shift");
  UUID stranger=UUID.randomUUID();
  assertFalse(r.facilityActive(ctx.apply(stranger))||r.shiftValid(ctx.apply(stranger),now)||r.grantsCurrent(ctx.apply(stranger),now),"unlisted");
 }
 @Test void aStaffMemberOutsideTheFileHasOnlyTheRightsOfTheirApprovedJobsWhileTheyRun()throws Exception{
  UUID nurse=UUID.randomUUID(),cook=UUID.randomUUID(),revoked=UUID.randomUUID(),registered=UUID.randomUUID();
  Map<UUID,SyntheticRoster.Held> jobs=new HashMap<>(Map.of(nurse,new SyntheticRoster.Held(Set.of("patient:read"),true),cook,new SyntheticRoster.Held(Set.of("facility:view"),false),
    revoked,new SyntheticRoster.Held(Set.of("patient:read"),true)));
  boolean[] down={false};
  var file=SyntheticRoster.parse(Arrays.asList((HEADER+"patientScope=facility-registered\n"+rosterLine(1,actor,TENANT,FACILITY,"bed:read",patient.toString(),true,true,false)
    +rosterLine(2,revoked,TENANT,FACILITY,"bed:read","",true,true,true)).split("\n"))).withDirectory((t,f,a)->Set.of(registered));
  var r=file.withStaff((a,t,f)->{if(down[0])throw new IllegalStateException("down");return Optional.ofNullable(jobs.get(a));});
  java.util.function.Function<UUID,TrustedSessionAdmission.VerifiedIdentity> id=a->new TrustedSessionAdmission.VerifiedIdentity(ISSUER,AUDIENCE,a,TENANT,FACILITY,now.minusSeconds(5),now.plusSeconds(300),true,false);
  assertEquals(new TrustedSessionAdmission.Privileges(Set.of("patient:read"),Set.of(registered),true,true),r.forVerifiedIdentity(id.apply(nurse)).orElseThrow());
  assertEquals(Set.of(),r.forVerifiedIdentity(id.apply(cook)).orElseThrow().patientIds(),"a job without patients opens none");
  assertTrue(r.current(id.apply(nurse),now));
  assertTrue(r.grantsCurrent(new TrustedAccessContext(TENANT,FACILITY,nurse,Set.of(),Set.of()),now));
  // An emergency access in force opens its patient to a person whose scope does not already hold them.
  UUID urgent=UUID.randomUUID();
  var withAccess=file.withStaff(new SyntheticRoster.StaffRights(){
   @Override public Optional<SyntheticRoster.Held> of(UUID a,UUID t,UUID f){return Optional.ofNullable(jobs.get(a));}
   @Override public Set<UUID> emergency(UUID a,UUID t,UUID f){return a.equals(cook)?Set.of(urgent):Set.of();}
  });
  assertEquals(Set.of(urgent),withAccess.forVerifiedIdentity(id.apply(cook)).orElseThrow().patientIds());
  assertEquals(Set.of(registered),withAccess.forVerifiedIdentity(id.apply(nurse)).orElseThrow().patientIds());
  // The file wins: a person it lists is never looked up, and a revoked one stays revoked.
  assertEquals(file.forVerifiedIdentity(id.apply(actor)),r.forVerifiedIdentity(id.apply(actor)));
  assertTrue(r.forVerifiedIdentity(id.apply(revoked)).isEmpty()&&!r.current(id.apply(revoked),now));
  // Without the identity settings, with a wildcard and with an ended job: nothing. With the database down: no answer, and nobody gets in.
  assertTrue(file.forVerifiedIdentity(id.apply(nurse)).isEmpty());
  jobs.put(cook,new SyntheticRoster.Held(Set.of("*"),true));jobs.remove(nurse);
  assertTrue(r.forVerifiedIdentity(id.apply(cook)).isEmpty()&&r.forVerifiedIdentity(id.apply(nurse)).isEmpty()&&!r.current(id.apply(nurse),now));
  jobs.put(nurse,new SyntheticRoster.Held(Set.of("patient:read"),true));down[0]=true;
  assertThrows(AdmissionUnavailable.class,()->r.forVerifiedIdentity(id.apply(nurse)));
  assertThrows(AdmissionUnavailable.class,()->r.current(id.apply(nurse),now));
  assertTrue(r.current(id.apply(actor),now),"the file does not depend on the identity database");
  // The four settings go together.
  assertNull(SyntheticStaffRights.configured(k->null,java.util.Map.of()));
  assertThrows(SyntheticDeploymentRefused.class,()->SyntheticStaffRights.configured(k->k.endsWith("DB_URL")?"jdbc:postgresql://127.0.0.1/none":null,java.util.Map.of()));
 }
}
