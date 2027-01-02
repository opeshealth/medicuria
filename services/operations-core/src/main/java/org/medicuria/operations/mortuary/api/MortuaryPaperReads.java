package org.medicuria.operations.mortuary.api;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** M27 published read about the papers of a body. Call inside the caller's scoped transaction (FORCE RLS). */
public final class MortuaryPaperReads {
 private MortuaryPaperReads(){}
 /** Was this very paper issued before: same case, same person, same step and kind, same version, same reference and same recipient? */
 public static boolean issuedBefore(JdbcTemplate jdbc,UUID caseId,UUID decedent,String action,String kind,long version,String reference,String recipient){
  return recipient!=null&&jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence WHERE case_id=? AND decedent_ref=? AND for_action=? AND proof_kind=? "+
   "AND expected_version=? AND external_ref=? AND recipient_ref=?",Long.class,caseId,decedent,action,kind,version,reference,recipient)>0;
 }
}
