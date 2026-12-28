package org.medicuria.production;

import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Port to the M32 consent and purpose-of-use decision. {@link M32HttpConsentEvidencePort} calls M32, but its purpose vocabulary and legal-basis mapping are governed
 * inputs the deployment supplies; none ships here. When no provider is configured every patient-level evidence request is refused,
 * so longitudinal, triage and encounter-provisioning routes answer "not found" rather than proceeding without consent evidence.
 */
@FunctionalInterface public interface ConsentEvidencePort {
 /** The M32 answer. Empty, or either flag false, is a refusal. */
 record Decision(boolean consentOrLegalBasisVerified,boolean purposeApproved,Instant validUntil){}
 Optional<Decision> evaluate(TrustedAccessContext actor,UUID patient,String capability,Instant now);

 /** The answer, and whether the consent service gave one at all. {@code unanswered} never allows anything: it only tells a list what to say. */
 record Reply(Optional<Decision> decision,boolean unanswered){
  public static final Reply UNANSWERED=new Reply(Optional.empty(),true);
 }
 /** {@link #evaluate}, which also says when no answer came. A port that cannot tell the difference answers as a refusal. */
 default Reply reply(TrustedAccessContext actor,UUID patient,String capability,Instant now){return new Reply(evaluate(actor,patient,capability,now),false);}

 /** No provider: nobody answers, which refuses every patient and is said as such. */
 ConsentEvidencePort UNCONFIGURED=new ConsentEvidencePort(){
  @Override public Optional<Decision> evaluate(TrustedAccessContext actor,UUID patient,String capability,Instant now){return Optional.empty();}
  @Override public Reply reply(TrustedAccessContext actor,UUID patient,String capability,Instant now){return Reply.UNANSWERED;}
 };
 /** The same port, asked about one agreed capability whatever the caller's right is. */
 static ConsentEvidencePort asking(ConsentEvidencePort port,String agreed){
  return new ConsentEvidencePort(){
   @Override public Optional<Decision> evaluate(TrustedAccessContext actor,UUID patient,String capability,Instant now){return port.evaluate(actor,patient,agreed,now);}
   @Override public Reply reply(TrustedAccessContext actor,UUID patient,String capability,Instant now){return port.reply(actor,patient,agreed,now);}
  };
 }

 /** ServiceLoader entry point; selected with MEDICURIA_M32_PROVIDER. */
 interface Factory { String name(); ConsentEvidencePort create(Map<String,String> environment); }
}
