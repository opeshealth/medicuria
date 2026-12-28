package org.medicuria.observation.api;

import java.math.BigDecimal;
import java.util.Set;

/**
 * M06 public rule: what no living person can have, so no command may record it, confirmed or not. Oxygen saturation is a percentage, so more than 100 is
 * impossible by definition. 45 °C is the upper bound the check after birth and the triage form already have. These are not danger limits: those are the
 * hospital's own ({@link CriticalLimits}). There is no lower bound, because deep cold and an unreadable circulation are real. A value that is
 * unusual but possible is confirmed on the page and recorded. The page refuses the same values (apps/web/lib/triage-vitals.mjs, HIGHEST_POSSIBLE).
 */
public final class PossibleValues {
 private PossibleValues(){}
 private static final BigDecimal HIGHEST_TEMPERATURE=BigDecimal.valueOf(45),WHOLE=BigDecimal.valueOf(100);
 private static final Set<String> TEMPERATURE=Set.of("BODY_TEMPERATURE","8310-5"),CELSIUS=Set.of("°C","Cel"),SATURATION=Set.of("SPO2","SPO2_ROOM_AIR","SPO2_ON_OXYGEN","2708-6","59408-5");
 /** True when the reading is impossible. A code, unit or value this rule does not know is not judged. */
 public static boolean impossible(String code,String unit,String value){
  if(code==null||unit==null||value==null)return false;
  BigDecimal top=TEMPERATURE.contains(code)&&CELSIUS.contains(unit)?HIGHEST_TEMPERATURE:SATURATION.contains(code)&&unit.equals("%")?WHOLE:null;
  if(top==null)return false;
  try{return new BigDecimal(value.strip().replace(',','.')).compareTo(top)>0;}catch(NumberFormatException e){return false;}
 }
}
