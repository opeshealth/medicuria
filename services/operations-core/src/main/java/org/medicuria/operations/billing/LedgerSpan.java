package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

/** The From and To days of a ledger read (both optional, both included), as instants of the facility's day. */
record LedgerSpan(Timestamp from,Timestamp until){
 static final LedgerSpan ALL=new LedgerSpan(null,null);
 static LedgerSpan of(String from,String to,ZoneId zone){
  LocalDate f=day(from,"from"),t=day(to,"to");
  if(f!=null&&t!=null&&f.isAfter(t))throw BillingException.bad("invalid_period");
  return new LedgerSpan(f==null?null:Timestamp.from(f.atStartOfDay(zone).toInstant()),t==null?null:Timestamp.from(t.plusDays(1).atStartOfDay(zone).toInstant()));
 }
 private static LocalDate day(String s,String field){
  if(s==null||s.isBlank())return null;
  try{return LocalDate.parse(s.strip());}catch(DateTimeParseException e){throw BillingException.bad("invalid_"+field);}
 }
}
