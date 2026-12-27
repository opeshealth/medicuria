package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.registration.PatientIdentityJdbc.*;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.registration.PatientIdentityJdbc.*;

/**
 * Facility settings for identity proofs, edited on M01-S06 and effective for the next proof. Every change is a new version with its author, time and reason.
 * {@code registrarMayProve}: whoever registered the patient may also prove the identity (V1401, on by default); off, a colleague must.
 * The two people of a verified identity, the facility binding and the single use of a proof are not settings.
 * {@code documentTypes} holds one type per line: {@code CODE|English label|French label}.
 */
public record IdentityProofSettings(long version,int verifiedDays,int provisionalDays,int presentMinutes,int intakeMinutes,String verifiedPurposes,String evidenceKinds,String documentTypes,boolean registrarMayProve){
 public static final String CHANGE="patient:identity-settings";
 public static final IdentityProofSettings DEFAULT=new IdentityProofSettings(0,90,7,10,30,"","DEMOGRAPHICS,MRN,DOCUMENT,GUARDIAN,PROVISIONAL_RECORD",
  "NATIONAL_ID|National identity card|Carte nationale d'identité\nPASSPORT|Passport|Passeport\nBIRTH_CERTIFICATE|Birth certificate|Acte de naissance\n"
  +"RESIDENCE_PERMIT|Residence permit|Titre de séjour\nREFUGEE_CARD|Refugee card|Carte de réfugié\nDRIVING_LICENCE|Driving licence|Permis de conduire");

 /** The values before V1401; the registrar may prove, as by default. */
 public IdentityProofSettings(long version,int verifiedDays,int provisionalDays,int presentMinutes,int intakeMinutes,String verifiedPurposes,String evidenceKinds,String documentTypes){
  this(version,verifiedDays,provisionalDays,presentMinutes,intakeMinutes,verifiedPurposes,evidenceKinds,documentTypes,true);
 }
 private static Refused no(String c){return new Refused(c);}
 private static List<String> list(String v){return v.isEmpty()?List.of():List.of(v.split(",",-1));}
 boolean accepts(String evidenceKind){return list(evidenceKinds).contains(evidenceKind);}
 boolean needsVerified(String purpose){return list(verifiedPurposes).contains(purpose);}
 boolean acceptsDocument(String code){return code!=null&&documentTypes.lines().anyMatch(l->l.startsWith(code+"|"));}

 private static String codes(String v,Set<String> allowed,boolean empty){
  List<String> l=list(v==null?"":v);
  if((l.isEmpty()&&!empty)||!allowed.containsAll(l)||new HashSet<>(l).size()!=l.size())throw no("invalid_settings");
  return String.join(",",l);
 }
 /** These settings, cleaned and within their bounds, or a refusal (invalid_settings). A provisional proof never lives longer than a verified one. */
 IdentityProofSettings checked(){
  if(verifiedDays<1||verifiedDays>365||provisionalDays<1||provisionalDays>30||provisionalDays>verifiedDays||presentMinutes<2||presentMinutes>15||intakeMinutes<5||intakeMinutes>60)throw no("invalid_settings");
  List<String> lines=documentTypes==null?List.of():documentTypes.lines().map(String::strip).filter(l->!l.isEmpty()).toList();
  Set<String> seen=new HashSet<>();
  for(String l:lines){
   String[] p=l.split("\\|",-1);
   if(p.length!=3||!p[0].matches("[A-Z][A-Z0-9_]{1,39}")||!seen.add(p[0])||p[1].isBlank()||p[2].isBlank()||p[1].length()>80||p[2].length()>80||l.chars().anyMatch(Character::isISOControl))throw no("invalid_settings");
  }
  String kinds=codes(evidenceKinds,PatientIdentityProofService.KINDS,false),types=String.join("\n",lines);
  if(lines.size()>30||types.length()>4000||(lines.isEmpty()&&kinds.contains("DOCUMENT")))throw no("invalid_settings");
  return new IdentityProofSettings(version,verifiedDays,provisionalDays,presentMinutes,intakeMinutes,codes(verifiedPurposes,PatientIdentityProofService.PURPOSES,true),kinds,types,registrarMayProve);
 }
 private static IdentityProofSettings row(ResultSet r) throws SQLException {
  return new IdentityProofSettings(r.getLong(1),r.getInt(2),r.getInt(3),r.getInt(4),r.getInt(5),r.getString(6),r.getString(7),r.getString(8),r.getBoolean(9));
 }
 private static final String COLUMNS="version,verified_days,provisional_days,present_minutes,intake_minutes,verified_purposes,evidence_kinds,document_types,registrar_may_prove";
 /** The settings in force. Row level security limits them to the facility of this connection. */
 static IdentityProofSettings current(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+" FROM patient_identity_proof_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){return r.next()?row(r):DEFAULT;}
  }
 }
 private Map<String,Object> view(Connection c) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",version);m.put("verifiedDays",verifiedDays);m.put("provisionalDays",provisionalDays);m.put("presentMinutes",presentMinutes);m.put("intakeMinutes",intakeMinutes);
  m.put("verifiedPurposes",verifiedPurposes);m.put("evidenceKinds",evidenceKinds);m.put("documentTypes",documentTypes);m.put("registrarMayProve",registrarMayProve);m.put("changedAt",null);
  try(PreparedStatement s=c.prepareStatement("SELECT changed_at FROM patient_identity_proof_settings WHERE version=?")){
   s.setQueryTimeout(5);s.setLong(1,version);try(ResultSet r=s.executeQuery()){if(r.next())m.put("changedAt",instant(r,1));}
  }
  return m;
 }
 /** Clerks read the settings to fill in the check; administrators read them to change them. */
 public static Map<String,Object> read(RegistrationJdbc.Connections connections,TrustedAccessContext a){
  if(!a.capabilities().contains(CHANGE))need(a,PatientIdentityProofService.ISSUE);
  return new PatientIdentityJdbc(connections).tx(c->current(c).view(c));
 }
 /** {@code wanted.version()} is the version the administrator saw; 0 means the defaults. */
 public static Outcome change(RegistrationJdbc.Connections connections,TrustedAccessContext a,UUID command,IdentityProofSettings wanted,String reasonCode,Instant now){
  need(a,CHANGE);reason(reasonCode);
  IdentityProofSettings n=wanted.checked();
  return new PatientIdentityJdbc(connections).tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
    s.setQueryTimeout(5);s.setString(1,"m01-proof-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();
   }
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+",changed_by,reason_code FROM patient_identity_proof_settings WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     IdentityProofSettings o=row(r);
     if(o.version()!=n.version()+1||!o.equals(n.at(o.version()))||!a.actorId().equals(r.getObject(10,UUID.class))||!reasonCode.equals(r.getString(11)))throw no("command_id_reused");
     return new Outcome(true,o.version());
    }}
   }
   IdentityProofSettings held=current(c);
   if(held.version()!=n.version())throw no("stale_revision");
   // Letting one person do both steps waits for another person, who makes the same change (V1590): the version stays the one the caller saw.
   if(!held.registrarMayProve()&&n.registrarMayProve()&&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"m01.identityProof.registrarMayProve",held.version(),reasonCode,now)){
    // The rest of the change would be lost without a word, so it is sent on its own.
    if(!n.equals(new IdentityProofSettings(held.version(),held.verifiedDays(),held.provisionalDays(),held.presentMinutes(),held.intakeMinutes(),held.verifiedPurposes(),held.evidenceKinds(),held.documentTypes(),true)))throw no("send_change_alone");
    return new Outcome(false,held.version());
   }
   long version=n.version()+1;
   exec(c,"INSERT INTO patient_identity_proof_settings(tenant_id,facility_id,"+COLUMNS+",command_id,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,n.verifiedDays(),n.provisionalDays(),n.presentMinutes(),n.intakeMinutes(),n.verifiedPurposes(),n.evidenceKinds(),n.documentTypes(),n.registrarMayProve(),command,reasonCode,a.actorId(),now);
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'identity_proof_settings',?,?,'facility.identity_proof_settings.changed',1,?,jsonb_build_object('version',?::bigint))",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),version,command,version);
   return new Outcome(false,version);
  });
 }
 private IdentityProofSettings at(long v){return new IdentityProofSettings(v,verifiedDays,provisionalDays,presentMinutes,intakeMinutes,verifiedPurposes,evidenceKinds,documentTypes,registrarMayProve);}
}
