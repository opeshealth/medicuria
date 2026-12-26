package org.medicuria.allergy;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyRefused;

/**
 * M07 data shapes and shape validation. HL7 FHIR R4 AllergyIntolerance: type (allergy|intolerance), category, criticality, clinicalStatus
 * (active|inactive|resolved), verificationStatus (unconfirmed|presumed|confirmed|refuted|entered-in-error), code (terminology reference or text),
 * reaction.manifestation (terminology reference) and reaction.severity (mild|moderate|severe), onset, recorder/asserter. The FHIR value sets are used
 * as SHAPE; which terminology system is acceptable and which allergen maps to which consumer code is governed configuration (SafetyGovernedConfig), not code.
 */
public final class AllergyModel {
 private AllergyModel(){}
 public static final String MODULE="M07",INPUT_ID="m07.allergy_status",ENTITY_TYPE="allergy_list";
 public static final Set<String> TYPES=Set.of("allergy","intolerance"),CATEGORIES=Set.of("food","medication","environment","biologic"),CRITICALITY=Set.of("low","high","unable-to-assess");
 public static final Set<String> CLINICAL=Set.of("active","inactive","resolved"),VERIFICATION=Set.of("unconfirmed","presumed","confirmed","refuted","entered-in-error"),SEVERITY=Set.of("mild","moderate","severe");
 public static final Set<String> SOURCES=Set.of("PATIENT","CAREGIVER","CLINICIAN","EXTERNAL_RECORD","TRANSFER_DOCUMENT");
 public static final Set<String> STATES=Set.of("UNKNOWN","NO_KNOWN_ALLERGIES","HAS_ALLERGIES");
 public static final Set<String> DISPOSITIONS=Set.of("CONFIRM_CURRENT","RESOLVE","REFUTE","ENTER_IN_ERROR","ADD_INCOMING");
 public static final Set<String> CONTEXTS=Set.of("ADMISSION","TRANSFER","DISCHARGE");
 static final Pattern SYSTEM=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}$"),VERSION=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,63}$");
 static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,127}$"),REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");

 public record Reaction(String system,String code,String display,String severity){}
 public record Entry(String type,String category,String criticality,String verificationStatus,String clinicalStatus,String substanceSystem,String substanceCode,String substanceVersion,
                     String substanceDisplay,String substanceText,List<Reaction> reactions,LocalDate onsetOn,String sourceType,String sourceRef,String reasonCode){}
 public record Line(String disposition,UUID allergyId,Integer observedVersion,String reasonCode,Entry incoming){}
 public record ReconInput(String contextType,UUID contextRef,String declaredState,String reasonCode,String sourceType,String sourceRef,List<Line> lines){}

 public static boolean live(String clinicalStatus,String verificationStatus){return "active".equals(clinicalStatus)&&!"refuted".equals(verificationStatus);}
 public static boolean live(Entry e){return live(e.clinicalStatus(),e.verificationStatus());}

 private static String strip(String s){return s==null?null:s.strip();}
 private static String blankToNull(String s){return s==null||s.isBlank()?null:s.strip();}
 /** Canonical form used for storage and for replay comparison. */
 public static Entry normalize(Entry e){
  if(e==null)throw new SafetyRefused("invalid_entry");
  List<Reaction> rs=new ArrayList<>();
  if(e.reactions()!=null)for(Reaction r:e.reactions())rs.add(r==null?null:new Reaction(strip(r.system()),strip(r.code()),blankToNull(r.display()),blankToNull(r.severity())));
  return new Entry(strip(e.type()),blankToNull(e.category()),blankToNull(e.criticality()),strip(e.verificationStatus()),blankToNull(e.clinicalStatus()),blankToNull(e.substanceSystem()),blankToNull(e.substanceCode()),
   blankToNull(e.substanceVersion()),blankToNull(e.substanceDisplay()),blankToNull(e.substanceText()),List.copyOf(rs),e.onsetOn(),strip(e.sourceType()),blankToNull(e.sourceRef()),blankToNull(e.reasonCode()));
 }
 private static boolean text(String s,int max){
  if(s==null||s.isBlank()||s.length()>max)return false;
  for(int i=0;i<s.length();i++)if(Character.isISOControl(s.charAt(i)))return false;
  return true;
 }
 public enum Mode{RECORD,CORRECT,INCOMING}

 /** Shape rules that need no configuration. Configuration-dependent rules (accepted terminology systems) are applied by {@link #checkBindings}. */
 public static void validate(Entry e,Mode mode,Instant now){validate(e,mode,now.atZone(ZoneOffset.UTC).toLocalDate());}
 /** @param today the calendar day in the hospital (HospitalDay): an allergy that began today is accepted from midnight on */
 public static void validate(Entry e,Mode mode,LocalDate today){
  if(e==null||e.type()==null||!TYPES.contains(e.type())||(e.category()!=null&&!CATEGORIES.contains(e.category()))||(e.criticality()!=null&&!CRITICALITY.contains(e.criticality()))
     ||e.verificationStatus()==null||!VERIFICATION.contains(e.verificationStatus())||(e.clinicalStatus()!=null&&!CLINICAL.contains(e.clinicalStatus())))throw new SafetyRefused("invalid_entry");
  // FHIR ait-1 / ait-2
  if(("entered-in-error".equals(e.verificationStatus()))!=(e.clinicalStatus()==null))throw new SafetyRefused("invalid_entry");
  boolean coded=e.substanceSystem()!=null||e.substanceCode()!=null;
  if(coded){
   if(e.substanceSystem()==null||e.substanceCode()==null||e.substanceText()!=null||!SYSTEM.matcher(e.substanceSystem()).matches()||!CODE.matcher(e.substanceCode()).matches()
      ||(e.substanceVersion()!=null&&!VERSION.matcher(e.substanceVersion()).matches())||(e.substanceDisplay()!=null&&!text(e.substanceDisplay(),200)))throw new SafetyRefused("invalid_entry");
  }else{
   if(e.substanceText()==null||!text(e.substanceText(),200)||e.substanceVersion()!=null||e.substanceDisplay()!=null)throw new SafetyRefused("invalid_entry");
  }
  if(e.reactions()==null||e.reactions().size()>20)throw new SafetyRefused("invalid_entry");
  for(Reaction r:e.reactions()){
   if(r==null||r.system()==null||!SYSTEM.matcher(r.system()).matches()||r.code()==null||!CODE.matcher(r.code()).matches()||(r.display()!=null&&!text(r.display(),200))||(r.severity()!=null&&!SEVERITY.contains(r.severity())))throw new SafetyRefused("invalid_entry");
  }
  if(e.onsetOn()!=null&&e.onsetOn().isAfter(today))throw new SafetyRefused("invalid_entry");
  if(e.sourceType()==null||!SOURCES.contains(e.sourceType())||(e.sourceRef()!=null&&!REF.matcher(e.sourceRef()).matches()))throw new SafetyRefused("invalid_entry");
  if(e.reasonCode()!=null&&!REASON.matcher(e.reasonCode()).matches())throw new SafetyRefused("invalid_entry");
  switch(mode){
   case RECORD,INCOMING->{
    if(!"active".equals(e.clinicalStatus())||!Set.of("unconfirmed","presumed","confirmed").contains(e.verificationStatus()))throw new SafetyRefused("invalid_entry");
   }
   case CORRECT->{
    if(e.reasonCode()==null)throw new SafetyRefused("reason_required");
    if(Set.of("refuted","entered-in-error").contains(e.verificationStatus())&&e.reasonCode()==null)throw new SafetyRefused("reason_required");
   }
  }
 }

 /** Governed terminology bindings (M07_TERMINOLOGY_BINDINGS). Absent configuration refuses; it never means "any system is fine".
  * Only the list that comes with Medicuria may end in "*": every list published in this hospital's Medicuria (V1402). A hospital's own list names each system. */
 @SuppressWarnings("unchecked")
 public static void checkBindings(Entry e,Map<String,Object> bindings){
  if(bindings==null)throw new SafetyRefused("terminology_unconfigured");
  Set<String> substance=new HashSet<>((List<String>)bindings.get("substanceSystems")),manifest=new HashSet<>((List<String>)bindings.get("manifestationSystems"));
  if(e.substanceSystem()!=null){
   if(!accepted(substance,e.substanceSystem()))throw new SafetyRefused("terminology_system_not_allowed");
  }else if(!Boolean.TRUE.equals(bindings.get("allowUncodedSubstance")))throw new SafetyRefused("uncoded_substance_not_allowed");
  for(Reaction r:e.reactions())if(!accepted(manifest,r.system()))throw new SafetyRefused("terminology_system_not_allowed");
 }
 /** Whether a system is named, or falls under a name that ends in "*". */
 private static boolean accepted(Set<String> systems,String system){
  return systems.contains(system)||systems.stream().anyMatch(s->s.endsWith("*")&&system.startsWith(s.substring(0,s.length()-1)));
 }

 /** Same terminology reference and type: used for duplicate detection (never by code alone: system, code AND version must agree). */
 public static boolean sameSubstance(Entry a,Entry b){
  if(!a.type().equals(b.type()))return false;
  if(a.substanceSystem()!=null&&b.substanceSystem()!=null)
   return a.substanceSystem().equals(b.substanceSystem())&&a.substanceCode().equals(b.substanceCode())&&Objects.equals(a.substanceVersion(),b.substanceVersion());
  if(a.substanceSystem()==null&&b.substanceSystem()==null)return a.substanceText().equalsIgnoreCase(b.substanceText());
  return false;
 }
}
