package org.medicuria.hr;

import static org.medicuria.hr.Db.m;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;

/**
 * The pay day and the 13th month, both from the hospital's settings (V1593). The Cameroon Labour Code orders no 13th month: it is off as shipped, and
 * its month, base and share of the year are choices to be confirmed by the accountant.
 */
final class PayCalendar{
 private PayCalendar(){}
 /** The pay day in the month a pay period ends; in a shorter month its last day. */
 static LocalDate payDay(Map<String,Object> settings,LocalDate periodEnd){
  return periodEnd.withDayOfMonth((int)Math.min(FacilitySettings.number(settings,"pay_day_of_month"),periodEnd.lengthOfMonth()));
 }
 /** BASE or AVERAGE when this month's run pays the 13th month, otherwise null. Once in twelve months, also when the hospital moves it to another month. */
 static String thirteenthBase(Db db,Map<String,Object> settings,Map<String,Object> period){
  LocalDate from=LocalDate.parse((String)period.get("periodStart")),to=LocalDate.parse((String)period.get("periodEnd"));
  if(FacilitySettings.number(settings,"thirteenth_month_enabled")!=1||to.getMonthValue()!=FacilitySettings.number(settings,"thirteenth_month_pay_month"))return null;
  boolean paid=!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods o ON o.id=r.period_id WHERE r.status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED') AND r.thirteenth_month_base IS NOT NULL "+
   "AND o.id<>? AND (o.employer_code,o.country_code)=(?,?) AND o.period_end>? AND o.period_end<=?",period.get("id"),period.get("employerCode"),period.get("countryCode"),
   Date.valueOf(YearMonth.from(to).minusMonths(12).atEndOfMonth()),Date.valueOf(to)).isEmpty();
  return paid?null:FacilitySettings.text(settings,"thirteenth_month_base");
 }
 /**
  * The 13th month of one person, before rounding. It looks at the twelve months that end with the month of payment and at the contracts with this employer.
  * Work before the first contract written here counts from the known hire date at the pay of that contract, unless the person left and came back.
  */
 static BigDecimal thirteenth(Db db,Map<String,Object> settings,Map<String,Object> period,UUID staff,String base,BigDecimal monthlyHours){
  List<Map<String,Object>> rows=db.rows("SELECT c.id,c.contract_version,c.status,c.employer_code,c.country_code,c.currency,c.pay_basis,c.base_amount,c.effective_from,c.effective_to,s.hire_date,s.hire_date_known,"+
   "(c.status<>'ACTIVE' AND EXISTS(SELECT 1 FROM medicuria_hr.staff_changes t WHERE t.staff_id=s.id AND t.kind='TERMINATE' AND t.status='APPLIED' AND t.effective_date>=c.effective_to)) AS settled "+
   "FROM medicuria_hr.contracts c JOIN medicuria_hr.staff s ON s.id=c.staff_id WHERE c.staff_id=? AND c.status IN ('ACTIVE','SUPERSEDED','ENDED') ORDER BY c.effective_from,c.contract_version",staff);
  if(rows.isEmpty())return BigDecimal.ZERO;
  Map<UUID,Map<String,Object>> byId=new HashMap<>();List<ContractTerm> terms=new ArrayList<>();
  boolean cameBack=rows.stream().anyMatch(x->Boolean.TRUE.equals(x.get("settled")));
  LocalDate hired=LocalDate.parse((String)rows.getFirst().get("hireDate"));
  for(Map<String,Object> x:rows){
   LocalDate from=LocalDate.parse((String)x.get("effectiveFrom"));
   if(terms.isEmpty()&&!cameBack&&Boolean.TRUE.equals(x.get("hireDateKnown"))&&hired.isBefore(from))from=hired;
   byId.put((UUID)x.get("id"),x);
   terms.add(new ContractTerm((UUID)x.get("id"),((Number)x.get("contractVersion")).intValue(),(String)x.get("status"),from,x.get("effectiveTo")==null?null:LocalDate.parse((String)x.get("effectiveTo")),Boolean.TRUE.equals(x.get("settled"))));
  }
  List<MonthBase> months=new ArrayList<>();
  YearMonth last=YearMonth.from(LocalDate.parse((String)period.get("periodEnd")));
  for(int back=11;back>=0;back--){
   YearMonth month=last.minusMonths(back);
   for(PaidDays d:Domain.daysPaid(month.atDay(1),month.atEndOfMonth(),terms)){
    Map<String,Object> c=byId.get(d.contractId());
    if(!period.get("employerCode").equals(c.get("employerCode"))||!period.get("countryCode").equals(c.get("countryCode"))||!period.get("currency").equals(c.get("currency")))continue;
    BigDecimal amount=(BigDecimal)c.get("baseAmount");
    months.add(new MonthBase("HOURLY".equals(c.get("payBasis"))?amount.multiply(monthlyHours):amount,java.time.temporal.ChronoUnit.DAYS.between(d.from(),d.to())+1,month.lengthOfMonth()));
   }
  }
  return Domain.thirteenthMonth("AVERAGE".equals(base),FacilitySettings.number(settings,"thirteenth_month_prorata")==1,months);
 }

 /** One message a month to whoever prepares pay, from pay_day_reminder_days before the pay day until that day, while no run of the month was sent. */
 static int remind(Db db){
  record Place(Actor actor){}
  List<Place> places=db.jdbc.query("SELECT cell_id,facility_id,prepared_by FROM medicuria_hr.pay_day_places()",
   (r,n)->new Place(new Actor(r.getObject(3,UUID.class),r.getObject(1,UUID.class),r.getObject(2,UUID.class),Set.of())));
  int written=0;
  for(Place p:places)written+=db.scoped(p.actor(),()->{
   Map<String,Object> settings=FacilitySettings.current(db);
   LocalDate today=LocalDate.ofInstant(db.clock.instant(),db.zone()),day=payDay(settings,today);
   long ahead=FacilitySettings.number(settings,"pay_day_reminder_days");
   if(ahead==0||today.isAfter(day)||today.isBefore(day.minusDays(ahead)))return 0;
   if(!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods o ON o.id=r.period_id WHERE r.status IN ('SUBMITTED','APPROVED','RECONCILED') AND o.period_end BETWEEN ? AND ?",
     Date.valueOf(day.withDayOfMonth(1)),Date.valueOf(day.withDayOfMonth(day.lengthOfMonth()))).isEmpty())return 0;
   return DecisionNotices.payDay(db,p.actor(),day);
  });
  return written;
 }
}
