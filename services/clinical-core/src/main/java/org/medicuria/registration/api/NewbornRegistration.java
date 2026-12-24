package org.medicuria.registration.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 public write for maternity: a live-born baby becomes a patient, linked to the mother and registered provisionally. Both calls run in the
 * caller's scoped transaction, so the birth record and the patient record are saved together. No Health ID is made here: OHN issues it.
 */
public interface NewbornRegistration {
 /**
  * The new patient's id. One command makes one patient: the same command a second time is refused by the database, so the caller answers a
  * repeated birth command from its own record. sex is F or M. babyNumber is 1 for the first baby of the labour.
  */
 UUID register(Connection c,TrustedAccessContext a,UUID command,UUID mother,int babyNumber,String sex,Instant bornAt,Instant now) throws SQLException;
 /** Brings the patient record in line with the confirmed or corrected birth. False when reception already completed the record: it is then changed there. name null keeps the name. */
 boolean correct(Connection c,TrustedAccessContext a,UUID command,UUID patient,String name,String sex,Instant bornAt,Instant now) throws SQLException;
}
