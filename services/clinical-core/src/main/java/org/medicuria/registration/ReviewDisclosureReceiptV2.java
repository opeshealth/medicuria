package org.medicuria.registration;
import java.util.*;
/**
 * P05-B0052: bounded non-PHI disclosure receipt, no patient/candidate identifiers or approval grant.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewDisclosureReceiptV2 {
 public record SafeReceipt(String schema,String status,long revision,String integrityHead){ }
 private ReviewDisclosureReceiptV2(){}
 public static Optional<SafeReceipt> from(List<ReviewScopedHistoryV2.Event> events,UUID tenant,UUID facility,UUID review){
  return ReviewScopedHistoryV2.verify(events,tenant,facility,review).map(v->new SafeReceipt("medicuria.review.status.v2",
   v.state().state()==ReviewEventTransition.State.REVOKED?"REVOKED":"REVIEWED_NOT_RELEASED",v.state().version(),v.head()));
 }
}
