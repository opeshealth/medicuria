package org.medicuria.pharmacy;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The fixed list reads the beginning of each word, without accents and capital letters. */
class ControlledNamesTest {
 @Test void aNameOnTheListIsFoundAndTheOthersAreLeftToTheHospital(){
  for(String name:new String[]{"MORPHINE 10MG/ML INJ","Pethidine","Codéine 30 mg","Paracetamol + codeine","Fentanyl"})assertTrue(ControlledNames.has(name),name);
  for(String name:new String[]{"Paracetamol 500 mg","Tramadol 50 mg","Diazepam 5 mg","",null})assertFalse(ControlledNames.has(name),name);
 }
}
