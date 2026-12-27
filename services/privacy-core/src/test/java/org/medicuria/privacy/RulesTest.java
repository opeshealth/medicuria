package org.medicuria.privacy;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.privacy.Rules.*;

/** The consent rules: refused by default, allowed only inside the exact consent, and no unsafe step. Needs no database. */
class RulesTest {
 @Test void defaultDenyOutsideExactConsentWindow(){
  Instant now=Instant.parse("2026-11-07T10:00:00Z");
  assertTrue(allowed("ACTIVE",now.minusSeconds(60),now.plusSeconds(60),now,true));
  assertFalse(allowed("ACTIVE",now.minusSeconds(60),now.plusSeconds(60),now,false));
  assertFalse(allowed("VERIFIED",now.minusSeconds(60),now.plusSeconds(60),now,true));
  assertFalse(allowed("ACTIVE",now.plusSeconds(60),now.plusSeconds(600),now,true));
  assertFalse(allowed("ACTIVE",now.minusSeconds(600),now,now,true));
 }
 @Test void lifecycleRejectsUnsafeTransitions(){
  transition("DRAFT","VERIFIED");transition("VERIFIED","ACTIVE");transition("ACTIVE","REVOKED");
  for(String bad:List.of("DRAFT:ACTIVE","ACTIVE:DRAFT","REVOKED:ACTIVE","VERIFIED:REVOKED")){
   var parts=bad.split(":");
   assertEquals("invalid_transition",assertThrows(Problem.class,()->transition(parts[0],parts[1])).code());
  }
 }
 @Test void actorPermissionsAreNotImplicit(){
  Actor a=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m32:read"));
  a.require("m32:read");
  assertEquals("permission_denied",assertThrows(Problem.class,()->a.require("m32:directive_activate")).code());
 }
 /** The refusal comes before the database is asked, so no database is needed here. */
 @Test void theOfficesListsNeedARightOfTheOffice(){
  var store=new PrivacyStore(null,null,null,java.time.Clock.systemUTC(),"medicuria_privacy_runtime");
  var careTeam=person("m32:read","m32:directive_create","m32:care_consent_record");
  for(var actor:List.of(careTeam,person("m32:read"),person("m32:case_review"))){
   for(String list:List.of("directives","privacy_cases","disclosures","legal_holds","erasure_requests"))
    assertEquals("permission_denied",assertThrows(Problem.class,()->store.listing(actor,list,0)).code(),list);
   assertEquals("permission_denied",assertThrows(Problem.class,()->store.breaches(actor,UUID.randomUUID())).code());
  }
  // Let through: the next check is the one that answers.
  for(String right:OFFICE)assertEquals("invalid_limit",assertThrows(Problem.class,()->store.listing(person("m32:read",right),"privacy_cases",0)).code(),right);
  for(String right:CONSENT_CHECKERS)assertEquals("invalid_limit",assertThrows(Problem.class,()->store.directivesForSubject(person("m32:read",right),null,0,0,null)).code(),right);
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.listing(person("m32:read"),"retention_policies",0)).code());
  // The care team still reads the consents of one patient.
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.directivesForSubject(careTeam,UUID.randomUUID(),0,0,"ACTIVE")).code());
 }
 /** The control panel's right opens the consent settings and the retention periods, and no list or case that names a patient. */
 @Test void theSettingsRightOpensSettingsOnly(){
  var store=new PrivacyStore(null,null,null,java.time.Clock.systemUTC(),"medicuria_privacy_runtime");
  var panel=person(SETTINGS);
  assertTrue(PERMISSIONS.contains(SETTINGS));assertFalse(OFFICE.contains(SETTINGS));
  for(String right:List.of("m32:read","m32:case_review","m32:retention_manage","m32:retention_review")){
   panel.requireSetting(right);person(right).requireSetting(right);
   assertEquals("permission_denied",assertThrows(Problem.class,()->person("m32:care_consent_record").requireSetting(right)).code(),right);
  }
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.listing(panel,"retention_policies",0)).code());
  for(var actor:List.of(panel,person("m32:read",SETTINGS)))for(String list:List.of("directives","privacy_cases","disclosures","legal_holds","erasure_requests"))
   assertEquals("permission_denied",assertThrows(Problem.class,()->store.listing(actor,list,0)).code(),list);
 }
 private static Actor person(String... rights){return new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(rights));}
 @Test void codesAndTimeAreBounded(){
  assertEquals("invalid_code",assertThrows(Problem.class,()->code("all-patients")).code());
  Instant now=Instant.now();
  assertEquals("invalid_effective_window",assertThrows(Problem.class,()->
   new Directive(UUID.randomUUID(),"CARE","WARD","READ",now,now)).code());
 }
 @Test void privacyCaseCategoriesAreExplicit(){
  assertEquals("invalid_case_category",assertThrows(Problem.class,()->
   new PrivacyCase(UUID.randomUUID(),"MARKETING","REASON")).code());
 }
}
