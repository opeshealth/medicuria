package org.medicuria.referrals;

import java.time.*;
import java.util.*;
import static org.medicuria.referrals.ReferralStore.*;

/** Synthetic request data shared by the M16 tests: every field the store requires for an operation, and nothing clinical. */
final class ReferralTestData{
 private ReferralTestData(){}
 /** Switches a yes/no referral setting on (V567), as an approved two-person proposal. */
 static void switchOn(org.springframework.jdbc.core.JdbcTemplate admin,UUID cell,UUID facility,String key){
  admin.update("INSERT INTO medicuria_referral.register_setting_changes(id,cell_id,facility_id,setting_key,value,reason,proposed_by,command_id,status,decided_by,decided_at) "+
   "VALUES(gen_random_uuid(),?,?,?,true,'synthetic test',gen_random_uuid(),gen_random_uuid(),'APPROVED',gen_random_uuid(),clock_timestamp())",cell,facility,key);
 }
 static final String ADVICE="c".repeat(64);
 static Instant deadline(){return Instant.now().plus(Duration.ofDays(2));}
 static Action action(String operation,long version,UUID proof){
  return switch(operation){
   case "accept"->new Action(version,proof,null,"CAPACITY_CONFIRMED",null,null,null,null);
   case "reject"->new Action(version,proof,"CAPACITY_UNAVAILABLE",null,null,null,null,null);
   case "transfer"->new Action(version,proof,null,null,"SYNTHETIC_TRANSPORT",List.of("SYNTHETIC_RISK"),List.of(),null);
   case "close"->new Action(version,proof,null,null,null,null,null,ADVICE);
   default->new Action(version,proof);
  };
 }
}
