package org.synqoria.registration;

import java.sql.*;
import java.util.*;
import org.synqoria.security.TrustedAccessContext;

/**
 * M01 existence check other clinical modules (M02/M03/M04/M05/M16) call before accepting a patient reference that has no
 * database foreign key to patient_master_index. Runs under the caller's own FORCE-RLS scope, so another facility or tenant
 * cannot learn that a patient exists: the answer is ABSENT, indistinguishable from a patient that does not exist.
 * A MERGED patient is reported as such (never silently followed) so the caller can refuse or redirect explicitly.
 */
public final class PatientExistence {
 public enum Status { ACTIVE, MERGED, ABSENT }
 public record Check(Status status, UUID mergedInto) {}
 private final RegistrationJdbc.Connections connections;
 public PatientExistence(RegistrationJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 public Check check(TrustedAccessContext a,UUID patientId){
  if(a==null||patientId==null||!a.capabilities().contains("patient:read"))throw new PatientIdentityJdbc.Refused("permission_denied");
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new PatientIdentityJdbc.Refused("unavailable");
   try(PreparedStatement s=c.prepareStatement("SELECT identity_status,merged_into_patient_id FROM patient_master_index WHERE patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patientId);
    try(ResultSet r=s.executeQuery()){
     Check out;
     if(!r.next())out=new Check(Status.ABSENT,null);
     else{String st=r.getString(1);Object into=r.getObject(2);
      out=(into!=null||"MERGED".equals(st))?new Check(Status.MERGED,into==null?null:UUID.fromString(into.toString())):new Check(Status.ACTIVE,null);}
     c.commit();return out;
    }
   }catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new PatientIdentityJdbc.Refused("unavailable");}
  }catch(SQLException e){throw new PatientIdentityJdbc.Refused("unavailable");}
 }
}
