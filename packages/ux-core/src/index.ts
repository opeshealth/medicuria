// Entry of the package shared by the web and phone apps: colours and sizes, menus, language, patient context and the triage client.
// Everything the apps use from this package is exported here.
export * from './tokens';
export * from './navigation';
export * from './patient-context';
export * from './locale';
export * from './navigation-gates';
export * from './patient-transition';
export * from './route-boundary';
export * from './patient-switch-coordinator';
export * from './canonical-route';
export * from './mobile-navigation';
export * from './sync-receipt';

export * from './sidebar-hierarchy';
export * from './action-layout';
export * from './clinical-field-policy';
export * from './clinical-api-client';
export * from './patient-http-ports';
export * from './server-session-lease';
export * from './clinical-ui-status';

export * from './sensitive-state-clear';
export * from './mobile-session-gate';
export * from './clinical-nav-safe';
export * from './patient-request-fence';
export * from './offline-action-policy';
export * from './verified-cell-endpoint';
export * from './scoped-clinical-store';
export * from './patient-read-pipeline';
export * from './mobile-shell-tabs';

export * from './registration-draft';
export * from './registration-intake-gate';
export * from './registration-privacy';
export * from './registration-draft-session';
export * from './registration-error-copy';
export * from './registration-native-model';

export * from './registration-field-structure';
export * from './registration-navigation';
export * from './registration-release-lock';
export * from './registration-mobile-a11y';
export * from './registration-duplicate-status';
export * from './registration-context-fence';
export * from './registration-accessible-actions';

export * from './registration-route-guard';
export * from './registration-a11y-summary';
export * from './registration-mobile-lifecycle';
export * from './private-return-route';
export * from './patient-proxy-context';
export * from './mobile-visibility-fence';
export * from './accessible-locked-status';

export * from './safe-staff-route-intent';
export * from './foreground-reauthorization';
export * from './privacy-notification';
export * from './locked-registration-journey';
export * from './locked-navigation-accessibility';

export * from './native-text-safety';
export * from './facility-switch-barrier';
export * from './proxy-relationship-fence';
export * from './safe-clinical-route-root';
export * from './registration-release-presentation';

export * from './native-dynamic-type';
export * from './mobile-privacy-latch';
export * from './mobile-scope-disclosure';
export * from './native-locked-navigation';
export * from './native-return-context';
export * from './native-locked-announcement';
export * from './native-foreground-epoch';
export * from './native-offline-action-fence';
export * from './native-privacy-curtain';
export * from './native-access-status';
export * from './native-staff-scope';
export * from './native-proxy-grant-status';
export * from './native-privacy-announcement';
export * from './native-deep-link-gate';
export * from './native-scope-transition';
export * from './native-response-epoch';
export * from './native-critical-field';
export * from './native-offline-write-queue';

export * from './native-more-policy';

export * from './triage-client';
export * from './triage-case-session';
export * from './triage-worklist-session';
export * from './triage-audit-pager';
export * from './triage-staff-workflow';
export * from './triage-arrival-session';
export * from './triage-mutation-recovery';
export * from './triage-authorized-tasks';
export * from './triage-observation-desk';
export * from './triage-queue-desk';
export * from './triage-handover-desk';
export * from './triage-escalation-desk';
export * from './triage-safety-desk';
export * from './triage-priority-desk';
export * from './triage-arrival-evidence-desk';
export * from './triage-bounded-worklist';
export * from './triage-audit-review';
export * from './triage-workspace-model';
export * from './triage-native-privacy-session';
export * from './triage-audit-receipt-check';
export * from './triage-sensitive-confirmation';
export * from './triage-audit-search';
export * from './triage-staff-read-filters';
export * from './triage-secured-command-journey';
export * from './triage-action-presentation';
export * from './triage-clinical-staff-session';

export * from "./longitudinal-client";

// Kept from 4f3948906 (types only; every function and class above comes from the real modules, which the mobile apps use).
export interface WorkspaceEntry {
  id: string;
  href: string;
  labelEn: string;
  labelFr: string;
  shell: import('./navigation').Shell;
}

export interface TriageCaseRecord {
  stage: string;
  arrivedAt: string;
  station?: string | null;
  assignee?: string | null;
  revision: number;
  safetyHold?: boolean;
  paused?: boolean;
}
