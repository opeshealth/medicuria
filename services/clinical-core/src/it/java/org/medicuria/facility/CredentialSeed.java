package org.medicuria.facility;

import java.sql.*;
import java.util.UUID;

/** Synthetic verified credential (V177) for tests that only need a practitioner who may hold privileges. Two synthetic people record and verify it. */
public final class CredentialSeed {
 private CredentialSeed(){}
 public static UUID verified(Connection admin,UUID tenant,UUID facility,UUID practitioner)throws SQLException{
  UUID id=UUID.randomUUID();
  run(admin,"INSERT INTO practitioner_registry(tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by) VALUES(?,?,?,?,'Synthetic Practitioner','SYNTHETIC_PROFESSION',?) ON CONFLICT DO NOTHING",
   tenant,facility,practitioner,UUID.randomUUID(),UUID.randomUUID());
  run(admin,"INSERT INTO practitioner_credentials(tenant_id,facility_id,credential_id,command_id,practitioner_id,credential_code,issuing_body,credential_number,evidence_ref,valid_from,recorded_by) "
   +"VALUES(?,?,?,?,?,'SYNTHETIC_LICENCE','Synthetic body',?,'synthetic-evidence/0001',clock_timestamp()-interval '30 days',?)",tenant,facility,id,UUID.randomUUID(),practitioner,"S-"+id,UUID.randomUUID());
  run(admin,"UPDATE practitioner_credentials SET verification='VERIFIED',verification_ref='synthetic-check/0001',verified_by=?,verified_at=clock_timestamp() WHERE credential_id=?",UUID.randomUUID(),id);
  return id;
 }
 private static void run(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
}
