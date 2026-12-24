package org.medicuria.referrals;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * Referrals other facilities of the cell sent TO this facility (V100 policy received_read), newest first. m16:read. Each row says
 * direction RECEIVED and the sending facility; the facility's own referrals keep coming from GET /api/v1/referrals/page (direction SENT).
 */
@RestController @RequestMapping("/api/v1/referrals/received")
public class ReceivedReferralsApi{
 private final ReferralStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public ReceivedReferralsApi(ReferralStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}
 @GetMapping
 public ResponseEntity<List<Map<String,Object>>> received(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="50")int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(receivedFor(store,jdbc,actor(jwt,clock.instant()),limit));
 }
 /** Referrals other hospitals sent to this one, newest first. Needs m16:read. Row-level security shows them only once they were sent. */
 static List<Map<String,Object>> receivedFor(ReferralStore store,JdbcTemplate jdbc,Actor a,int limit){
  a.require("m16:read");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  var rows=store.scoped(a,()->jdbc.queryForList("SELECT id,patient_ref,facility_id AS from_facility,reason_code,status,version,urgency,response_deadline,created_at,updated_at,owner_side"+ReferralStore.NOTICE_COLUMNS+" "+
   "FROM medicuria_referral.referrals WHERE cell_id=? AND recipient_facility=? AND facility_id<>? ORDER BY created_at DESC,id LIMIT ?",
   a.cell(),a.facility(),a.facility(),limit));
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:rows){var m=new LinkedHashMap<String,Object>(r);m.put("direction","RECEIVED");out.add(m);}
  return out;
 }
}
