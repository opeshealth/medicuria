package org.medicuria.operations;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** A note typed on several lines is kept as one line instead of being refused; every other control character stays refused. */
final class NotesOnSeveralLinesTest {
 private final OperationWorkflow.Actor buyer=new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m21:create"));
 private OperationWorkflow.Item request(String field,String value){
  return OperationWorkflow.create("M21","REQUISITION",UUID.randomUUID(),buyer,field.equals("title")?Map.of(field,value):Map.of("title","Beds",field,value));
 }
 @Test void aDescriptionBecomesOneLine(){assertEquals("Two wards. Ten beds.",request("description","Two wards. \r\n\r\nTen beds.").fields().get("description"));}
 @Test void aTitleWithALineBreakIsStillRefused(){assertThrows(WorkflowViolation.class,()->request("title","Two\nlines"));}
 @Test void otherControlCharactersAreStillRefused(){
  assertThrows(WorkflowViolation.class,()->request("description","a\tb"));
  assertThrows(WorkflowViolation.class,()->StockOfficeService.text("a\u0000b",500));
 }
 @Test void aStockNoteBecomesOneLine(){
  assertEquals("Torn Wet",StockOfficeService.text("Torn\nWet",500));
  assertEquals("Torn Wet",StockRequestService.note("Torn\nWet"));
  assertEquals("Torn Wet",StockRequestService.reason("Torn\r\nWet","invalid_stock_request"));
  assertEquals("Torn Wet",MedicineRequestService.text("Torn\nWet",1,500,true));
 }
}
