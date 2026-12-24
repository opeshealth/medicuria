package org.medicuria.medication;

import java.util.*;
import org.medicuria.medication.MedicationModel.Coding;

/**
 * Which routes an order may carry for one formulary entry. The list is hospital reference content, not code: the reviewed rule package names the
 * routes in codeRefs (kind ROUTE) and, in routeGroups, which of them a wider word on a formulary entry stands for. The hospital's own medicine list
 * says "PARENTERAL" for an injection; {"routeGroups":{"PARENTERAL":["IV","IM","SC"]}} lets the prescriber say which one. Nothing here chooses for
 * the prescriber, and the name of a group is never a route a medicine is given by.
 */
final class MedicationRoutes {
 private MedicationRoutes(){}
 static final String GROUPS="routeGroups";
 private static final java.util.regex.Pattern CODE=java.util.regex.Pattern.compile("[A-Z0-9_]{1,40}");

 /** The route codes an order may carry for an entry written with this route. A malformed group list throws: it is never read as "anything goes". */
 static Set<String> codes(Map<String,Object> definition,String entryRoute){
  Map<String,Set<String>> groups=groups(definition);
  Set<String> group=groups.get(entryRoute);
  return group==null?Set.of(entryRoute):group;
 }
 /** The same, as the coded routes the package lets prescribing use, in the order the package lists them. */
 static List<Coding> choices(Map<String,Object> definition,String entryRoute){
  Set<String> allowed=codes(definition,entryRoute);List<Coding> out=new ArrayList<>();
  if(definition.get("codeRefs") instanceof List<?> refs)
   for(Object r:refs)
    if(r instanceof Map<?,?> m&&"ROUTE".equals(m.get("kind"))&&m.get("system") instanceof String system&&m.get("code") instanceof String code&&allowed.contains(code))out.add(new Coding(system,code));
  return List.copyOf(out);
 }
 /** The route groups of a rule package. A malformed group refuses the package. */
 private static Map<String,Set<String>> groups(Map<String,Object> definition){
  Object raw=definition.get(GROUPS);
  if(raw==null)return Map.of();
  if(!(raw instanceof Map<?,?> m))throw new IllegalArgumentException(GROUPS);
  Map<String,Set<String>> out=new HashMap<>();
  for(var e:m.entrySet()){
   if(!(e.getKey() instanceof String name)||!CODE.matcher(name).matches()||!(e.getValue() instanceof List<?> l)||l.isEmpty())throw new IllegalArgumentException(GROUPS);
   Set<String> codes=new LinkedHashSet<>();
   // A member that is itself a group name would let an order be stored with a word that does not say how the medicine is given.
   for(Object c:l)if(!(c instanceof String s)||!CODE.matcher(s).matches()||m.containsKey(s)||!codes.add(s))throw new IllegalArgumentException(GROUPS);
   out.put(name,Collections.unmodifiableSet(codes));
  }
  return out;
 }
}
