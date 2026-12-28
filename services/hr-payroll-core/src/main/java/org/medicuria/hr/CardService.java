package org.medicuria.hr;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import static org.medicuria.hr.Db.m;

/** Staff identity card verification (V736). The card's QR code carries a signed token: MCV1.&lt;payload&gt;.&lt;signature&gt;,
 * payload = cell, facility, staff record and card revision (40 bytes, base64url), signature = HMAC-SHA256 with the installation
 * key. The token is not a credential and is different from the gate badge. Issuing again raises the revision, so earlier cards
 * stop verifying; revoking stops the current one. The public read returns only what the card shows. */
@Component
public class CardService {
 static final String PREFIX="MCV1";
 private static final Base64.Encoder B64=Base64.getUrlEncoder().withoutPadding();
 private static final Base64.Decoder D64=Base64.getUrlDecoder();
 private final Db db;
 private final byte[] key;
 public CardService(Db db,@Value("${medicuria.hr.card-signing-key:}")String key){
  this.db=db;
  String k=key==null?"":key.strip();
  // An empty key leaves the feature off (503 card_signing_not_configured); a short one is refused at start-up.
  if(!k.isEmpty()&&k.length()<32)throw new IllegalStateException("card_signing_key_too_short");
  this.key=k.isEmpty()?null:k.getBytes(StandardCharsets.UTF_8);
 }
 private byte[] mac(byte[] payload){
  if(key==null)throw new Violation("card_signing_not_configured");
  try{Mac h=Mac.getInstance("HmacSHA256");h.init(new SecretKeySpec(key,"HmacSHA256"));return h.doFinal(payload);}
  catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 /** The signed text inside the card's QR code. It holds references and the revision only, no name. */
 String token(UUID cell,UUID facility,UUID staff,long revision){
  ByteBuffer b=ByteBuffer.allocate(56);
  b.putLong(cell.getMostSignificantBits()).putLong(cell.getLeastSignificantBits())
   .putLong(facility.getMostSignificantBits()).putLong(facility.getLeastSignificantBits())
   .putLong(staff.getMostSignificantBits()).putLong(staff.getLeastSignificantBits()).putLong(revision);
  byte[] payload=b.array();
  return PREFIX+"."+B64.encodeToString(payload)+"."+B64.encodeToString(mac(payload));
 }
 record Parsed(UUID cell,UUID facility,UUID staff,long revision){}
 /** Null when the token is malformed or its signature does not match. */
 Parsed parse(String token){
  if(token==null||token.length()>200)return null;
  String[] p=token.strip().split("\\.");
  if(p.length!=3||!PREFIX.equals(p[0]))return null;
  byte[] payload,sig;
  try{payload=D64.decode(p[1]);sig=D64.decode(p[2]);}catch(IllegalArgumentException e){return null;}
  if(payload.length!=56||!MessageDigest.isEqual(mac(payload),sig))return null;
  ByteBuffer b=ByteBuffer.wrap(payload);
  UUID cell=new UUID(b.getLong(),b.getLong()),facility=new UUID(b.getLong(),b.getLong()),staff=new UUID(b.getLong(),b.getLong());
  long revision=b.getLong();
  return revision>0?new Parsed(cell,facility,staff,revision):null;
 }

 /** Issues the card of an active member of staff, or a new one: the revision goes up and every earlier card stops verifying. Needs m24:staff_manage. */
 public Reply issue(Actor a,UUID cmd,UUID staffId){
  a.require(Perm.STAFF_MANAGE);
  if(key==null)throw new Violation("card_signing_not_configured");
  return db.command(a,cmd,"CARD_ISSUE",staffId,()->{
   var person=db.one("SELECT status,user_ref FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   // Nobody issues a card to themselves: another person of Human Resources does it.
   if(a.id().equals(person.get("userRef")))throw new Violation("decider_must_be_independent");
   if(!"ACTIVE".equals(person.get("status")))throw new Violation("invalid_transition");
   long revision=db.jdbc.queryForObject("""
    INSERT INTO medicuria_hr.staff_cards(cell_id,facility_id,staff_id,revision,status,issued_by) VALUES (?,?,?,1,'ACTIVE',?)
    ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET revision=medicuria_hr.staff_cards.revision+1,status='ACTIVE',
     issued_at=clock_timestamp(),issued_by=EXCLUDED.issued_by,revoked_at=NULL,revoked_by=NULL RETURNING revision
    """,Long.class,a.cell(),a.facility(),staffId,a.id());
   db.audit(a,cmd,"STAFF_CARD",staffId,"ISSUE",null,"ACTIVE",revision,Map.of());
   return new Reply(200,m("status","ACTIVE","revision",revision,"token",token(a.cell(),a.facility(),staffId,revision)));
  });
 }
 /** Stops the present card at once. Needs m24:staff_manage; not found when there is no active card. */
 public Reply revoke(Actor a,UUID cmd,UUID staffId){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"CARD_REVOKE",staffId,()->{
   var rows=db.rows("UPDATE medicuria_hr.staff_cards SET status='REVOKED',revoked_at=clock_timestamp(),revoked_by=? "+
    "WHERE staff_id=? AND status='ACTIVE' RETURNING revision",a.id(),staffId);
   if(rows.isEmpty())throw new Violation("not_found");
   long revision=((Number)rows.getFirst().get("revision")).longValue();
   db.audit(a,cmd,"STAFF_CARD",staffId,"REVOKE","ACTIVE","REVOKED",revision,Map.of());
   return new Reply(200,m("status","REVOKED","revision",revision));
  });
 }
 /** The state of one person's card for who issues it, with the token to print while the card is current. Needs m24:staff_manage. */
 public Map<String,Object> of(Actor a,UUID staffId){
  a.require(Perm.STAFF_MANAGE);
  return db.scoped(a,()->{
   db.one("SELECT id FROM medicuria_hr.staff WHERE id=?",staffId);
   var rows=db.rows("SELECT revision,status,issued_at,revoked_at FROM medicuria_hr.staff_cards WHERE staff_id=?",staffId);
   if(rows.isEmpty())return m("status","NOT_ISSUED","token",null);
   var c=rows.getFirst();long rev=((Number)c.get("revision")).longValue();boolean current="ACTIVE".equals(c.get("status"));
   return m("status",c.get("status"),"revision",rev,"issuedAt",String.valueOf(c.get("issuedAt")),
    "revokedAt",c.get("revokedAt")==null?null:String.valueOf(c.get("revokedAt")),
    "token",current&&key!=null?token(a.cell(),a.facility(),staffId,rev):null);
  });
 }
 /** The signed-in person's own card token, for printing. Null token when no current card was issued. */
 public Map<String,Object> mine(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   var rows=db.rows("SELECT c.staff_id,c.revision,c.status,c.issued_at FROM medicuria_hr.staff_cards c JOIN medicuria_hr.staff s "+
    "ON (s.cell_id,s.facility_id,s.id)=(c.cell_id,c.facility_id,c.staff_id) WHERE s.user_ref=?",a.id());
   if(rows.isEmpty()||!"ACTIVE".equals(rows.getFirst().get("status")))return m("status",rows.isEmpty()?"NOT_ISSUED":"REVOKED","token",null);
   var c=rows.getFirst();long rev=((Number)c.get("revision")).longValue();
   String token=key==null?null:token(a.cell(),a.facility(),(UUID)c.get("staffId"),rev);
   return m("status","ACTIVE","revision",rev,"issuedAt",String.valueOf(c.get("issuedAt")),"token",token);
  });
 }
 /** Public: anyone holding the card may check it. Answers valid=false without saying why, so the read reveals nothing. */
 public Map<String,Object> verify(String token){
  if(key==null)throw new Violation("card_signing_not_configured");
  Parsed p=parse(token);
  if(p==null)return m("valid",false);
  Actor scope=new Actor(new UUID(0,0),p.cell(),p.facility(),Set.of());
  return db.scoped(scope,()->{
   var rows=db.rows("SELECT * FROM medicuria_hr.card_holder(?,?)",p.staff(),p.revision());
   if(rows.isEmpty())return m("valid",false);
   var h=rows.getFirst();
   boolean current="ACTIVE".equals(h.get("cardStatus"))&&((Number)h.get("currentRevision")).longValue()==p.revision();
   if(!current)return m("valid",false);
   boolean employed="ACTIVE".equals(h.get("staffStatus"));
   return m("valid",employed,"employmentCurrent",employed,"staffNumber",h.get("staffNumber"),
    "name",(h.get("givenName")+" "+h.get("familyName")).strip(),"jobTitle",h.get("positionTitle"),"department",h.get("departmentName"),
    "issuedAt",String.valueOf(h.get("issuedAt")));
  });
 }
}
