package org.medicuria.pharmacy;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** M13 scoped actor, stable failures, capabilities and exact-decimal parsing. No I/O and no clinical content. */
public final class Domain {
 private Domain(){}

 /** Stable, code-only business failure. Messages never carry patient data. */
 public static class Violation extends RuntimeException {
  private final List<String> details;
  public Violation(String code){this(code,List.of());}
  public Violation(String code,List<String> details){super(code,null,false,false);this.details=List.copyOf(details);}
  public String code(){return getMessage();}
  public List<String> details(){return details;}
 }

 /** Separation of reserve, release, handover, stock and configuration authority. The medication:release:* codes are those of the M08 contract v1 (PR #354) section 2. */
 public static final class Perm {
  private Perm(){}
  public static final String READ="pharmacy.read", RESERVE="pharmacy.reserve", DISPENSE="pharmacy.dispense",
   RELEASE_REQUEST="medication:release:request", RELEASE_CONSUME="medication:release:consume", RELEASE_READ="medication:release:read", RELEASE_CONFIRM="medication:release:confirm",
   STOCK_PROPOSE="pharmacy.stock.propose", STOCK_APPROVE="pharmacy.stock.approve",
   CONFIG_PROPOSE="pharmacy.config.propose", CONFIG_REVIEW="pharmacy.config.review",
   EXCEPTION_RESOLVE="pharmacy.exception.resolve", SUBSTITUTION_APPROVE="pharmacy.substitution.approve", FEED="pharmacy.feed",
   STATISTICS_READ="pharmacy.statistics_read", // facility aggregates only (hospital statistician); never implies pharmacy.read
   // The prescriber answers the pharmacist's question; it also reads the pharmacy side (hold, substitution, question, stop) of prescriptions
   // the clinical service lets this person open. ORDER_CARE_READ is the same read without the answer (ward nurse). Neither opens the queue or stock.
   QUESTION_REPLY="pharmacy.question.reply", ORDER_CARE_READ="pharmacy.order_care.read",
   // The hospital administrator reads and closes the pharmacy's requests for an access change (05-H9), and sees and sends again the prescriptions the
   // pharmacy has not received, without the patient's name. Nothing else in the pharmacy opens with it.
   ADMIN_REQUEST_HANDLE="pharmacy.admin_request.handle",
   // Procurement follows approved returns and claims with the supplier and records the answer (05-H10). No stock, dispensing or patient data.
   SUPPLIER_FOLLOW_UP="pharmacy.supplier.follow_up",
   // Whoever decides a merge of two patient records: how many supplies the closed record holds. A number only.
   MERGE_CHECK="pharmacy.merge_check.read";
  public static final Set<String> ALL=Set.of(READ,RESERVE,DISPENSE,RELEASE_REQUEST,RELEASE_CONSUME,RELEASE_READ,RELEASE_CONFIRM,STOCK_PROPOSE,STOCK_APPROVE,
   CONFIG_PROPOSE,CONFIG_REVIEW,EXCEPTION_RESOLVE,SUBSTITUTION_APPROVE,FEED,STATISTICS_READ,QUESTION_REPLY,ORDER_CARE_READ,ADMIN_REQUEST_HANDLE,SUPPLIER_FOLLOW_UP,MERGE_CHECK);
 }

 /**
  * Identity and scope, derived only from the verified bearer. tenant is clinical-core's tenant for this actor's cell, taken from the same verified token; subjectToken is that token,
  * held only to be exchanged per actor (RFC 8693) when calling M08. Both are absent for callers that never reach M08.
  */
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> grants,UUID tenant,String subjectToken){
  public Actor(UUID id,UUID cell,UUID facility,Set<String> grants){this(id,cell,facility,grants,null,null);}
  public void require(String permission){if(!grants.contains(permission))throw new Violation("permission_denied");}
  /** Never prints the bearer. */
  @Override public String toString(){return "Actor["+id+"]";}
 }

 private static final Pattern QTY=Pattern.compile("^[0-9]{1,14}([.][0-9]{1,4})?$");
 private static final Pattern CODE=Pattern.compile("^[A-Z0-9_.-]{1,80}$");
 /** Exact decimal, never a float, never rounded or converted. */
 public static BigDecimal qty(String value){
  if(value==null||!QTY.matcher(value).matches())throw new Violation("invalid_quantity");
  BigDecimal q=new BigDecimal(value);
  if(q.signum()<=0)throw new Violation("invalid_quantity");
  return q;
 }
 public static String code(String value,String error){
  if(value==null||!CODE.matcher(value).matches())throw new Violation(error);
  return value;
 }
 public static String text(String value,int min,int max,String error){
  if(value==null||value.strip().length()<min||value.length()>max)throw new Violation(error);
  return value;
 }
}
