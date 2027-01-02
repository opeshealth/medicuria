package org.medicuria.insurance;

import java.util.*;
import java.util.regex.*;

/**
 * Whether a new claim of the drawn register asks an insurer again for a charge that an earlier claim of the same patient, visit and insurer still holds.
 * The register keeps the charges as written lines ("2 x Dressing = 2000"), so lines are compared, without regard to capitals and spaces. A claim the
 * insurer refused without paying, and that nobody appealed, holds nothing: it may be claimed again. The page follows the same rule when it fills the form
 * (known-values.ts, claimedOf), but it sees only the newest hundred claims; this one sees them all.
 */
final class SameBill{
 private SameBill(){}
 /** An earlier claim: its lines, and the last answer to it (status, note and amount of the submission; null when it was not sent). */
 record Earlier(String charges,String answer,String note,Long paidMinor,boolean appealed){}
 private static final Pattern PAID=Pattern.compile("^(\\d[\\d\\s.,]{0,39}) · ");
 static Set<String> lines(String charges){
  Set<String> out=new LinkedHashSet<>();
  if(charges!=null)for(String l:charges.split("\\R")){String x=l.strip().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);if(!x.isEmpty())out.add(x);}
  return out;
 }
 /** The note of an answer starts with the amount paid ("500 · Part only"); without one, nothing was paid. */
 private static boolean paid(Earlier e){return e.paidMinor()!=null&&e.paidMinor()>0||paidIn(e.note());}
 /** Do these words of an answer start with money that was paid? */
 static boolean paidIn(String note){
  Matcher m=PAID.matcher(note==null?"":note);
  return m.find()&&m.group(1).chars().anyMatch(c->c>='1'&&c<='9');
 }
 private static boolean holds(Earlier e){return !"ALERT".equals(e.answer())||paid(e)||e.appealed();}
 static boolean asksAgain(String charges,List<Earlier> earlier){
  Set<String> mine=lines(charges);
  return earlier.stream().filter(SameBill::holds).anyMatch(e->lines(e.charges()).stream().anyMatch(mine::contains));
 }
}
