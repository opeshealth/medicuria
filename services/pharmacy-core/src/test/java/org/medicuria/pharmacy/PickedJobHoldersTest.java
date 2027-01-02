package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.*;

/** Which picks are asked about, and what an installation without the connection or with an unreachable one answers. No database. */
class PickedJobHoldersTest {
 private static final UUID CELL=UUID.randomUUID();
 private static final Actor WHO=new Actor(UUID.randomUUID(),CELL,UUID.randomUUID(),Set.of());

 @Test void everyPickOfJobsIsCoveredAndNothingElse(){
  for(String key:List.of("SECOND_PERSON_JOBS_STOCK","SECOND_PERSON_JOBS_REFERENCE",CounterSaleService.SELLERS,CounterSaleService.MARKERS,CounterSaleService.RETURNERS,MedicineOpeningService.APPROVERS))
   assertTrue(PickedJobHolders.covers(key),key);
  for(String key:List.of(DispenseService.PARTIAL_REASONS_KEY,CounterSaleService.ON,DispenseService.SECOND_CHECK_SCOPE))assertFalse(PickedJobHolders.covers(key),key);
 }
 @Test void theFourOlderNamesAreTheJobsTheyStandFor(){
  assertEquals(List.of("JOB_HEAD_PHARMACIST","JOB_IT_ADMINISTRATOR","JOB_NURSE"),PickedJobHolders.jobs(List.of("JOB_NURSE","ADMINISTRATOR","HEAD_PHARMACIST")));
  assertEquals(List.of(),PickedJobHolders.jobs(null));
 }
 @Test void withoutTheConnectionAPickIsSavedUnaskedAndHalfAConnectionStopsTheStart(){
  assertSame(PickedJobHolders.NONE,PickedJobHolders.select(k->null));
  assertEquals("",PickedJobHolders.NONE.refusal(WHO,"DISPENSING",CounterSaleService.SELLERS,List.of("JOB_NURSE")));
  assertThrows(IllegalStateException.class,()->PickedJobHolders.select(k->k.endsWith("DB_URL")?"jdbc:postgresql://x/y":null));
 }
 @Test void anUnreadableAnswerIsNeverNobodyAndAnEmptyListIsNotAsked(){
  var source=new org.springframework.jdbc.datasource.AbstractDataSource(){
   public java.sql.Connection getConnection()throws java.sql.SQLException{throw new java.sql.SQLException("away");}
   public java.sql.Connection getConnection(String u,String p)throws java.sql.SQLException{return getConnection();}
  };
  var holders=new PickedJobHolders(source,CELL);
  assertEquals(PickedJobHolders.UNREAD,holders.refusal(WHO,"DISPENSING",CounterSaleService.SELLERS,List.of("JOB_NURSE")));
  assertEquals("",holders.refusal(WHO,"DISPENSING",CounterSaleService.RETURNERS,List.of()));
  assertEquals("",holders.refusal(WHO,"DISPENSING",CounterSaleService.ON,null));
  assertEquals("",holders.refusal(WHO,"MOVEMENT_REASONS",CounterSaleService.SELLERS,List.of("X")));
 }
}
