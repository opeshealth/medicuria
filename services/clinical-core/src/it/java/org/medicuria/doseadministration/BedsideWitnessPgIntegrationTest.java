package org.medicuria.doseadministration;

import java.sql.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.doseadministration.DoseAdministrationPgFixture.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * Bedside co-signature of a controlled medicine (nurse drawing, Medication round) on a REAL PostgreSQL as the restricted runtime role.
 * The staff sign-in service is a test double here that behaves as its contract states (verified user_ref or a refusal that never says why);
 * its own lockout is proven in services/staff-signin WitnessPinPgTest. Synthetic identifiers, staff IDs and PINs only.
 */
final class BedsideWitnessPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();
 private final SafetyPgFixture fx=m.fx;
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(SafetyRefused.class,r::run).code());}
 private static final String PIN="482913";

 /** The sign-in double: staff ID -> (actor, PIN). Counts every call, and keeps no PIN it was given. */
 private final Map<String,UUID> accounts=new ConcurrentHashMap<>();
 private final AtomicInteger calls=new AtomicInteger();
 private final WitnessPinVerifier signin=(id,pin)->{
  calls.incrementAndGet();
  try{UUID who=accounts.get(id);return who!=null&&Arrays.equals(pin,PIN.toCharArray())?Optional.of(who):Optional.empty();}
  finally{Arrays.fill(pin,'\0');}
 };
 private DoseAdministrationJdbc svc(TrustedAccessContext a){return new DoseAdministrationJdbc(fx.scoped(a),m.on,m.ports,signin);}
 private String staff(TrustedAccessContext a){String id="SYN-"+String.format("%06d",accounts.size()+1)+"-0";accounts.put(id,a.actorId());return id;}

 private record Ready(TrustedAccessContext nurse,DoseAdministrationPorts.DoseOrder order,DoseAdministrationJdbc.CheckResult check){}
 private Ready controlledDose()throws Exception{
  m.setup(false);UUID p=fx.patient();m.assess(p);var a=m.nurse();var o=m.dose(p,Set.of(FLAG));
  var ck=m.svc(a).check(a,UUID.randomUUID(),check(o),fx.now);assertTrue(ck.witnessRequired());
  return new Ready(a,o,ck);
 }
 private WitnessResultHolder bedside(Ready r,UUID command,String staffId,String pin){
  return new WitnessResultHolder(svc(r.nurse()).witnessAtBedside(r.nurse(),command,new BedsideWitnessInput(r.order().doseId(),r.order().patientId(),r.check().checkId(),staffId),pin.toCharArray(),fx.now));
 }
 private record WitnessResultHolder(DoseAdministrationJdbc.WitnessResult result){}
 private static long attestations(UUID dose)throws SQLException{return count("SELECT count(*) FROM medication_dose_witness_attestations WHERE dose_id=?",dose);}

 @Test void aVerifiedEligibleWitnessCoSignsOnceAndTheDoseIsRecordedWithThatWitness()throws Exception{
  ready();var r=controlledDose();var w=m.nurse();String id=staff(w);UUID cmd=UUID.randomUUID();
  var first=bedside(r,cmd,id,PIN).result();assertFalse(first.replayed());
  // A lost reply: the nurse's screen sends the same command again (the witness types the PIN again). Nothing new is written.
  var again=bedside(r,cmd,id,PIN).result();assertTrue(again.replayed());assertEquals(first.attestationId(),again.attestationId());
  assertEquals(1L,attestations(r.order().doseId()),"retry makes no duplicate");
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE command_id=? AND operation='medication.witness.bedside' AND outcome='OK'",cmd),"audited once, in the same transaction");
  assertEquals("BEDSIDE_PIN",str("SELECT witness_method FROM medication_dose_witness_attestations WHERE attestation_id=?",first.attestationId()));
  assertEquals(r.nurse().actorId().toString(),str("SELECT recorded_by::text FROM medication_dose_witness_attestations WHERE attestation_id=?",first.attestationId()));
  assertEquals(w.actorId().toString(),str("SELECT witness_id::text FROM medication_dose_witness_attestations WHERE attestation_id=?",first.attestationId()));
  // The same command with another witness is a different request: refused, not silently replayed.
  var other=m.nurse();String otherId=staff(other);
  refused("command_id_reused",()->bedside(r,cmd,otherId,PIN));
  // The attestation is found by administer() exactly like one from the witness's own queue.
  svc(r.nurse()).administer(r.nurse(),UUID.randomUUID(),give(r.order(),r.check().checkId(),r.check().safetyRevision(),null,fx.now),fx.now);
  assertEquals(w.actorId().toString(),str("SELECT witness_id::text FROM medication_dose_records WHERE dose_id=?",r.order().doseId()));
  // The PIN is nowhere in the database.
  assertEquals(0L,count("SELECT count(*) FROM safety_command_audit WHERE coalesce(detail_code,'') LIKE '%"+PIN+"%'"));
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_witness_attestations WHERE request_hash LIKE '%"+PIN+"%'"));
 }

 @Test void theNurseCannotWitnessTheirOwnDoseNorCanTheChecker()throws Exception{
  ready();var r=controlledDose();String own=staff(r.nurse());
  refused("witness_same_as_actor",()->bedside(r,UUID.randomUUID(),own,PIN));
  assertEquals(0L,attestations(r.order().doseId()));
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE operation='medication.witness.bedside' AND outcome='REFUSED' AND detail_code='witness_same_as_actor' AND actor_id=?",r.nurse().actorId()));
  // The database refuses it too, even if the service were bypassed: R509 (recorded_by <> witness) and the V509 shape check.
  try(Connection c=fx.scoped(r.nurse()).open();PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_witness_attestations(tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref,witness_method,recorded_by,bedside_pin_allowed) VALUES(?,?,?,?,?,?,?,'ADMINISTRATION',?,?,?,?,'BEDSIDE_PIN',?,true)")){
   int i=1;for(Object v:new Object[]{fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),"0".repeat(64),r.order().doseId(),r.order().patientId(),r.check().checkId(),r.nurse().actorId(),Timestamp.from(fx.now),AUTH,r.nurse().actorId()})s.setObject(i++,v);
   assertThrows(SQLException.class,s::executeUpdate,"witness = the nurse entering it");c.rollback();
  }
 }

 @Test void aWrongPinOrAnUnknownStaffIdIsTheSameRefusalAndWritesNothing()throws Exception{
  ready();var r=controlledDose();var w=m.nurse();String id=staff(w);
  refused("witness_not_verified",()->bedside(r,UUID.randomUUID(),id,"000000"));
  refused("witness_not_verified",()->bedside(r,UUID.randomUUID(),"SYN-999999-0",PIN));
  assertEquals(0L,attestations(r.order().doseId()));
  assertEquals(2L,count("SELECT count(*) FROM safety_command_audit WHERE operation='medication.witness.bedside' AND outcome='REFUSED' AND detail_code='witness_not_verified'"));
 }

 @Test void aWitnessWithoutTheWitnessGrantAtThisFacilityIsRefusedByServiceAndDatabase()throws Exception{
  ready();var r=controlledDose();var noGrant=fx.who(CAPS);String id=staff(noGrant);   // verified PIN, but no professional authority grant here
  refused("witness_not_eligible",()->bedside(r,UUID.randomUUID(),id,PIN));
  assertEquals(0L,attestations(r.order().doseId()));
  try(Connection c=fx.scoped(r.nurse()).open();PreparedStatement s=c.prepareStatement("INSERT INTO medication_dose_witness_attestations(tenant_id,facility_id,attestation_id,command_id,request_hash,dose_id,patient_id,purpose,check_id,witness_id,attested_at,authorization_ref,witness_method,recorded_by,bedside_pin_allowed) VALUES(?,?,?,?,?,?,?,'ADMINISTRATION',?,?,?,?,'BEDSIDE_PIN',?,true)")){
   int i=1;for(Object v:new Object[]{fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),"0".repeat(64),r.order().doseId(),r.order().patientId(),r.check().checkId(),noGrant.actorId(),Timestamp.from(fx.now),AUTH,r.nurse().actorId()})s.setObject(i++,v);
   assertEquals("23514",assertThrows(SQLException.class,s::executeUpdate).getSQLState(),"V509 guard: no witness grant");c.rollback();
  }
 }

 @Test void aFacilityThatSwitchedBedsideCoSignatureOffIsRefusedBeforeAnyPinIsChecked()throws Exception{
  ready();var r=controlledDose();var w=m.nurse();String id=staff(w);
  try(Connection c=admin()){exec(c,"INSERT INTO medication_witness_settings(tenant_id,facility_id,version,bedside_pin_enabled,reason,changed_by,changed_at) VALUES(?,?,1,false,'synthetic test: witness from own queue only',?,?)",fx.tenant,fx.fac,UUID.randomUUID(),Timestamp.from(fx.now));c.commit();}
  int before=calls.get();
  refused("bedside_witness_disabled",()->bedside(r,UUID.randomUUID(),id,PIN));
  assertEquals(before,calls.get(),"the witness's PIN attempt is not spent when the facility does not allow bedside co-signature");
  // The own-queue witness path stays available.
  assertNotNull(m.svc(w).witness(w,UUID.randomUUID(),new WitnessInput(r.order().doseId(),r.order().patientId(),"ADMINISTRATION",r.check().checkId()),fx.now).attestationId());
 }

 @Test void withoutTheSignInBackChannelTheBedsideWitnessIsUnavailableAndTheQueueStillWorks()throws Exception{
  ready();var r=controlledDose();var w=m.nurse();
  var plain=new DoseAdministrationJdbc(fx.scoped(r.nurse()),m.on,m.ports);
  refused("witness_pin_unavailable",()->plain.witnessAtBedside(r.nurse(),UUID.randomUUID(),new BedsideWitnessInput(r.order().doseId(),r.order().patientId(),r.check().checkId(),"SYN-000001-0"),PIN.toCharArray(),fx.now));
  assertNotNull(m.svc(w).witness(w,UUID.randomUUID(),new WitnessInput(r.order().doseId(),r.order().patientId(),"ADMINISTRATION",r.check().checkId()),fx.now).attestationId());
 }

 @Test void thePinArrayIsWipedOnEveryPath()throws Exception{
  ready();var r=controlledDose();var w=m.nurse();String id=staff(w);
  for(String typed:new String[]{id,"SYN-999999-0"}){
   char[] pin=PIN.toCharArray();
   try{svc(r.nurse()).witnessAtBedside(r.nurse(),UUID.randomUUID(),new BedsideWitnessInput(r.order().doseId(),r.order().patientId(),r.check().checkId(),typed),pin,fx.now);}catch(SafetyRefused ignored){}
   for(char ch:pin)assertEquals('\0',ch);
  }
 }
}
