package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** The history of the facility settings, over every module the signed-in person may read. Admission is the one of {@link FacilitySettingsApi}. */
@RestController
@RequestMapping("/api/v1/operations/facility-settings/history")
public final class FacilitySettingHistoryApi {
 private final FacilitySettingsApi settings;private final FacilitySettingHistory history;
 public FacilitySettingHistoryApi(FacilitySettingsApi settings,FacilitySettingHistory history){this.settings=settings;this.history=history;}
 /** One module when it is named (refused without the right to read or change its settings), else all that the person may read; refused when there is none. */
 @GetMapping
 public Map<String,Object> list(@RequestParam(required=false)String module,@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,
   @RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  if(module!=null){
   if(!FacilitySettings.SPECS.containsKey(module))throw new WorkflowViolation("not_found");
   OperationWorkflow.Actor one=settings.admit(module,jwt);one.requireAny(FacilitySettings.editPermission(module),FacilitySettings.settingsPermission(module),FacilitySettings.readPermission(module));
   return history.list(one,List.of(module),from,to,staff,offset,limit);
  }
  List<String> open=new ArrayList<>();OperationWorkflow.Actor actor=null;
  // Billing rights are admitted by the billing path, the others by the shared one: a person without any right of one path still reads the other.
  for(String path:List.of("M29","M19")){
   OperationWorkflow.Actor admitted;
   try{admitted=settings.admit(path,jwt);}
   catch(WorkflowViolation refused){if("grant_denied".equals(refused.getMessage()))continue;throw refused;}
   actor=admitted;open.addAll(FacilitySettingHistory.readable(admitted.permissions()));
  }
  if(open.isEmpty())throw new WorkflowViolation("capability_denied");
  return history.list(actor,open.stream().distinct().toList(),from,to,staff,offset,limit);
 }
}
