package org.medicuria.operations;

import java.util.*;
import java.util.regex.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Injection-safe, allowlisted placeholder rendering. Values are restricted to a plain-text charset, so
 * HTML/SMS control content cannot be injected. This is a defence-in-depth heuristic, not a PHI guarantee:
 * hospitals must still approve every template body.
 */
public final class NotificationTemplates {
 private NotificationTemplates(){}
 static final Set<String> VARIABLES=Set.of("reference","dueAt","severity","facility");
 private static final Pattern PLACEHOLDER=Pattern.compile("\\{\\{([A-Za-z]{1,20})}}");
 private static final Pattern SAFE_VALUE=Pattern.compile("[A-Za-z0-9 ._:/+-]{0,64}");
 private static final Pattern PHI_HINT=Pattern.compile(
  "(?i)(\\d{6,}|@|\\b(diagnos\\w*|patient|mrn|hiv|cancer|medication|prescri\\w*|dose|allerg\\w*|pregnan\\w*)\\b)");

 /** Refuses a template with an unknown placeholder, markup, or text that looks like patient detail. */
 public static void validateTemplateBody(String body){
  if(body==null||body.isBlank()||body.length()>480||body.indexOf('\0')>=0)throw new WorkflowViolation("template_invalid");
  Matcher m=PLACEHOLDER.matcher(body);
  while(m.find())if(!VARIABLES.contains(m.group(1)))throw new WorkflowViolation("template_variable_denied");
  String rest=PLACEHOLDER.matcher(body).replaceAll("");
  if(rest.contains("{{")||rest.contains("}}")||rest.contains("<")||rest.contains(">"))
   throw new WorkflowViolation("template_invalid");
  if(PHI_HINT.matcher(rest).find())throw new WorkflowViolation("template_sensitive_content");
 }
 /** Fills the template. A value outside the plain character set is refused, and for outside channels also one that looks like patient detail. */
 public static String render(String body,Map<String,String> values,String channel){
  validateTemplateBody(body);
  boolean external=!"internal".equals(channel);
  Matcher m=PLACEHOLDER.matcher(body);StringBuilder out=new StringBuilder();
  while(m.find()){
   String v=values.getOrDefault(m.group(1),"");
   if(!SAFE_VALUE.matcher(v).matches()||(external&&PHI_HINT.matcher(v).find()))
    throw new WorkflowViolation("template_value_denied");
   m.appendReplacement(out,Matcher.quoteReplacement(v));
  }
  m.appendTail(out);
  return out.toString();
 }
}
