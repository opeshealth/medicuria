package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.Violation;

/** The pharmacy's opening-stock file: the template holds the hospital's medicines and reads back as "nothing filled"; a filled file is read as Excel saves it. No database. */
final class MedicineOpeningFileTest {
 private static final String HEAD="Medicine code*;Medicine (for reading, not loaded);Unit*;Batch / lot number*;Expiry date (DD/MM/YYYY)*;Quantity*;Unit cost;Location*;Note\r\n";
 private static String refusal(org.junit.jupiter.api.function.Executable e){return assertThrows(Violation.class,e).code();}
 private static byte[] template(){
  return MedicineOpeningFile.template(new MedicineOpeningFile.Lists(List.of(new MedicineOpeningFile.Medicine("SYN_MED_A","Synthetic medicine A Tablet","TABLET"),
   new MedicineOpeningFile.Medicine("SYN_MED_B","M\u00e9dicament synth\u00e9tique B & <sirop>","")),List.of("TABLET"),List.of("MAIN","WARD-1"),5000,false));
 }

 @Test void theTemplateListsTheMedicinesAndNothingOfItIsStock(){
  byte[] file=template();
  assertEquals('P',file[0]);assertEquals('K',file[1]);
  var sheet=MedicineOpeningFile.read(file,"medicines-opening-stock-template.xlsx",5000);
  assertEquals(MedicineOpeningFile.Kind.XLSX,sheet.kind());
  assertEquals(List.of(),sheet.missing(),"every required heading is found");
  assertEquals(List.of(),sheet.rows(),"the example line and the medicines nobody filled are left out");
  assertEquals(2,sheet.notFilled(),"one line for each medicine of the list");
  assertArrayEquals(file,template(),"the same lists give the same file");
 }

 @Test void onlyTheLinesAPersonFilledAreRows(){
  String csv="\ufeff"+HEAD+"EXAMPLE-001;x;TABLET;L;31/12/2028;1;1;MAIN;\r\n"
   +"SYN_MED_A;Synthetic medicine A Tablet;TABLET;LOT-1;31/12/2028;1 200;25,5;main;first\r\n"
   +"SYN_MED_B;Synthetic B;;;;;;;\r\n\r\n"
   +"syn_med_a;changed name is not read;TABLET;LOT-2;2029-01-31;10;;WARD-1;\r\n"
   +";no code;TABLET;LOT-3;31/12/2028;1;;MAIN;\r\n";
  var sheet=MedicineOpeningFile.read(csv.getBytes(StandardCharsets.UTF_8),"stock.csv",10);
  assertEquals(List.of(3,6,7),sheet.rows().stream().map(MedicineOpeningFile.Row::line).toList(),"the numbers are those of the file");
  assertEquals(1,sheet.notFilled());
  assertEquals("LOT-1",sheet.rows().getFirst().get("batch"));
  assertEquals(0,new java.math.BigDecimal("1200").compareTo(MedicineOpeningFile.decimal(sheet.rows().getFirst().get("quantity"))));
  assertEquals(0,new java.math.BigDecimal("25.5").compareTo(MedicineOpeningFile.decimal(sheet.rows().getFirst().get("unitCost"))));
  assertEquals(LocalDate.of(2029,1,31),MedicineOpeningFile.date(sheet.rows().get(1).get("expiry"),false));
  assertEquals("",sheet.rows().getLast().get("code"),"a filled line without a code stays a row, and is an error of the check");
  assertEquals("opening_file_too_many_rows",refusal(()->MedicineOpeningFile.read(csv.getBytes(StandardCharsets.UTF_8),"stock.csv",2)),"the limit counts the filled lines");
 }

 @Test void whatIsNotAPlainWorkbookIsRefused(){
  byte[] file=template();
  assertEquals("opening_file_macros_refused",refusal(()->MedicineOpeningFile.read(file,"stock.xlsm",10)));
  assertEquals("opening_file_type_refused",refusal(()->MedicineOpeningFile.read(file,"stock.xls",10)));
  assertEquals("opening_file_type_refused",refusal(()->MedicineOpeningFile.read(new byte[]{(byte)0xD0,(byte)0xCF,0x11,(byte)0xE0,0,0},"stock.xlsx",10)));
  assertEquals("opening_file_empty",refusal(()->MedicineOpeningFile.read(new byte[0],"stock.xlsx",10)));
  assertEquals("opening_file_headings_missing",refusal(()->MedicineOpeningFile.read("a;b;c\r\n1;2;3\r\n".getBytes(StandardCharsets.UTF_8),"stock.csv",10)));
 }

 @Test void theFourSettingsTakeOnlyValuesTheServiceCanUse(){
  assertTrue(MedicineOpeningService.settingFits(MedicineOpeningService.APPROVERS,java.util.Map.of("codes",List.of("HEAD_PHARMACIST","HOSPITAL_DIRECTOR"))));
  assertFalse(MedicineOpeningService.settingFits(MedicineOpeningService.APPROVERS,java.util.Map.of("codes",List.of("FINANCE_MANAGER"))),"a job the pharmacy cannot know");
  assertFalse(MedicineOpeningService.settingFits(MedicineOpeningService.APPROVERS,java.util.Map.of("codes",List.of())));
  assertTrue(MedicineOpeningService.settingFits(MedicineOpeningService.MAX_ROWS,java.util.Map.of("count",5000)));
  assertFalse(MedicineOpeningService.settingFits(MedicineOpeningService.MAX_ROWS,java.util.Map.of("count",20001)));
  assertFalse(MedicineOpeningService.settingFits(MedicineOpeningService.MAX_KB,java.util.Map.of("count",8)));
  assertTrue(MedicineOpeningService.settingFits("PARTIAL_REASONS",java.util.Map.of("codes",List.of("ANY"))),"another setting is not judged here");
 }

 @Test void aLeaderIsKnownByTheRightsHeld(){
  java.util.UUID x=java.util.UUID.randomUUID();
  java.util.function.Function<java.util.Set<String>,java.util.Set<String>> jobs=g->MedicineOpeningService.jobsOf(new Domain.Actor(x,x,x,g));
  assertEquals(java.util.Set.of("HEAD_PHARMACIST","PHARMACIST"),jobs.apply(java.util.Set.of(Domain.Perm.STOCK_APPROVE,Domain.Perm.CONFIG_REVIEW,Domain.Perm.READ)));
  assertEquals(java.util.Set.of("PHARMACIST"),jobs.apply(java.util.Set.of(Domain.Perm.STOCK_APPROVE,Domain.Perm.STOCK_PROPOSE,Domain.Perm.READ)));
  assertEquals(java.util.Set.of("HOSPITAL_DIRECTOR"),jobs.apply(java.util.Set.of(Domain.Perm.READ,Domain.Perm.CONFIG_REVIEW,Domain.Perm.ADMIN_REQUEST_HANDLE)));
  assertEquals(java.util.Set.of("ADMINISTRATOR"),jobs.apply(java.util.Set.of(Domain.Perm.CONFIG_REVIEW,Domain.Perm.ADMIN_REQUEST_HANDLE,Domain.Perm.CONFIG_PROPOSE)));
  assertEquals(java.util.Set.of(),jobs.apply(java.util.Set.of(Domain.Perm.READ,Domain.Perm.STOCK_PROPOSE,Domain.Perm.DISPENSE)),"a technician or a pharmacist who only proposes is no leader");
 }
}
