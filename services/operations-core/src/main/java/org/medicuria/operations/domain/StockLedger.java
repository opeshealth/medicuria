package org.medicuria.operations.domain;

import java.util.Objects;

/**
 * M22 authoritative stock arithmetic, no floating quantities, no medication
 * dispensing. Every move must be atomically persisted with a stock_movements
 * audit entry and cell/facility scope by the JDBC service.
 */
public final class StockLedger {
 private StockLedger(){}
 public enum Movement {RECEIVE,RESERVE,ISSUE,RELEASE,RETURN,ADJUST,OPENING_BALANCE}
 /** held is the quarantined part of onHand: returned goods without an independent disposition. Never issuable. */
 public record Balance(long onHand,long reserved,long held,long version) {
  public Balance {
   if(onHand<0||reserved<0||held<0||held>onHand||reserved>onHand-held||version<0)
    throw new WorkflowViolation("invalid_stock_balance");
  }
  public long available(){return onHand-reserved-held;}
 }
 /**
  * The balance after one movement. Goods are issued only from a reservation, and returned goods are held until somebody decides on them.
  * An adjustment is refused here: it has its own reviewed path.
  */
 public static Balance apply(Balance current,Movement movement,long quantity,
                             boolean trustedReceipt,boolean trustedReturn,
                             boolean makerCheckerApproved){
  Objects.requireNonNull(current);Objects.requireNonNull(movement);
  if(quantity<1||quantity>1_000_000)throw new WorkflowViolation("invalid_stock_quantity");
  long on=current.onHand(),reserved=current.reserved(),held=current.held();
  try{
   switch(movement){
    case RECEIVE -> {
     if(!trustedReceipt)throw new WorkflowViolation("trusted_receipt_required");
     on=Math.addExact(on,quantity);
    }
    case RESERVE -> {
     if(current.available()<quantity)throw new WorkflowViolation("insufficient_available_stock");
     reserved=Math.addExact(reserved,quantity);
    }
    case ISSUE -> {
     if(reserved<quantity)throw new WorkflowViolation("unreserved_issue_denied");
     on=Math.subtractExact(on,quantity);
     reserved=Math.subtractExact(reserved,quantity);
    }
    case RELEASE -> {
     if(reserved<quantity)throw new WorkflowViolation("overrelease_denied");
     reserved=Math.subtractExact(reserved,quantity);
    }
    case RETURN -> {
     if(!trustedReturn)throw new WorkflowViolation("return_provenance_required");
     on=Math.addExact(on,quantity);
     held=Math.addExact(held,quantity);
    }
    case ADJUST -> throw new WorkflowViolation("signed_adjustment_review_required");
    case OPENING_BALANCE -> throw new WorkflowViolation("opening_evidence_required");
   }
   return new Balance(on,reserved,held,Math.addExact(current.version(),1));
  }catch(ArithmeticException e){throw new WorkflowViolation("stock_arithmetic_overflow");}
 }
 /**
  * What makes an opening figure lawful: the opening-stock file it stands in (its record and the SHA-256 of the file), who uploaded it and who
  * decided to apply it. The two are different people unless the hospital allows one person (singlePersonAllowed, stamped on the record by the
  * database from the setting). It is the trusted evidence of an OPENING_BALANCE movement, as a goods receipt is of a RECEIVE.
  */
 public record OpeningEvidence(java.util.UUID importId,String fileSha256,java.util.UUID uploadedBy,java.util.UUID decidedBy,boolean singlePersonAllowed){
  public boolean trusted(){
   return importId!=null&&fileSha256!=null&&fileSha256.matches("[0-9a-f]{64}")&&uploadedBy!=null&&decidedBy!=null
    &&(singlePersonAllowed||!uploadedBy.equals(decidedBy));
  }
 }
 /**
  * The balance after an opening figure: the quantity the hospital already held when it started with Medicuria. It only ever adds, and only with
  * the evidence of an applied opening-stock file; {@link #apply} refuses the movement, so there is no other way in.
  */
 public static Balance open(Balance current,long quantity,OpeningEvidence evidence){
  Objects.requireNonNull(current);
  if(evidence==null||!evidence.trusted())throw new WorkflowViolation("opening_evidence_required");
  if(quantity<1||quantity>1_000_000)throw new WorkflowViolation("invalid_stock_quantity");
  try{
   return new Balance(Math.addExact(current.onHand(),quantity),current.reserved(),current.held(),Math.addExact(current.version(),1));
  }catch(ArithmeticException e){throw new WorkflowViolation("stock_arithmetic_overflow");}
 }
}
