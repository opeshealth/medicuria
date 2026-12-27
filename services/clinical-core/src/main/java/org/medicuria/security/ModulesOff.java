package org.medicuria.security;

import java.util.*;
import java.util.regex.Pattern;

/**
 * The capabilities a person loses because the hospital switched their module off. The sign-in issuer names them in the token (claim
 * medicuria_modules_off), as beginnings: "lab: medication: !medication:administer". The longest beginning decides, and "!" keeps: giving a dose
 * is another module than the rest of medication. The roster stays as it is, so switching the module on gives everything back.
 */
public record ModulesOff(List<String> gone,List<String> kept) {
 public static final String CLAIM="medicuria_modules_off";
 /** Longest claim read. All clinical modules off together make under 400 characters (tests/module_switches.test.mjs). */
 public static final int MAX_TEXT=1000;
 public static final ModulesOff NONE=new ModulesOff(List.of(),List.of());
 private static final Pattern SHAPE=Pattern.compile("!?[a-z][a-z0-9_.:-]{1,95}(?: !?[a-z][a-z0-9_.:-]{1,95}){0,127}");
 public ModulesOff{gone=List.copyOf(gone);kept=List.copyOf(kept);}

 /** Null: the token has no such claim and nothing is off. Any other text than the issuer writes refuses the token (IllegalArgumentException). */
 public static ModulesOff parse(Object claim){
  if(claim==null)return NONE;
  if(!(claim instanceof String s)||!SHAPE.matcher(s).matches())throw new IllegalArgumentException(CLAIM);
  List<String> gone=new ArrayList<>(),kept=new ArrayList<>();
  for(String r:s.split(" "))if(r.startsWith("!"))kept.add(r.substring(1));else gone.add(r);
  return new ModulesOff(gone,kept);
 }
 public Set<String> left(Set<String> capabilities){
  if(gone.isEmpty())return capabilities;
  Set<String> left=new HashSet<>();
  for(String c:capabilities)if(longest(gone,c)<=longest(kept,c))left.add(c);
  return left;
 }
 private static int longest(List<String> beginnings,String c){
  int n=0;
  for(String b:beginnings)if(c.startsWith(b))n=Math.max(n,b.length());
  return n;
 }
}
