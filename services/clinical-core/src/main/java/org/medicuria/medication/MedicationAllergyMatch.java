package org.medicuria.medication;

import java.sql.*;
import java.text.Normalizer;
import java.util.*;
import org.medicuria.safety.*;

/**
 * Compares the name of a medicine with the patient's recorded allergies, in English and French (V1357). It finds the same name, also
 * across the two languages, and the same family (an antibiotic and an allergy to another one of its family). It warns, it never clears: the hospital's
 * list carries names, not ingredients, so no match means "nothing found by name", and the prescriber still reads the list ({@link MedicationAllergyReading}).
 * A match never stops the doctor: it asks for a reason, which is kept with the signing.
 */
final class MedicationAllergyMatch {
 private MedicationAllergyMatch(){}
 static final String NOT_ANSWERED="allergy_match_reason_required";
 static final int REASON_MAX=300;
 /** SAME_NAME or SAME_FAMILY; family is null for the same name. */
 record Match(UUID allergyId,String substance,String kind,String family){
  Map<String,Object> json(){return MedicationSupport.map("allergyId",allergyId.toString(),"substance",substance,"kind",kind,"family",family);}
 }
 /** Words that name a form, a salt or a class of product and not the medicine itself. */
 private static final Set<String> COMMON=Set.of("allergy","allergie","allergic","tablet","tablets","comprime","comprimes","capsule","capsules","gelule","gelules","injection","injectable",
  "solution","suspension","syrup","sirop","cream","creme","ointment","pommade","powder","poudre","drops","gouttes","infusion","perfusion","sachet","suppository","suppositoire","ampoule",
  "sodium","potassium","calcium","magnesium","chloride","chlorure","chlorhydrate","hydrochloride","sulfate","sulphate","phosphate","acetate","citrate","maleate","tartrate","succinate","trihydrate",
  "gluconate","carbonate","bicarbonate","nitrate","benzoate","fumarate","mesylate","besylate","monohydrate","anhydrous","anhydre","acid","acide","medicine","medicines","medicament","medicaments",
  "synthetic","unknown","inconnu","other","autre","paediatric","pediatric","pediatrique","adult","adulte","water","normal","strength","release","coated","vaginal","topical","ophthalmic","rectal","forte","retard","contrast");
 /**
  * A family in which an allergy to one member is a known reason for care with the others, recognised by international and common brand names. The words
  * are reference data of the database (medication_allergy_families, V1357), never written here; the pharmacist of the hospital reviews them.
  */
 record Word(String family,String how,String word){}
 static List<Word> families(Connection c)throws SQLException{
  return SafetySql.query(c,"SELECT family,how,word FROM medication_allergy_families() ORDER BY 1,2,3",r->new Word(r.getString(1),r.getString(2),r.getString(3)));
 }
 /** The families one of these words belongs to. */
 private static SortedSet<String> familiesOf(List<String> words,List<Word> families){
  SortedSet<String> out=new TreeSet<>();
  for(String w:words){
   Set<String> not=new HashSet<>();
   for(Word f:families)if("NOT".equals(f.how())&&w.contains(f.word()))not.add(f.family());
   for(Word f:families)if(!not.contains(f.family())&&("STARTS".equals(f.how())&&w.startsWith(f.word())||"HOLDS".equals(f.how())&&w.contains(f.word())))out.add(f.family());
  }
  return out;
 }
 /** Small letters without accents; a name that begins with "co-", "anti-" or "beta-" stays one word, "+" and "/" separate two. */
 private static List<String> words(String text){
  if(text==null)return List.of();
  String plain=Normalizer.normalize(text,Normalizer.Form.NFD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT).replaceAll("(?<=\\b(?:co|anti|beta))[- ](?=[a-z])","");
  List<String> out=new ArrayList<>();
  for(String w:plain.split("[^a-z]+"))if(w.length()>=4)out.add(w);
  return out;
 }
 private static String stem(String w){return w.length()>5&&(w.endsWith("e")||w.endsWith("s"))?stem(w.substring(0,w.length()-1)):w;}
 /**
  * One spelling for the usual ways to write one name: "amoxicilin" is amoxicillin, "sulphadoxin" is sulfadoxine, "eritromicine" is erythromycine. Only a
  * whole name counts, so another medicine is not taken for it. It can add a match, never take one away.
  */
 static String spelling(String w){return w.replace("ph","f").replace("th","t").replace('y','i').replaceAll("(.)\\1+","$1");}
 private static boolean sameName(List<String> medicine,List<String> allergy){
  for(String m:medicine){String x=stem(m);if(x.length()<5||COMMON.contains(m))continue;
   for(String w:allergy){String y=stem(w);if(y.length()<5||COMMON.contains(w))continue;if(x.equals(y)||spelling(x).equals(spelling(y)))return true;}}
  return false;
 }
 /** Allergies on the list that name this medicine or its family, in the order of the list. */
 static List<Match> find(String medicine,List<MedicationAllergyReading.Allergy> allergies,List<Word> families){
  List<String> m=words(medicine);List<Match> out=new ArrayList<>();
  if(m.isEmpty()||allergies.isEmpty())return out;
  var own=familiesOf(m,families);
  for(var a:allergies){
   List<String> w=words(a.substance());
   if(sameName(m,w)){out.add(new Match(a.id(),a.substance(),"SAME_NAME",null));continue;}
   var shared=familiesOf(w,families);shared.retainAll(own);if(!shared.isEmpty())out.add(new Match(a.id(),a.substance(),"SAME_FAMILY",shared.first()));
  }
  return out;
 }
 static List<Object> json(List<Match> list){List<Object> out=new ArrayList<>();for(Match x:list)out.add(x.json());return out;}
 /** The reason in the prescriber's own words, or null. */
 static String reason(String v){
  if(v==null)return null;
  String r=v.strip();
  if(r.length()<2||r.length()>REASON_MAX||r.chars().anyMatch(ch->ch<32))throw new SafetyRefused("invalid_request");
  return r;
 }
}
