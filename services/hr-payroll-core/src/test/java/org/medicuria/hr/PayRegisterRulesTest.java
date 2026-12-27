package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** End-of-service pay tiers (V528), pure: Cameroon-standard defaults 2 years minimum, 20% / 25% / 30% per year by band. */
class PayRegisterRulesTest {
 static BigDecimal sev(String reason,String years){return PayRegisterService.severance(reason,new BigDecimal("300000"),new BigDecimal(years),2,20,25,30,0);}
 @Test void severanceOnlyOnDismissalFromTheMinimumYearsAndByBand(){
  assertEquals(0,sev("DISMISSAL","1.99").signum());
  assertEquals(0,sev("RESIGNATION","20").signum());
  assertEquals(0,sev("SERIOUS_MISCONDUCT","20").signum());
  assertEquals(new BigDecimal("120000"),sev("DISMISSAL","2"));      // 2 x 20%
  assertEquals(new BigDecimal("300000"),sev("DISMISSAL","5"));      // 5 x 20%
  assertEquals(new BigDecimal("450000"),sev("DISMISSAL","7"));      // 5 x 20% + 2 x 25%
  assertEquals(new BigDecimal("855000"),sev("DISMISSAL","12"));     // 5 x 20% + 5 x 25% + 2 x 30% = 285%
 }

 private static Map<String,Object> part(String code,String kind,String rate,String cap){
  Map<String,Object> c=new java.util.HashMap<>(Map.of("code",code,"kind",kind,"type","PERCENT_OF_GROSS","rate",rate));
  if(cap!=null)c.put("cap",cap);
  return c;
 }
 private static void bp(String expected,Object found){assertEquals(0,new BigDecimal(expected).compareTo((BigDecimal)found),String.valueOf(found));}
 /** The CNPS return prints the rates and the ceiling of the rule set, whatever the settings say. */
 @Test void theCnpsReturnReadsItsRatesFromTheRulesOfTheRun(){
  List<String> counted=List.of("CNPS","CNPS_EMP","CNPS_PF","CNPS_AT");
  Map<String,Object> r=PayCatalogService.cnpsRates(Map.of("components",List.of(part("CNPS","DEDUCTION","0.042","31500.0000"),part("CNPS_EMP","EMPLOYER_CONTRIBUTION","0.049","36750.0000"),
   part("CNPS_PF","EMPLOYER_CONTRIBUTION","0.07",null),part("CNPS_AT","EMPLOYER_CONTRIBUTION","0.0175",null),part("CFC","DEDUCTION","0.01",null))),counted);
  bp("420",r.get("pensionEmployeeBp"));bp("490",r.get("pensionEmployerBp"));bp("700",r.get("familyEmployerBp"));bp("175",r.get("accidentEmployerBp"));bp("750000",r.get("ceiling"));
  Map<String,Object> open=PayCatalogService.cnpsRates(Map.of("components",List.of(part("CNPS","DEDUCTION","0.042",null))),counted);
  bp("420",open.get("pensionEmployeeBp"));assertNull(open.get("ceiling"));assertNull(open.get("familyEmployerBp"));
  Map<String,Object> two=PayCatalogService.cnpsRates(Map.of("components",List.of(part("CNPS","DEDUCTION","0.04",null),part("CNPS_PV","DEDUCTION","0.02",null))),List.of("CNPS","CNPS_PV"));
  assertNull(two.get("pensionEmployeeBp"),"two deductions have no single rate");
 }
}
