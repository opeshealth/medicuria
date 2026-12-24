package org.medicuria.operations;

import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * One operations token can carry grants for several modules, each admitted by a different service path.
 * A path keeps only the grants it owns, so a grant another path owns does not reject the token.
 * A malformed grant still rejects it, and a token with nothing this path owns is refused.
 */
public final class ModuleGrants {
 /**
  * A module grant (m14:read) or a named area of this service (documents:read, gov:read, ops:statistics_read). A job carries several of them in one
  * token, so a well-formed grant of another area must not refuse the whole token; each path still keeps only the grants it owns.
  */
 private static final Pattern WELL_FORMED=Pattern.compile("m[0-9]{2}:[a-z_]{1,40}|(documents|gov|identity):[a-z_]{1,40}|ops:statistics_read");
 private ModuleGrants(){}
 /** Keeps the grants this path owns. Refuses the whole token when a grant is malformed or repeated, or when none belongs to this path. */
 public static Set<String> owned(List<String> grants,Pattern ownedByThisPath){
  if(grants==null||grants.isEmpty()||grants.size()>512)throw new WorkflowViolation("grant_denied");
  Set<String> distinct=new HashSet<>(grants);
  if(distinct.size()!=grants.size()||distinct.stream().anyMatch(v->v==null||!WELL_FORMED.matcher(v).matches()))
   throw new WorkflowViolation("grant_denied");
  Set<String> owned=new HashSet<>();
  for(String grant:distinct)if(ownedByThisPath.matcher(grant).matches())owned.add(grant);
  if(owned.isEmpty())throw new WorkflowViolation("grant_denied");
  return owned;
 }
}
