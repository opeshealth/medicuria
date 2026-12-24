package org.medicuria.medication;

import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.medication.MedicationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.safety.SafetyPgFixture.*;

/** Shared M08 test support. Every drug, unit, rule, reason and lifetime here is OBVIOUSLY SYNTHETIC (urn:synthetic:*, SYNTH_*): none of it is clinical content and none of it ships as a default. */
final class MedicationPgSupport {
 static final String UNITS="urn:synthetic:units",ROUTES="urn:synthetic:routes",FREQ="urn:synthetic:frequencies",REQUIRED="m07.allergy_status";
 static final Set<String> CAPS=Set.of("medication:facility","medication:read","medication:prescribe","medication:assess","medication:authorize","medication:lifecycle","medication:reconcile","medication:config:propose","medication:config:approve","medication:dose:issue");
 static final Set<String> RELEASE_CAPS=Set.of("medication:facility","medication:release:request","medication:release:consume","medication:release:confirm","medication:release:read","medication:read");
 static final String DIGEST="a".repeat(64);
 final SafetyPgFixture fx=new SafetyPgFixture();
 final ModuleGate on=new ModuleGate("M08",Map.of("MEDICURIA_M08_ENABLED","true","MEDICURIA_M08_AUTHORIZATION_REF",AUTH)::get);
 final ModuleGate m07=new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get);
 volatile boolean highAlert=false;
 /** The name the formulary gives; null keeps the made-up one. */ String drugName;
 static DrugReferencePort drugs(MedicationPgSupport s){
  return new DrugReferencePort(){
   @Override public ResolvedDrug resolve(TrustedAccessContext a,UUID id,long v){return new ResolvedDrug(s.drugName!=null?s.drugName:"Synthetic drug "+id.toString().substring(0,8),null,null,s.highAlert,true);}
   @Override public void validateCoding(TrustedAccessContext a,String kind,String system,String code){if(!system.startsWith("urn:synthetic:"))throw new SafetyRefused("invalid_order");}
  };
 }
 volatile Verdict verdict=Verdict.PASS;volatile boolean overridable=true;volatile String finding="SYNTH_FINDING",basis="synthetic facts";
 final RuleEvaluator evaluator=(r,o,s)->new Evaluation(verdict,verdict==Verdict.PASS?List.of():List.of(new Finding(finding,"SYNTH","urn:synthetic:rule/1")),overridable,List.of(),basis);
 MedicationJdbc svc(TrustedAccessContext a){return new MedicationJdbc(fx.scoped(a),on,drugs(this),evaluator);}
 MedicationJdbc svc(BedOccupancyJdbc.Connections c){return new MedicationJdbc(c,on,drugs(this),evaluator);}
 MedicationRelease rel(TrustedAccessContext a){return new MedicationRelease(fx.scoped(a),on);}
 org.medicuria.allergy.AllergyJdbc allergies(BedOccupancyJdbc.Connections c){return new org.medicuria.allergy.AllergyJdbc(c,m07);}
 TrustedAccessContext prescriber(){return fx.who(union(CAPS,M07_CAPS));}
 static Set<String> union(Set<String> a,Set<String> b){Set<String> u=new HashSet<>(a);u.addAll(b);return u;}
 TrustedAccessContext pharmacy(){return fx.who(RELEASE_CAPS);}
 static Map<String,Object> registry(){
  return SafetyJson.parseObject("{\"inputs\":[{\"inputId\":\"m07.allergy_status\",\"sourceModule\":\"M07\",\"sourceField\":\"allergy.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"medication.active_orders\",\"sourceModule\":\"M08\",\"sourceField\":\"medication.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"medication.reconciled_history\",\"sourceModule\":\"M08\",\"sourceField\":\"medication.reconciled\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}]}");
 }
 static Map<String,Object> rules(){return SafetyJson.parseObject("{\"requiredInputIds\":[\""+REQUIRED+"\"],\"rules\":[{\"synthetic\":true}],\"overrideReasonCodes\":[\"SYNTH_OVERRIDE\"]}");}
 static Map<String,Object> policy(long ttl){return SafetyJson.parseObject("{\"ticketTtlSeconds\":"+ttl+"}");}
 void registryAndM07()throws Exception{
  fx.activate(SafetyGovernedConfig.REGISTRY,registry());
  fx.activate(SafetyGovernedConfig.M07_TERMINOLOGY,SafetyPgFixture.terminologyPayload(true));
  fx.activate(SafetyGovernedConfig.M07_FEED_POLICY,SafetyPgFixture.feedPolicyPayload());
  fx.activate(SafetyGovernedConfig.M07_FEED_CODE_MAP,SafetyPgFixture.feedMapPayload());
 }
 int activate(String kind,Map<String,Object> payload)throws Exception{
  var maker=fx.who(CAPS);var checker=fx.who(CAPS);
  int v=fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,payload,"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now));
  fx.inTx(checker,c->{MedicationConfig.approve(c,checker,kind,v,fx.now);return null;});
  return v;
 }
 void configured()throws Exception{fx.base();registryAndM07();activate(MedicationConfig.RULE_PACKAGE,rules());activate(MedicationConfig.RELEASE_POLICY,policy(600));}
 static Quantity unit(String v){return new Quantity(new java.math.BigDecimal(v),UNITS,"U1");}
 static OrderInput input(UUID patient,UUID encounter){return new OrderInput(patient,encounter,UUID.randomUUID(),1,"routine",unit("1.5"),new Coding(ROUTES,"R1"),new Coding(FREQ,"F1"),false,null,unit("10"),null,"Synthetic indication",null);}
 /** Gives the patient an assessed allergy state so the required input is present. */
 void assessAllergy(TrustedAccessContext a,UUID patient){allergies(fx.scoped(a)).assess(a,UUID.randomUUID(),patient,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now);}
 static long rev(UUID p)throws Exception{return count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);}
 static UUID id(Map<String,Object> m,String k){return UUID.fromString((String)m.get(k));}
 static int ver(Map<String,Object> m){return ((Long)m.get("version")).intValue();}
 record Authorized(UUID order,int version,long revision){}
 Authorized authorized(TrustedAccessContext a,UUID p)throws Exception{
  var d=svc(a).draft(a,UUID.randomUUID(),input(p,UUID.randomUUID()),fx.now);UUID o=id(d,"orderId");
  long r=rev(p);var z=svc(a).authorize(a,UUID.randomUUID(),o,1,r,null,MedicationInteractions.ACK_NOT_CONFIGURED,null,fx.now);
  // Pharmacy interaction review (V471): with no interaction content installed the pharmacist acknowledges "not checked" before any release ticket.
  var ph=pharmacy();svc(ph).reviewInteractions(ph,UUID.randomUUID(),o,ver(z),MedicationInteractions.ACK_NOT_CONFIGURED,null,fx.now);
  return new Authorized(o,ver(z),(Long)z.get("postRevision"));
 }
 /** Delays a commit until released, to hold the patient lock across a chosen barrier. commitsToPass skips earlier read transactions of the same command. */
 static BedOccupancyJdbc.Connections gated(BedOccupancyJdbc.Connections base,CountDownLatch reached,CountDownLatch go,int commitsToPass){
  var seen=new java.util.concurrent.atomic.AtomicInteger();
  return ()->{
   Connection real=base.open();
   return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(p,m,args)->{
    if(m.getName().equals("commit")&&seen.getAndIncrement()>=commitsToPass){reached.countDown();go.await(20,TimeUnit.SECONDS);}
    try{return m.invoke(real,args);}catch(java.lang.reflect.InvocationTargetException e){throw e.getCause();}
   });
  };
 }
 /** Simulates a crash at commit: the transaction never commits. */
 static BedOccupancyJdbc.Connections crashing(BedOccupancyJdbc.Connections base){
  return ()->{
   Connection real=base.open();
   return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(p,m,args)->{
    if(m.getName().equals("commit"))throw new java.sql.SQLException("synthetic crash","08006");
    try{return m.invoke(real,args);}catch(java.lang.reflect.InvocationTargetException e){throw e.getCause();}
   });
  };
 }
 Instant now(){return fx.now;}
}
