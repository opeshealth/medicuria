package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.Violation;

/** "25.000" is refused as it was typed: its value alone (25) would not show that thousands were meant. */
class TypedPayTest {
 private static void refused(String currency,String typed){assertEquals(TypedPay.CODE,assertThrows(Violation.class,()->TypedPay.check(currency,typed),typed).code());}
 private static void taken(String currency,String... typed){assertDoesNotThrow(()->TypedPay.check(currency,typed));}
 @Test void aCurrencyWithoutDecimalsTakesNone(){
  for(String c:new String[]{"XAF","XOF","XAF "})for(String t:new String[]{"25.000","25.5","25.0"," 250.000 ","250000.0000"})refused(c,t);
  taken("XAF","25000","0"," 250000 ",null);
 }
 @Test void aCurrencyWithDecimalsKeepsItsOwn(){taken("EUR","1250.50","1250");refused("EUR","25.000");}
 @Test void withoutAKnownCurrencyThreeFiguresAreThousands(){for(String c:new String[]{null,"","XXX","ZZZ"}){taken(c,"1250.50");refused(c,"25.000");}}
}
