package org.medicuria.pharmacy;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.Domain.Violation;

/**
 * Consumer-side port for the M08 one-use release ticket (architecture v2.1 section 22.2; M07 safety-state contract section "M13: snapshot under lock when issuing and
 * consuming a one-use release ticket bound to revision and order version").
 *
 * M08 owns eligibility and release decisions and is implemented in clinical-core. The interface is docs/architecture/contracts/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md (contract v1).
 * This port mirrors it: issue 4.1, consume 4.2 (Outcome.AUTHORIZED is AUTHORIZED_FOR_HANDOVER), query 4.3, confirmation 4.4, stop resolution 4.5, reservation release 4.6.
 * {@link HttpReleaseAuthority} is the HTTP adapter. It is selected only by configuration; with none, {@link Unavailable} refuses every call, so nothing can be released or handed over.
 * Implementations are never called while a database transaction is open. M13 never issues, evaluates or fabricates a decision itself.
 */
public interface ReleaseAuthority {
 /** Contract section 3. Exact: never rounded and never converted. */
 record Quantity(BigDecimal value,String unitSystem,String unitCode){}
 record TicketRequest(UUID commandId,UUID dispenseId,UUID orderRef,long orderVersion,UUID patientRef,String reservationDigest,Quantity quantity){}
 record Ticket(UUID ticketId,UUID dispenseId,long safetyRevision,long orderVersion,String reservationDigest,Instant expiresAt){}
 record ConsumeRequest(UUID commandId,UUID ticketId,UUID dispenseId,long safetyRevision,long orderVersion,String reservationDigest){}
 enum Outcome{AUTHORIZED,DENIED}
 record Decision(UUID decisionId,UUID ticketId,UUID dispenseId,Outcome outcome,long safetyRevision,String denialCode){}
 enum LookupState{PENDING,ABSENT,AUTHORIZED,DENIED,EXPIRED,STOP_REQUESTED}
 record Lookup(LookupState state,Decision decision){}

 /** The response to this call was lost or M08 answered that it cannot say: the outcome is unknown and must be looked up by dispense id, never retried with a new ticket. */
 final class OutcomeUnknown extends RuntimeException {
  private final String reason;
  public OutcomeUnknown(){this("outcome_unknown");}
  public OutcomeUnknown(String reason){super("outcome_unknown",null,false,false);this.reason=reason;}
  public String reason(){return reason;}
 }

 /**
  * The M08 commandId for one operation on one dispense: the same inputs always give the same id, so a retry after a lost response replays the original result (contract section 2).
  * A name-based UUID over SHA-256 of the dispense id and the operation name.
  */
 static UUID commandId(UUID dispenseId,String operation){
  try{
   byte[] h=MessageDigest.getInstance("SHA-256").digest(("medicuria.m13.release|"+dispenseId+"|"+operation).getBytes(StandardCharsets.UTF_8));
   ByteBuffer b=ByteBuffer.wrap(h);
   long high=(b.getLong()&0xffffffffffff0fffL)|0x0000000000005000L,low=(b.getLong()&0x3fffffffffffffffL)|0x8000000000000000L;
   return new UUID(high,low);
  }catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** Fails, with no effect at M08, when this actor cannot call M08 at all. Called before any state is committed. */
 default void preflight(Actor actor){}
 /**
  * Allergy assessment of one patient as shown on the queue (drawn chip Has allergy): HAS_ALLERGIES, NO_KNOWN_ALLERGIES, NOT_ASSESSED, or
  * UNKNOWN when the clinical allergy read is not configured, refuses, or fails. Fails closed: UNKNOWN is never read as "no allergy".
  * Display only; the automatic allergy check at release (M08) is unchanged.
  */
 default String allergyState(Actor actor,UUID patient){return "UNKNOWN";}
 /** The same read with the time of the last change of the allergy record (null when not known). Display only, fails closed to UNKNOWN. */
 record AllergyRead(String state,Instant changedAt){static final AllergyRead UNKNOWN=new AllergyRead("UNKNOWN",null);}
 default AllergyRead allergyRead(Actor actor,UUID patient){return new AllergyRead(allergyState(actor,patient),null);}
 /** One pair of the hospital's approved interaction list; a and b are medicines-list entry ids in capitals. */
 record InteractionPair(Set<String> a,Set<String> b,String severity,String code,String action){}
 /** configured false: the hospital approved no list, so nothing can be compared. */
 record InteractionList(boolean configured,Long version,List<InteractionPair> pairs,List<String> overrideReasonCodes){}
 /** The approved list in force, read as this person. A list that cannot be read whole refuses: it is never taken as "no interaction". */
 default InteractionList interactionList(Actor actor){throw new Violation("substitute_check_unavailable");}
 /**
  * Whether this person may open this prescription in the medication service (care scope, consent and permission are decided there, not here).
  * Asked for people outside the pharmacy before they read or answer anything on an order. Fails closed: no answer refuses.
  */
 default boolean prescriptionVisible(Actor actor,UUID order){throw new Violation("release_authority_unavailable");}
 /** Whether the patient of this prescription is treated before paying (admitted now, or an emergency), as the medication service sees it; null when it cannot say. Never throws. */
 default Boolean paysLater(Actor actor,UUID order){return null;}
 /** Idempotent per command id: a repeat returns the same ticket. */
 Ticket requestTicket(Actor actor,TicketRequest request);
 /** One use. M08 locks safety state then order and records the decision: the protocol's serialization point. */
 Decision consume(Actor actor,ConsumeRequest request);
 Lookup lookup(Actor actor,UUID dispenseId);
 /**
  * Asked right before a hand-over: why the released medicine may no longer be given ({@code patient_deceased}, or {@code stop_requested} when the order was stopped), or null.
  * It closes the seconds before the stop message arrives. Never throws: when M08 cannot answer, the stop message still blocks the hand-over once it arrives.
  */
 default String handoverRefusal(Actor actor,UUID dispenseId){return null;}
 /** Contract 4.4. Idempotent. */
 void confirmHandover(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,Quantity quantity);
 /** The medicine really handed over when it is not the prescribed one: its name and its own dose, so the ward gives that dose of that medicine. */
 record ProductGiven(String name,BigDecimal doseValue,String doseUnitCode){}
 /** Contract 4.4 for a changed medicine. An adapter that cannot carry the product refuses, so the ward is never left with the old one unseen. */
 default void confirmHandover(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,Quantity quantity,ProductGiven given){
  if(given!=null)throw new Violation("release_authority_unavailable");
  confirmHandover(actor,commandId,ticketId,dispenseId,handedOverBy,occurredAt,quantity);
 }
 /** Contract 4.5. Set once. occurred=true is HANDOVER_OCCURRED. */
 void resolveStop(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,boolean occurred,UUID resolvedBy);
 /** Contract 4.5, GIVEN_IN_ERROR: the handover happened, to the wrong person. The quantity can be released again. */
 default void givenInError(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID recordedBy){throw new Violation("release_authority_unavailable");}

 /** Contract 4.6: the reserved stock was put back before the release was decided, so the ticket stops counting against the prescription. Idempotent; it never authorises anything. */
 default void reservationReleased(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId){throw new Violation("release_authority_unavailable");}

 /** The pharmacist asked the prescriber a question: M08 sends the prescriber one message. Idempotent per question. */
 default void questionAsked(Actor actor,UUID question,UUID order){throw new Violation("release_authority_unavailable");}

 /** The default when no M08 endpoint is configured: fail closed. */
 final class Unavailable implements ReleaseAuthority {
  private static Violation refused(){return new Violation("release_authority_unavailable");}
  @Override public Ticket requestTicket(Actor actor,TicketRequest request){throw refused();}
  @Override public Decision consume(Actor actor,ConsumeRequest request){throw refused();}
  @Override public Lookup lookup(Actor actor,UUID dispenseId){throw refused();}
  @Override public void confirmHandover(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,UUID handedOverBy,Instant occurredAt,Quantity quantity){throw refused();}
  @Override public void resolveStop(Actor actor,UUID commandId,UUID ticketId,UUID dispenseId,boolean occurred,UUID resolvedBy){throw refused();}
 }
}
