/**
 * The right behind each step of the administration pages: [the service that checks it, the exact rights, any of which is enough]. "My work" counts a
 * step, and a page shows its button, only for a person who holds the right. A hint only: it grants nothing, the services decide.
 * A step that is only written in a record's history has no line here; steps decided from the identity database are asked there (my-authorities).
 */
const RECORD=["operations",["m31:amend"]]; // the drawn steps kept by the operations service (AdminStepStore)
const INCIDENT=["reliability",["m40:incident_manage"]],REDRIVE=["operations",["m37:redrive"]];
const REPLAY=["integrations",["m35:replay_review"]],TRANSFER=["offline",["m38:transfer_operate"]],ROLLOUT=["fleet",["m39:rollout_operate"]];
const RECOVERY=right=>["reliability",["m40:"+right]];
const GRANT=["operations",["m33:grant_approve"]];
export const WORK_RIGHTS=Object.freeze({
 "requests.ok":GRANT,"requests.no":GRANT,
 // The reviewer of accesses (the director) keeps an access with their own right: AdminStepStore accepts either.
 "reviews.keep":["operations",["m31:amend","m33:access_review"]],
 "services.ok":["operations",["m29:review"]],"publications.ok":["operations",["m29:publish"]],
 "templates.send":["operations",["m31:approve","m31:settings_approve"]],"templates.ok":["operations",["m31:publish","m31:settings_approve"]],"templates.no":["operations",["m31:publish","m31:settings_approve"]],
 "enrolments.send":["operations",["m36:lifecycle"]],"enrolments.end":["operations",["m36:lifecycle"]],
 "devices.off":["operations",["m36:lifecycle"]],"devices.fix":RECORD,"devices.diag":RECORD,
 "associations.check":["operations",["m36:verify"]],"quarantine.drop":["operations",["m36:review"]],
 "integration.retry":["integrations",["m35:replay_request"]],"replay.ok":REPLAY,"replay.no":REPLAY,
 "conflicts.solve":RECORD,"transfers.freeze":TRANSFER,"transfers.fence":TRANSFER,"transfers.move":TRANSFER,
 "interruptions.back":INCIDENT,"interruptions.close":INCIDENT,
 "incidents.log":INCIDENT,"incidents.rec":INCIDENT,"incidents.close":["reliability",["m40:incident_verify"]],
 "recovery.ok":RECOVERY("recovery_authorize"),
 // Whoever authorizes recoveries may also refuse one that is only planned (RecoveryService.abort).
 "recovery.no":["reliability",["m40:recovery_operate","m40:recovery_authorize"]],"recovery.run":RECOVERY("recovery_operate"),
 "recovery.valid":RECOVERY("recovery_validate"),"recovery.open":RECOVERY("reopen_approve"),
 "delivery.again":REDRIVE,"delivery.call":REDRIVE,
 "provisioning.ok":["fleet",["m39:tenant_approve"]],"provisioning.no":["fleet",["m39:tenant_approve"]],"provisioning.install":["fleet",["m39:cell_operate"]],
 "rollout.all":ROLLOUT,"rollout.back":ROLLOUT,
 "backups.verify":["reliability",["m40:backup_verify"]],"apps.rotate":["integrations",["m35:app_review"]],"associations.end":["operations",["m36:associate"]],
 "health.inc":INCIDENT,"apps.ok":["integrations",["m35:app_review"]],"apps.revoke":["integrations",["m35:app_review"]],
 "partners.off":["integrations",["m35:partner_suspend"]],"partners.on":["integrations",["m35:partner_enable"]],
 // "form.": the right the working form of the page asks for, when a drawn button opens that form.
 "form.partners.create":["integrations",["m35:partner_create"]],"form.partners.ok":["integrations",["m35:partner_verify","m35:partner_enable"]],
 "form.apps.create":["integrations",["m35:app_request"]],"form.publications.rollback":["operations",["m29:supersede","m29:rollback"]],
 "form.mappings.create":["integrations",["m35:mapping_create"]],"form.mappings.new":["integrations",["m35:mapping_create"]],
 "form.mappings.test":["integrations",["m35:mapping_validate"]],"form.mappings.pub":["integrations",["m35:mapping_approve"]],
 "form.associations.create":["operations",["m36:associate"]],"form.quarantine.fix":["operations",["m36:review"]],
 "form.conflicts.solve":["offline",["m38:conflict_resolve"]],"form.transfers.create":["offline",["m38:transfer_propose"]],
 "form.recovery.create":RECOVERY("recovery_plan"),"form.recovery.run":RECOVERY("recovery_operate"),"form.provisioning.create":["fleet",["m39:tenant_request"]],"form.rollout.create":ROLLOUT,
 "pharmacy.close":["pharmacy",["pharmacy.admin_request.handle"]],
});
/** One status per step, "work.<register>.<step>": "role" only when the service said the right is missing; what is not known stays "check". */
export function workStatuses(exchange){
 return Object.fromEntries(Object.entries(WORK_RIGHTS).map(([step,[service,rights]])=>{
  const answer=exchange?.[service];
  if(answer?.ok&&Array.isArray(answer.permissions))return ["work."+step,rights.some(r=>answer.permissions.includes(r))?"available":"role"];
  return ["work."+step,answer?.status===403?"role":"check"];
 }));
}
/** May this person take the step, as far as the page knows? An unknown answer is left to the service. */
export const mayWork=(statuses,step)=>statuses?.["work."+step]!=="role";
