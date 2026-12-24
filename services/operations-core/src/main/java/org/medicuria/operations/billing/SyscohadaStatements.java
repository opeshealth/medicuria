package org.medicuria.operations.billing;

import java.util.*;
import java.util.regex.*;

/**
 * The official SYSCOHADA (revised 2017) line structure of the Bilan and the Compte de résultat, built from the ledger balances and a
 * per-hospital mapping that is a facility setting (M19 {@code syscohada_balance_sheet_lines} and {@code syscohada_income_statement_lines}).
 * Each setting entry is one line: its code is the official line reference (AD, AI, BI ... TA, RA ...) and its labels carry the account
 * prefixes in brackets, for example "Customers [41]". An account goes to the line with the longest matching prefix.
 * Balance sheet: lines A* and B* are assets and take debit balances; lines C* and D* are equity and debts and take credit balances,
 * so an account such as 52 (bank) lands under BS when it is in funds and under DR when it is overdrawn. The net result goes to CJ.
 * Income statement: lines T* are income (credit balances), lines R* are charges (debit balances). Pure: no database access.
 */
public final class SyscohadaStatements {
 private SyscohadaStatements(){}
 private static final Pattern BRACKET=Pattern.compile("\\[([0-9 ,]+)]\\s*$");
 public record Line(String ref,String labelEn,String labelFr,List<String> prefixes){}
 /** Reads the setting value (list of {code,en,fr}); an entry without bracketed prefixes is kept as a heading-free line with no accounts. */
 public static List<Line> lines(Object setting){
  List<Line> out=new ArrayList<>();
  if(!(setting instanceof List<?> l))return out;
  for(Object o:l){
   if(!(o instanceof Map<?,?> m))continue;
   String code=String.valueOf(m.get("code")),en=String.valueOf(m.get("en")),fr=String.valueOf(m.get("fr"));
   List<String> prefixes=new ArrayList<>();
   Matcher x=BRACKET.matcher(en);
   if(x.find())for(String p:x.group(1).split(","))if(!p.isBlank())prefixes.add(p.trim());
   out.add(new Line(code,BRACKET.matcher(en).replaceAll("").trim(),BRACKET.matcher(fr).replaceAll("").trim(),List.copyOf(prefixes)));
  }
  return out;
 }
 private static Line best(List<Line> lines,String account,java.util.function.Predicate<Line> side){
  Line pick=null;int len=-1;
  for(Line l:lines){if(!side.test(l))continue;for(String p:l.prefixes())if(account.startsWith(p)&&p.length()>len){pick=l;len=p.length();}}
  return pick;
 }
 private static boolean asset(Line l){return l.ref().startsWith("A")||l.ref().startsWith("B");}
 private static boolean income(Line l){return l.ref().startsWith("T");}
 /** debitBalance: account code to debit-minus-credit, in minor units. netResult: income minus charges. */
 public static Map<String,Object> balanceSheet(List<Line> lines,Map<String,Long> debitBalance,long netResult){
  Map<String,Long> amount=new LinkedHashMap<>();for(Line l:lines)amount.put(l.ref(),0L);
  List<String> unmapped=new ArrayList<>();
  for(var e:debitBalance.entrySet()){
   long db=e.getValue();if(db==0)continue;
   String acc=e.getKey();
   if(acc.startsWith("6")||acc.startsWith("7")||acc.startsWith("8"))continue; // income statement accounts
   Line l=db>0?best(lines,acc,SyscohadaStatements::asset):best(lines,acc,x->!asset(x));
   if(l==null){unmapped.add(acc);continue;}
   amount.merge(l.ref(),Math.abs(db),Long::sum);
  }
  if(amount.containsKey("CJ"))amount.merge("CJ",netResult,Long::sum);else if(netResult!=0)unmapped.add("RESULT");
  return render(lines,amount,SyscohadaStatements::asset,"totalActifMinor","totalPassifMinor",unmapped);
 }
 /**
  * Income statement from the debit balances by account (classes 6, 7 and 8 only). An account without a line is named in unmappedAccounts, never
  * dropped in silence.
  */
 public static Map<String,Object> incomeStatement(List<Line> lines,Map<String,Long> debitBalance){
  Map<String,Long> amount=new LinkedHashMap<>();for(Line l:lines)amount.put(l.ref(),0L);
  List<String> unmapped=new ArrayList<>();
  for(var e:debitBalance.entrySet()){
   long db=e.getValue();String acc=e.getKey();
   if(db==0||!(acc.startsWith("6")||acc.startsWith("7")||acc.startsWith("8")))continue;
   Line l=best(lines,acc,x->true);
   if(l==null){unmapped.add(acc);continue;}
   amount.merge(l.ref(),income(l)?-db:db,Long::sum);
  }
  Map<String,Object> m=render(lines,amount,SyscohadaStatements::income,"totalIncomeMinor","totalChargesMinor",unmapped);
  m.put("netResultMinor",((Number)m.get("totalIncomeMinor")).longValue()-((Number)m.get("totalChargesMinor")).longValue());
  return m;
 }
 /** Lays the amounts out in two columns, in the order of the setting, with a total for each. A line without movement is shown as zero. */
 private static Map<String,Object> render(List<Line> lines,Map<String,Long> amount,java.util.function.Predicate<Line> left,String leftKey,String rightKey,List<String> unmapped){
  List<Map<String,Object>> l1=new ArrayList<>(),l2=new ArrayList<>();long t1=0,t2=0;
  for(Line l:lines){
   Map<String,Object> r=new LinkedHashMap<>();long v=amount.getOrDefault(l.ref(),0L);
   r.put("ref",l.ref());r.put("labelEn",l.labelEn());r.put("labelFr",l.labelFr());r.put("accounts",l.prefixes());r.put("amountMinor",v);
   if(left.test(l)){l1.add(r);t1+=v;}else{l2.add(r);t2+=v;}
  }
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("left",l1);m.put("right",l2);m.put(leftKey,t1);m.put(rightKey,t2);m.put("unmappedAccounts",unmapped);
  return m;
 }
}
