package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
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
}
