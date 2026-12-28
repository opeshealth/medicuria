package org.medicuria.triage;

import java.time.Instant;
import java.util.UUID;
import java.util.function.Function;

/** Transactional port: implementor MUST atomically commit case, audit, outbox and command receipt. */
public interface TriagePersistencePort {
 record Scope(UUID tenant, UUID facility, UUID patient, UUID caseId){
  public Scope {if(tenant==null||facility==null||patient==null||caseId==null)throw new IllegalArgumentException("incomplete triage scope");}
 }
 record Receipt(UUID commandId,String fingerprint,int revision,String eventDigest,Instant committedAt){
  public Receipt {if(commandId==null||!TriageCase.hex(fingerprint)||revision<1||!TriageCase.hex(eventDigest)||committedAt==null)throw new IllegalArgumentException("invalid triage receipt");}
 }
 interface Unit {
  TriageCase loadLocked(Scope scope);
  /** Read-only load for projections: a shared lock, so concurrent readers do not queue behind each other. Defaults to the exclusive load. */
  default TriageCase loadShared(Scope scope){return loadLocked(scope);}
  Receipt receipt(Scope scope,UUID commandId);
  void create(TriageCase c);
  void update(TriageCase before,TriageCase after);
  void appendAuditAndOutbox(TriageCase updated,TriageCase.Change change);
  void saveReceipt(Scope scope,Receipt receipt);
 }
 <T> T transaction(Function<Unit,T> work);
 /**
  * For work that only reads: all of it sees one moment, and nothing can be written. A list reads every open patient in its own transaction, so such a
  * transaction must cost no write to the disk. Defaults to an ordinary transaction.
  */
 default <T> T reading(Function<Unit,T> work){return transaction(work);}
 /** Marks cases a list read found finished as not open (V219), only if unchanged since read. Best effort; default: nothing. */
 default void settleOpenWork(java.util.Collection<TriageCase> finished){}
 /** Same transaction, but also hands the caller the SAME JDBC connection so another reviewed M01 write set can join it (M03 emergency intake). Implementors without a shared connection refuse. */
 default <T> T transactionWithConnection(java.util.function.BiFunction<java.sql.Connection,Unit,T> work){throw new UnsupportedOperationException("shared-connection transaction unavailable");}
}
