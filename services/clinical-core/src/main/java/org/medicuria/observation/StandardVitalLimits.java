package org.medicuria.observation;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import org.medicuria.safety.ContentJson;

/**
 * Critical limits for vital signs of adults and children, each taken from a published sheet that is named with it. They are only offered: a limit is in force
 * once a person has sent it and, unless the hospital decided otherwise (V1671), another one has approved it, so nobody is alerted, or not alerted, on a value the hospital did not confirm. A
 * measurement with a critical limit entered by the hospital is never offered. The sources stand in docs/spec/05-modules/observations-and-vitals.md.
 */
public final class StandardVitalLimits {
 private StandardVitalLimits(){}
 /** The start of every source reference of this list; the triggers of V1671 read the same words. */
 static final String PREFIX="Standard value:";
 /** A value is critical below {@code lower} or above {@code upper}. Ages as in V1237; both null: every age. */
 public record Standard(String code,String unit,BigDecimal lower,BigDecimal upper,Integer fromMonths,Integer toMonths,String sourceRef){}
 public record Source(String sourceRef,String title,String year,String url){}
 public record Offer(List<Standard> limits,List<Source> sources){}
 static final List<Standard> LIST;
 static final List<Source> SOURCES;
 static {
  try(var in=Objects.requireNonNull(StandardVitalLimits.class.getResourceAsStream("/observation/standard-vital-limits.json"),"standard-vital-limits.json")){
   var file=ContentJson.object(ContentJson.parse(in.readAllBytes()));
   Map<Object,String> refs=new HashMap<>();List<Source> sources=new ArrayList<>();List<Standard> list=new ArrayList<>();
   for(var s:ContentJson.objects(file.get("sources"))){
    String ref=(String)s.get("sourceRef");
    if(!ref.startsWith(PREFIX))throw new IllegalStateException("source reference");
    refs.put(s.get("id"),ref);sources.add(new Source(ref,(String)s.get("title"),(String)s.get("year"),(String)s.get("url")));
   }
   for(var l:ContentJson.objects(file.get("limits")))list.add(new Standard((String)l.get("code"),(String)l.get("unit"),number(l.get("lower")),number(l.get("upper")),
    months(l.get("ageFromMonths")),months(l.get("ageToMonths")),Objects.requireNonNull(refs.get(l.get("source")))));
   SOURCES=List.copyOf(sources);LIST=List.copyOf(list);
  }catch(java.io.IOException e){throw new java.io.UncheckedIOException(e);}
 }
 private static BigDecimal number(Object v){return v==null?null:new BigDecimal((String)v);}
 private static Integer months(Object v){return v==null?null:((Number)v).intValue();}

 /** Whether a proposal names a published sheet as its source. */
 static boolean named(String sourceRef){return sourceRef!=null&&sourceRef.startsWith(PREFIX);}
 /** Whether the proposal is a line of the list, number for number: a changed value may not carry the name of the sheet. */
 static boolean holds(ObservationGovernanceJdbc.PolicyProposal p){
  return p.kind()==ObservationPorts.PolicyKind.CRITICAL&&LIST.stream().anyMatch(s->s.code().equals(p.code())&&s.unit().equals(p.unit())&&s.sourceRef().equals(p.sourceRef().strip())
   &&same(s.lower(),p.lower())&&same(s.upper(),p.upper())&&Objects.equals(s.fromMonths(),p.fromMonths())&&Objects.equals(s.toMonths(),p.toMonths()));
 }
 private static boolean same(BigDecimal a,BigDecimal b){return a==null?b==null:b!=null&&a.compareTo(b)==0;}

 /** One critical limit the hospital has, or had, whatever became of it. */
 record Had(String code,String unit,Integer fromMonths,Integer toMonths,String sourceRef){}
 /** What is still to be offered: no line of a measurement the hospital has, or had, a limit of its own for, and none that was sent before. */
 static List<Standard> open(List<Had> had){
  return LIST.stream().filter(s->had.stream().noneMatch(h->named(h.sourceRef())
   ?h.code().equals(s.code())&&h.unit().equals(s.unit())&&Objects.equals(h.fromMonths(),s.fromMonths())&&Objects.equals(h.toMonths(),s.toMonths())
   :measurement(h.code()).equals(measurement(s.code())))).toList();
 }
 /** Oxygen saturation has three codes (any, on room air, on oxygen) and is one measurement. */
 private static String measurement(String code){return code.startsWith("SPO2")?"SPO2":code;}
 static Offer offer(Connection c,UUID tenant,UUID facility) throws SQLException {
  List<Had> had=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT observation_code,unit,age_from_months,age_to_months,source_ref FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND policy_kind='CRITICAL'")){
   s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);
   try(ResultSet r=s.executeQuery()){while(r.next())had.add(new Had(r.getString(1),r.getString(2),(Integer)r.getObject(3),(Integer)r.getObject(4),r.getString(5)));}
  }
  return new Offer(open(had),SOURCES);
 }
}
