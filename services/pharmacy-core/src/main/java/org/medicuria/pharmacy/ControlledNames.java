package org.medicuria.pharmacy;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/**
 * The fixed list of controlled medicines, by the beginning of a word of the name. It is the list the ward uses (clinical-core V1390, medication_controlled_names),
 * so the pharmacy and the ward never disagree; tests/pharmacy_changed_medicine_and_controlled_names.test.mjs compares them. NEVER a setting: a hospital adds
 * medicines with a PRODUCT_CONTROL rule, it cannot take one of these off. Tramadol and the benzodiazepines are not on it: the hospital classifies those itself.
 */
final class ControlledNames {
 private ControlledNames(){}
 static final List<String> WORDS=List.of(
  "morphin","diamorphin","heroin","hydromorphon","oxymorphon","oxycodon",
  "hydrocodon","dihydrocodein","codein","ethylmorphin","pholcodin","fentanyl",
  "sufentanil","alfentanil","remifentanil","carfentanil","pethidin","meperidin",
  "methadon","levomethadon","dextromoramid","piritramid","levorphanol","opium",
  "cocain","buprenorphin","pentazocin","amphetamin","amfetamin","dexamphetamin",
  "dexamfetamin","lisdexamfetamin","methylphenidat","secobarbital","pentobarbital","amobarbital",
  "flunitrazepam","skenan","actiskenan","moscontin","sevredol","oramorph",
  "durogesic","actiq","abstral","instanyl","sufenta","rapifen",
  "ultiva","oxycontin","oxynorm","dilaudid","dolosal","dolantin",
  "palfium","temgesic","subutex","suboxone","fortal","ritalin");
 /** True when a word of the name begins with one of the list, without regard to accents and capital letters. */
 static boolean has(String name){
  if(name==null)return false;
  String plain=Normalizer.normalize(name,Normalizer.Form.NFD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT);
  for(String word:plain.split("[^a-z]+"))for(String stem:WORDS)if(word.startsWith(stem))return true;
  return false;
 }
}
