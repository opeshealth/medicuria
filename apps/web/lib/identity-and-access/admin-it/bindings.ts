/**
 * The one list of what each drawn register of drawing 15 reads and which of its steps reach a service today. Each register is written in the
 * bindings/ folder, one file per page or service; this file only puts them together, so everything outside imports from here.
 *
 * Every list is read from an existing same-origin proxy; nothing is invented. A register with no entry has no list to read and says "Not
 * connected" with the reason. The service, not these files, decides who may do what.
 */
import type {Binding} from "./bindings/shared";
import {ACCOUNTS,ONBOARDING} from "./bindings/staff-accounts";
import {ROLES} from "./bindings/roles";
import {PRIVILEGES} from "./bindings/privileges";
import {ERASURE,CONSENTS,DISCLOSURES,PRIVACY} from "./bindings/privacy";
import {withSteps,stepped} from "./bindings/with-steps";
import {REVIEWS,reviewForm} from "./bindings/reviews";
import {SESSIONS} from "./bindings/sessions";
import {EMERGENCY} from "./bindings/emergency";
import {REQUESTS} from "./bindings/access-requests";
import {FACILITY} from "./bindings/facility";
import {LOCATIONS} from "./bindings/locations";
import {SERVICES} from "./bindings/services";
import {PUBLICATIONS} from "./bindings/publications";
import {AUDIT,EXPORTS,RETENTION,PROVENANCE} from "./bindings/audit";
import {DEVICES,ENROLMENTS,ASSOCIATIONS,QUARANTINE} from "./bindings/devices";
import {PARTNERS,APPS,MESSAGES,MAPPINGS,REPLAY} from "./bindings/integrations";
import {SYNC,CONFLICTS,TRANSFERS} from "./bindings/offline";
import {HEALTH,INCIDENTS,BACKUPS,RECOVERY,INTERRUPTIONS} from "./bindings/reliability";
import {FLEET,PROVISIONING,ROLLOUT} from "./bindings/fleet";
import {COMPETENCY,TERMS,FORMULARY,RULES,VALIDATIONS} from "./bindings/clinical-content";
import {TEMPLATES} from "./bindings/templates";
import {MESSAGE_ROUTES,DELIVERY} from "./bindings/messages";
import type {Bi} from "./spec-types.ts";

const RAW_BINDINGS:Record<string,Binding>={
 accounts:ACCOUNTS,
 onboarding:ONBOARDING,
 roles:ROLES,
 privileges:PRIVILEGES,
 erasure:ERASURE,
 reviews:withSteps("reviews",REVIEWS,{start:true,load:reviewForm,subject:r=>r.actor_id,steps:{keep:{}},
   why:["Start a review records a new review; Keep the access records the reviewer’s decision with a reason, never by the person reviewed. Removing an access works at once.",
    "Lancer une revue enregistre une nouvelle revue ; Maintenir l’accès enregistre la décision du réviseur avec un motif, jamais par la personne revue. Retirer un accès agit tout de suite."]}),
 sessions:SESSIONS,
 emergency:withSteps("emergency",EMERGENCY,{subject:r=>r.actor_id,steps:{close:{}},
   why:["Justified and Not justified are the break-glass review; Close after follow-up is recorded with a reason, never by the person who used the access.",
    "Justifié et Injustifié sont la revue de l’accès d’urgence ; Clore après suivi s’enregistre avec un motif, jamais par la personne qui a utilisé l’accès."]}),
 requests:REQUESTS,
 facility:FACILITY,
 locations:LOCATIONS,
 services:SERVICES,
 publications:PUBLICATIONS,
 audit:AUDIT,
 exports:EXPORTS,
 retention:RETENTION,
 consents:CONSENTS,
 disclosures:DISCLOSURES,
 privacy:PRIVACY,
 devices:withSteps("devices",DEVICES,{steps:{fix:{values:["did"]},diag:{values:["queue","drift","err"]}},
   why:["Take out of use retires a device in the device service. Record repair and Run diagnostics are recorded on the device’s record with what was done and found.",
    "Retirer met l’appareil hors service dans le service des appareils. Noter la réparation et Diagnostic s’enregistrent sur la fiche de l’appareil avec ce qui a été fait et constaté."]}),
 enrolments:ENROLMENTS,
 associations:ASSOCIATIONS,
 quarantine:QUARANTINE,
 partners:PARTNERS,
 apps:APPS,
 integration:withSteps("integration",MESSAGES,
  {steps:{hold:{}},
   why:["Put aside is recorded on the message with a reason. Sending again is done from the integration replay screen, which checks for duplicates.",
    "Mettre de côté s’enregistre sur le message avec un motif. Le renvoi se fait depuis l’écran de rejeu, qui contrôle les doublons."]}),
 mappings:MAPPINGS,
 replay:REPLAY,
 sync:SYNC,
 conflicts:CONFLICTS,
 transfers:TRANSFERS,
 health:HEALTH,
 incidents:INCIDENTS,
 backups:BACKUPS,
 recovery:RECOVERY,
 fleet:withSteps("fleet",FLEET,{steps:{qual:{values:["ev"]},move:{values:["to"]},done:{}},
   why:["Record qualification, Plan a migration (with where it goes) and Migration done are recorded on the site’s record; a second person confirms the migration when the hospital switches that setting on.",
    "Qualifier la cellule, Planifier une migration (avec sa destination) et Migration terminée s’enregistrent sur la fiche du site ; une seconde personne confirme la migration quand l’hôpital active ce paramètre."]}),
 provisioning:PROVISIONING,
 rollout:ROLLOUT,
 competency:COMPETENCY,
 terms:TERMS,
 formulary:FORMULARY,
 rules:RULES,
 validations:VALIDATIONS,
 templates:TEMPLATES,
 messages:MESSAGE_ROUTES,
 delivery:DELIVERY,
 provenance:PROVENANCE,
 interruptions:INTERRUPTIONS
};

/** Every register, with the drawn steps its service does not take recorded through the drawn-steps service (V1241). */
export const BINDINGS:Record<string,Binding>=Object.fromEntries(Object.entries(RAW_BINDINGS).map(([k,b])=>[k,stepped.has(b)?b:withSteps(k,b)]));

/** Registers with no list to read yet, and why (shown on the page). */
export const UNCONNECTED:Record<string,Bi>={
};

/* Everything outside this folder keeps importing from here. */
export {fromStatus,fromKind,stateOf} from "./bindings/shared";
export type {ActResult,Binding,Ctx,Kind,ReadResult,Values,Wire} from "./bindings/shared";
