package org.medicuria.registration;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What a person typed or scanned to find a patient by the hospital patient number: SPH-0000123, sph123, SPH 0000123, 0000123 or 123. The zeros, the
 * dash, spaces and capitals do not matter. Digits alone match any prefix, because a hospital that changed its prefix keeps one count.
 * {@code keys} are PREFIX|count; a text without a dash has one key per possible prefix length, since a prefix may end in a digit.
 */
record PatientNumberQuery(boolean anyPrefix,List<Long> counts,List<String> keys){
 private static final Pattern DASHED=Pattern.compile("([A-Z0-9]{1,6})-([0-9]{1,18})"),DIGITS=Pattern.compile("[0-9]{1,18}");
 /** Null when the text cannot be a patient number. */
 static PatientNumberQuery parse(String typed){
  if(typed==null||typed.length()>60)return null;
  String s=typed.toUpperCase(Locale.ROOT).replaceAll("[\\u2010-\\u2015\\u2212]","-").replaceAll("[\\s\\u00A0\\u202F]+","");
  if(DIGITS.matcher(s).matches()){long n=Long.parseLong(s);return n<1?null:new PatientNumberQuery(true,List.of(n),List.of());}
  Matcher m=DASHED.matcher(s);
  if(m.matches()){long n=Long.parseLong(m.group(2));return n<1?null:new PatientNumberQuery(false,List.of(n),List.of(m.group(1)+"|"+n));}
  if(!s.matches("[A-Z0-9]{2,24}"))return null;
  List<Long> counts=new ArrayList<>();List<String> keys=new ArrayList<>();
  for(int i=1;i<=6&&i<s.length();i++){
   String tail=s.substring(i);
   if(!DIGITS.matcher(tail).matches())continue;
   long n=Long.parseLong(tail);if(n<1)continue;
   counts.add(n);keys.add(s.substring(0,i)+"|"+n);
  }
  return counts.isEmpty()?null:new PatientNumberQuery(false,List.copyOf(counts),List.copyOf(keys));
 }
}
