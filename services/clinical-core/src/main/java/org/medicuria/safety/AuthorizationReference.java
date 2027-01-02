package org.medicuria.safety;

import java.util.Locale;
import java.util.Set;
import java.util.function.Function;

/**
 * Tells a real reference of a written authorization from a value that only fills the place. In hospital mode ({@code MEDICURIA_PROFILE=hospital}) a
 * placeholder opens nothing; every other mode accepts what it accepted before. The services without this class carry the same rule in their own gate.
 */
public final class AuthorizationReference {
 public static final String PROFILE_ENV="MEDICURIA_PROFILE",HOSPITAL="hospital";
 private static final Set<String> WORDS=Set.of("synthetic","synth","test","tests","testing","ci","example","sample","todo","tbd","dummy","fake","demo","none","null");
 private AuthorizationReference(){}
 public static boolean hospitalMode(Function<String,String> env){String p=env.apply(PROFILE_ENV);return p!=null&&HOSPITAL.equalsIgnoreCase(p.strip());}
 /** False only in hospital mode, for a placeholder. The form of the reference is checked by the caller. */
 public static boolean accepted(String reference,Function<String,String> env){return !hospitalMode(env)||!placeholder(reference);}
 /** A word such as test, ci, example or todo standing alone in the value, "not authorized" or "change me" in any spelling, or one or two signs repeated. */
 public static boolean placeholder(String value){
  String lower=value==null?"":value.toLowerCase(Locale.ROOT),joined=lower.replaceAll("[^\\p{L}0-9]","");
  if(joined.chars().distinct().count()<3)return true;
  for(String s:new String[]{"synthetic","notauthori","unauthori","changeme","replaceme","placeholder"})if(joined.contains(s))return true;
  for(String word:lower.split("[^\\p{L}0-9]+"))if(WORDS.contains(word.replaceAll("[0-9]+$","")))return true;
  return false;
 }
}
