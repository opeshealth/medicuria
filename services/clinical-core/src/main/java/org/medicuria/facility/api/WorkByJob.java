package org.medicuria.facility.api;

import java.sql.*;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M05 public read for other modules: the hospital setting authority.workByJobAllowed (V1214). May the rights of an approved job stand in for a missing entry
 * in the professional register? OFF until a hospital switches it on. It never says that a licence was checked. The database decides
 * ({@code professional_authority_by_job}): a withdrawn, expired or rejected entry still refuses, and only the signed-in person can work by job, so a
 * bedside witness who types a PIN in somebody else's session cannot. The right of the job itself is checked by the service that calls this.
 */
public final class WorkByJob {
 private WorkByJob(){}
 /** True when the signed-in person may do an act that needs one of these privileges by their job. Reads only: the database stamps and lists the act when it is written. */
 public static boolean allows(Connection c,TrustedAccessContext a,Collection<String> privileges) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT professional_authority_by_job(?,?,?,?) IS NOT NULL")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,a.actorId());s.setArray(4,c.createArrayOf("text",privileges.toArray(new String[0])));
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
  }
 }
 /** True when the signed-in person may sign a clinical note by their job, the register saying nothing about them (V1219, rule note.registration_before_signing off).
  *  For note signatures only: a laboratory validation or a dose asks {@link #allows}. */
 public static boolean allowsSignature(Connection c,TrustedAccessContext a,Collection<String> privileges) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT professional_signature_by_job(?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,a.actorId());s.setArray(4,c.createArrayOf("text",privileges.toArray(new String[0])));
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
  }
 }
}
