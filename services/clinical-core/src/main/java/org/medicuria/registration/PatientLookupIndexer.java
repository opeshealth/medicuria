package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 keyed-HMAC duplicate-lookup index population service. Runs on a connection bound to the verified scope as the separate
 * indexing role (R030); the clinical runtime role stays read-only on patient_identity_lookup. Fails closed: no usable key
 * (at least 32 bytes) means the service cannot be constructed, and a patient without a usable name is not indexed.
 * A patient registered with an age only is indexed on the name alone, under a mark of its own (REG-13): such a record can be the same person as one with a birth date.
 * Only a 32-byte keyed digest is stored (never the name or date of birth). Key custody/rotation is an external decision.
 */
public final class PatientLookupIndexer {
 public static final String CAPABILITY="patient:identity-index";
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public enum Result { INDEXED, UNCHANGED, NOT_INDEXABLE }
 private final RegistrationJdbc.Connections connections;
 private final byte[] key;

 public PatientLookupIndexer(RegistrationJdbc.Connections connections,byte[] key){
  if(connections==null)throw new IllegalArgumentException("connections");
  if(key==null||key.length<32)throw new IllegalStateException("lookup HMAC key missing or shorter than 32 bytes: indexing disabled");
  this.connections=connections;this.key=key.clone();
 }

 /** Normalised identity: Unicode NFKD without combining marks, lower case, single spaces. Null when the identity is not strong enough to match on. */
 static String normalise(String legalName,LocalDate dob){
  if(legalName==null||dob==null)return null;
  String n=Normalizer.normalize(legalName,Normalizer.Form.NFKD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+"," ").trim();
  if(n.length()<3||!n.contains(" "))return null; // a single token is too weak to suggest a duplicate
  return n+"|"+dob;
 }
 byte[] token(String legalName,LocalDate dob){
  return keyed(normalise(legalName,dob));
 }
 private byte[] keyed(String id){
  if(id==null)return null;
  try{Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));return m.doFinal(("m01-lookup-v1|"+id).getBytes(StandardCharsets.UTF_8));}
  catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }

 /** The name as written and with its words in one order: "Mbarga Eric" and "Eric Mbarga" share a token. Empty when the identity is too weak. */
 List<byte[]> tokens(String legalName,LocalDate dob){
  // Any date gives the same words; without one the mark stands where the date would.
  String id=normalise(legalName,dob==null?LocalDate.EPOCH:dob);
  if(id==null)return List.of();
  String words=id.substring(0,id.lastIndexOf('|')),born=dob==null?"no-birth-date":dob.toString();
  byte[] written=keyed(words+"|"+born),ordered=keyed(String.join(" ",Arrays.stream(words.split(" ")).sorted().toList())+"|"+born);
  return Arrays.equals(written,ordered)?List.of(written):List.of(written,ordered);
 }
 /** What a search by name and birth date looks for: the records with that date, and those of the same name registered without one. */
 List<byte[]> searchTokens(String legalName,LocalDate dob){
  if(dob==null)return List.of();
  var out=new ArrayList<>(tokens(legalName,dob));out.addAll(tokens(legalName,null));return out;
 }

 /** (Re)index one patient at its current revision, replacing earlier tokens of that patient so a corrected identity leaves no stale match. */
 public Result index(TrustedAccessContext a,UUID patientId){
  if(a==null||patientId==null||!a.capabilities().contains(CAPABILITY))throw new Refused("permission_denied");
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{
    long revision;String name;LocalDate dob;
    try(PreparedStatement s=c.prepareStatement("SELECT m.revision,d.legal_name,d.date_of_birth FROM patient_master_index m JOIN patient_registration_demographics d ON d.tenant_id=m.tenant_id AND d.patient_id=m.patient_id WHERE m.patient_id=? AND m.identity_status<>'MERGED'")){
     s.setQueryTimeout(5);s.setObject(1,patientId);
     try(ResultSet r=s.executeQuery()){
      if(!r.next()){c.rollback();throw new Refused("not_found");}
      revision=r.getLong(1);name=r.getString(2);java.sql.Date d=r.getDate(3);dob=d==null?null:d.toLocalDate();
     }
    }
    List<byte[]> t=tokens(name,dob);
    int removed;
    try(PreparedStatement s=c.prepareStatement("DELETE FROM patient_identity_lookup WHERE patient_id=? AND (NOT (lookup_hmac=ANY(?)) OR candidate_revision<?)")){
     s.setQueryTimeout(5);s.setObject(1,patientId);s.setArray(2,c.createArrayOf("bytea",t.toArray(new byte[0][])));s.setLong(3,revision);removed=s.executeUpdate();
    }
    if(t.isEmpty()){c.commit();return removed>0?Result.INDEXED:Result.NOT_INDEXABLE;}
    int added=0;
    for(byte[] one:t)try(PreparedStatement s=c.prepareStatement("INSERT INTO patient_identity_lookup(tenant_id,facility_id,lookup_hmac,patient_id,candidate_revision) VALUES(?::uuid,?::uuid,?,?,?) ON CONFLICT (tenant_id,facility_id,lookup_hmac,patient_id) DO NOTHING")){
     s.setQueryTimeout(5);s.setString(1,a.tenantId().toString());s.setString(2,a.facilityId().toString());s.setBytes(3,one);s.setObject(4,patientId);s.setLong(5,revision);added+=s.executeUpdate();
    }
    c.commit();
    return added>0||removed>0?Result.INDEXED:Result.UNCHANGED;
   }catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused("42501".equals(e.getSQLState())?"forbidden":"unavailable");}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
}
