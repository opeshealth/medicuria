package org.medicuria.longitudinal.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * One kind of work that can still be open when a stay ends: laboratory, imaging, nursing tasks. The composition roots wire one for each kind, so M05 can
 * show and stop work without knowing its owner. The owner keeps its own rights, state rules, audit row and outbox event.
 */
public interface StayWork {
 /** {@code cancellable} is false once the work has started or its result is back: it can then only be followed. */
 record Line(UUID id,UUID encounter,String state,String display,Instant at,boolean cancellable){}
 /** The owner did not cancel, with its own code. */
 final class NotCancelled extends RuntimeException {
  private final String code;
  public NotCancelled(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** lab, imaging or task. */
 String kind();
 boolean on();
 boolean mayRead(TrustedAccessContext a);
 boolean mayCancel(TrustedAccessContext a);
 /** At most {@code limit} open lines of the patient, on the caller's scoped connection. */
 List<Line> open(Connection c,TrustedAccessContext a,UUID patient,UUID encounter,int limit)throws SQLException;
 /** Cancels in the owner's own transaction. The same command again answers as the first time. */
 void cancel(TrustedAccessContext a,UUID command,UUID id,Instant now);
}
