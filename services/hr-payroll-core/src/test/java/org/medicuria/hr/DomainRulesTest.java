package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;

/** Pure arithmetic, rule and admission tests. All rates and amounts are SYNTHETIC; no statutory rate is encoded anywhere. */
class DomainRulesTest {
 static Map<String,Object> comp(String code,String kind,String type,Object...kv){
  Map<String,Object> m=new LinkedHashMap<>(Map.of("code",code,"kind",kind,"type",type));
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;
 }
 static Map<String,Object> rules(String cur,String mode,int scale,String hours,Map<String,Object>...comps){
  return Map.of("schemaVersion",1,"currency",cur,"rounding",Map.of("mode",mode,"scale",scale),"monthlyHours",hours,"components",List.of(comps));
 }
 static Map<String,Object> br(String upTo,String rate){Map<String,Object> m=new HashMap<>();m.put("upTo",upTo);m.put("rate",rate);return m;}
 static PeriodInputs none(){return new PeriodInputs(BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("22"),List.of());}
 static PayLine calc(Map<String,Object> r,String basis,String base,PeriodInputs in){
  assertEquals(List.of(),Domain.validateRules(r,(String)r.get("currency")));
  return Domain.calculate(Domain.spec(r),(String)r.get("currency"),basis,new BigDecimal(base),in);
 }

 /** The director approves staff files without becoming Human Resources: occupational health and exposure reports keep their own readers. */
 @Test void theDirectorWhoApprovesStaffFilesIsNotHumanResources(){
  java.util.function.Function<java.util.Set<String>,Actor> who=g->new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),g);
  Actor director=who.apply(java.util.Set.of(Perm.STAFF_APPROVE,Perm.DEPARTMENT_HEAD_MANAGE,Perm.STAFF_PRIVATE_READ));
  assertFalse(director.humanResources());assertFalse(director.approvesAsHr());assertTrue(director.readsPrivate());
  assertTrue(who.apply(java.util.Set.of(Perm.STAFF_APPROVE)).approvesAsHr());assertTrue(who.apply(java.util.Set.of(Perm.STAFF_MANAGE)).humanResources());
 }
 /** The leader jobs of staff_change_approvers, told by the rights only each job has. The acting director and the HR officer hold none of them. */
 @Test void eachLeaderJobIsToldByItsRights(){
  java.util.function.Function<java.util.Set<String>,java.util.Set<String>> jobs=g->new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),g).leaderJobs();
  assertEquals(java.util.Set.of("DIRECTOR"),jobs.apply(java.util.Set.of(Perm.STAFF_APPROVE,Perm.DEPARTMENT_HEAD_MANAGE,Perm.SETTINGS_MANAGE)));
  assertEquals(java.util.Set.of("HR"),jobs.apply(java.util.Set.of(Perm.STAFF_APPROVE,Perm.STAFF_MANAGE)));
  assertEquals(java.util.Set.of("ADMINISTRATOR"),jobs.apply(java.util.Set.of(Perm.STAFF_MANAGE,Perm.SETTINGS_MANAGE)));
  assertEquals(java.util.Set.of("MEDICAL_DIRECTOR"),jobs.apply(java.util.Set.of(Perm.EXPOSURE_TREAT)));
  assertEquals(java.util.Set.of(),jobs.apply(java.util.Set.of(Perm.DEPARTMENT_HEAD_MANAGE,Perm.SETTINGS_MANAGE,Perm.STAFF_READ)));
  assertEquals(java.util.Set.of(),jobs.apply(java.util.Set.of(Perm.STAFF_MANAGE,Perm.STAFF_READ)));
 }
 /**
  * Worked Cameroon examples. CNPS 4.2 % and 7 % to a ceiling of 750,000, accident 1.75 % on the whole pay (CLEISS, 1 January 2024); income tax on
  * gross less 30 %, less CNPS, less 500,000 a year, at 10, 15, 25 and 35 % to 2, 3 and 5 million a year, nothing below 62,000 a month; CAC 10 % of
  * that tax (DGI). The broadcasting fee carries only its two highest bands; its lower bands are left at 0 here.
  */
 @SuppressWarnings("unchecked")
 static Map<String,Object> cameroon(){
  Map<String,Object> irpp=comp("IRPP","DEDUCTION","BRACKETS","brackets",List.of(br("166667","0.10"),br("250000","0.15"),br("416667","0.25"),br(null,"0.35")),
   "less",Map.of("share","0.3","components",List.of("CNPS"),"amount","41666.6667"),"fromGross","62000");
  return rules("XAF","HALF_UP",0,"173.33",comp("CNPS","DEDUCTION","PERCENT_OF_GROSS","rate","0.042","cap","31500"),
   comp("CNPS_EMP","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.042","cap","31500"),comp("CNPS_PF","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.07","cap","52500"),
   comp("CNPS_AT","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.0175"),comp("CFC","DEDUCTION","PERCENT_OF_GROSS","rate","0.01","fromGross","62000"),
   comp("CFC_EMP","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.015"),comp("FNE","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.01"),irpp,
   comp("CAC","DEDUCTION","PERCENT_OF_COMPONENT","of","IRPP","rate","0.10"),
   comp("RAV","DEDUCTION","AMOUNT_BY_BAND","bands",List.of(Map.of("upTo","900000","amount","0"),Map.of("upTo","1000000","amount","12350"),Map.of("amount","13000"))));
 }
 static Map<String,String> lines(PayLine l){Map<String,String> m=new HashMap<>();for(LineItem i:l.items())m.put(i.code(),i.amount().toPlainString());return m;}
 @Test void cameroonPayWorkedByHand(){
  // 200,000: taxable 140,000 - 8,400 - 41,666.67 = 89,933.33, at 10 %.
  PayLine small=calc(cameroon(),"MONTHLY","200000",none());
  assertEquals(Map.of("BASIC","200000","CNPS","8400","CFC","2000","IRPP","8993","CAC","899","CNPS_EMP","8400","CNPS_PF","14000","CNPS_AT","3500","CFC_EMP","3000","FNE","2000"),lines(small));
  assertEquals("179708",small.net().toPlainString());
  // 1,000,000: taxable 700,000 - 31,500 - 41,666.67 = 626,833.33; 16,666.70 + 12,499.95 + 41,666.75 + 73,558.22 = 144,391.62.
  PayLine large=calc(cameroon(),"MONTHLY","1000000",none());
  assertEquals(Map.of("BASIC","1000000","CNPS","31500","CFC","10000","IRPP","144392","CAC","14439","RAV","12350","CNPS_EMP","31500","CNPS_PF","52500","CNPS_AT","17500","CFC_EMP","15000").size()+1,lines(large).size());
  assertEquals("144392",lines(large).get("IRPP"));assertEquals("14439",lines(large).get("CAC"));assertEquals("12350",lines(large).get("RAV"));
  assertEquals("52500",lines(large).get("CNPS_PF"));assertEquals("17500",lines(large).get("CNPS_AT"));
  assertEquals("787319",large.net().toPlainString());assertEquals("126500",large.employerCharges().toPlainString());
  assertEquals("13000",lines(calc(cameroon(),"MONTHLY","1000001",none())).get("RAV"));
  // 60,000 is below the threshold: the pension contribution only.
  PayLine low=calc(cameroon(),"MONTHLY","60000",none());
  assertEquals("57480",low.net().toPlainString());assertFalse(lines(low).containsKey("IRPP"));assertFalse(lines(low).containsKey("CFC"));
 }
 private static final java.util.Set<String> CNPS_CODES=java.util.Set.of("CNPS","CNPS_EMP","CNPS_PF","CNPS_AT");
 private static PayLine with(Adjustment more){
  return Domain.calculate(Domain.spec(cameroon()),"XAF",List.of(new PayPart("MONTHLY",new BigDecimal("200000"),null,BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO,List.of())),new BigDecimal("22"),List.of(more),CNPS_CODES);
 }
 /** A salary of 200,000 with an allowance of 50,000, by the two marks of its type. */
 @Test void anAllowanceIsTaxedAndCountedForCnpsByItsOwnMarks(){
  BigDecimal fifty=new BigDecimal("50000");
  // Neither mark: every deduction is that of 200,000 alone, and the allowance is paid whole: 179,708 + 50,000.
  PayLine none=with(new Adjustment("ALLOWANCE",fifty,false,false));
  assertEquals("250000",none.gross().toPlainString());assertEquals("8400",lines(none).get("CNPS"));assertEquals("2000",lines(none).get("CFC"));assertEquals("8993",lines(none).get("IRPP"));
  assertEquals("229708",none.net().toPlainString());
  // CNPS only: 4.2 % of 250,000 is 10,500; taxable 140,000 - 10,500 - 41,666.67 = 87,833.33, at 10 % 8,783; CAC 878.
  PayLine cnps=with(new Adjustment("ALLOWANCE",fifty,false,true));
  assertEquals("10500",lines(cnps).get("CNPS"));assertEquals("17500",lines(cnps).get("CNPS_PF"));assertEquals("8783",lines(cnps).get("IRPP"));assertEquals("878",lines(cnps).get("CAC"));assertEquals("227839",cnps.net().toPlainString());
  // Tax only: CNPS stays 8,400; taxable 175,000 - 8,400 - 41,666.67 = 124,933.33, at 10 % 12,493; CAC 1,249; CFC 2,500.
  PayLine tax=with(new Adjustment("ALLOWANCE",fifty,true,false));
  assertEquals("8400",lines(tax).get("CNPS"));assertEquals("2500",lines(tax).get("CFC"));assertEquals("12493",lines(tax).get("IRPP"));assertEquals("1249",lines(tax).get("CAC"));assertEquals("225358",tax.net().toPlainString());
  LineItem paid=none.items().stream().filter(i->i.code().equals("ADJ_ALLOWANCE")).findFirst().orElseThrow();
  assertFalse(paid.taxable());assertFalse(paid.cnps());
 }
 /** Nine months at 200,000 and three at 260,000; then somebody who started on 1 April; then on 16 June. */
 @Test void theThirteenthMonthWorkedByHand(){
  List<MonthBase> year=new java.util.ArrayList<>();
  for(int i=0;i<12;i++)year.add(new MonthBase(new BigDecimal(i<9?"200000":"260000"),30,30));
  assertEquals(0,new BigDecimal("260000").compareTo(Domain.thirteenthMonth(false,true,year)));
  assertEquals(0,new BigDecimal("215000").compareTo(Domain.thirteenthMonth(true,true,year)),"(9 x 200,000 + 3 x 260,000) / 12");
  List<MonthBase> april=year.subList(3,12);
  assertEquals(0,new BigDecimal("195000").compareTo(Domain.thirteenthMonth(false,true,april)),"9 twelfths of 260,000");
  assertEquals(0,new BigDecimal("165000").compareTo(Domain.thirteenthMonth(true,true,april)),"(6 x 200,000 + 3 x 260,000) / 12");
  assertEquals(0,new BigDecimal("260000").compareTo(Domain.thirteenthMonth(false,false,april)),"without the share of the year");
  List<MonthBase> june=new java.util.ArrayList<>(List.of(new MonthBase(new BigDecimal("240000"),15,30)));
  for(int i=0;i<6;i++)june.add(new MonthBase(new BigDecimal("240000"),31,31));
  assertEquals(0,new BigDecimal("130000").compareTo(Domain.thirteenthMonth(false,true,june)),"6.5 twelfths of 240,000");
  assertEquals(0,Domain.thirteenthMonth(false,true,List.of()).signum());
  // Paid with a salary of 200,000 it counts for tax and CNPS like other pay: the month is worked out as 400,000.
  PayLine both=with(new Adjustment("THIRTEENTH_MONTH",new BigDecimal("200000"))),same=calc(cameroon(),"MONTHLY","400000",none());
  assertEquals("200000",lines(both).get("ADJ_THIRTEENTH_MONTH"));assertEquals("16800",lines(both).get("CNPS"));assertEquals(same.net(),both.net());assertEquals(same.employerCharges(),both.employerCharges());
 }
 @Test void ratesOfTheOldMeaningAreTold(){
  assertEquals(List.of(),Domain.oldMeaning("CM",cameroon()));
  Map<String,Object> old=rules("XAF","HALF_UP",0,"173.33",comp("CAC","DEDUCTION","PERCENT_OF_GROSS","rate","0.01"),comp("IRPP","DEDUCTION","BRACKETS","brackets",List.of(br(null,"0.10"))),
   comp("RAV","DEDUCTION","BRACKETS","brackets",List.of(br(null,"0.01"))),comp("TDL","DEDUCTION","BRACKETS","brackets",List.of(br(null,"0.01"))));
  assertEquals(List.of("CAC","IRPP","RAV","TDL"),Domain.oldMeaning("CM",old));assertEquals(List.of(),Domain.oldMeaning("ZZ",old),"another country keeps its own components");
 }
 /** Contributions count the pay that is really paid. */
 @Test void unpaidLeaveCarriesNoContributionsOrTax(){
  // 400,000 less 11 of 22 days is the pay of 200,000, with the same deductions as a salary of 200,000.
  PayLine half=calc(cameroon(),"MONTHLY","400000",new PeriodInputs(BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("11"),new BigDecimal("22"),List.of()));
  assertEquals("400000",half.gross().toPlainString());assertEquals("8400",lines(half).get("CNPS"));assertEquals("8993",lines(half).get("IRPP"));assertEquals("179708",half.net().toPlainString());
  PayLine none=calc(cameroon(),"MONTHLY","400000",new PeriodInputs(BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("22"),new BigDecimal("22"),List.of()));
  assertEquals(0,none.net().signum());assertEquals(0,none.employerCharges().signum());
 }
 @SuppressWarnings("unchecked")
 @Test void aTaxOnATaxStandsAfterIt(){
  Map<String,Object> irpp=comp("IRPP","DEDUCTION","BRACKETS","brackets",List.of(br(null,"0.1"))),cac=comp("CAC","DEDUCTION","PERCENT_OF_COMPONENT","of","IRPP","rate","0.1");
  assertEquals(List.of(),Domain.validateRules(rules("XAF","HALF_UP",0,"160",irpp,cac),"XAF"));
  assertEquals(List.of("UNKNOWN_COMPONENT:CAC"),Domain.validateRules(rules("XAF","HALF_UP",0,"160",cac,irpp),"XAF"));
  assertEquals(List.of("LAST_BAND_NOT_OPEN:RAV"),Domain.validateRules(rules("XAF","HALF_UP",0,"160",comp("RAV","DEDUCTION","AMOUNT_BY_BAND","bands",List.of(Map.of("upTo","10","amount","1")))),"XAF"));
 }
 @SuppressWarnings("unchecked")
 @Test void exactDecimalArithmeticWithoutBinaryFloatingPointError(){
  var r=rules("XXX","HALF_UP",2,"160",comp("A","EARNING","FIXED","amount","0.10"),comp("B","EARNING","FIXED","amount","0.20"),comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.10"));
  PayLine l=calc(r,"MONTHLY","1000.10",none());
  assertEquals(new BigDecimal("1000.40"),l.gross(),"0.1 + 0.2 must be exactly 0.30");
  assertEquals(new BigDecimal("100.04"),l.totalDeductions());
  assertEquals(l.gross().subtract(l.totalDeductions()),l.net());
  assertEquals(new BigDecimal("900.36"),l.net());
  assertEquals(l.net(),l.items().stream().map(i->i.kind().equals("EARNING")?i.amount():i.amount().negate()).reduce(BigDecimal.ZERO,BigDecimal::add),"payslip lines add up exactly");
 }
 @Test void employerContributionsAreTotalledSeparatelyAndNeverChangeNet(){
  var without=rules("XAF","HALF_UP",0,"160",comp("H","EARNING","FIXED","amount","50000"),comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.10"));
  var with=rules("XAF","HALF_UP",0,"160",comp("H","EARNING","FIXED","amount","50000"),comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.10"),
   comp("ER1","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","0.112","cap","40000"),
   comp("ER2","EMPLOYER_CONTRIBUTION","PERCENT_OF_BASIC","rate","0.025"),
   comp("ER3","EMPLOYER_CONTRIBUTION","BRACKETS","brackets",List.of(br("300000","0"),br(null,"0.01"))));
  PayLine a=calc(without,"MONTHLY","400000",none()),b=calc(with,"MONTHLY","400000",none());
  assertEquals(a.gross(),b.gross());assertEquals(a.totalDeductions(),b.totalDeductions());assertEquals(a.net(),b.net(),"employer charges never touch net pay");
  assertEquals(new BigDecimal("405000"),b.net());
  // gross 450000: ER1 min(50400,40000)=40000; ER2 2.5% of 400000=10000; ER3 1% of 150000=1500 => 51500
  assertEquals(new BigDecimal("51500"),b.employerCharges());
  assertEquals(new BigDecimal("0"),a.employerCharges());
  assertEquals(b.employerCharges(),b.items().stream().filter(i->i.kind().equals("EMPLOYER_CONTRIBUTION")).map(LineItem::amount).reduce(BigDecimal.ZERO,BigDecimal::add));
  assertEquals(b.net(),b.items().stream().filter(i->!i.kind().equals("EMPLOYER_CONTRIBUTION")).map(i->i.kind().equals("EARNING")?i.amount():i.amount().negate()).reduce(BigDecimal.ZERO,BigDecimal::add));
  assertEquals(List.of("INVALID_TYPE:E"),Domain.validateRules(rules("XAF","HALF_UP",0,"160",comp("E","EMPLOYER_CONTRIBUTION","OVERTIME","multiplier","1.5")),"XAF"));
  assertEquals(List.of("RATE_OUT_OF_RANGE:E"),Domain.validateRules(rules("XAF","HALF_UP",0,"160",comp("E","EMPLOYER_CONTRIBUTION","PERCENT_OF_GROSS","rate","1.5")),"XAF"));
 }
 @Test void batchHashIncludesNonZeroEmployerChargesAndKeepsOldRunsStable(){
  UUID p=UUID.randomUUID(),s=UUID.randomUUID(),c=UUID.randomUUID();
  BigDecimal g=new BigDecimal("1000.0000"),n=new BigDecimal("900.0000");
  String old=Domain.batchHash(p,"h",List.<String[]>of(new String[]{s.toString(),c.toString(),"1000.0000","900.0000"}));
  assertEquals(old,Domain.batchHash(p,"h",List.<String[]>of(PayrollService.hashRow(s,c,g,n,BigDecimal.ZERO))),"a run with no employer charges hashes as before V505");
  assertNotEquals(old,Domain.batchHash(p,"h",List.<String[]>of(PayrollService.hashRow(s,c,g,n,new BigDecimal("100.0000")))));
  assertNotEquals(Domain.batchHash(p,"h",List.<String[]>of(PayrollService.hashRow(s,c,g,n,new BigDecimal("100.0000")))),Domain.batchHash(p,"h",List.<String[]>of(PayrollService.hashRow(s,c,g,n,new BigDecimal("101.0000")))));
 }
 @Test void configuredRoundingModeAndScaleAreApplied(){
  var half=rules("XAF","HALF_UP",0,"160",comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.025"));
  var even=rules("XAF","HALF_EVEN",0,"160",comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.025"));
  assertEquals(new BigDecimal("3"),calc(half,"MONTHLY","100",none()).totalDeductions(),"2.5 rounds half-up to 3");
  assertEquals(new BigDecimal("2"),calc(even,"MONTHLY","100",none()).totalDeductions(),"2.5 rounds half-even to 2");
  var eur=rules("EUR","HALF_UP",2,"160",comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.0333"));
  assertEquals(new BigDecimal("33.30"),calc(eur,"MONTHLY","1000",none()).totalDeductions());
 }
 @Test void bracketsAreProgressiveAndCapsApply(){
  var r=rules("XAF","HALF_UP",0,"160",comp("BR","DEDUCTION","BRACKETS","brackets",List.of(br("100000","0"),br("300000","0.10"),br(null,"0.20"))));
  // 100000 @0 + 200000 @10% + 100000 @20% = 40000
  assertEquals(new BigDecimal("40000"),calc(r,"MONTHLY","400000",none()).totalDeductions());
  assertEquals(new BigDecimal("0"),calc(r,"MONTHLY","90000",none()).totalDeductions());
  assertEquals(new BigDecimal("10000"),calc(r,"MONTHLY","200000",none()).totalDeductions());
  var cap=rules("XAF","HALF_UP",0,"160",comp("S","DEDUCTION","PERCENT_OF_BASIC","rate","0.04","cap","20000"));
  assertEquals(new BigDecimal("20000"),calc(cap,"MONTHLY","900000",none()).totalDeductions());
  assertEquals(new BigDecimal("16000"),calc(cap,"MONTHLY","400000",none()).totalDeductions());
 }
 @Test void overtimeUnpaidLeaveHourlyAndAdjustmentsAreExact(){
  var r=rules("XAF","HALF_UP",0,"160",comp("OT","EARNING","OVERTIME","multiplier","1.5"));
  // hourly = 160000/160 = 1000; 10h x 1.5 = 15000
  PayLine ot=calc(r,"MONTHLY","160000",new PeriodInputs(BigDecimal.ZERO,new BigDecimal("10"),BigDecimal.ZERO,new BigDecimal("20"),List.of()));
  assertEquals(new BigDecimal("175000"),ot.gross());
  // 2 unpaid days of 20 => 10% of base
  PayLine unpaid=calc(r,"MONTHLY","160000",new PeriodInputs(BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("2"),new BigDecimal("20"),List.of()));
  assertEquals(new BigDecimal("16000"),unpaid.totalDeductions());assertEquals(new BigDecimal("144000"),unpaid.net());
  // hourly workers are paid for approved hours only
  PayLine hr=calc(r,"HOURLY","1500",new PeriodInputs(new BigDecimal("37.5"),BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("20"),List.of()));
  assertEquals(new BigDecimal("56250"),hr.gross());
  // 10 worked hours of which 2 are authorised overtime: 8 x 1500 + 2 x 1500 x 1.5, never 10 x 1500 as well
  assertEquals(new BigDecimal("16500"),calc(r,"HOURLY","1500",new PeriodInputs(new BigDecimal("10"),new BigDecimal("2"),BigDecimal.ZERO,new BigDecimal("20"),List.of())).gross());
  // a rule set without an overtime component still pays every worked hour
  assertEquals(new BigDecimal("15000"),calc(rules("XAF","HALF_UP",0,"160",comp("F","EARNING","FIXED","amount","0")),"HOURLY","1500",new PeriodInputs(new BigDecimal("10"),new BigDecimal("2"),BigDecimal.ZERO,new BigDecimal("20"),List.of())).gross());
  PayLine adj=calc(r,"MONTHLY","100000",new PeriodInputs(BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO,new BigDecimal("20"),
   List.of(new Adjustment("ARREARS",new BigDecimal("5000")),new Adjustment("DEDUCTION",new BigDecimal("1200")))));
  assertEquals(new BigDecimal("105000"),adj.gross());assertEquals(new BigDecimal("103800"),adj.net());
 }
 static ContractTerm term(int v,String status,String from,String to){return new ContractTerm(new UUID(0,v),v,status,LocalDate.parse(from),to==null?null:LocalDate.parse(to),false);}
 static List<String> paid(ContractTerm...t){
  return Domain.daysPaid(LocalDate.parse("2026-10-01"),LocalDate.parse("2026-10-31"),List.of(t)).stream().map(d->d.contractId().getLeastSignificantBits()+" "+d.from()+" "+d.to()+(d.whole()?" whole":"")).toList();
 }
 @Test void everyDayIsPaidFromTheContractInForceAndNeverFromTwo(){
  // the renewal starts in January: October is still the current contract, whole
  assertEquals(List.of("1 2026-10-01 2026-10-31 whole"),paid(term(1,"SUPERSEDED","2026-01-01","2026-12-31")));
  assertEquals(List.of("1 2026-10-01 2026-10-14","2 2026-10-15 2026-10-31"),paid(term(2,"ACTIVE","2026-10-15",null),term(1,"SUPERSEDED","2026-01-01","2026-10-14")));
  // dates that overlap (an ended contract and a new one dated back): the later contract has the day
  assertEquals(List.of("1 2026-10-01 2026-10-09","2 2026-10-10 2026-10-31"),paid(term(1,"ENDED","2026-01-01","2026-10-20"),term(2,"ACTIVE","2026-10-10",null)));
  assertEquals(List.of("1 2026-10-01 2026-10-20"),paid(term(1,"ENDED","2026-01-01","2026-10-20")),"ended by decision: to the last day only");
  assertEquals(List.of("1 2026-10-12 2026-10-31 whole"),paid(term(1,"ACTIVE","2026-10-12",null)),"a starter alone keeps the rule of before");
  // the earlier employment was paid by its final settlement: its days are not paid again
  assertEquals(List.of("2 2026-10-15 2026-10-31"),paid(new ContractTerm(new UUID(0,1),1,"ENDED",LocalDate.parse("2026-01-01"),LocalDate.parse("2026-10-05"),true),term(2,"ACTIVE","2026-10-15",null)));
 }
 @Test void twoContractsInOnePeriodPayEachItsShareOnce(){
  var r=rules("XAF","DOWN",0,"160",comp("H","EARNING","FIXED","amount","50000"),comp("OT","EARNING","OVERTIME","multiplier","1.5"));
  BigDecimal z=BigDecimal.ZERO,d=new BigDecimal("22");
  // equal terms: exactly one salary and one fixed allowance, also when rounding down
  PayLine same=Domain.calculate(Domain.spec(r),"XAF",List.of(new PayPart("MONTHLY",new BigDecimal("400000"),new BigDecimal("10"),z,z,z,List.of()),new PayPart("MONTHLY",new BigDecimal("400000"),new BigDecimal("12"),z,z,z,List.of())),d,List.of());
  assertEquals(new BigDecimal("450000"),same.gross());
  // 220000 x 10/22 + 440000 x 12/22 = 100000 + 240000; 2 unpaid days under the second = 40000; 8 overtime hours at 440000/160 x 1.5 = 33000
  PayLine two=Domain.calculate(Domain.spec(r),"XAF",List.of(new PayPart("MONTHLY",new BigDecimal("220000"),new BigDecimal("10"),z,z,z,List.of()),
   new PayPart("MONTHLY",new BigDecimal("440000"),new BigDecimal("12"),z,new BigDecimal("8"),new BigDecimal("2"),List.of())),d,List.of());
  assertEquals(new BigDecimal("423000"),two.gross());assertEquals(new BigDecimal("40000"),two.totalDeductions());
  // from hourly to monthly: worked hours of the first, days of the second
  PayLine mixed=Domain.calculate(Domain.spec(r),"XAF",List.of(new PayPart("HOURLY",new BigDecimal("1000"),new BigDecimal("10"),new BigDecimal("80"),z,z,List.of()),new PayPart("MONTHLY",new BigDecimal("220000"),new BigDecimal("12"),z,z,z,List.of())),d,List.of());
  assertEquals(new BigDecimal("250000"),mixed.gross());
 }
 @Test void negativeNetAndCurrencyMismatchAreRefused(){
  var r=rules("XAF","HALF_UP",0,"160",comp("F","DEDUCTION","FIXED","amount","500000"));
  assertEquals("negative_net",assertThrows(Violation.class,()->calc(r,"MONTHLY","400000",none())).code());
  assertEquals("currency_mismatch",assertThrows(Violation.class,()->Domain.calculate(Domain.spec(rules("XAF","HALF_UP",0,"160",comp("F","DEDUCTION","FIXED","amount","1"))),"EUR","MONTHLY",BigDecimal.TEN,none())).code());
 }
 @Test void ruleSetsAreDataAndInvalidOnesAreRejectedWithEveryProblem(){
  assertEquals(List.of(),Domain.validateRules(rules("XAF","HALF_UP",0,"160",comp("A","EARNING","FIXED","amount","1")),"XAF"));
  // JSON numbers for money are refused outright: they could carry binary floating-point error
  var numeric=Map.<String,Object>of("schemaVersion",1,"currency","XAF","rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160","components",List.of(comp("A","EARNING","FIXED","amount",1.1)));
  assertTrue(Domain.validateRules(numeric,"XAF").contains("INVALID_DECIMAL:A"));
  var bad=rules("XAF","SIDEWAYS",9,"-1",comp("A","EARNING","FIXED","amount","1"),comp("A","EARNING","FIXED","amount","1"),
   comp("R","DEDUCTION","PERCENT_OF_GROSS","rate","1.5"),comp("B","DEDUCTION","BRACKETS","brackets",List.of(br("10","0.1"),br("5","0.1"))),comp("Z","BONUS","FIXED"));
  var errs=Domain.validateRules(bad,"EUR");
  for(String e:List.of("CURRENCY_MISMATCH","INVALID_ROUNDING","INVALID_MONTHLY_HOURS","DUPLICATE_COMPONENT:A","RATE_OUT_OF_RANGE:R","BRACKETS_NOT_ASCENDING:B","INVALID_KIND:Z"))assertTrue(errs.contains(e),e+" in "+errs);
  assertTrue(Domain.validateRules(rules("XAF","HALF_UP",0,"160",comp("B","DEDUCTION","BRACKETS","brackets",List.of(br(null,"0.1"),br("5","0.1")))),"XAF").contains("OPEN_BRACKET_NOT_LAST:B"));
 }
 @Test void sameEngineServesDifferentCountriesCurrenciesAndEmployers(){
  var cm=rules("XAF","HALF_UP",0,"173.33",comp("H","EARNING","FIXED","amount","10000"),comp("T","DEDUCTION","PERCENT_OF_GROSS","rate","0.05"));
  var ke=rules("KES","HALF_EVEN",2,"173.33",comp("T","DEDUCTION","BRACKETS","brackets",List.of(br("24000","0.1"),br(null,"0.25"))));
  assertEquals(new BigDecimal("98000"),calc(cm,"MONTHLY","100000",none()).gross().subtract(new BigDecimal("12000")));
  assertEquals(new BigDecimal("2400.00"),calc(ke,"MONTHLY","24000.00",none()).totalDeductions());
  assertEquals(new BigDecimal("8400.00"),calc(ke,"MONTHLY","48000.00",none()).totalDeductions(),"24000 at 10% + 24000 at 25%");
 }
 @Test void batchHashDetectsAnyChange(){
  UUID p=UUID.randomUUID();List<String[]> rows=List.of(new String[]{"s1","c1","100","90"},new String[]{"s2","c2","200","180"});
  String h=Domain.batchHash(p,"rh",rows);
  assertEquals(h,Domain.batchHash(p,"rh",List.of(rows.get(1),rows.get(0))),"order independent");
  assertNotEquals(h,Domain.batchHash(p,"rh",List.of(rows.get(0),new String[]{"s2","c2","200","181"})));
  assertNotEquals(h,Domain.batchHash(p,"rh2",rows));assertNotEquals(h,Domain.batchHash(UUID.randomUUID(),"rh",rows));
  assertTrue(h.matches("[0-9a-f]{64}"));
 }
 @Test void rosterOverlapRestAndCoverageRules(){
  UUID s=UUID.randomUUID();Instant t0=Instant.parse("2026-10-05T07:00:00Z");
  Shift a=new Shift(s,t0,t0.plus(Duration.ofHours(8)));
  assertEquals(List.of(),Domain.rosterProblems(List.of(a,new Shift(s,t0.plus(Duration.ofHours(19)),t0.plus(Duration.ofHours(27)))),Duration.ofHours(11)));
  assertEquals(List.of("REST:"+s),Domain.rosterProblems(List.of(a,new Shift(s,t0.plus(Duration.ofHours(16)),t0.plus(Duration.ofHours(24)))),Duration.ofHours(11)),"8h gap < 11h rest");
  assertEquals(List.of("OVERLAP:"+s),Domain.rosterProblems(List.of(a,new Shift(s,t0.plus(Duration.ofHours(4)),t0.plus(Duration.ofHours(12)))),Duration.ofHours(11)));
  assertEquals(List.of(),Domain.rosterProblems(List.of(new Shift(null,t0,t0.plusSeconds(60)),new Shift(null,t0,t0.plusSeconds(60))),Duration.ofHours(11)),"vacancies never conflict");
  UUID tpl=UUID.randomUUID();LocalDate d=LocalDate.parse("2026-10-05");
  assertEquals(List.of("GAP:"+tpl+":"+d.plusDays(1)),Domain.coverageGaps(Map.of(tpl,2),List.of(new Object[]{tpl,d},new Object[]{tpl,d},new Object[]{tpl,d.plusDays(1)}),d,d.plusDays(1)));
 }
 @Test void leaveAccrualAndWorkingDays(){
  LocalDate hire=LocalDate.parse("2026-01-15");
  assertEquals(new BigDecimal("12.5000"),Domain.accrued(hire,LocalDate.parse("2026-11-15"),new BigDecimal("1.25"),new BigDecimal("30")).setScale(4));
  assertEquals(new BigDecimal("30"),Domain.accrued(hire,LocalDate.parse("2030-01-01"),new BigDecimal("1.25"),new BigDecimal("30")),"capped");
  assertEquals(BigDecimal.ZERO,Domain.accrued(hire,hire.minusDays(1),BigDecimal.ONE,BigDecimal.TEN));
  assertEquals(4,Domain.workingDays(LocalDate.parse("2026-10-05"),LocalDate.parse("2026-10-11"),Set.of(LocalDate.parse("2026-10-07"))),"Mon-Sun minus a Wednesday holiday");
 }
 @Test void lifecycleStateMachineAndEffectiveDates(){
  assertTrue(StaffStatus.ONBOARDING.canApply(ChangeKind.ACTIVATE));assertFalse(StaffStatus.ACTIVE.canApply(ChangeKind.ACTIVATE));
  assertFalse(StaffStatus.TERMINATED.canApply(ChangeKind.SUSPEND));assertTrue(StaffStatus.TERMINATED.canApply(ChangeKind.REHIRE));
  assertEquals(StaffStatus.ACTIVE,StaffStatus.TERMINATED.after(ChangeKind.REHIRE));
  LocalDate hire=LocalDate.parse("2026-01-01"),today=LocalDate.parse("2026-11-07");
  assertDoesNotThrow(()->Domain.checkEffectiveDate(ChangeKind.SUSPEND,today,hire,hire,null,today));
  for(var bad:List.<Runnable>of(()->Domain.checkEffectiveDate(ChangeKind.SUSPEND,hire.minusDays(1),hire,hire.minusDays(10),null,today),
    ()->Domain.checkEffectiveDate(ChangeKind.SUSPEND,today.minusDays(5),hire,today,null,today),
    ()->Domain.checkEffectiveDate(ChangeKind.REHIRE,today,hire,hire,today,today),
    ()->Domain.checkEffectiveDate(ChangeKind.TERMINATE,today.plusDays(400),hire,hire,null,today)))
   assertEquals("effective_date_conflict",assertThrows(Violation.class,()->bad.run()).code());
 }
 @Test void csvExportNeutralisesFormulaInjection(){
  assertEquals("\"'=HYPERLINK(\"\"x\"\")\"",PayrollService.csvCell("=HYPERLINK(\"x\")"));
  assertEquals("'+1",PayrollService.csvCell("+1"));assertEquals("'-1",PayrollService.csvCell("-1"));assertEquals("'@SUM",PayrollService.csvCell("@SUM"));
  assertEquals("'\tx",PayrollService.csvCell("\tx"));assertEquals("\"a,b\"",PayrollService.csvCell("a,b"));assertEquals("plain",PayrollService.csvCell("plain"));
 }
 /** Pay and staff settings: Human Resources, the hospital director and the hospital administrator. */
 @Test void onlyHumanResourcesTheDirectorAndTheAdministratorManageTheSettings(){
  for(Set<String> yes:List.of(Set.of(Perm.SETTINGS_MANAGE),Set.of(Perm.RULES_MANAGE),Set.of(Perm.RULES_APPROVE),Set.of(Perm.STAFF_APPROVE),Set.of(Perm.DEPARTMENT_HEAD_MANAGE),Set.of(Perm.STAFF_MANAGE,Perm.LEAVE_REQUEST,Perm.ROSTER_MANAGE)))
   assertTrue(new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),yes).managesHrSettings(),yes.toString());
  for(Set<String> no:List.of(Set.<String>of(),Set.of(Perm.ROSTER_MANAGE,Perm.ROSTER_READ),Set.of(Perm.ROSTER_MANAGE,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE),Set.of(Perm.STAFF_MANAGE,Perm.LEAVE_REQUEST),Set.of(Perm.PAYROLL_PREPARE,Perm.PAYROLL_READ)))
   assertEquals("permission_denied",assertThrows(Violation.class,()->new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),no).requireHrSettings()).code());
  var administrator=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.SETTINGS_MANAGE,Perm.STAFF_READ,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE));
  assertFalse(administrator.payrollDesk(),"the settings right opens no payroll");
  assertFalse(new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.SETTINGS_MANAGE)).readsPay(),"and shows nobody's pay");
 }
 @Test void checkerPermissionsAreDistinctFromMakerPermissions(){
  assertTrue(Perm.CHECKER.stream().noneMatch(p->List.of(Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.ROSTER_MANAGE,Perm.RULES_MANAGE,Perm.PAYROLL_PREPARE,Perm.PAYMENT_INSTRUCT).contains(p)));
  assertEquals("permission_denied",assertThrows(Violation.class,()->new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.STAFF_READ)).require(Perm.COMP_READ)).code());
 }

 // ---- admission
 static final Instant NOW=Instant.parse("2026-11-07T06:00:00Z");
 static Jwt jwt(Map<String,Object> o){
  Map<String,Object> c=new HashMap<>(Map.of("sub",UUID.randomUUID().toString(),"medicuria_cell",UUID.randomUUID().toString(),"medicuria_facility",UUID.randomUUID().toString(),
   "medicuria_permissions",List.of("m24:staff_read"),"medicuria_grant_expires",NOW.plusSeconds(600).getEpochSecond()));
  c.putAll(o);return new Jwt("t",NOW.minusSeconds(5),NOW.plusSeconds(600),Map.of("alg","RS256"),c);
 }
 static String code(Jwt j){try{Platform.actorFrom(j,NOW);return "OK";}catch(Violation v){return v.code();}}
 @Test void admissionRejectsForgedOrStaleGrants(){
  assertEquals("OK",code(jwt(Map.of())));assertEquals("identity_denied",code(null));
  assertEquals("identity_denied",code(jwt(Map.of("medicuria_cell","x"))));
  assertEquals("grant_denied",code(jwt(Map.of("medicuria_permissions",List.of("m24:root")))));
  assertEquals("grant_denied",code(jwt(Map.of("medicuria_permissions",List.of("m30:rollback")))));
  assertEquals(java.util.Set.of("m24:comp_read"),Platform.actorFrom(jwt(Map.of("medicuria_permissions",List.of("m24:comp_read","m24:comp_read","m30:rollback"))),NOW).grants());
  assertEquals("grant_expired",code(jwt(Map.of("medicuria_grant_expires",NOW.minusSeconds(1).getEpochSecond()))));
  assertEquals("grant_expired",code(jwt(Map.of("medicuria_grant_expires",NOW.plusSeconds(3600).getEpochSecond()))));
  assertEquals(403,Platform.Errors.status("confirmer_must_be_independent").value());
  assertEquals(409,Platform.Errors.status("period_locked").value());assertEquals(404,Platform.Errors.status("not_found").value());
 }
 @Test void governedRosterSettingsAreRangeCheckedAndNoLabourRuleDefaultIsAssumed(){
  assertThrows(IllegalStateException.class,()->new TimeService(null,25),"a rest period above 24h is a configuration error");
  assertThrows(IllegalStateException.class,()->new TimeService(null,-1));
  assertNotNull(new TimeService(null,0));assertNotNull(new TimeService(null,24));
  assertNotNull(new TimeService(null,(Long)null),"the minimum rest is a two-person facility setting; the service starts without a deployment seed");
  // the 11h figure that used to be a silent default is no longer anywhere in the production configuration
  String yml=assertDoesNotThrow(()->java.nio.file.Files.readString(java.nio.file.Path.of("src","main","resources","application.yml")));
  assertTrue(yml.contains("min-rest-hours: ${MEDICURIA_HR_MIN_REST_HOURS:}")&&yml.contains("facility-zone: ${MEDICURIA_HR_FACILITY_ZONE:}"),"the zone comes from M02; the deployment value is only an optional fallback and names no zone");
  String ts=assertDoesNotThrow(()->java.nio.file.Files.readString(java.nio.file.Path.of("src","main","java","org","medicuria","hr","TimeService.java")));
  assertFalse(ts.contains("min-rest-hours:11"),"no assumed legal default");
 }
}
