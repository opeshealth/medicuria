package org.medicuria.safety;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The M30 version a decision used, written with that decision (V147) and never changed afterwards. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * previousActivationId is M30's own link to the activation this one replaced or rolled back, so a rollback stays visible from the decision.
 */
public record ContentPin(String subjectType,String subjectKey,UUID subjectId,int subjectVersion,UUID activationId,UUID previousActivationId,String definitionHash){
 public static final String RULE_PACKAGE="RULE_PACKAGE",FORMULARY="FORMULARY";
 public static final String ASSESSMENT="SAFETY_ASSESSMENT",DOSE_CHECK="DOSE_CHECK",DOSE_RECORD="DOSE_RECORD";
 public static void record(Connection c,TrustedAccessContext a,String decisionKind,UUID decision,List<ContentPin> pins,Instant now,String auth) throws SQLException {
  for(ContentPin p:pins)
   SafetySql.exec(c,"INSERT INTO medication_content_pins (tenant_id,facility_id,decision_kind,decision_id,subject_type,subject_key,subject_id,subject_version,activation_id,previous_activation_id,definition_hash,recorded_by,recorded_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),decisionKind,decision,p.subjectType(),p.subjectKey(),p.subjectId(),p.subjectVersion(),p.activationId(),p.previousActivationId(),p.definitionHash(),a.actorId(),now,auth);
 }
}
