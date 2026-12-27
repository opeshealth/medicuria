package org.medicuria.operations;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** The changes of settings that wait for a second person, over every module whose settings the signed-in person may change. Admission is the one of {@link FacilitySettingsApi}. */
@RestController
@RequestMapping("/api/v1/operations/facility-settings/proposals")
public final class FacilitySettingProposalsApi {
 private final FacilitySettingsApi admission;private final FacilitySettings settings;
 public FacilitySettingProposalsApi(FacilitySettingsApi admission,FacilitySettings settings){this.admission=admission;this.settings=settings;}
 @GetMapping
 public Map<String,Object> list(@AuthenticationPrincipal Jwt jwt){
  Set<String> open=new LinkedHashSet<>();OperationWorkflow.Actor actor=null;
  // As in FacilitySettingHistoryApi: a person without any right of one path still reads the other.
  for(String path:List.of("M29","M19")){
   OperationWorkflow.Actor admitted;
   try{admitted=admission.admit(path,jwt);}
   catch(WorkflowViolation refused){if("grant_denied".equals(refused.getMessage()))continue;throw refused;}
   actor=admitted;
   for(String module:FacilitySettings.SPECS.keySet())if(FacilitySettings.mayEdit(admitted.permissions(),module)&&(!"M19".equals(module)||settings.billingSettingsOpen(admitted)))open.add(module);
  }
  if(open.isEmpty())throw new WorkflowViolation("capability_denied");
  return Map.of("items",settings.waiting(actor,List.copyOf(open)));
 }
}
