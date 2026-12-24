package org.medicuria.pharmacy;

import java.util.*;
import org.medicuria.pharmacy.Domain.Violation;
import org.medicuria.pharmacy.ReleaseAuthority.AllergyRead;
import org.medicuria.pharmacy.ReleaseAuthority.InteractionList;
import org.medicuria.pharmacy.ReleaseAuthority.InteractionPair;

/**
 * The allergy and interaction check of a medicine given instead of the prescribed one. The prescribing service screens the prescribed medicine only, so the
 * pharmacy compares the new one with the same approved interaction list and with the same rule: a pair counts when this medicine is on one side and another
 * prescription of the patient, active or held, is on the other. The pair says what happens (BLOCK, OVERRIDE_REQUIRED or INFORM); nothing is decided here.
 * Recorded allergies are never compared with a medicine: the list has names, not ingredients. A person reads them and says so.
 * Pure rules, no reads and no writes.
 */
record SubstituteCheck(String productCode,String allergyState,String status,Long contentVersion,List<Finding> findings,List<String> overrideReasonCodes,String digest){
 /** Another prescription of the patient: codes is every code certain to name its medicine. */
 record Other(UUID orderRef,String productCode,Collection<String> codes){}
 record Finding(String code,String severity,String action,List<Other> with){}

 /** Entry ids only: the approved list names medicines by their medicines-list entry. */
 private static Set<String> entries(Collection<String> codes){
  Set<String> out=new TreeSet<>();
  for(String c:codes)if(MedicineCodes.isEntryId(c))out.add(c);
  return out;
 }
 private static boolean meets(Set<String> side,Set<String> medicine){return medicine.stream().anyMatch(side::contains);}

 /**
  * status: NOT_CONFIGURED (the hospital has no approved list), NOT_COMPARABLE (a medicine is not on the medicines list, so nothing found does not mean
  * nothing there), CLEAR or FINDINGS. The first two are never a pass: the person says that they checked it.
  */
 static SubstituteCheck of(String product,Collection<String> codes,List<Other> others,InteractionList list,AllergyRead allergy){
  Set<String> mine=entries(codes);
  boolean comparable=!mine.isEmpty();
  List<Finding> found=new ArrayList<>();
  for(Other o:others)if(entries(o.codes()).isEmpty())comparable=false;
  if(list.configured())for(InteractionPair p:list.pairs()){
   List<Other> with=others.stream().filter(o->{
    Set<String> theirs=entries(o.codes());
    return meets(p.a(),mine)&&meets(p.b(),theirs)||meets(p.b(),mine)&&meets(p.a(),theirs);
   }).toList();
   if(!with.isEmpty())found.add(new Finding(p.code(),p.severity(),p.action(),with));
  }
  String status=!list.configured()?"NOT_CONFIGURED":!found.isEmpty()?"FINDINGS":comparable?"CLEAR":"NOT_COMPARABLE";
  // What the person saw, in one value: a new prescription, a new allergy or a new list makes an earlier answer void.
  List<String> seen=new ArrayList<>(List.of(product,allergy.state(),String.valueOf(allergy.changedAt()),status,String.valueOf(list.version())));
  found.stream().map(f->f.code()+"|"+f.severity()+"|"+f.action()+"|"+f.with().stream().map(o->o.orderRef()+"="+o.productCode()).sorted().toList()).sorted().forEach(seen::add);
  return new SubstituteCheck(product,allergy.state(),status,list.version(),List.copyOf(found),list.overrideReasonCodes(),Db.sha(String.join("\n",seen)));
 }

 boolean blocked(){return findings.stream().anyMatch(f->"BLOCK".equals(f.action()));}
 boolean overrideRequired(){return findings.stream().anyMatch(f->"OVERRIDE_REQUIRED".equals(f.action()));}
 boolean acknowledgementRequired(){return !"CLEAR".equals(status)||"HAS_ALLERGIES".equals(allergyState);}

 /** Refuses until the person who gives the medicine answered this very result. No second person is asked for. */
 void enforce(String readDigest,String overrideReason,boolean technician){
  if(blocked())throw new Violation("substitute_interaction_contraindicated");
  if(acknowledgementRequired()){
   if(readDigest==null)throw new Violation("substitute_check_not_acknowledged");
   if(!digest.equals(readDigest))throw new Violation("substitute_check_changed");
  }
  if(!overrideRequired())return;
  if(technician)throw new Violation("pharmacist_required");
  if(overrideReason==null)throw new Violation("substitute_override_required");
  if(!overrideReasonCodes.contains(overrideReason))throw new Violation("substitute_override_not_permitted");
 }
 /** For the screen. The release request makes the check again. */
 Map<String,Object> view(){
  List<Object> out=new ArrayList<>();
  for(Finding f:findings)out.add(Db.m("code",f.code(),"severity",f.severity(),"action",f.action(),"with",f.with().stream().map(o->Db.m("orderRef",o.orderRef(),"productCode",o.productCode())).toList()));
  return Db.m("productCode",productCode,"allergyState",allergyState,"status",status,"contentVersion",contentVersion,"findings",out,"overrideReasonCodes",overrideReasonCodes,
   "blocked",blocked(),"overrideRequired",overrideRequired(),"acknowledgementRequired",acknowledgementRequired(),"digest",digest);
 }
}
