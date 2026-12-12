package org.medicuria.charts;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The chart arithmetic and the display-only partograph lines, without a database. */
final class ChartMathTest {
 private static final Instant T=Instant.parse("2026-12-11T08:00:00Z");
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Map<String,Object> m){return (List<Map<String,Object>>)m.get("hours");}
 @SuppressWarnings("unchecked") private static Map<String,Object> map(Object o){return (Map<String,Object>)o;}

 @Test void hourRowsSumEachHourAndRunTheLast24Hours(){
  var e=List.of(
   new ChartMath.Fluid(T.minus(Duration.ofHours(30)),"INTAKE",999),     // outside every 24h window of the chart below
   new ChartMath.Fluid(T.minus(Duration.ofHours(10)),"INTAKE",500),     // before the window, inside the first running totals
   new ChartMath.Fluid(T.plusSeconds(60),"INTAKE",250),
   new ChartMath.Fluid(T.plusSeconds(1800),"OUTPUT",400),
   new ChartMath.Fluid(T.plus(Duration.ofMinutes(90)),"INTAKE",100));
  var chart=ChartMath.fluidChart(e,T,T.plus(Duration.ofHours(2)));
  var r=rows(chart);
  assertEquals(2,r.size());
  assertEquals(T.toString(),r.get(0).get("hourStart"));
  assertEquals(250L,r.get(0).get("intakeMl"));assertEquals(400L,r.get(0).get("outputMl"));assertEquals(-150L,r.get(0).get("balanceMl"));
  assertEquals(750L,r.get(0).get("running24hIntakeMl"));assertEquals(400L,r.get(0).get("running24hOutputMl"));assertEquals(350L,r.get(0).get("running24hBalanceMl"));
  assertEquals(100L,r.get(1).get("intakeMl"));assertEquals(0L,r.get(1).get("outputMl"));
  assertEquals(850L,r.get(1).get("running24hIntakeMl"));assertEquals(450L,r.get(1).get("running24hBalanceMl"));
  var tot=map(chart.get("windowTotals"));
  assertEquals(350L,tot.get("intakeMl"));assertEquals(400L,tot.get("outputMl"));assertEquals(-50L,tot.get("balanceMl"));
 }

 @Test void anEmptyChartIsZeroesNotAnError(){
  var chart=ChartMath.fluidChart(List.of(),T.plusSeconds(1234),T.plus(Duration.ofHours(3)));
  assertEquals(3,rows(chart).size(),"the first row starts at the hour of 'from'");
  for(var r:rows(chart))assertEquals(0L,r.get("running24hBalanceMl"));
 }

 @Test void linesStartAtTheFirstDilatationOfFourOrMore(){
  assertNull(ChartMath.partographLines(List.of(new ChartMath.Dilatation(T,3))),"no line before 4 cm");
  var lines=ChartMath.partographLines(List.of(new ChartMath.Dilatation(T,2),new ChartMath.Dilatation(T.plus(Duration.ofHours(3)),7),new ChartMath.Dilatation(T.plus(Duration.ofHours(1)),5)));
  assertEquals(true,lines.get("displayOnly"));
  @SuppressWarnings("unchecked") var alert=(List<Map<String,Object>>)lines.get("alertLine");
  @SuppressWarnings("unchecked") var action=(List<Map<String,Object>>)lines.get("actionLine");
  Instant start=T.plus(Duration.ofHours(1));
  assertEquals(start.toString(),alert.get(0).get("at"));assertEquals(5L,alert.get(0).get("cervixCm"));
  assertEquals(start.plus(Duration.ofHours(5)).toString(),alert.get(1).get("at"),"1 cm per hour from 5 cm reaches 10 cm 5 hours later");
  assertEquals(10L,alert.get(1).get("cervixCm"));
  assertEquals(start.plus(Duration.ofHours(4)).toString(),action.get(0).get("at"));
  assertEquals(start.plus(Duration.ofHours(9)).toString(),action.get(1).get("at"));
 }

 @Test void theJsonReaderTakesDecimalsAndRefusesEverythingElse(){
  var b=ChartsJson.parseObject("{\"weightKg\":3.25,\"n\":4,\"s\":\"x\",\"t\":true,\"z\":null}".getBytes());
  assertEquals(new BigDecimal("3.25"),b.get("weightKg"));assertEquals(4L,b.get("n"));
  for(String bad:List.of("{\"a\":1e3}","{\"a\":1.2345}","{\"a\":{}}","{\"a\":[1]}","{\"a\":1,\"a\":2}","{\"a\":01}","[]","{\"a\":1}x"))
   assertThrows(IllegalArgumentException.class,()->ChartsJson.parseObject(bad.getBytes()),bad);
  assertEquals("{\"w\":3.2}",ChartsJson.render(Map.of("w",new BigDecimal("3.200"))));
 }
}
