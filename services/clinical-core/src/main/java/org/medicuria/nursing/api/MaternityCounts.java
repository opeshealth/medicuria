package org.medicuria.nursing.api;

import java.sql.*;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * M10 public read for the statistics: counts of the maternity records in a period, never an identifier. Runs on the caller's scoped connection
 * (FORCE RLS applies). A birth is placed at its corrected time and weight when it was corrected.
 */
public final class MaternityCounts {
 private MaternityCounts(){}
 /** WHO definition of low birth weight: less than 2500 g. */
 public static final int LOW_BIRTH_WEIGHT_GRAMS=2500;
 public static final List<String> MODES=List.of("NORMAL","ASSISTED","CAESAREAN"),OUTCOMES=List.of("LIVE_BIRTH","STILLBIRTH");
 private static final String BIRTHS="SELECT b.labour_id,b.mode,b.outcome,COALESCE(co.born_at,b.born_at) AS born_at,COALESCE(co.weight_grams,b.weight_grams) AS weight_grams FROM maternity_births b"
  +" LEFT JOIN LATERAL (SELECT k.born_at,k.weight_grams FROM maternity_birth_corrections k WHERE k.tenant_id=b.tenant_id AND k.facility_id=b.facility_id AND k.birth_id=b.birth_id ORDER BY k.corrected_at DESC LIMIT 1) co ON true";

 private static Map<String,Long> grouped(Connection c,String sql,Map<String,Long> into,Instant from,Instant to) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(10);s.setTimestamp(1,Timestamp.from(from));s.setTimestamp(2,Timestamp.from(to));
   try(ResultSet r=s.executeQuery()){while(r.next())into.merge(r.getString(1),r.getLong(2),Long::sum);}
  }
  return into;
 }
 private static Map<String,Long> zeros(List<String> keys){Map<String,Long> m=new LinkedHashMap<>();for(String k:keys)m.put(k,0L);return m;}

 /** Deliveries (one per labour, twins are one delivery) by way of birth: a caesarean for any of the babies makes it a caesarean. */
 public static Map<String,Long> deliveriesByMode(Connection c,Instant from,Instant to) throws SQLException {
  return grouped(c,"SELECT CASE WHEN bool_or(x.mode='CAESAREAN') THEN 'CAESAREAN' WHEN bool_or(x.mode='ASSISTED') THEN 'ASSISTED' ELSE 'NORMAL' END AS mode,1 FROM ("+BIRTHS+") x"
   +" GROUP BY x.labour_id HAVING min(x.born_at)>=? AND min(x.born_at)<?",zeros(MODES),from,to);
 }
 /** Babies born, by outcome. */
 public static Map<String,Long> birthsByOutcome(Connection c,Instant from,Instant to) throws SQLException {
  return grouped(c,"SELECT x.outcome,count(*) FROM ("+BIRTHS+") x WHERE x.born_at>=? AND x.born_at<? GROUP BY x.outcome",zeros(OUTCOMES),from,to);
 }
 /** Live births below 2500 g, and the others. */
 public static Map<String,Long> liveBirthsByWeight(Connection c,Instant from,Instant to) throws SQLException {
  String low="<"+LOW_BIRTH_WEIGHT_GRAMS+" g",other=">="+LOW_BIRTH_WEIGHT_GRAMS+" g";
  return grouped(c,"SELECT CASE WHEN x.weight_grams<"+LOW_BIRTH_WEIGHT_GRAMS+" THEN '"+low+"' ELSE '"+other+"' END,count(*) FROM ("+BIRTHS+") x WHERE x.outcome='LIVE_BIRTH' AND x.born_at>=? AND x.born_at<? GROUP BY 1",
   zeros(List.of(low,other)),from,to);
 }
 /** Antenatal visits by their number in the pregnancy, as recorded at this hospital: 1 to 7, then 8+ (the WHO model has eight contacts). */
 public static Map<String,Long> antenatalVisitsByNumber(Connection c,Instant from,Instant to) throws SQLException {
  return grouped(c,"SELECT CASE WHEN v.nth>=8 THEN '8+' ELSE v.nth::text END,count(*) FROM (SELECT visited_at,row_number() OVER (PARTITION BY pregnancy_id ORDER BY visited_at,visit_id) AS nth FROM maternity_antenatal_visits) v"
   +" WHERE v.visited_at>=? AND v.visited_at<? GROUP BY 1",zeros(List.of("1","2","3","4","5","6","7","8+")),from,to);
 }
 public static long checksAfterBirth(Connection c,Instant from,Instant to) throws SQLException {
  return grouped(c,"SELECT 'ALL',count(*) FROM maternity_postnatal_checks WHERE checked_at>=? AND checked_at<?",zeros(List.of("ALL")),from,to).get("ALL");
 }
}
