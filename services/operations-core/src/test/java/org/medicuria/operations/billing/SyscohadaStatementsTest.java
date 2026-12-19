package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The official SYSCOHADA lines are built from the mapping setting: longest prefix wins, the sign of a balance chooses the side. */
class SyscohadaStatementsTest {
 private static Map<String,String> e(String c,String en,String fr){return Map.of("code",c,"en",en,"fr",fr);}
 private static final List<Map<String,String>> BS=List.of(e("BI","Customers [41]","Clients [41]"),e("BJ","Other receivables [42,43,44,45,46,47]","Autres créances [42,43,44,45,46,47]"),
  e("BS","Banks, cash [52,57]","Banques, caisse [52,57]"),e("CA","Capital [101]","Capital [101]"),e("CJ","Net result [13]","Résultat net [13]"),
  e("DJ","Suppliers [40]","Fournisseurs [40]"),e("DK","Tax and social debts [42,43,44]","Dettes fiscales et sociales [42,43,44]"),e("DR","Bank overdrafts [52]","Banques, crédits [52]"));
 private static final List<Map<String,String>> IS=List.of(e("TC","Services sold [705,706]","Services vendus [705,706]"),e("RK","Staff costs [66]","Charges de personnel [66]"),e("RH","External services [62,63]","Services extérieurs [62,63]"),e("RI","Bank fees [631]","Frais bancaires [631]"));

 @Test void labelsLoseTheirBracketsAndKeepThePrefixes(){
  var l=SyscohadaStatements.lines(BS);
  assertEquals("Customers",l.getFirst().labelEn());assertEquals(List.of("41"),l.getFirst().prefixes());
 }
 @Test void balanceSheetPutsEachAccountOnItsSideAndBalances(){
  Map<String,Long> db=new LinkedHashMap<>();
  db.put("4111",30_000L);db.put("5711",50_000L);db.put("5211",-5_000L);db.put("1011",-60_000L);db.put("4011",-10_000L);db.put("4431",-2_000L);
  db.put("7061",-20_000L);db.put("6611",17_000L);
  var m=SyscohadaStatements.balanceSheet(SyscohadaStatements.lines(BS),db,3_000L);
  assertEquals(80_000L,m.get("totalActifMinor"));
  assertEquals(80_000L,m.get("totalPassifMinor"),"5211 overdrawn lands under DR, 4431 credit under DK, result under CJ");
  assertEquals(List.of(),m.get("unmappedAccounts"));
 }
 @Test void incomeStatementUsesTheLongestPrefix(){
  Map<String,Long> db=Map.of("7061",-20_000L,"6611",17_000L,"6311",500L,"6221",1_000L,"6051",7L);
  var m=SyscohadaStatements.incomeStatement(SyscohadaStatements.lines(IS),db);
  assertEquals(20_000L,m.get("totalIncomeMinor"));
  assertEquals(18_500L,m.get("totalChargesMinor"),"6311 goes to RI (631), not RH (63)");
  assertEquals(List.of("6051"),m.get("unmappedAccounts"));
 }
}
