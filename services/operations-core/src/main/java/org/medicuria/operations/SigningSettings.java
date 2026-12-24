package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;

/** Signing settings of one facility (V183), in force only once a second person approved the version. Defaults are safe: no privilege signs. */
public record SigningSettings(Boolean nativeProvider,Boolean externalProvider,Integer keyDaysMax,List<String> operativePrivileges,List<Rule> documentRules,
  List<String> keyRevocationReasons,List<String> signatureRevocationReasons,List<String> dischargeSummaryTitles){
 /** The note titles that mark a signed discharge summary for the P08 bound print, when none are set. Compared without case. */
 static final List<String> DISCHARGE_SUMMARY_TITLES=List.of("Discharge summary","Résumé de sortie");
 public SigningSettings(Boolean nativeProvider,Boolean externalProvider,Integer keyDaysMax,List<String> operativePrivileges,List<Rule> documentRules,
   List<String> keyRevocationReasons,List<String> signatureRevocationReasons){
  this(nativeProvider,externalProvider,keyDaysMax,operativePrivileges,documentRules,keyRevocationReasons,signatureRevocationReasons,null);
 }
 /** Titles offered for a discharge summary; the shipped list when the facility chose none. */
 public List<String> summaryTitles(){return dischargeSummaryTitles==null?DISCHARGE_SUMMARY_TITLES:dischargeSummaryTitles;}
 private static List<String> titles(List<String> v){
  if(v==null)return null;
  if(v.isEmpty()||v.size()>10||v.stream().anyMatch(t->t==null||t.strip().length()<3||t.length()>80||t.chars().anyMatch(c->c<32)))throw invalid();
  return v.stream().map(String::strip).distinct().toList();
 }
 /** The reason codes offered when no list is set (null). KEY_COMPROMISE has a fixed effect, every signature of the key becomes invalid, so it is always offered. */
 static final List<String> KEY_REASONS=List.of("SIGNER_LEFT","REPLACED","PRIVILEGE_ENDED","KEY_COMPROMISE"),
  SIGNATURE_REASONS=List.of("SIGNED_IN_ERROR","WRONG_CONTENT","WRONG_PERSON","SIGNER_NOT_AUTHORISED");
 static final String KEY_COMPROMISE="KEY_COMPROMISE";
 public SigningSettings(Boolean nativeProvider,Boolean externalProvider,Integer keyDaysMax,List<String> operativePrivileges,List<Rule> documentRules){
  this(nativeProvider,externalProvider,keyDaysMax,operativePrivileges,documentRules,null,null,null);
 }
 /** Key revocation reasons of this facility; a stored list always keeps KEY_COMPROMISE (checked()). */
 List<String> keyReasons(){return keyRevocationReasons==null?KEY_REASONS:keyRevocationReasons;}
 List<String> signatureReasons(){return signatureRevocationReasons==null?SIGNATURE_REASONS:signatureRevocationReasons;}
 private static List<String> reasons(List<String> v){
  if(v==null)return null;
  if(v.isEmpty()||v.size()>20||v.stream().anyMatch(c->c==null||!c.matches("[A-Z][A-Z0-9_]{2,39}")))throw invalid();
  return v.stream().distinct().toList();
 }
 /** {@code templateRef} null is the rule for every template without its own rule. */
 public record Rule(UUID templateRef,List<String> authorPrivileges,List<String> countersignPrivileges,Integer countersignatures){}
 public record Branding(String nameEn,String nameFr,String address,String contact,String footerEn,String footerFr){}
 /** Print settings, changed by one person. The window lets someone show again a print they just recorded; no hospital name is invented. */
 public record Print(Branding branding,Integer reopenMinutes){
  static final Print DEFAULT=new Print(new Branding("","","","","",""),10);
  Print checked(){
   if(branding==null||reopenMinutes==null||reopenMinutes<1||reopenMinutes>60)throw invalid();
   return new Print(new Branding(text(branding.nameEn()),text(branding.nameFr()),text(branding.address()),text(branding.contact()),text(branding.footerEn()),text(branding.footerFr())),reopenMinutes);
  }
 }
 static final SigningSettings DEFAULT=new SigningSettings(true,true,365,List.of(),List.of(new Rule(null,List.of(),List.of(),0)));
 private static WorkflowViolation invalid(){return new WorkflowViolation("invalid_signing_settings");}
 private static List<String> codes(List<String> v){
  if(v==null||v.size()>20||v.stream().anyMatch(c->c==null||!c.matches("[A-Za-z0-9_.:-]{1,64}")))throw invalid();
  return v.stream().distinct().toList();
 }
 private static String text(String v){
  if(v==null||v.length()>300||v.chars().anyMatch(c->c<32&&c!='\n'))throw invalid();
  return v.strip();
 }
 /**
  * Refuses settings that could never work, such as a countersignature nobody may give, and returns them in their stored form. The reason "key
  * compromised" can never be removed from the list.
  */
 SigningSettings checked(){
  if(nativeProvider==null||externalProvider==null||keyDaysMax==null||keyDaysMax<1||keyDaysMax>365||documentRules==null||documentRules.size()>100)throw invalid();
  var seen=new HashSet<UUID>();var rules=new ArrayList<Rule>();
  for(Rule r:documentRules){
   if(r==null||!seen.add(r.templateRef())||r.countersignatures()==null||r.countersignatures()<0||r.countersignatures()>5)throw invalid();
   // a countersignature is always internal, so requiring one needs the internal provider and someone who may give it
   if(r.countersignatures()>0&&(!nativeProvider||codes(r.countersignPrivileges()).isEmpty()))throw invalid();
   rules.add(new Rule(r.templateRef(),codes(r.authorPrivileges()),codes(r.countersignPrivileges()),r.countersignatures()));
  }
  var keyList=reasons(keyRevocationReasons);
  if(keyList!=null&&!keyList.contains(KEY_COMPROMISE))throw invalid();
  return new SigningSettings(nativeProvider,externalProvider,keyDaysMax,codes(operativePrivileges),rules,keyList,reasons(signatureRevocationReasons),titles(dischargeSummaryTitles));
 }
 List<String> documentPrivileges(String template,boolean countersign){
  Rule found=null;
  for(Rule r:documentRules)if(r.templateRef()==null&&found==null||r.templateRef()!=null&&r.templateRef().toString().equals(template))found=r;
  return found==null?List.of():countersign?found.countersignPrivileges():found.authorPrivileges();
 }
}
