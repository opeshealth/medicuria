package org.medicuria.content;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Matching a hospital stock name to a reference medicine: strength and form must agree in English or French, and a name
 * alone is never a confident match. Needs no database.
 */
class StockMatcherTest {
 private final StockMatcher m=new StockMatcher(List.of(
  new StockMatcher.Ref("LNME-para500","LNME","Paracétamol","paracetamol",null,"500mg","Comprimé","",false),
  new StockMatcher.Ref("LNME-para120","LNME","Paracétamol","paracetamol",null,"120mg/5ml","Sirop","",false),
  new StockMatcher.Ref("LNME-amox500","LNME","Amoxicilline","amoxicillin",null,"500mg","Gélule","",false),
  new StockMatcher.Ref("AMM-flip","AMM","Rosuvastatine",null,"(Fliptor 20) Comprimés de rosuvastatine 20 mg, 20mg, Comprimé, Boite de 30",null,null,"26162605",false),
  new StockMatcher.Ref("LNME-ctx","LNME","Sulfamethoxazole + Trimetoprime",null,null,"400mg/80mg","Comprimé","",false),
  new StockMatcher.Ref("AMM-ors","AMM","SEL DE REHYDRATATION ORALE",null,"(SRO) Sel de réhydratation orale, Poudre, sachet",null,null,"222",false),
  new StockMatcher.Ref("AMM-amoxA","AMM","Amoxicilline",null,"(Amoxil) Amoxicilline 500 mg, 500mg, Gélule, Boite de 12",null,null,"111",false)));

 @Test void englishNameStrengthAndFormIsConfident(){
  var r=m.match(new StockMatcher.Line("Paracetamol","500 mg","tablet",null));
  assertEquals("CONFIDENT",r.outcome());assertEquals("LNME-para500",r.candidates().getFirst().code());
 }
 @Test void syrupDoesNotMatchTablet(){
  var r=m.match(new StockMatcher.Line("Paracetamol syrup 120mg/5ml",null,null,null));
  assertEquals("LNME-para120",r.candidates().getFirst().code());
 }
 @Test void ammNumberIsExact(){
  var r=m.match(new StockMatcher.Line("anything",null,null,"26162605"));
  assertEquals("CONFIDENT",r.outcome());assertEquals("AMM-flip",r.candidates().getFirst().code());
 }
 @Test void brandNameMatches(){
  var r=m.match(new StockMatcher.Line("Fliptor","20mg","tab",null));
  assertEquals("AMM-flip",r.candidates().getFirst().code());
 }
 @Test void frenchEnglishSpellingBridge(){
  var r=m.match(new StockMatcher.Line("Rosuvastatin","20 mg","tablets",null));
  assertFalse(r.candidates().isEmpty());assertEquals("AMM-flip",r.candidates().getFirst().code());
 }
 @Test void nameOnlyIsNotConfident(){
  assertNotEquals("CONFIDENT",m.match(new StockMatcher.Line("Amoxicillin",null,null,null)).outcome());
 }
 @Test void unknownIsNone(){
  assertEquals("NONE",m.match(new StockMatcher.Line("Unobtainium",null,null,null)).outcome());
 }
 @Test void gramsAreMilligrams(){
  assertEquals(StockMatcher.strengths("1 g"),StockMatcher.strengths("1000mg"));
 }
 @Test void commonSynonymsReachTheNationalName(){
  assertEquals("LNME-ctx",m.match(new StockMatcher.Line("Cotrimoxazole","400mg/80mg","tablet",null)).candidates().getFirst().code());
  assertEquals("AMM-ors",m.match(new StockMatcher.Line("ORS sachet",null,null,null)).candidates().getFirst().code());
  assertEquals("LNME-para500",m.match(new StockMatcher.Line("Acetaminophen","500mg","tab",null)).candidates().getFirst().code());
  assertEquals("sel de rehydratation orale zinc",StockMatcher.synonyms("sro zinc"));
  assertEquals("sorbitol",StockMatcher.synonyms("sorbitol"),"only whole words are rewritten");
 }
}
