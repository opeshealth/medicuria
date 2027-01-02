package org.medicuria.registration;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;

/**
 * M01 identity extensions that are specified but not built (contracts/openapi/medicuria-m01-identity-extensions-fail-closed-v1.json).
 * The contract promises 401, 403 or 501 not_implemented_fail_closed with the named gate, never 404. This handler does exactly that and nothing else:
 * it reads no body, opens no database connection, makes no outbound call and issues nothing.
 *   POST /api/v1/clinical/patients/{patientId}/guardian-relationships   gate GUARDIANSHIP_LEGAL_BASIS
 *   POST /api/v1/clinical/patients/{patientId}/health-id-link           gate HEALTH_ID_MPI_PROVIDER_CREDENTIALS
 *   POST /api/v1/clinical/cross-facility/patient-lookups                gate CROSS_FACILITY_CONSENT_AND_LEGAL_BASIS
 */
public final class IdentityExtensionStubHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:patients/"+U+"/(guardian-relationships|health-id-link)|(cross-facility/patient-lookups))$");
 /** The capability that already governs M01 identity writes; the stubs add no new permission. */
 static final String CAPABILITY="patient:register";
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 static String gate(String rawPath){
  Matcher m=rawPath==null?null:ROUTE.matcher(rawPath);
  if(m==null||!m.matches())return null;
  if(m.group(2)!=null)return "CROSS_FACILITY_CONSENT_AND_LEGAL_BASIS";
  return "guardian-relationships".equals(m.group(1))?"GUARDIANSHIP_LEGAL_BASIS":"HEALTH_ID_MPI_PROVIDER_CREDENTIALS";
 }
 private final BearerAdmission bearer;private final Clock clock;
 public IdentityExtensionStubHttpHandler(BearerAdmission bearer,Clock clock){this.bearer=Objects.requireNonNull(bearer);this.clock=Objects.requireNonNull(clock);}

 /** Answers 404, 405, 401 and 403 like a built route, then always 501 with the gate that is still closed. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  var uri=x.getRequestURI();
  String gate=uri.getRawQuery()!=null||uri.getRawFragment()!=null?null:gate(uri.getRawPath());
  if(gate==null){ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
  if(!"POST".equals(x.getRequestMethod())){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
  Optional<org.medicuria.security.TrustedAccessContext> identity;
  try{identity=bearer.admit(x.getRequestHeaders(),clock.instant());}
  catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);ClinicalResponse.send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);return;}
  if(identity.isEmpty()){ClinicalResponse.send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
  if(!identity.get().capabilities().contains(CAPABILITY)){ClinicalResponse.send(x,403,ClinicalResponse.problem(403,"permission_denied"),rid);return;}
  ClinicalResponse.send(x,501,"{\"status\":501,\"code\":\"not_implemented_fail_closed\",\"gate\":\""+gate+"\"}",rid);
 }
}
