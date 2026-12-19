package org.medicuria.operations.api;

import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * OPS-ROOT-owned surface of the workforce grant check, so feature modules (for example M15 blood bank)
 * admit a caller without importing the root WorkforceAdmission class itself (module boundaries).
 * Implemented by org.medicuria.operations.WorkforceAdmission.
 */
public interface WorkforceGrantAdmission {
 OperationWorkflow.Actor requireAuthoritativeGrant(Jwt verifiedJwt);
}
