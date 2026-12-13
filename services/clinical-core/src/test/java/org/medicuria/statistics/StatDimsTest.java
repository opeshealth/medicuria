package org.medicuria.statistics;

import java.time.LocalDate;
import java.util.*;

/** Age bands at every boundary, the sex groups, the breakdown key list and the shape of the SQL age band. */
public class StatDimsTest {
 static int n;static void yes(boolean b){n++;if(!b)throw new AssertionError("dimension check "+n);}
 static void band(String expected,LocalDate dob,Integer estimate,LocalDate event){
  n++;String got=StatDims.ageBand(dob,estimate,event);
  if(!expected.equals(got))throw new AssertionError("age band check "+n+": expected "+expected+" got "+got+" for "+dob+"/"+estimate+" at "+event);
 }
 static boolean refused(Runnable r){try{r.run();return false;}catch(IllegalArgumentException e){return true;}}
 public static void main(String[] args){
  LocalDate ev=LocalDate.parse("2026-12-08");
  // Days: the day of birth is day 0; 28 days is still a neonate, 29 days is not.
  band("0-28d",ev,null,ev);
  band("0-28d",ev.minusDays(28),null,ev);
  band("29d-11m",ev.minusDays(29),null,ev);
  // 28 days can be a whole calendar month (February): days decide, not months.
  band("0-28d",LocalDate.parse("2026-02-01"),null,LocalDate.parse("2026-03-01"));
  // Months and years.
  band("29d-11m",ev.minusMonths(11),null,ev);
  band("29d-11m",ev.minusYears(1).plusDays(1),null,ev);
  band("1-4",ev.minusYears(1),null,ev);
  band("1-4",ev.minusYears(4),null,ev);
  band("1-4",ev.minusYears(5).plusDays(1),null,ev);
  band("5-14",ev.minusYears(5),null,ev);
  band("5-14",ev.minusYears(14),null,ev);
  band("5-14",ev.minusYears(15).plusDays(1),null,ev);
  band("15-24",ev.minusYears(15),null,ev);
  band("15-24",ev.minusYears(24),null,ev);
  band("15-24",ev.minusYears(25).plusDays(1),null,ev);
  band("25-49",ev.minusYears(25),null,ev);
  band("25-49",ev.minusYears(49),null,ev);
  band("25-49",ev.minusYears(50).plusDays(1),null,ev);
  band("50-64",ev.minusYears(50),null,ev);
  band("50-64",ev.minusYears(64),null,ev);
  band("50-64",ev.minusYears(65).plusDays(1),null,ev);
  band("65+",ev.minusYears(65),null,ev);
  band("65+",ev.minusYears(101),null,ev);
  // The age is the age at the event, not today.
  band("1-4",LocalDate.parse("2020-06-15"),null,LocalDate.parse("2025-06-14"));
  band("5-14",LocalDate.parse("2020-06-15"),null,LocalDate.parse("2025-06-15"));
  // Born on 29 February: one year old on 1 March of a common year.
  band("29d-11m",LocalDate.parse("2024-02-29"),null,LocalDate.parse("2025-02-28"));
  band("1-4",LocalDate.parse("2024-02-29"),null,LocalDate.parse("2025-03-01"));
  // Unknown.
  band("unknown",null,null,ev);
  band("unknown",ev.plusDays(1),null,ev);
  band("unknown",ev.minusYears(3),null,null);
  band("unknown",null,-1,ev);
  // Estimated age is used only when there is no date of birth.
  band("29d-11m",null,0,ev);
  band("1-4",null,1,ev);
  band("1-4",null,4,ev);
  band("5-14",null,5,ev);
  band("5-14",null,14,ev);
  band("15-24",null,15,ev);
  band("15-24",null,24,ev);
  band("25-49",null,25,ev);
  band("25-49",null,49,ev);
  band("50-64",null,50,ev);
  band("50-64",null,64,ev);
  band("65+",null,65,ev);
  band("25-49",null,30,null);
  band("1-4",ev.minusYears(2),70,ev);
  // Every answer is one of the contract's bands.
  yes(StatDims.AGE_BANDS.equals(List.of("0-28d","29d-11m","1-4","5-14","15-24","25-49","50-64","65+","unknown")));
  for(int d=0;d<800;d++)yes(StatDims.AGE_BANDS.contains(StatDims.ageBand(ev.minusDays(d),null,ev)));
  for(int y=0;y<120;y++)yes(StatDims.AGE_BANDS.contains(StatDims.ageBand(null,y,ev)));

  // Sex.
  yes(StatDims.sex("female").equals("female"));yes(StatDims.sex("F").equals("female"));yes(StatDims.sex(" Female ").equals("female"));
  yes(StatDims.sex("male").equals("male"));yes(StatDims.sex("M").equals("male"));yes(StatDims.sex("MALE").equals("male"));
  // Only two sexes (owner decision 2026-12-13). No recorded sex is null, never a third group: it is counted as "sex not recorded", never as a sex row.
  yes(StatDims.SEXES.equals(List.of("female","male")));
  yes(StatDims.sex("other")==null);yes(StatDims.sex("O")==null);yes(StatDims.sex("intersex")==null);
  yes(StatDims.sex("unknown")==null);yes(StatDims.sex("U")==null);yes(StatDims.sex("X")==null);
  yes(StatDims.sex(null)==null);yes(StatDims.sex("")==null);yes(StatDims.sex("something else")==null);
  // A record with no recorded sex goes to no sex row and is returned for the "not recorded" figure.
  Map<String,Long> rows=new TreeMap<>();
  yes(OutpatientArea.sexRow(rows,"female",3)==0);yes(OutpatientArea.sexRow(rows,"M",2)==0);
  yes(OutpatientArea.sexRow(rows,null,4)==4);yes(OutpatientArea.sexRow(rows,"unknown",1)==1);yes(OutpatientArea.sexRow(rows,"other",1)==1);
  yes(rows.equals(Map.of("female",3L,"male",2L)));

  // Breakdown maps keep their order, cannot be changed and accept only the contract's keys.
  var m=StatDims.of("ward","MED","sex","female","ageBand","1-4");
  yes(new ArrayList<>(m.keySet()).equals(List.of("ward","sex","ageBand")));
  yes(m.get("ward").equals("MED"));
  yes(StatDims.of().isEmpty());
  yes(StatDims.of("ward",null).get("ward").equals("unknown"));
  boolean fixed;try{m.put("clinic","x");fixed=false;}catch(UnsupportedOperationException e){fixed=true;}yes(fixed);
  yes(refused(()->StatDims.of("patientId","x")));
  yes(refused(()->StatDims.of("Ward","x")));
  yes(refused(()->StatDims.of("ward")));
  yes(refused(()->StatDims.of("ward","a","ward","b")));
  yes(refused(()->StatDims.of(null,"a")));
  for(String k:List.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem","modality","priority","product","unit","currency","payer","facility","status","date","rank"))yes(StatDims.of(k,"v").containsKey(k));
  yes(StatDims.KEYS.size()==19);

  // SQL age band: names every band, uses each expression, and refuses a missing expression.
  String sql=StatDims.ageBandSql("p.date_of_birth","p.estimated_age_years","e.event_date");
  for(String b:StatDims.AGE_BANDS)yes(sql.contains("'"+b+"'"));
  yes(sql.contains("(p.date_of_birth)::date")&&sql.contains("(p.estimated_age_years)::int")&&sql.contains("(e.event_date)::date"));
  yes(sql.contains("<=28")&&sql.contains("<1 ")&&sql.contains("<5 ")&&sql.contains("<15 ")&&sql.contains("<25 ")&&sql.contains("<50 ")&&sql.contains("<65 "));
  yes(sql.startsWith("(CASE")&&sql.endsWith("END)"));
  yes(sql.chars().filter(c->c=='(').count()==sql.chars().filter(c->c==')').count());
  yes(!sql.contains(";")&&!sql.contains("?"));
  yes(StatDims.ageBandSql("NULL","x.age","x.d").contains("(NULL)::date"));
  yes(refused(()->StatDims.ageBandSql(null,"a","e")));
  yes(refused(()->StatDims.ageBandSql("d"," ","e")));
  yes(refused(()->StatDims.ageBandSql("d","a",null)));
  System.out.println("PASS: "+n+" statistics dimension assertions");
 }
}
