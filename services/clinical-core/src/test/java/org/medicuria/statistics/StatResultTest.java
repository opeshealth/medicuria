package org.medicuria.statistics;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** The response object of the statistics contract: declared indicators only, contract vocabularies only, decimal strings, safe JSON text. */
public class StatResultTest {
 static int n;static void yes(boolean b){n++;if(!b)throw new AssertionError("result check "+n);}
 static void has(String json,String part){n++;if(!json.contains(part))throw new AssertionError("result check "+n+": missing "+part+" in "+json);}
 static boolean refused(Runnable r){try{r.run();return false;}catch(IllegalStateException|IllegalArgumentException e){return true;}}
 static final StatPeriod P=new StatPeriod(LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-08"),ZoneId.of("Africa/Douala"),Instant.parse("2026-12-08T11:02:00Z"));
 static StatResult fresh(){
  return new StatResult("inpatient",P)
   .indicator("inpatient.admissions","Admissions","Admissions","COUNT","EVENTS")
   .indicator("inpatient.bed_occupancy","Bed occupancy","Taux d'occupation des lits","PERCENT","BED_DAYS")
   .indicator("inpatient.average_stay","Average length of stay","Durée moyenne de séjour","DAYS","EVENTS");
 }
 public static void main(String[] args){
  // An empty answer still has every part of the contract's object, in the contract's order.
  String empty=new StatResult("inpatient",P).toJson();
  yes(empty.equals("{\"area\":\"inpatient\",\"from\":\"2026-12-01\",\"to\":\"2026-12-08\",\"zone\":\"Africa/Douala\",\"cutoff\":\"2026-12-08T11:02:00Z\",\"indicators\":[],\"rows\":[],\"notCaptured\":[],\"quality\":[]}"));

  // Counts: decimal strings; zero is a real zero.
  String j=fresh().count("inpatient.admissions",StatDims.of(),12).count("inpatient.admissions",StatDims.of("ward","MED"),0).toJson();
  has(j,"{\"key\":\"inpatient.admissions\",\"en\":\"Admissions\",\"fr\":\"Admissions\",\"unit\":\"COUNT\",\"counts\":\"EVENTS\"}");
  has(j,"{\"indicator\":\"inpatient.admissions\",\"breakdown\":{},\"value\":\"12\",\"numerator\":null,\"denominator\":null,\"status\":\"OBSERVED\"}");
  has(j,"{\"indicator\":\"inpatient.admissions\",\"breakdown\":{\"ward\":\"MED\"},\"value\":\"0\",\"numerator\":null,\"denominator\":null,\"status\":\"OBSERVED\"}");
  has(j,"\"fr\":\"Durée moyenne de séjour\"");

  // A rate carries its numerator and denominator; percent multiplies by 100; rounding is half up at the asked scale.
  j=fresh().rate("inpatient.bed_occupancy",StatDims.of(),new BigDecimal("45"),new BigDecimal("60"),1,true).toJson();
  has(j,"\"value\":\"75.0\",\"numerator\":\"45\",\"denominator\":\"60\",\"status\":\"OBSERVED\"");
  j=fresh().rate("inpatient.average_stay",StatDims.of(),new BigDecimal("10"),new BigDecimal("3"),2,false).toJson();
  has(j,"\"value\":\"3.33\",\"numerator\":\"10\",\"denominator\":\"3\"");
  j=fresh().rate("inpatient.average_stay",StatDims.of(),new BigDecimal("1"),new BigDecimal("8"),2,false).toJson();
  has(j,"\"value\":\"0.13\"");
  j=fresh().rate("inpatient.bed_occupancy",StatDims.of(),new BigDecimal("2"),new BigDecimal("3"),0,true).toJson();
  has(j,"\"value\":\"67\"");

  // Zero denominator: UNDEFINED, null value, numerator and denominator still given. Never a division error, never "0".
  j=fresh().rate("inpatient.bed_occupancy",StatDims.of("ward","MED"),new BigDecimal("0"),BigDecimal.ZERO,1,true).toJson();
  has(j,"{\"indicator\":\"inpatient.bed_occupancy\",\"breakdown\":{\"ward\":\"MED\"},\"value\":null,\"numerator\":\"0\",\"denominator\":\"0\",\"status\":\"UNDEFINED\"}");
  j=fresh().rate("inpatient.bed_occupancy",StatDims.of(),new BigDecimal("4"),new BigDecimal("0.00"),1,true).toJson();
  has(j,"\"value\":null,\"numerator\":\"4\",\"denominator\":\"0.00\",\"status\":\"UNDEFINED\"");

  // Missing and not applicable carry no value.
  j=fresh().missing("inpatient.admissions",StatDims.of()).notApplicable("inpatient.average_stay",StatDims.of("ward","MAT")).toJson();
  has(j,"\"breakdown\":{},\"value\":null,\"numerator\":null,\"denominator\":null,\"status\":\"MISSING\"");
  has(j,"\"breakdown\":{\"ward\":\"MAT\"},\"value\":null,\"numerator\":null,\"denominator\":null,\"status\":\"NOT_APPLICABLE\"");

  // Plain decimal strings: never an exponent, never a float.
  j=fresh().row("inpatient.admissions",StatDims.of(),new BigDecimal("1E+7"),"OBSERVED").row("inpatient.average_stay",null,new BigDecimal("0.000001250"),"OBSERVED").toJson();
  has(j,"\"value\":\"10000000\"");has(j,"\"value\":\"0.000001250\"");has(j,"\"indicator\":\"inpatient.average_stay\",\"breakdown\":{}");
  yes(!j.contains("E+")&&!j.contains("e-"));
  // Breakdown order is the order given.
  j=fresh().count("inpatient.admissions",StatDims.of("ward","MED","sex","female","ageBand","1-4"),3).toJson();
  has(j,"\"breakdown\":{\"ward\":\"MED\",\"sex\":\"female\",\"ageBand\":\"1-4\"}");

  // Not captured and quality.
  j=fresh().notCaptured("inpatient.external_transfers","Transfers to another facility","Transferts vers un autre établissement","NO_SOURCE_FIELD")
   .quality("inpatient.discharge_without_outcome","Stays ended without a confirmed outcome","Séjours terminés sans issue confirmée",3).toJson();
  has(j,"\"notCaptured\":[{\"key\":\"inpatient.external_transfers\",\"en\":\"Transfers to another facility\",\"fr\":\"Transferts vers un autre établissement\",\"reason\":\"NO_SOURCE_FIELD\"}]");
  has(j,"\"quality\":[{\"key\":\"inpatient.discharge_without_outcome\",\"en\":\"Stays ended without a confirmed outcome\",\"fr\":\"Séjours terminés sans issue confirmée\",\"count\":3}]");

  // Escaping: quotes, backslashes, line breaks, control characters, line separators and a lone surrogate cannot break out of a string.
  j=new StatResult("inpatient",P).indicator("inpatient.x","Say \"hi\" \\ there","Ligne 1\r\nLigne 2\ttab","COUNT","EVENTS")
   .count("inpatient.x",StatDims.of("ward","A\"},\"value\":\"999\u0001 \ud800"),1).toJson();
  has(j,"\"en\":\"Say \\\"hi\\\" \\\\ there\"");
  has(j,"\"fr\":\"Ligne 1\\r\\nLigne 2\\ttab\"");
  has(j,"\"ward\":\"A\\\"},\\\"value\\\":\\\"999\\u0001\\u2028\\ud800\"");
  yes(!j.contains("\n")&&!j.contains("\u0001")&&!j.contains(" ")&&!j.contains("\"value\":\"999"));
  // A real surrogate pair (outside the basic plane) is kept as it is.
  yes(StatResult.json("a😀b").equals("\"a😀b\""));
  yes(StatResult.json(null).equals("null"));

  // Misuse is refused when it happens.
  yes(refused(()->fresh().count("inpatient.never_declared",StatDims.of(),1)));
  yes(refused(()->fresh().row("inpatient.never_declared",StatDims.of(),BigDecimal.ONE,"OBSERVED")));
  yes(refused(()->fresh().rate("inpatient.never_declared",StatDims.of(),BigDecimal.ONE,BigDecimal.ONE,1,true)));
  yes(refused(()->fresh().missing("inpatient.never_declared",StatDims.of())));
  yes(refused(()->fresh().notApplicable(null,StatDims.of())));
  yes(refused(()->fresh().indicator("inpatient.admissions","Again","Encore","COUNT","EVENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","Y","Y","PERCENTAGE","EVENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","Y","Y","COUNT","PATIENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","Y","Y",null,"EVENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","Y","Y","COUNT",null)));
  yes(refused(()->fresh().indicator("Inpatient Y","Y","Y","COUNT","EVENTS")));
  yes(refused(()->fresh().indicator("admissions","Y","Y","COUNT","EVENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","","Y","COUNT","EVENTS")));
  yes(refused(()->fresh().indicator("inpatient.y","Y",null,"COUNT","EVENTS")));
  yes(refused(()->fresh().row("inpatient.admissions",StatDims.of(),BigDecimal.ONE,"ESTIMATED")));
  yes(refused(()->fresh().row("inpatient.admissions",StatDims.of(),BigDecimal.ONE,null)));
  yes(refused(()->fresh().row("inpatient.admissions",StatDims.of(),null,"OBSERVED")));
  yes(refused(()->fresh().row("inpatient.admissions",StatDims.of(),BigDecimal.ONE,"MISSING")));
  yes(refused(()->fresh().row("inpatient.admissions",StatDims.of(),BigDecimal.ONE,"UNDEFINED")));
  yes(refused(()->fresh().count("inpatient.admissions",Map.of("patientId","x"),1)));
  yes(refused(()->fresh().count("inpatient.admissions",StatDims.of(),1).count("inpatient.admissions",StatDims.of(),2)));
  yes(refused(()->fresh().count("inpatient.admissions",StatDims.of("ward","A","sex","male"),1).count("inpatient.admissions",StatDims.of("sex","male","ward","A"),2)));
  yes(refused(()->fresh().rate("inpatient.bed_occupancy",StatDims.of(),null,BigDecimal.ONE,1,true)));
  yes(refused(()->fresh().rate("inpatient.bed_occupancy",StatDims.of(),BigDecimal.ONE,null,1,true)));
  yes(refused(()->fresh().rate("inpatient.bed_occupancy",StatDims.of(),BigDecimal.ONE,BigDecimal.ONE,-1,true)));
  yes(refused(()->fresh().notCaptured("inpatient.z","Z","Z","NOT_BUILT")));
  yes(refused(()->fresh().notCaptured("inpatient.z","Z","Z",null)));
  yes(refused(()->fresh().notCaptured("inpatient.z","Z","Z","MODULE_DISABLED").notCaptured("inpatient.z","Z","Z","MODULE_DISABLED")));
  yes(refused(()->fresh().quality("inpatient.q","Q","Q",-1)));
  yes(refused(()->fresh().quality("inpatient.q","Q","Q",1).quality("inpatient.q","Q","Q",2)));
  // Records with no recorded sex: one quality figure per indicator, named after it, never a sex row (owner decision 2026-12-13: two sexes only).
  String ns=fresh().count("inpatient.admissions",StatDims.of("sex","female"),2).quality("inpatient.q","Q","Q",0).toJson();
  StatResult withGap=fresh();OutpatientArea.sexNotRecorded(withGap,"inpatient.admissions",1);String g=withGap.toJson();
  has(g,"{\"key\":\"inpatient.admissions_sex_not_recorded\",\"en\":\"Admissions: sex not recorded\",\"fr\":\"Admissions\u00a0: sexe non renseigné\",\"count\":1}");
  yes(!ns.contains("\"sex\":\"unknown\"")&&!g.contains("\"sex\":"));
  yes(refused(()->OutpatientArea.sexNotRecorded(fresh(),"inpatient.not_declared",1)));
  yes(refused(()->new StatResult("In Patient",P)));
  yes(refused(()->new StatResult(null,P)));
  boolean npe;try{new StatResult("inpatient",null);npe=false;}catch(NullPointerException e){npe=true;}yes(npe);
  // The same breakdown under two indicators is two rows, not a repeat.
  yes(!refused(()->fresh().count("inpatient.admissions",StatDims.of("ward","A"),1).rate("inpatient.bed_occupancy",StatDims.of("ward","A"),BigDecimal.ONE,BigDecimal.TEN,1,true)));
  for(String u:List.of("COUNT","PERCENT","RATIO","DAYS","HOURS","MINUTES","AMOUNT","QUANTITY"))yes(!refused(()->fresh().indicator("inpatient.u","U","U",u,"EVENTS")));
  for(String c:List.of("PEOPLE","VISITS","EVENTS","ITEMS","BED_DAYS","MONEY","STOCK"))yes(!refused(()->fresh().indicator("inpatient.c","C","C","COUNT",c)));
  for(String r:List.of("NO_SOURCE_FIELD","RESTRICTED_SOURCE","MODULE_DISABLED","NEEDS_HOSPITAL_DEFINITION"))yes(!refused(()->fresh().notCaptured("inpatient.r","R","R",r)));
  System.out.println("PASS: "+n+" statistics result assertions");
 }
}
