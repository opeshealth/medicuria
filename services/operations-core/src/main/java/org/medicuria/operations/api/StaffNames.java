package org.medicuria.operations.api;

import java.util.Map;
import java.util.UUID;
import org.medicuria.operations.HrPendingDecisions;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

/**
 * OPS-ROOT-owned read of staff names for a printed paper, so feature modules do not use the root HR reader (module boundaries). The names come from
 * the staff register (HR) with the signed-in person's own token and are kept for this one request only: nothing is stored here, and one person never
 * sees names that HR would not show them.
 */
@Component
public class StaffNames {
 private static final String KEY=StaffNames.class.getName();
 private final HrPendingDecisions hr;
 public StaffNames(HrPendingDecisions hr){this.hr=hr;}

 /** Asks HR once for this request. Call it outside any database transaction. When HR does not answer, no name is known. */
 public void ask(String subject,String hrToken){
  RequestAttributes request=RequestContextHolder.getRequestAttributes();
  if(request==null)return;
  try{hr.staffNames(UUID.fromString(subject),hrToken).ifPresent(names->request.setAttribute(KEY,names,RequestAttributes.SCOPE_REQUEST));}
  catch(IllegalArgumentException notAPerson){/* no name is known */}
 }
 /** The names known for this request, by sign-in identity; empty when HR was not asked or did not answer. */
 @SuppressWarnings("unchecked") public static Map<UUID,String> known(){
  RequestAttributes request=RequestContextHolder.getRequestAttributes();
  Object names=request==null?null:request.getAttribute(KEY,RequestAttributes.SCOPE_REQUEST);
  return names==null?Map.of():(Map<UUID,String>)names;
 }
}
