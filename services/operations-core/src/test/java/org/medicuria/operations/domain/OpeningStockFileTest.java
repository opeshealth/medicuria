package org.medicuria.operations.domain;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The opening stock file: the template the service writes is a workbook it can read back, and a filled file is read the way Excel saves it. */
final class OpeningStockFileTest {
 private static final String HEAD = "Item code*;Item name*;Category*;Unit*;Store / location*;Batch / lot number;Expiry date (DD/MM/YYYY);Quantity*;Unit cost (XAF)\r\n";
 private static String refusal(org.junit.jupiter.api.function.Executable e) { return assertThrows(WorkflowViolation.class, e).getMessage(); }
 private static byte[] template() {
  return OpeningStockFile.template(new OpeningStockFile.Lists(List.<String[]>of(new String[]{"GENERAL_SUPPLIES", "General supplies", "Fournitures g\u00e9n\u00e9rales"}),
    List.of("box"), List.of(new String[]{"MAIN-A1", "Main store"}, new String[]{"COLD-1", null}), "XAF", 5000, false));
 }

 @Test void theTemplateIsAWorkbookWhoseExampleLineIsNotStock() {
  byte[] file = template();
  assertEquals('P', file[0]); assertEquals('K', file[1]);
  var sheet = OpeningStockFile.read(file, "opening-stock-template.xlsx", 5000);
  assertEquals(OpeningStockFile.Kind.XLSX, sheet.kind());
  assertEquals(List.of(), sheet.missing(), "every required heading is found");
  assertEquals(List.of(), sheet.rows(), "the example line is ignored");
 }

 /** The figures of the example are numbers as Excel keeps them; codes, batches and dates stay text, so no computer turns a day into a month. */
 @Test void theExampleLineHasTheRealColumnTypes() throws java.io.IOException {
  String sheet = null;
  try (var zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(template()))) {
   for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry())
    if (e.getName().equals("xl/worksheets/sheet1.xml")) sheet = new String(zip.readAllBytes(), StandardCharsets.UTF_8);
  }
  assertNotNull(sheet);
  assertTrue(sheet.contains("<c r=\"F3\"><v>100</v></c>"), "the pack size is a number");
  assertTrue(sheet.contains("<c r=\"A3\" t=\"inlineStr\" s=\"2\">"), "the item code is text");
  assertTrue(sheet.contains("<c r=\"I3\" t=\"inlineStr\" s=\"2\">"), "the expiry date is text");
 }

 @Test void aFileSavedFromExcelAsCsvIsReadWithItsLineNumbers() {
  String csv = "\ufeff" + HEAD + "EXAMPLE-001;x;LINEN;box;A;L;31/12/2028;1;1\r\n"
    + "GLV-01;\"Gloves; medium\";GENERAL_SUPPLIES;box;MAIN-A1;L1;31/12/2028;1 000;2500,50\r\n\r\nGLV-02;Gants;Linge;pi\u00e8ce;MAIN-A1;;;5;\r\n";
  var sheet = OpeningStockFile.read(csv.getBytes(StandardCharsets.UTF_8), "stock.csv", 10);
  assertEquals(OpeningStockFile.Kind.CSV, sheet.kind());
  assertEquals(List.of(3, 5), sheet.rows().stream().map(OpeningStockFile.Row::line).toList(), "the example and the empty line are left out; the numbers are those of the file");
  assertEquals("Gloves; medium", sheet.rows().getFirst().get("name"));
  assertEquals(1000L, OpeningStockFile.whole(sheet.rows().getFirst().get("quantity")));
  assertEquals(0, new java.math.BigDecimal("2500.50").compareTo(OpeningStockFile.decimal(sheet.rows().getFirst().get("unitCost"))));
  // The same file as older Excel saves it (windows-1252) keeps its accents.
  var old = OpeningStockFile.read(csv.substring(1).getBytes(Charset.forName("windows-1252")), "STOCK.CSV", 10);
  assertEquals("pi\u00e8ce", old.rows().getLast().get("unit"));
  assertEquals("opening_file_too_many_rows", refusal(() -> OpeningStockFile.read(csv.getBytes(StandardCharsets.UTF_8), "stock.csv", 1)));
 }

 @Test void whatIsNotAPlainWorkbookIsRefused() {
  byte[] file = template();
  assertEquals("opening_file_macros_refused", refusal(() -> OpeningStockFile.read(file, "stock.xlsm", 10)));
  assertEquals("opening_file_type_refused", refusal(() -> OpeningStockFile.read(file, "stock.xls", 10)));
  assertEquals("opening_file_type_refused", refusal(() -> OpeningStockFile.read(file, "stock.pdf", 10)));
  assertEquals("opening_file_type_refused", refusal(() -> OpeningStockFile.read(new byte[]{(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, 0, 0}, "stock.xlsx", 10)),
    "an old or password-protected workbook under a new name");
  assertEquals("opening_file_empty", refusal(() -> OpeningStockFile.read(new byte[0], "stock.xlsx", 10)));
 }

 @Test void aFigureThatCanBeReadTwoWaysIsNotGuessed() {
  assertEquals(12L, OpeningStockFile.whole("12.0"));
  assertNull(OpeningStockFile.whole("1,250"), "one thousand two hundred and fifty, or one and a quarter");
  assertNull(OpeningStockFile.whole("12.5"));
  assertEquals(LocalDate.of(2028, 12, 31), OpeningStockFile.date("31/12/2028", false));
  assertEquals(LocalDate.of(2028, 12, 31), OpeningStockFile.date("2028-12-31", false));
  assertEquals(LocalDate.of(2028, 12, 31), OpeningStockFile.date("47118", false), "the day number Excel keeps for a date");
  assertNull(OpeningStockFile.date("30/02/2028", false));
  assertEquals(Boolean.TRUE, OpeningStockFile.yesNo("Oui")); assertEquals(Boolean.FALSE, OpeningStockFile.yesNo("")); assertNull(OpeningStockFile.yesNo("maybe"));
 }

 @Test void anOpeningFigureEntersTheLedgerOnlyWithItsFileAndASecondPerson() {
  UUID sender = UUID.randomUUID();
  var two = new StockLedger.OpeningEvidence(UUID.randomUUID(), "a".repeat(64), sender, UUID.randomUUID(), false);
  assertEquals(new StockLedger.Balance(15, 0, 0, 2), StockLedger.open(new StockLedger.Balance(5, 0, 0, 1), 10, two));
  var alone = new StockLedger.OpeningEvidence(UUID.randomUUID(), "a".repeat(64), sender, sender, false);
  assertEquals("opening_evidence_required", refusal(() -> StockLedger.open(new StockLedger.Balance(5, 0, 0, 1), 10, alone)));
  assertEquals(15, StockLedger.open(new StockLedger.Balance(5, 0, 0, 1), 10, new StockLedger.OpeningEvidence(alone.importId(), alone.fileSha256(), sender, sender, true)).onHand(),
    "where the hospital lets one person do both");
  assertEquals("opening_evidence_required", refusal(() -> StockLedger.open(new StockLedger.Balance(5, 0, 0, 1), 10, null)));
  assertEquals("invalid_stock_quantity", refusal(() -> StockLedger.open(new StockLedger.Balance(5, 0, 0, 1), 0, two)));
 }
}
