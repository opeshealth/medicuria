package org.medicuria.hr;

import java.util.*;
import org.medicuria.hr.domain.Domain.*;
import static org.medicuria.hr.Db.m;

/**
 * "My documents" (2-doctor.html profile, Documents; doctor parity 2-X028, 19 Dec 2026): the signed documents HR already keeps about the
 * caller, read only and only the caller's own (self_staff(): the staff record linked to the verified account; never a staff id from the
 * request). Nothing new is stored: each line is a row HR already holds once a second person has finished it:
 *  - CONTRACT: employment contracts approved by a second person (contracts ACTIVE, SUPERSEDED or ENDED), and filed documents of class CON;
 *  - PAY: issued salary letters (letters kind SAL);
 *  - AGREEMENT: training bonds signed (bonds SERVING, CLEARED or RECOVERING) and other issued letters;
 *  - LICENCE: verified licences and qualifications (staff_credentials VERIFIED) and verified filed diplomas (documents class DIP);
 *  - TRAINING: training done (training DONE);
 *  - REVIEW: appraisals acknowledged or closed (appraisals ACK or CLOSED).
 * Amounts, notes and other people's names are never returned. Needs m24:self_profile. Every read writes an audit event (STAFF_DOCUMENTS
 * READ, with the count) in the same transaction. Contract: contracts/openapi/medicuria-m24-hr-v1.yaml (me/documents).
 */
@org.springframework.stereotype.Component
public class MyDocumentsService {
 static final int LIMIT=200;
 /** One query over the owner's own rows; ? = the caller's staff id, once per part. Fixed text only. */
 static final String SQL=
  "SELECT * FROM ("
  +"SELECT c.id,'CONTRACT' AS category,'contract' AS source,c.employer_code||' v'||c.contract_version AS title,c.effective_from AS dated,c.status FROM medicuria_hr.contracts c "
  +"WHERE c.staff_id=? AND c.status IN ('ACTIVE','SUPERSEDED','ENDED') "
  +"UNION ALL SELECT k.id,'LICENCE','credential',k.title,k.issued_on,k.status FROM medicuria_hr.staff_credentials k WHERE k.staff_id=? AND k.status='VERIFIED' "
  +"UNION ALL SELECT r.id,CASE "
  +" WHEN r.kind='documents' AND r.fields->>'class'='CON' THEN 'CONTRACT' WHEN r.kind='documents' AND r.fields->>'class'='DIP' THEN 'LICENCE' WHEN r.kind='documents' THEN 'OTHER'"
  +" WHEN r.kind='letters' AND r.fields->>'kind'='SAL' THEN 'PAY' WHEN r.kind IN ('letters','bonds') THEN 'AGREEMENT' WHEN r.kind='training' THEN 'TRAINING' ELSE 'REVIEW' END,"
  +"r.kind,COALESCE(r.fields->>'title',r.fields->>'course',r.fields->>'period',r.fields->>'kind',r.kind),"
  +"COALESCE(r.last_at,r.created_at)::date,r.status FROM medicuria_hr.staff_records r WHERE r.staff_id=? AND ("
  +"(r.kind='documents' AND r.status IN ('VERIFIED','ARCHIVED')) OR (r.kind='letters' AND r.status='ISSUED') OR (r.kind='bonds' AND r.status IN ('SERVING','CLEARED','RECOVERING'))"
  +" OR (r.kind='training' AND r.status='DONE') OR (r.kind='appraisals' AND r.status IN ('ACK','CLOSED')))"
  +") d ORDER BY dated DESC NULLS LAST,id LIMIT "+LIMIT;
 private final Db db;
 public MyDocumentsService(Db db){this.db=db;}

 /** The caller's own documents. "linked" is false when no staff file belongs to the account. The read is audited with its count. */
 public Map<String,Object> listMine(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())return m("items",List.of(),"linked",false);
   UUID staff=UUID.fromString(String.valueOf(own.getFirst().get("id")));
   List<Map<String,Object>> items=db.rows(SQL,staff,staff,staff);
   db.audit(a,UUID.randomUUID(),"STAFF_DOCUMENTS",staff,"READ",null,"READ",1,m("count",items.size()));
   return m("items",items,"linked",true);
  });
 }
}
