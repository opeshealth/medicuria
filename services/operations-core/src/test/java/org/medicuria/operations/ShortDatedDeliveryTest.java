package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;

/** Who accepts a delivery that expires soon: each of the three choices. No database. */
final class ShortDatedDeliveryTest {
 private static final UUID RECEIVER=UUID.randomUUID(),KEEPER=UUID.randomUUID(),INSPECTOR=UUID.randomUUID(),NURSE=UUID.randomUUID();
 private static final Map<UUID,Set<String>> HELD=Map.of(RECEIVER,Set.of("m21:receive","m22:adjust"),KEEPER,Set.of("m22:receive"),INSPECTOR,Set.of("m22:adjust"),NURSE,Set.of("m22:request"));
 private static final ShortDatedDelivery.Staff STAFF=(who,rights)->HELD.getOrDefault(who,Set.of()).stream().anyMatch(rights::contains);
 private static UUID accept(String rule,String reason,UUID person){return ShortDatedDelivery.accept(rule,reason,RECEIVER,person,STAFF);}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void aNamedPersonIsOtherStaffWithTheRight(){
  assertEquals(KEEPER,accept(ShortDatedDelivery.NAMED,"needed today",KEEPER));
  assertEquals(INSPECTOR,accept(ShortDatedDelivery.NAMED,"needed today",INSPECTOR));
  refused("short_dated_receipt_refused",()->accept(ShortDatedDelivery.NAMED,"needed today",null));
  refused("short_dated_receipt_refused",()->accept(ShortDatedDelivery.NAMED,"needed today",RECEIVER));
  refused("short_dated_person_not_allowed",()->accept(ShortDatedDelivery.NAMED,"needed today",NURSE));
  refused("short_dated_person_not_allowed",()->accept(ShortDatedDelivery.NAMED,"needed today",UUID.randomUUID()));
 }
 @Test void whoMustConfirmCanReleaseGoodsAndAloneReleasesThem(){
  assertEquals(INSPECTOR,accept(ShortDatedDelivery.CONFIRMS,"needed today",INSPECTOR));
  refused("short_dated_person_not_allowed",()->accept(ShortDatedDelivery.CONFIRMS,"needed today",KEEPER));
  refused("short_dated_receipt_refused",()->accept(ShortDatedDelivery.CONFIRMS,"needed today",RECEIVER));
  ShortDatedDelivery.release(ShortDatedDelivery.CONFIRMS,INSPECTOR,INSPECTOR);
  refused("short_dated_confirmation_needed",()->ShortDatedDelivery.release(ShortDatedDelivery.CONFIRMS,INSPECTOR,KEEPER));
  ShortDatedDelivery.release(ShortDatedDelivery.NAMED,INSPECTOR,KEEPER);
 }
 @Test void theReceiverAloneNeedsOnlyTheReason(){
  assertNull(accept(ShortDatedDelivery.ALONE,"needed today",null));
  assertNull(accept(ShortDatedDelivery.ALONE,"needed today",NURSE));
 }
 @Test void theReasonIsNeverOptionalAndAnUnknownRuleRefuses(){
  for(String rule:List.of(ShortDatedDelivery.NAMED,ShortDatedDelivery.CONFIRMS,ShortDatedDelivery.ALONE)){
   refused("short_dated_receipt_refused",()->accept(rule,null,INSPECTOR));
   refused("short_dated_receipt_refused",()->accept(rule,"  ab ",INSPECTOR));
  }
  refused("short_dated_receipt_refused",()->accept("OTHER","needed today",INSPECTOR));
 }
 @Test void theSettingShipsTheRuleUsedBefore(){
  SettingSpec s=FacilitySettings.SPECS.get("M22").stream().filter(x->x.key().equals(ShortDatedDelivery.KEY)).findFirst().orElseThrow();
  assertEquals(ShortDatedDelivery.NAMED,s.fallback());
  assertEquals(ShortDatedDelivery.ALONE,s.check(ShortDatedDelivery.ALONE));
  assertThrows(IllegalArgumentException.class,()->s.check("NOBODY"));
 }
}
