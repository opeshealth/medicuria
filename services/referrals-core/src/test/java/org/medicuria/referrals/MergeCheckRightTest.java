package org.medicuria.referrals;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.referrals.ReferralApplication.Actor;
import static org.junit.jupiter.api.Assertions.*;

/** The count before a merge needs its own right: a reader of referrals does not have it. The count itself is in ReferralRegisterPgTest. */
final class MergeCheckRightTest{
 @Test void theRightIsKnownAndAsked(){
  assertTrue(ReferralApplication.PERMISSIONS.contains("m16:merge_check"));
  var reader=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("m16:read"));
  assertEquals("permission_denied",assertThrows(RuntimeException.class,()->new MergeCheckApi(null,null,null).counts(reader,UUID.randomUUID())).getMessage());
 }
}
