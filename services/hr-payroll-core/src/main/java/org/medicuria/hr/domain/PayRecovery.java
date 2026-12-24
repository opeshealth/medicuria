package org.medicuria.hr.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.medicuria.hr.domain.Domain.LineItem;
import org.medicuria.hr.domain.Domain.PayLine;

/** Takes advances, court orders, dues and loans from a calculated pay line. They come after tax and social security, so those are not touched. */
public final class PayRecovery {
 /** Marks these lines, so a code of the hospital's own pay rules never means the same thing. */
 public static final String CODE="PAYBACK_";
 private PayRecovery(){}
 /** left: what is still owed after everything already paid back or taken by another run. */
 public record Debt(UUID id,String kind,BigDecimal monthly,BigDecimal left){}
 public record Result(PayLine line,Map<UUID,BigDecimal> taken){}

 /** One deduction line per debt, a court order first. Never more than is owed, and never more than the pay that is left. */
 public static Result take(PayLine line,List<Debt> debts,int scale,RoundingMode mode){
  List<LineItem> items=new ArrayList<>(line.items());
  Map<UUID,BigDecimal> taken=new LinkedHashMap<>();
  BigDecimal net=line.net(),deductions=line.totalDeductions();
  List<Debt> order=new ArrayList<>(debts);
  order.sort(Comparator.comparing(d->!"COURT_ORDER".equals(d.kind())));   // stable: the others keep their order of entry
  for(Debt d:order){
   BigDecimal most=d.left().min(net).setScale(scale,RoundingMode.DOWN);   // rounding up would take more than is owed
   BigDecimal amount=d.monthly().setScale(scale,mode).min(most);
   if(amount.signum()<=0)continue;
   items.add(new LineItem(CODE+d.kind(),"DEDUCTION",amount));
   taken.put(d.id(),amount);
   net=net.subtract(amount);deductions=deductions.add(amount);
  }
  return new Result(taken.isEmpty()?line:new PayLine(line.currency(),line.gross(),deductions,net,line.employerCharges(),items),taken);
 }
}
