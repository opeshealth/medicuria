package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.OvertimeBands;
import org.medicuria.hr.domain.OvertimeBands.Interval;

/** V830: overtime hours split into labour-code bands and priced from the overtime-rates register. */
class OvertimeBandsTest {
 static final ZoneId DOUALA=ZoneId.of("Africa/Douala");
 static Interval iv(String from,String to){return new Interval(LocalDateTime.parse(from).atZone(DOUALA).toInstant(),LocalDateTime.parse(to).atZone(DOUALA).toInstant());}
 static BigDecimal h(String v){return new BigDecimal(v).setScale(6);}

 @Test void dayNightSundayHolidayAndWeeklyBands(){
  // Monday 2026-10-05 is in ISO week 41; Sunday 2026-10-11 closes it; Wednesday 2026-10-07 is a holiday in this test.
  List<Interval> ot=List.of(
   iv("2026-10-05T16:00","2026-10-06T00:00"),   // 6 h day + 2 h night (22-24)
   iv("2026-10-06T08:00","2026-10-06T18:00"),   // 10 h day: 2 more to reach 8, then 8 next-band hours
   iv("2026-10-07T08:00","2026-10-07T10:00"),   // holiday
   iv("2026-10-09T08:00","2026-10-09T09:30"),   // beyond 16 day hours of the week
   iv("2026-10-11T05:00","2026-10-11T07:00"));  // Sunday (also night): Sunday wins
  Map<String,BigDecimal> b=OvertimeBands.split(ot,DOUALA,Set.of(LocalDate.parse("2026-10-07")),22,6,8,8);
  assertEquals(h("8"),b.get("FIRST_8"));
  assertEquals(h("8"),b.get("NEXT_8"));
  assertEquals(h("1.5"),b.get("BEYOND_16"));
  assertEquals(h("2"),b.get("NIGHT"));
  assertEquals(h("4"),b.get("SUNDAY_HOLIDAY"));
 }
 @Test void aNewWeekStartsTheFirstBandAgain(){
  Map<String,BigDecimal> b=OvertimeBands.split(List.of(iv("2026-10-09T08:00","2026-10-09T18:00"),iv("2026-10-12T08:00","2026-10-12T10:00")),DOUALA,Set.of(),22,6,8,8);
  assertEquals(h("10"),b.get("FIRST_8"));
  assertEquals(h("2"),b.get("NEXT_8"));
 }
 @Test void aBandWithoutARateFallsBackAndTheFirstBandIsRequired(){
  Map<String,BigDecimal> hours=new LinkedHashMap<>(Map.of("FIRST_8",h("3"),"BEYOND_16",h("1"),"NIGHT",h("2")));
  List<Domain.OvertimeBand> p=OvertimeBands.priced(hours,Map.of("FIRST_8",new BigDecimal("1.2"),"NIGHT",new BigDecimal("1.5")));
  Map<String,BigDecimal> by=new HashMap<>();p.forEach(x->by.put(x.band(),x.hours()));
  assertEquals(h("4"),by.get("FIRST_8"),"beyond falls to next, next to first");
  assertEquals(h("2"),by.get("NIGHT"));
  assertEquals("overtime_rate_missing",assertThrows(Domain.Violation.class,()->OvertimeBands.priced(Map.of("NIGHT",h("1")),Map.of())).code());
 }
 @Test void bandsPayInsteadOfTheRuleSetOvertimeComponent(){
  Map<String,Object> rules=Map.of("schemaVersion",1,"currency","XAF","rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160",
   "components",List.of(Map.of("code","OT","kind","EARNING","type","OVERTIME","multiplier","1.5")));
  Domain.PayLine l=Domain.calculate(Domain.spec(rules),"XAF","MONTHLY",new BigDecimal("160000"),new Domain.PeriodInputs(BigDecimal.ZERO,new BigDecimal("5"),BigDecimal.ZERO,new BigDecimal("20"),List.of(),
   List.of(new Domain.OvertimeBand("FIRST_8",new BigDecimal("3"),new BigDecimal("1.2")),new Domain.OvertimeBand("NIGHT",new BigDecimal("2"),new BigDecimal("1.5")))));
  assertEquals(new BigDecimal("166600"),l.gross(),"160000 + 3x1000x1.2 + 2x1000x1.5");
  assertTrue(l.items().stream().noneMatch(i->i.code().equals("OT")),"the rule-set component pays nothing when bands are used");
 }
}
