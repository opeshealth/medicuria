package org.medicuria.referrals;

import java.time.*;
import java.util.*;
import static org.medicuria.referrals.ReferralStore.*;

/** Synthetic request data shared by the M16 tests: every field the store requires for an operation, and nothing clinical. */
final class ReferralTestData{
 private ReferralTestData(){}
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
