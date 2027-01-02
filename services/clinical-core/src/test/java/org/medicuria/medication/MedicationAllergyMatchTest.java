package org.medicuria.medication;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.SafetyRefused;

/** The comparison by name and family (V1357), without a database. */
class MedicationAllergyMatchTest {
 /** The words of the migration itself, so the test and the database cannot differ. */
 private static final List<MedicationAllergyMatch.Word> FAMILIES=read();
 private static List<MedicationAllergyMatch.Word> read(){
  try{
   String sql=Files.readString(Path.of("db/migration/V1357__m08_medicine_compared_with_allergies.sql"));List<MedicationAllergyMatch.Word> out=new ArrayList<>();
   var m=Pattern.compile("\\('([A-Z_]+)','(STARTS|HOLDS|NOT)','([a-z]+)'\\)").matcher(sql);
   while(m.find())out.add(new MedicationAllergyMatch.Word(m.group(1),m.group(2),m.group(3)));
   return out;
  }catch(java.io.IOException e){throw new java.io.UncheckedIOException(e);}
 }
 private static String match(String medicine,String allergy){
  var m=MedicationAllergyMatch.find(medicine,List.of(new MedicationAllergyReading.Allergy(UUID.randomUUID(),1,allergy,"allergy","high","confirmed",false)),FAMILIES);
  return m.isEmpty()?"":m.get(0).kind()+(m.get(0).family()==null?"":":"+m.get(0).family());
 }
 @Test void theSameMedicineIsFoundInEnglishAndFrench(){
  assertEquals("SAME_NAME",match("Amoxicillin 500 mg capsule","amoxicilline"));
  assertEquals("SAME_NAME",match("Paracétamol 500 mg comprimé","Paracetamol"));
  assertEquals("SAME_NAME",match("Phenobarbital 100 mg tablet","phénobarbital"));
 }
 @Test void aUsualMisspellingInFreeWordsIsFound(){
  assertEquals("SAME_NAME",match("Amoxicillin 500 mg capsule","allergic to amoxicilin"));
  assertEquals("SAME_NAME",match("Erythromycine 500 mg","Eritromicine"));
  assertEquals("SAME_NAME",match("Sulfadoxine-pyrimethamine","sulphadoxin"));
  assertEquals("",match("Paracetamol 500 mg tablet","the red tablets"));
  assertEquals("",match("Prednisolone 5 mg","Prednisone"));
 }
 @Test void theSameFamilyIsFound(){
  assertEquals("SAME_FAMILY:BETA_LACTAM",match("Amoxicillin 500 mg","Penicillin"));
  assertEquals("SAME_FAMILY:BETA_LACTAM",match("Ceftriaxone 1 g injection","Pénicilline"));
  assertEquals("SAME_FAMILY:SULFONAMIDE",match("Co-trimoxazole 480 mg","Sulfamides"));
  assertEquals("SAME_FAMILY:SULFONAMIDE",match("Sulfadoxine-pyrimethamine","sulfonamides"));
  assertEquals("SAME_FAMILY:NSAID",match("Diclofenac 75 mg/3 ml","Aspirin"));
  assertEquals("SAME_FAMILY:QUININE",match("Quinine 300 mg","chloroquine"));
 }
 @Test void aSaltAFormOrAnotherMedicineIsNoMatch(){
  assertEquals("",match("Magnesium sulfate 50% injection","Sulfonamides"));
  assertEquals("",match("Ferrous sulfate 200 mg tablet","Sulfate allergy tablet"));
  assertEquals("",match("Paracetamol 500 mg tablet","Penicillin tablet"));
  assertEquals("",match("Paracetamol 500 mg","Peanut"));
  assertEquals("",match("Paracetamol 500 mg",null));
  assertEquals("",match(null,"Penicillin"));
 }
 @Test void theReasonIsShortPlainText(){
  assertNull(MedicationAllergyMatch.reason(null));
  assertEquals("Tolerated before",MedicationAllergyMatch.reason(" Tolerated before "));
  for(String bad:List.of(" ","x","a\nb","y".repeat(301)))assertThrows(SafetyRefused.class,()->MedicationAllergyMatch.reason(bad));
 }
}
