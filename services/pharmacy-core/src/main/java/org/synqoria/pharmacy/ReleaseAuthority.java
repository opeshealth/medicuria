package org.synqoria.pharmacy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.synqoria.pharmacy.Domain.Actor;
import org.synqoria.pharmacy.Domain.Violation;

/**
 * Consumer-side port for the M08 one-use release ticket (architecture v2.1 section 22.2; M07 safety-state contract section "M13: snapshot under lock when issuing and
 * consuming a one-use release ticket bound to revision and order version").
 *
 * DEPENDENCY: M08 owns eligibility and release decisions. Its interface is docs/program/mega600/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md (contract v1, open PR #354, docs only);
 * the M08 service itself is not built. This port mirrors that contract: issue 4.1, consume 4.2 (Outcome.AUTHORIZED is AUTHORIZED_FOR_HANDOVER), query 4.3, confirmation 4.4, stop resolution 4.5.
 * An HTTP adapter belongs here once M08 exists. It maps Quantity {value,unitSystem,unitCode}, treats 404 from the query as ABSENT and any 503 as unknown, never as "no".
 * Production wiring is {@link Unavailable}, which refuses every call: until M08 is delivered nothing can be released or handed over.
 * Implementations are never called while a database transaction is open. M13 never issues, evaluates or fabricates a decision itself.
 */
public interface ReleaseAuthority {
 record TicketRequest(UUID dispenseId,UUID orderRef,long orderVersion,UUID patientRef,String reservationDigest,BigDecimal quantity){}
 record Ticket(UUID ticketId,UUID dispenseId,long safetyRevision,long orderVersion,String reservationDigest,Instant expiresAt){}
 record ConsumeRequest(UUID ticketId,UUID dispenseId,long safetyRevision,long orderVersion,String reservationDigest){}
 enum Outcome{AUTHORIZED,DENIED}
 record Decision(UUID decisionId,UUID ticketId,UUID dispenseId,Outcome outcome,long safetyRevision,String denialCode){}
 enum LookupState{PENDING,ABSENT,AUTHORIZED,DENIED,EXPIRED,STOP_REQUESTED}
 record Lookup(LookupState state,Decision decision){}

 /** The response to this call was lost: the outcome is unknown and must be looked up by dispense id, never retried with a new ticket. */
 final class OutcomeUnknown extends RuntimeException {
  public OutcomeUnknown(){super("outcome_unknown",null,false,false);}
 }

 /** Must be idempotent per dispense id while a ticket is live. */
 Ticket requestTicket(Actor actor,TicketRequest request);
 /** One use. M08 locks safety state then order and records the decision: the protocol's serialization point. */
 Decision consume(Actor actor,ConsumeRequest request);
 Lookup lookup(Actor actor,UUID dispenseId);
 /** Contract 4.4. Idempotent. */
 void confirmHandover(Actor actor,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,BigDecimal quantity);
 /** Contract 4.5. Set once. occurred=true is HANDOVER_OCCURRED. */
 void resolveStop(Actor actor,UUID ticketId,UUID dispenseId,boolean occurred);

 /** The only production implementation until M08 exists: fail closed. */
 final class Unavailable implements ReleaseAuthority {
  private static Violation refused(){return new Violation("release_authority_unavailable");}
  @Override public Ticket requestTicket(Actor actor,TicketRequest request){throw refused();}
  @Override public Decision consume(Actor actor,ConsumeRequest request){throw refused();}
  @Override public Lookup lookup(Actor actor,UUID dispenseId){throw refused();}
  @Override public void confirmHandover(Actor actor,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,BigDecimal quantity){throw refused();}
  @Override public void resolveStop(Actor actor,UUID ticketId,UUID dispenseId,boolean occurred){throw refused();}
 }
}
