package org.medicuria.medication;

import java.util.*;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.medication.MedicationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M08's formulary and rule adapters over the active M30 content. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * The governed M08_RULE_PACKAGE configuration must name the same M30 package, {"rules":[{"m30PackageKey":"..."}]}, so connecting a package needs both the M30 reviews and the M08 maker-checker approval.
 * Severity follows the usual decision-support convention: CRITICAL is a hard stop, WARNING a soft stop that a reviewed override reason may clear, INFO is shown only. A WARNING or CRITICAL rule whose facts are missing
 * cannot be overridden: the facts must be supplied. M30 content is read before the patient lock is taken; a refusal found there is raised only when the rules are needed, so a replay still returns its first answer.
 */
public final class M30MedicationContent implements DrugReferencePort,RuleEvaluator {
 private final M30Content content;
 public M30MedicationContent(M30Content content){this.content=Objects.requireNonNull(content);}

 // ---------------------------------------------------------------- formulary and codes
 @Override public ResolvedDrug resolve(TrustedAccessContext a,UUID id,long version){return forDecision(a).resolve(a,id,version);}
 @Override public void validateCoding(TrustedAccessContext a,String kind,String system,String code){forDecision(a).validateCoding(a,kind,system,code);}
 @Override public EntryRoutes routes(TrustedAccessContext a,UUID id,long version){return forDecision(a).routes(a,id,version);}
 @Override public DrugReferencePort forDecision(TrustedAccessContext a){
  // The content service answered and no approved package is in force: the hospital has something to set up, nothing is out of reach.
  var session=content.open(a);var rules=session.rules().orElseThrow(()->new SafetyRefused("rule_package_unconfigured"));
  return new DrugReferencePort(){
   @Override public ResolvedDrug resolve(TrustedAccessContext x,UUID id,long version){
    var e=session.entry(id,version).orElseThrow(()->new SafetyRefused("formulary_entry_not_active"));
    return new ResolvedDrug(e.display(),null,null,e.highAlert(),true,e.controlled());
   }
   @Override public EntryRoutes routes(TrustedAccessContext x,UUID id,long version){
    var e=session.entry(id,version).orElseThrow(()->new SafetyRefused("formulary_entry_not_active"));
    try{return new EntryRoutes(e.route(),MedicationRoutes.choices(rules.definition(),e.route()),weightUnits(rules.definition()),doseLimit(rules.definition(),e));}
    catch(IllegalArgumentException malformed){throw new SafetyRefused("rule_evaluator_unconfigured");}
   }
   @Override public void validateCoding(TrustedAccessContext x,String kind,String system,String code){
    if(!(rules.definition().get("codeRefs") instanceof List<?> refs)||refs.stream().noneMatch(r->r instanceof Map<?,?> m&&kind.equals(m.get("kind"))&&system.equals(m.get("system"))&&code.equals(m.get("code"))))throw new SafetyRefused("invalid_order");
   }
  };
 }

 /**
  * Whether a rule of the approved package limits how much of this medicine may be ordered: a warning or a refusal with a highest dose ("order.dose.value" gt or gte) that is not
  * for another medicine. Only the facts of the medicine are given here, so a rule that also asks for the route or the patient counts. No limit is ever invented.
  */
 static boolean doseLimit(Map<String,Object> definition,M30Content.Entry entry){
  Set<String> limits=new HashSet<>();
  for(Object o:definition.get("rules") instanceof List<?> l?l:List.of())
   if(o instanceof Map<?,?> r&&r.get("when") instanceof Map<?,?> w&&(w.containsKey("all")?w.get("all"):w.get("any")) instanceof List<?> conditions
     &&conditions.stream().anyMatch(c->c instanceof Map<?,?> m&&"order.dose.value".equals(m.get("field"))&&("gt".equals(m.get("op"))||"gte".equals(m.get("op")))))limits.add(String.valueOf(r.get("id")));
  if(limits.isEmpty())return false;
  Map<String,Object> medicine=Map.of("product_code",entry.productCode(),"entry_key",entry.pin().subjectKey(),"high_alert",entry.highAlert());
  return M30RuleEngine.evaluate(definition,Map.of("order",medicine)).stream()
   .anyMatch(x->limits.contains(x.ruleId())&&!"INFO".equals(x.severity())&&x.outcome()!=M30RuleEngine.Outcome.NOT_FIRED);
 }
 /** The units in which the approved package accepts a body weight; empty when it names none, and then an order cannot carry one. */
 static List<Coding> weightUnits(Map<String,Object> definition){
  List<Coding> out=new ArrayList<>();
  if(definition.get("codeRefs") instanceof List<?> refs)for(Object r:refs)
   if(r instanceof Map<?,?> m&&"WEIGHT_UNIT".equals(m.get("kind"))&&m.get("system") instanceof String system&&m.get("code") instanceof String code)out.add(new Coding(system,code));
  return out;
 }

 // ---------------------------------------------------------------- rules
 @Override public Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot){throw new SafetyRefused("rule_evaluator_unconfigured");}
 @Override public RuleEvaluator forDecision(TrustedAccessContext a,UUID entryId,long entryVersion){return bound(a,entryId,entryVersion,false);}
 @Override public RuleEvaluator forExisting(TrustedAccessContext a,UUID entryId,long entryVersion){return bound(a,entryId,entryVersion,true);}
 @Override public Optional<String> contentStop(TrustedAccessContext a,UUID entryId,long entryVersion){return Optional.ofNullable(content.open(a).pinned(entryId,entryVersion).stop());}
 private RuleEvaluator bound(TrustedAccessContext a,UUID entryId,long entryVersion,boolean existing){
  M30Content.Entry entry=null;M30Content.Rules active=null;SafetyRefused refusal=null;
  try{
   var session=content.open(a);
   active=session.rules().orElseThrow(()->new SafetyRefused("rule_evaluator_unconfigured"));
   entry=(existing?Optional.ofNullable(session.pinned(entryId,entryVersion).entry()):session.entry(entryId,entryVersion)).orElseThrow(()->new SafetyRefused("formulary_entry_not_active"));
  }catch(SafetyRefused r){refusal=r;}
  return new Bound(entry,active,refusal);
 }
 private final class Bound implements RuleEvaluator {
  private final M30Content.Entry entry;private final M30Content.Rules active;private final SafetyRefused refusal;
  private Bound(M30Content.Entry entry,M30Content.Rules active,SafetyRefused refusal){this.entry=entry;this.active=active;this.refusal=refusal;}
  @Override public Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot){throw new SafetyRefused("rule_evaluator_unconfigured");}
  /**
   * Judges one order against the reviewed rule package.
   * A critical rule rejects. A warning, or a rule whose facts are missing, asks for review; only a plain warning can be overridden with a reason.
   * Refuses when the governed configuration names another package, or when the formulary version is not the one of the order.
   */
  @Override public Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot,PatientFacts patient){
   if(refusal!=null)throw refusal;
   if(!List.of(Map.of("m30PackageKey",content.packageKey())).equals(rules.payload().get("rules")))throw new SafetyRefused("rule_evaluator_unconfigured");
   if(!entry.id().equals(order.in().formularyEntryId())||entry.pin().subjectVersion()!=order.in().formularyVersion())throw new SafetyRefused("stale_version");
   List<Finding> findings=new ArrayList<>();boolean hard=false,soft=false,unknown=false;
   String ref="m30:"+active.pin().subjectKey()+"/"+active.pin().subjectVersion()+"/";
   // An entry written PARENTERAL accepts the routes the reviewed package lists for it; every other entry accepts only its own route.
   boolean routeAllowed;
   try{routeAllowed=MedicationRoutes.codes(active.definition(),entry.route()).contains(order.in().route().code());}
   catch(IllegalArgumentException malformed){throw new SafetyRefused("rule_evaluator_unconfigured");}
   if(!routeAllowed){hard=true;findings.add(new Finding("ROUTE_NOT_IN_FORMULARY_ENTRY","CRITICAL","m30:"+entry.pin().subjectKey()+"/"+entry.pin().subjectVersion()));}
   if(patient.uncodedAllergy()){soft=true;findings.add(new Finding("UNCODED_ALLERGY_NOT_EVALUATED","WARNING","m07:allergy-list"));}
   List<M30RuleEngine.Result> results;Map<String,Object> facts=facts(order,snapshot,patient);Set<String> said=new HashSet<>();
   try{results=M30RuleEngine.evaluate(active.definition(),facts);}
   catch(IllegalArgumentException e){throw new SafetyRefused("rule_evaluator_unconfigured");}
   for(var r:results){
    if(r.outcome()==M30RuleEngine.Outcome.NOT_FIRED)continue;
    said.add(r.ruleId());
    boolean fired=r.outcome()==M30RuleEngine.Outcome.FIRED;
    findings.add(new Finding(r.code(),fired?r.severity():"INDETERMINATE",ref+r.ruleId()));
    if("INFO".equals(r.severity()))continue;
    if(!fired)unknown=true;else if("CRITICAL".equals(r.severity()))hard=true;else soft=true;
   }
   Verdict v=hard?Verdict.REJECT:unknown||soft?Verdict.REVIEW_REQUIRED:Verdict.PASS;
   return new Evaluation(v,findings,soft&&!hard&&!unknown,List.of(active.pin(),entry.pin()),M30RuleEngine.basis(active.definition(),facts,said));
  }
  private static Map<String,Object> quantity(Quantity q){return Map.of("value",q.value(),"unit_system",q.unitSystem(),"unit",q.unitCode());}
  /** The fact names a reviewed rule may use. Absent facts stay absent, so a rule that needs one is INDETERMINATE. */
  private Map<String,Object> facts(OrderContent x,PatientSafetyState.Snapshot s,PatientFacts patient){
   OrderInput o=x.in();Map<String,Object> order=new HashMap<>(),inputs=new HashMap<>();
   order.put("product_code",entry.productCode());order.put("entry_key",entry.pin().subjectKey());order.put("high_alert",x.highAlert());order.put("priority",o.priority());order.put("as_needed",o.asNeeded());
   order.put("dose",quantity(o.dose()));order.put("route",o.route().code());order.put("frequency",o.frequency().code());
   if(o.duration()!=null)order.put("duration",quantity(o.duration()));
   if(o.dispense()!=null)order.put("dispense",quantity(o.dispense()));
   if(o.weight()!=null)order.put("weight",quantity(o.weight()));
   // A missing input is an absent fact: the rule that needs it is INDETERMINATE and says so, instead of comparing with a placeholder.
   for(var v:s.inputs())if(!v.missing())inputs.put(v.inputId().replace('.','_'),v.state());
   Map<String,Object> who=patient.state().facts();who.put("allergy_codes",patient.allergyCodes());who.put("active_entry_ids",patient.activeEntryIds());
   return Map.of("order",order,"safety",inputs,"patient",who);
  }
 }
}
