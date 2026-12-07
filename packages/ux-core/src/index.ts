export * from './tokens';

export type Locale = 'en' | 'fr';
export type Shell = 'workforce' | 'portal' | 'platform';

export interface WorkspaceEntry {
  id: string;
  href: string;
  labelEn: string;
  labelFr: string;
  shell: Shell;
}

const SHELL_STRINGS: Record<Locale, Record<string, string>> = {
  en: {
    skipToContent: 'Skip to main content',
    workforce: 'Workforce',
    portal: 'Patient Portal',
    platform: 'Platform',
    noFacility: 'No facility selected',
    noConnection: 'Offline',
    language: 'Language',
    navigation: 'Navigation',
    accessReason: 'Verified hospital sign-in is required to open clinical workspaces.',
    backToEntry: 'Back to entry',
    mainContent: 'Main content',
    accessBlocked: 'Access to protected workspaces requires an authenticated session.',
    serviceStatus: 'Service status',
    signInNeeded: 'Sign in required',
    noClinicalData: 'No clinical records are loaded in this shell.',
    tasksUnavailable: 'Workspace tasks unavailable',
    pendingVerification: 'Pending verification',
    engineeringOnly: 'Sign in through the facility gateway to access active workspaces.',
    home: 'Home',
    tasks: 'Tasks',
    more: 'More',
  },
  fr: {
    skipToContent: 'Aller au contenu principal',
    workforce: 'Personnel',
    portal: 'Portail patient',
    platform: 'Plateforme',
    noFacility: 'Aucun établissement sélectionné',
    noConnection: 'Hors ligne',
    language: 'Langue',
    navigation: 'Navigation',
    accessReason: 'Une connexion hospitalière vérifiée est requise pour ouvrir les espaces cliniques.',
    backToEntry: 'Retour à l’accueil',
    mainContent: 'Contenu principal',
    accessBlocked: 'L’accès aux espaces protégés nécessite une session authentifiée.',
    serviceStatus: 'État du service',
    signInNeeded: 'Connexion requise',
    noClinicalData: 'Aucun dossier clinique n’est chargé dans cet écran.',
    tasksUnavailable: 'Tâches indisponibles',
    pendingVerification: 'En attente de vérification',
    engineeringOnly: 'Connectez-vous via le portail de l’établissement pour accéder aux espaces actifs.',
    home: 'Accueil',
    tasks: 'Tâches',
    more: 'Plus',
  },
};

export function selectLocale(value?: string | null): Locale {
  return value === 'fr' ? 'fr' : 'en';
}

export function translate(locale: Locale, key: string): string {
  return SHELL_STRINGS[locale]?.[key] ?? SHELL_STRINGS.en[key] ?? key;
}

export function allowedWorkspaces(_opts: {
  shell: Shell;
  grantedCapabilities: Set<string>;
  licensedModules: Set<string>;
}): WorkspaceEntry[] {
  return [];
}

export function workspaceLabel(locale: Locale, entry: WorkspaceEntry): string {
  return locale === 'fr' ? entry.labelFr : entry.labelEn;
}

export interface RegistrationDraft {
  name: string;
  birthInformation: 'known' | 'estimated' | 'unknown';
  dateOfBirth: string;
  estimatedAge: string;
  language: Locale;
  duplicateReviewCleared: boolean;
}

export function blankRegistrationDraft(locale: Locale = 'en'): RegistrationDraft {
  return {
    name: '',
    birthInformation: 'unknown',
    dateOfBirth: '',
    estimatedAge: '',
    language: locale,
    duplicateReviewCleared: false,
  };
}

export function duplicateStatus(
  state: 'NOT_CHECKED' | 'CLEAR' | 'POSSIBLE_MATCH' | string,
  locale: Locale = 'en',
): { status: string; instruction: string } {
  if (state === 'CLEAR') {
    return locale === 'fr'
      ? { status: 'Aucun doublon détecté', instruction: 'La vérification des doublons a été complétée.' }
      : { status: 'No duplicate found', instruction: 'Duplicate verification has been completed.' };
  }
  return locale === 'fr'
    ? {
        status: 'Non vérifié',
        instruction: 'Une vérification indépendante des doublons sur le serveur est requise avant toute inscription.',
      }
    : {
        status: 'Not checked',
        instruction: 'Independent server duplicate verification is required before registration.',
      };
}

export function registrationSubmissionLocked(flags: {
  authenticated: boolean;
  online: boolean;
  facilityScoped: boolean;
  reviewCurrent: boolean;
  serverReleaseVerified: boolean;
  clinicalSignoff: boolean;
}): { locked: boolean; reason: string } {
  if (!flags.authenticated) return { locked: true, reason: 'authentication_required' };
  if (!flags.online) return { locked: true, reason: 'offline' };
  if (!flags.facilityScoped) return { locked: true, reason: 'facility_scope_required' };
  if (!flags.reviewCurrent) return { locked: true, reason: 'duplicate_review_required' };
  if (!flags.serverReleaseVerified) return { locked: true, reason: 'server_release_unverified' };
  if (!flags.clinicalSignoff) return { locked: true, reason: 'clinical_signoff_required' };
  return { locked: false, reason: 'ok' };
}

export function validateRegistrationDraft(draft: RegistrationDraft, todayIso: string): string[] {
  const issues: string[] = [];
  if (draft.name.length > 200 || /[\x00-\x1f\x7f]/.test(draft.name)) {
    issues.push('name_too_long');
  }
  const hasDob = Boolean(draft.dateOfBirth.trim());
  const hasAge = Boolean(draft.estimatedAge.trim());
  if (hasDob && hasAge) {
    issues.push('conflicting_birth_fields');
  }
  if (draft.birthInformation === 'known' && hasDob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateOfBirth) || Number.isNaN(Date.parse(draft.dateOfBirth))) {
      issues.push('invalid_date');
    } else if (draft.dateOfBirth > todayIso) {
      issues.push('future_birth');
    }
  }
  if (draft.birthInformation === 'estimated' && hasAge) {
    const n = Number(draft.estimatedAge);
    if (!Number.isInteger(n) || n < 0 || n > 130) {
      issues.push('invalid_estimated_age');
    }
  }
  if (!draft.duplicateReviewCleared) {
    issues.push('review_required');
  }
  return issues;
}

export interface TriageAuditRecord {
  revision: number;
  operation: string;
  occurredAt: string;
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

export interface CaseSessionView {
  status: 'closed' | 'loading' | 'ready' | 'refresh-required' | 'unavailable';
  case: TriageCaseRecord | null;
}

export function triageAction(action: string): { action: string; capability: string } {
  const capabilities: Record<string, string> = {
    ASSESSMENT_ATTEST: 'triage:sign',
    QUEUE_CALL: 'triage:queue',
    QUEUE_RECALL: 'triage:queue',
    QUEUE_PAUSE: 'triage:queue',
    QUEUE_RESUME: 'triage:queue',
    REASSESSMENT_REQUESTED: 'triage:assess',
    HANDOVER_REQUEST: 'triage:handover',
  };
  return { action, capability: capabilities[action] ?? 'triage:write' };
}

export class TriageCaseSession {
  private view: CaseSessionView = { status: 'closed', case: null };
  private listeners = new Set<(v: CaseSessionView) => void>();

  snapshot(): CaseSessionView {
    return this.view;
  }

  subscribe(fn: (v: CaseSessionView) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  async open(_patientId: string, _caseId: string): Promise<void> {
    this.emit({ status: 'unavailable', case: null });
  }

  async refresh(): Promise<void> {
    this.emit({ ...this.view });
  }

  async command(_commandId: string, _action: string): Promise<void> {
    throw new Error('triage_session_unavailable');
  }

  async loadAudit(_afterRevision: number | null): Promise<{ items: TriageAuditRecord[]; nextAfterRevision: number | null }> {
    return { items: [], nextAfterRevision: null };
  }

  close(): void {
    this.emit({ status: 'closed', case: null });
  }

  private emit(next: CaseSessionView): void {
    this.view = next;
    for (const fn of this.listeners) fn(next);
  }
}

export class TriageAuditPager {
  private nextAfterRevision: number | null = null;
  private items: TriageAuditRecord[] = [];
  private disposed = false;

  constructor(private readonly session: TriageCaseSession) {}

  snapshot(): { nextAfterRevision: number | null } {
    return { nextAfterRevision: this.nextAfterRevision };
  }

  async loadNext(): Promise<readonly TriageAuditRecord[]> {
    if (this.disposed) return this.items;
    const page = await this.session.loadAudit(this.nextAfterRevision);
    this.items = [...this.items, ...page.items];
    this.nextAfterRevision = page.nextAfterRevision;
    return this.items;
  }

  clear(): void {
    this.items = [];
    this.nextAfterRevision = null;
  }

  dispose(): void {
    this.disposed = true;
  }
}
