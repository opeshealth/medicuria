package org.medicuria.registration;

import java.sql.*;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/** One bounded pass of the keyed-index population over the caller's facility, under the separate indexing role. Reuses {@link PatientLookupIndexer}; holds no key of its own. */
public final class PatientLookupIndexRunner {
 public record Pass(int examined,int indexed,int notIndexable,UUID nextAfter){}
 private final RegistrationJdbc.Connections connections;private final PatientLookupIndexer indexer;
 public PatientLookupIndexRunner(RegistrationJdbc.Connections connections,byte[] key){this.connections=Objects.requireNonNull(connections);this.indexer=new PatientLookupIndexer(connections,key);}
 public Pass run(TrustedAccessContext a,UUID after,int limit){return run(a,after,limit,false);}
 /** {@code all}: also the patients already indexed at their revision, so a record written under earlier matching rules is brought up to the present ones. */
 public Pass run(TrustedAccessContext a,UUID after,int limit,boolean all){
  if(a==null||!a.capabilities().contains(PatientLookupIndexer.CAPABILITY))throw new PatientLookupIndexer.Refused("permission_denied");
  if(limit<1||limit>500)throw new PatientLookupIndexer.Refused("invalid_limit");
  List<UUID> ids=new ArrayList<>();
  try(Connection c=connections.open()){
   try(PreparedStatement s=c.prepareStatement("SELECT m.patient_id FROM patient_master_index m WHERE m.identity_status<>'MERGED' AND (?::uuid IS NULL OR m.patient_id>?::uuid) AND (? OR NOT EXISTS(SELECT 1 FROM patient_identity_lookup l WHERE l.patient_id=m.patient_id AND l.candidate_revision=m.revision)) ORDER BY m.patient_id LIMIT ?")){
    s.setQueryTimeout(10);s.setObject(1,after,java.sql.Types.OTHER);s.setObject(2,after,java.sql.Types.OTHER);s.setBoolean(3,all);s.setInt(4,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())ids.add(r.getObject(1,UUID.class));}
   }
   c.commit();
  }catch(SQLException e){throw new PatientLookupIndexer.Refused("unavailable");}
  int indexed=0,weak=0;
  for(UUID id:ids){
   try{switch(indexer.index(a,id)){case INDEXED->indexed++;case NOT_INDEXABLE->weak++;case UNCHANGED->{}}}
   catch(PatientLookupIndexer.Refused r){if(!"not_found".equals(r.code()))throw r;}
  }
  return new Pass(ids.size(),indexed,weak,ids.size()==limit?ids.get(ids.size()-1):null);
 }
}
