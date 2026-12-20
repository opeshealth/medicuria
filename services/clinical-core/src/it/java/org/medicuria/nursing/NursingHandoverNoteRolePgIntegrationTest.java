package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** Handover notes read with a role-scoped capability (nursing_handover_note:<ROLE>:read), e.g. the registrar's
 *  nursing_handover_note:reception:read. Synthetic data only. */
final class NursingHandoverNoteRolePgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}

 /** No database needed: the gate used by listNotes and ackNote refuses before any connection is opened. */
 @Test void aCallerWithNoHandoverReadIsRefused(){
  var none=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("patient:read","nursing_handover_note:write"),Set.of());
  refused("permission_denied",()->NursingHandoverJdbc.needNoteRead(none));
  var role=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("nursing_handover_note:reception:read"),Set.of());
  assertDoesNotThrow(()->NursingHandoverJdbc.needNoteRead(role));
 }

 /** The bare form carries no role and must not throw while roles are worked out. */
 @Test void theBareNoteReadPassesTheGateWithoutThrowing(){
  var bare=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("nursing_handover_note:read"),Set.of());
  assertDoesNotThrow(()->NursingHandoverJdbc.needNoteRead(bare));
 }

 @Test void aRoleScopedReaderSeesOnlyTheirRolesNotes()throws Exception{
  ready();var f=new NursingFixture();var sender=f.who();
  var toReception=f.handovers(sender).createNote(sender,UUID.randomUUID(),"RECEPTION",null,null,"synthetic note to reception",f.now);
  var toNurse=f.handovers(sender).createNote(sender,UUID.randomUUID(),"NURSE",null,null,"synthetic note to nurses",f.now);
  String rId=(String)toReception.get("noteId"),nId=(String)toNurse.get("noteId");
  var registrar=f.who(Set.of("nursing_handover_note:reception:read"));
  for(String scope:List.of("inbox","unit")){
   var seen=f.handovers(registrar).listNotes(registrar,scope,100).stream().map(n->(String)n.get("noteId")).toList();
   assertTrue(seen.contains(rId),"reception note visible ("+scope+")");
   assertFalse(seen.contains(nId),"nurse note hidden ("+scope+")");
  }
  refused("not_designated_receiver",()->f.handovers(registrar).ackNote(registrar,UUID.randomUUID(),UUID.fromString(nId),f.now));
  var acked=f.handovers(registrar).ackNote(registrar,UUID.randomUUID(),UUID.fromString(rId),f.now);
  assertEquals("ACKNOWLEDGED",acked.get("status"));
  var nobody=f.who(Set.of("patient:read"));
  refused("permission_denied",()->f.handovers(nobody).listNotes(nobody,"inbox",50));
 }
}
