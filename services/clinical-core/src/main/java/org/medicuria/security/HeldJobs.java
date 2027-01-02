package org.medicuria.security;

import java.util.*;
import java.util.regex.Pattern;

/**
 * The jobs a person holds now, as the sign-in issuer names them in the token (claim medicuria_jobs: ["JOB_LABORATORY_SCIENTIST"]), from the approved
 * job assignments the rights come from. A job gives no right by itself: only a hospital setting that names jobs reads them. The claim is optional,
 * so an issuer that does not send it yet keeps working; such a person holds no named job.
 */
public final class HeldJobs {
 public static final String CLAIM="medicuria_jobs";
 /** The list claims of a token, for the strict reader. */
 public static final Set<String> LISTS=Set.of(CLAIM);
 public static final int MOST=20;
 private static final Pattern CODE=Pattern.compile("[A-Z][A-Z0-9_]{2,47}");
 private HeldJobs(){}
 public static boolean code(String s){return s!=null&&CODE.matcher(s).matches();}
 /** Null: no claim, no named job. Any other shape than the issuer writes refuses the token (IllegalArgumentException). */
 public static Set<String> parse(Object claim){
  if(claim==null)return Set.of();
  if(!(claim instanceof List<?> list)||list.isEmpty()||list.size()>MOST)throw new IllegalArgumentException(CLAIM);
  Set<String> out=new HashSet<>();
  for(Object o:list)if(!(o instanceof String s)||!code(s)||!out.add(s))throw new IllegalArgumentException(CLAIM);
  return Set.copyOf(out);
 }
}
