package org.medicuria.hospital;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.medicuria.http.ClinicalExchange;
import org.medicuria.http.ClinicalResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/** GET /api/v1/clinical/deployment-mode, without sign-in and without data: the health check of the hospital mode, which says what the installation is. */
@Controller
@RequestMapping(HospitalModeEndpoint.PATH)
public final class HospitalModeEndpoint {
 public static final String PATH="/api/v1/clinical/deployment-mode";
 private final String answer;
 HospitalModeEndpoint(int factors){answer="{\"mode\":\"hospital\",\"realPatientData\":true,\"signInFactorsRequired\":"+factors+"}";}
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; {@link #handle} refuses it. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}
 private void handle(ClinicalExchange x)throws IOException{
  if(!"GET".equals(x.getRequestMethod())){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"));return;}
  ClinicalResponse.send(x,200,answer);
 }
}
