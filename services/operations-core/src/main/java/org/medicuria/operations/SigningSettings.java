package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;

/** Signing and print-branding settings of one facility (V183). Defaults are safe: no privilege signs and no hospital name is invented. */
public record SigningSettings(Boolean nativeProvider,Boolean externalProvider,Integer keyDaysMax,List<String> operativePrivileges,List<Rule> documentRules,Branding branding){
 /** {@code templateRef} null is the rule for every template without its own rule. */
 public record Rule(UUID templateRef,List<String> authorPrivileges,List<String> countersignPrivileges,Integer countersignatures){}
 public record Branding(String nameEn,String nameFr,String address,String contact,String footerEn,String footerFr){}
 static final SigningSettings DEFAULT=new SigningSettings(true,true,365,List.of(),List.of(new Rule(null,List.of(),List.of(),0)),new Branding("","","","","",""));
 private static WorkflowViolation invalid(){return new WorkflowViolation("invalid_signing_settings");}
 private static List<String> codes(List<String> v){
  if(v==null||v.size()>20||v.stream().anyMatch(c->c==null||!c.matches("[A-Za-z0-9_.:-]{1,64}")))throw invalid();
  return v.stream().distinct().toList();
 }
 private static String text(String v){
  if(v==null||v.length()>300||v.chars().anyMatch(c->c<32&&c!='\n'))throw invalid();
  return v.strip();
 }
 SigningSettings checked(){
  if(nativeProvider==null||externalProvider==null||keyDaysMax==null||keyDaysMax<1||keyDaysMax>365||documentRules==null||documentRules.size()>100||branding==null)throw invalid();
  var seen=new HashSet<UUID>();var rules=new ArrayList<Rule>();
  for(Rule r:documentRules){
   if(r==null||!seen.add(r.templateRef())||r.countersignatures()==null||r.countersignatures()<0||r.countersignatures()>5)throw invalid();
   // a countersignature is always internal, so requiring one needs the internal provider and someone who may give it
   if(r.countersignatures()>0&&(!nativeProvider||codes(r.countersignPrivileges()).isEmpty()))throw invalid();
   rules.add(new Rule(r.templateRef(),codes(r.authorPrivileges()),codes(r.countersignPrivileges()),r.countersignatures()));
  }
  return new SigningSettings(nativeProvider,externalProvider,keyDaysMax,codes(operativePrivileges),rules,
   new Branding(text(branding.nameEn()),text(branding.nameFr()),text(branding.address()),text(branding.contact()),text(branding.footerEn()),text(branding.footerFr())));
 }
 List<String> documentPrivileges(String template,boolean countersign){
  Rule found=null;
  for(Rule r:documentRules)if(r.templateRef()==null&&found==null||r.templateRef()!=null&&r.templateRef().toString().equals(template))found=r;
  return found==null?List.of():countersign?found.countersignPrivileges():found.authorPrivileges();
 }
}
