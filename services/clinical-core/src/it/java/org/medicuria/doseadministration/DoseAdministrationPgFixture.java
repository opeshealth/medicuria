package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRules;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M09 test support. OBVIOUSLY SYNTHETIC (urn:synthetic:*, zero-meaning numbers): none of this is a clinical value and none of it ships. The in-memory order stands in for M08, which has no implementation yet. */
final class DoseAdministrationPgFixture {
 static final String MEDS="urn:synthetic:medications",UNITS="urn:synthetic:units",ROUTES="urn:synthetic:routes",SITES="urn:synthetic:sites",INPUT="m07.allergy_status",PRIV="SYNTHETIC_ADMINISTER",FLAG="SYNTHETIC_ALERT",DOWNTIME="SYNTHETIC-DOWNTIME-PROC-1";
 static final Set<String> CAPS=Set.of("medication:facility","medication:read","medication:check","medication:administer","medication:dose:outcome","medication:witness","medication:correct");
 static final Coded MED=new Coded(MEDS,"M1"),UNIT=new Coded(UNITS,"U1"),ROUTE=new Coded(ROUTES,"R1"),SITE=new Coded(SITES,"S1");
 static final BigDecimal DOSE=new BigDecimal("7");
 /** The in-memory order stands in for M08 and is not under review unless a test says so. Real M08 assessed revisions are exercised in M08IssuanceToM09RecordPgIntegrationTest. */
 static final Long ASSESSED_AT_ANY_REVISION=Long.MAX_VALUE;
 final SafetyPgFixture fx=new SafetyPgFixture();
 final ModuleGate on=new ModuleGate("M09",Map.of("MEDICURIA_M09_ENABLED","true","MEDICURIA_M09_AUTHORIZATION_REF",AUTH)::get);
 final Map<UUID,DoseOrder> doses=new ConcurrentHashMap<>();
 volatile Verdict verdict=Verdict.MATCH;
 volatile ContentStatus content=ContentStatus.APPROVED;
 final DoseOrderPort orderPort=new DoseOrderPort(){
  @Override public Optional<DoseOrder> readDose(Connection c,TrustedAccessContext a,UUID d){return Optional.ofNullable(doses.get(d));}
  @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID d){return Optional.ofNullable(doses.get(d));}
  @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID p){return doses.values().stream().filter(o->o.patientId().equals(p)).toList();}
  @Override public List<DoseOrder> dueInScope(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant dueBy,int limit){
   // the in-memory orders all belong to the fixture's facility, as M08's rows would
   if(!a.facilityId().equals(fx.fac))return List.of();
   return doses.values().stream().filter(o->(patients==null||patients.contains(o.patientId()))&&!o.scheduledAt().isAfter(dueBy)).sorted(Comparator.comparing(DoseOrder::scheduledAt)).limit(limit).toList();}
 };
 final DoseAdministrationPorts ports=new DoseAdministrationPorts(orderPort,(a,d,p,r,m)->verdict,(a,m,v)->content);

 static String policyJson(boolean correctionWitness,String downtime){
  return "{\"requiredSafetyInputIds\":[\""+INPUT+"\"],\"identityMethods\":[\"SYNTHETIC_SCAN\",\"SYNTHETIC_MANUAL\"],\"manualIdentityMethods\":[\"SYNTHETIC_MANUAL\"],\"doseUnitSystems\":[\""+UNITS+"\"],\"routeSystems\":[\""+ROUTES+"\"],\"siteSystems\":[\""+SITES+"\"],"
   +"\"checkValidSeconds\":600,\"earlyToleranceSeconds\":3600,\"lateToleranceSeconds\":3600,\"lateEntryAfterSeconds\":900,\"witnessRequiredFlags\":[\""+FLAG+"\"],\"correctionWitnessRequired\":"+correctionWitness+",\"requiredPrivilegeCodes\":[\""+PRIV+"\"],"
   +"\"reasonCodes\":{\"OMITTED\":[\"SYNTHETIC_OMIT\"],\"REFUSED\":[\"SYNTHETIC_REFUSE\"],\"HELD\":[\"SYNTHETIC_HOLD\"],\"CORRECTION\":[\"SYNTHETIC_FIX\"],\"LATE\":[\"SYNTHETIC_LATE\"]},\"escalationRequiredOutcomes\":[\"OMITTED\"],\"downtimeProcedureRef\":"+(downtime==null?"null":"\""+downtime+"\"")+"}";
 }
 DoseAdministrationJdbc svc(TrustedAccessContext a){return new DoseAdministrationJdbc(fx.scoped(a),on,ports);}
 DoseAdministrationJdbc svc(TrustedAccessContext a,DoseAdministrationJdbc.Fault f){return new DoseAdministrationJdbc(fx.scoped(a),on,ports,f);}
 void activatePolicy(String json)throws Exception{
  var maker=fx.who(Set.of("medication:policy:propose"));var checker=fx.who(Set.of("medication:policy:approve"));
  int v=fx.inTx(maker,c->svc(maker).proposePolicy(c,maker,SafetyJson.parseObject(json),"SYNTHETIC-EVIDENCE-0001",fx.now));
  fx.inTx(checker,c->{svc(checker).approvePolicy(c,checker,v,fx.now);return null;});
 }
 /** Registry listing the M07 input only: dose events do not advance the revision unless a test adds m09.dose_event. */
 void activateRegistry(boolean withDoseEvent)throws Exception{
  fx.activate(SafetyGovernedConfig.REGISTRY,SafetyJson.parseObject("{\"inputs\":[{\"inputId\":\""+INPUT+"\",\"sourceModule\":\"M07\",\"sourceField\":\"allergy.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}"
   +(withDoseEvent?",{\"inputId\":\"m09.dose_event\",\"sourceModule\":\"M09\",\"sourceField\":\"dose.event\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}":"")+"]}"));
 }
 void setup(boolean withDoseEvent)throws Exception{fx.base();activateRegistry(withDoseEvent);activatePolicy(policyJson(true,DOWNTIME));}
 /** Records a synthetic allergy input through the real M07-style writer so the snapshot is complete. */
 void assess(UUID p)throws Exception{
  var a=fx.who(Set.of());
  fx.inTx(a,c->{var l=PatientSafetyState.lock(c,a,p);PatientSafetyState.advance(c,a,l,new PatientSafetyState.SafetyInputChange("M07",INPUT,"allergy_list",p,1,"NO_KNOWN_ALLERGIES",fx.now,"SYNTHETIC",UUID.randomUUID(),AUTH),null,fx.now);return null;});
 }
 /** Switches the second person for a dose without a scan off the way a hospital does (V1590): one administrator asks with a reason, another one agrees. */
 void manualDoseByOnePerson()throws Exception{byOnePerson("medication.manual_dose_second_person");}
 void byOnePerson(String rule)throws Exception{
  String inForce="SELECT count(*) FROM clinical_workflow_rules WHERE tenant_id=? AND facility_id=? AND rule_key=?";
  var asks=fx.who(Set.of(WorkflowRules.CHANGE));var agrees=fx.who(Set.of(WorkflowRules.CHANGE));
  assertTrue(fx.inTx(asks,c->WorkflowRules.change(c,asks,UUID.randomUUID(),rule,0L,false,"HOSPITAL_POLICY",fx.now)).waiting());
  assertTrue(fx.inTx(asks,c->WorkflowRules.change(c,asks,UUID.randomUUID(),rule,0L,false,"HOSPITAL_POLICY",fx.now)).waiting(),"nobody agrees with their own wish");
  assertEquals(0L,count(inForce,fx.tenant,fx.fac,rule),"the rule stays on until another person agrees");
  assertFalse(fx.inTx(agrees,c->WorkflowRules.change(c,agrees,UUID.randomUUID(),rule,0L,false,"HOSPITAL_POLICY",fx.now)).waiting());
  assertEquals(1L,count(inForce+" AND NOT enabled AND asked_by=? AND changed_by=?",fx.tenant,fx.fac,rule,asks.actorId(),agrees.actorId()));
 }
 TrustedAccessContext nurse(){return nurse(fx.tenant,fx.fac);}
 TrustedAccessContext nurse(UUID t,UUID f){return grant(fx.who(t,f,CAPS));}
 TrustedAccessContext grant(TrustedAccessContext a){
  try(Connection c=admin()){exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),UUID.randomUUID(),UUID.randomUUID(),a.actorId(),PRIV,"SYNTHETIC-EVIDENCE-0001",Timestamp.from(fx.now.minusSeconds(86400)),UUID.randomUUID(),Timestamp.from(fx.now.minusSeconds(86400)));}
  catch(SQLException e){throw new IllegalStateException(e);}
  return a;
 }
 DoseOrder dose(UUID p,Set<String> flags){return put(UUID.randomUUID(),p,1,"ACTIVE",flags,fx.now);}
 DoseOrder put(UUID id,UUID p,long version,String status,Set<String> flags,Instant at){DoseOrder o=new DoseOrder(id,p,UUID.nameUUIDFromBytes(id.toString().getBytes()),version,status,MED,null,"Synthetic M1",DOSE,UNIT,ROUTE,at,flags,null,ASSESSED_AT_ANY_REVISION);doses.put(id,o);return o;}
 static CheckInput check(DoseOrder o){return new CheckInput(o.doseId(),o.patientId(),o.orderVersion(),"SYNTHETIC_SCAN","SYNTHETIC-SCAN-0001",MED,DOSE,UNIT,ROUTE);}
 static AdministerInput give(DoseOrder o,UUID check,long rev,UUID witness,Instant at){return new AdministerInput(o.doseId(),o.patientId(),check,o.orderVersion(),rev,MED,DOSE,UNIT,ROUTE,SITE,at,witness,"REALTIME",null,null);}
}
