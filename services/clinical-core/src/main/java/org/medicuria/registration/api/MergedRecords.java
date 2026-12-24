package org.medicuria.registration.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * Told when two patient records become one, are separated again, or when a record is given to the other patient after a separation. A module that keeps
 * a safety state per patient brings the state of the record in use up to date. Registration calls it; the module implements it.
 */
public interface MergedRecords {
 MergedRecords NONE=new MergedRecords(){
  @Override public void changed(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID other,Instant now){}
  @Override public void committed(TrustedAccessContext a,UUID command,UUID patient,Instant now){}
 };
 /** In the transaction of the decision, after it was written. {@code patient} is a record in use; {@code other} is the other record of the pair. */
 void changed(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID other,Instant now) throws SQLException;
 /** Right after the commit, once for each record in use. A failure here never undoes the decision. Safe to repeat. */
 void committed(TrustedAccessContext a,UUID command,UUID patient,Instant now);
}
