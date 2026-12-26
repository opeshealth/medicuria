package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The address of a notice "Waits for your decision": the director opens the request itself, everybody else their own page. */
class DecisionNoticesTest {
 @Test void theDirectorOpensTheRequestAndHumanResourcesKeepTheirPage(){
  UUID request=UUID.randomUUID();String hr="/workforce/hr/list/leave/"+request;
  assertEquals("/workforce/hr/approval/"+request,DecisionNotices.pageOf(DecisionNotices.Job.DIRECTOR,request,hr));
  assertEquals("/workforce/hr/approval",DecisionNotices.pageOf(DecisionNotices.Job.DIRECTOR,null,hr),"a matter the approvals list does not hold");
  assertEquals(hr,DecisionNotices.pageOf(DecisionNotices.Job.HR,request,hr));
  assertTrue(DecisionNotices.pageOf(DecisionNotices.Job.DIRECTOR,request,hr).matches("^/workforce/[A-Za-z0-9/_-]+$"),"the database takes this address (V1547)");
 }
}
