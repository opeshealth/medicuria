export type Locale = 'en' | 'fr';
export type Shell = 'workforce' | 'portal' | 'platform';

export interface WorkspaceEntry {
  id: string;
  href: string;
  en: string;
  fr: string;
}

export function selectLocale(value?: string | null): Locale {
  return value === 'fr' ? 'fr' : 'en';
}

export function allowedWorkspaces(_opts: {
  shell: Shell;
  grantedCapabilities: Set<string>;
  licensedModules: Set<string>;
}): WorkspaceEntry[] {
  return [];
}

export function workspaceLabel(locale: Locale, entry: WorkspaceEntry): string {
  return locale === 'fr' ? entry.fr : entry.en;
}

const MESSAGES: Record<Locale, Record<string, string>> = {
  en: {
    workforce: 'Workforce',
    portal: 'Patient portal',
    platform: 'Platform',
    skipToContent: 'Skip to content',
    noFacility: 'No facility selected',
    noConnection: 'Not connected',
    language: 'Language',
    navigation: 'Navigation',
    accessReason: 'Sign in with an authorized hospital account to open workspaces.',
    backToEntry: 'Back to sign in',
    mainContent: 'Main content',
    accessBlocked: 'Workspace access requires an active verified session.',
    serviceStatus: 'Service status',
    signInNeeded: 'Sign in required',
    noClinicalData: 'No clinical records are loaded without authorization.',
    tasksUnavailable: 'Tasks unavailable',
    pendingVerification: 'Pending verification',
    engineeringOnly: 'This preview shell does not disclose clinical data.',
    home: 'Home',
    tasks: 'Tasks',
    more: 'More',
  },
  fr: {
    workforce: 'Personnel',
    portal: 'Portail patient',
    platform: 'Plateforme',
    skipToContent: 'Aller au contenu',
    noFacility: 'Aucun établissement sélectionné',
    noConnection: 'Non connecté',
    language: 'Langue',
    navigation: 'Navigation',
    accessReason: 'Connectez-vous avec un compte hospitalier autorisé pour ouvrir les espaces.',
    backToEntry: 'Retour à la connexion',
    mainContent: 'Contenu principal',
    accessBlocked: 'L’accès à l’espace exige une session vérifiée active.',
    serviceStatus: 'État du service',
    signInNeeded: 'Connexion requise',
    noClinicalData: 'Aucune donnée clinique n’est chargée sans autorisation.',
    tasksUnavailable: 'Tâches indisponibles',
    pendingVerification: 'En attente de vérification',
    engineeringOnly: 'Cet aperçu ne divulgue aucune donnée clinique.',
    home: 'Accueil',
    tasks: 'Tâches',
    more: 'Plus',
  },
};

export function translate(locale: Locale, key: string): string {
  return MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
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

export function validateRegistrationDraft(draft: RegistrationDraft, todayIso: string): string[] {
  const issues: string[] = [];
  if (draft.name.length > 200 || /[\u0000-\u001f]/.test(draft.name)) issues.push('name_too_long');
  if (draft.birthInformation === 'known') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateOfBirth)) issues.push('invalid_date');
    else if (draft.dateOfBirth > todayIso) issues.push('future_birth');
    if (draft.estimatedAge.trim()) issues.push('conflicting_birth_fields');
  } else if (draft.birthInformation === 'estimated') {
    const n = Number(draft.estimatedAge);
    if (!Number.isInteger(n) || n < 0 || n > 130) issues.push('invalid_estimated_age');
    if (draft.dateOfBirth.trim()) issues.push('conflicting_birth_fields');
  }
  if (!draft.duplicateReviewCleared) issues.push('review_required');
  return issues;
}

export function registrationFieldStructure(locale: Locale) {
  return locale === 'fr'
    ? [
        { key: 'name', label: 'Nom complet', hint: 'Tel que déclaré par le patient ou son accompagnant.' },
        { key: 'birthInformation', label: 'Naissance', hint: 'Date connue, âge estimé ou inconnu.' },
        { key: 'contact', label: 'Coordonnées', hint: 'Téléphone ou personne à prévenir.' },
      ]
    : [
        { key: 'name', label: 'Full name', hint: 'As reported by the patient or accompanying person.' },
        { key: 'birthInformation', label: 'Birth information', hint: 'Known date, estimated age, or unknown.' },
        { key: 'contact', label: 'Contact details', hint: 'Telephone or next of kin.' },
      ];
}

export function registrationSubmissionLocked(flags: {
  authenticated: boolean;
  online: boolean;
  facilityScoped: boolean;
  reviewCurrent: boolean;
  serverReleaseVerified: boolean;
  clinicalSignoff: boolean;
}) {
  const ready =
    flags.authenticated &&
    flags.online &&
    flags.facilityScoped &&
    flags.reviewCurrent &&
    flags.serverReleaseVerified &&
    flags.clinicalSignoff;
  return {
    locked: !ready,
    reason: ready ? 'ready' : 'server_authorization_required',
  };
}

export function intakeNavigation(_shell: Shell, _grants: Set<string>, _online: boolean) {
  return { canEnter: false };
}

export function mobileRegistrationAccessibility(locale: Locale) {
  return locale === 'fr'
    ? {
        title: 'Inscription patient',
        alert: 'Vérifiez votre session avant toute inscription.',
        actionLabel: 'Enregistrer le patient',
      }
    : {
        title: 'Patient registration',
        alert: 'Verify your session before registering any patient.',
        actionLabel: 'Register patient',
      };
}

export function registrationIssueSummary(issues: string[], locale: Locale) {
  return {
    count: issues.length,
    heading:
      locale === 'fr'
        ? `${issues.length} point(s) à vérifier avant soumission.`
        : `${issues.length} item(s) require review before submission.`,
  };
}

export function duplicateStatus(code: string, locale: Locale) {
  return locale === 'fr'
    ? { status: code, instruction: 'Une vérification indépendante des doublons est obligatoire.' }
    : { status: code, instruction: 'Independent duplicate screening is required before creation.' };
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
  status: 'idle' | 'loading' | 'ready' | 'refresh-required' | 'closed' | 'error';
  case: TriageCaseRecord | null;
}

export interface TriageAuditRecord {
  revision: number;
  operation: string;
  occurredAt: string;
}

export function triageAction(action: string): { capability: string } {
  if (action === 'ASSESSMENT_ATTEST') return { capability: 'triage:sign' };
  return { capability: 'triage:write' };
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
    this.view = { status: 'closed', case: null };
    for (const fn of this.listeners) fn(this.view);
  }

  async refresh(): Promise<void> {
    for (const fn of this.listeners) fn(this.view);
  }

  async command(_commandId: string, _action: string): Promise<void> {
    throw new Error('triage_session_closed');
  }

  close(): void {
    this.view = { status: 'closed', case: null };
  }
}

export class TriageAuditPager {
  private next: number | null = null;
  constructor(private readonly _session: TriageCaseSession) {}
  snapshot() {
    return { nextAfterRevision: this.next };
  }
  async loadNext(): Promise<readonly TriageAuditRecord[]> {
    this.next = null;
    return [];
  }
  clear(): void {
    this.next = null;
  }
  dispose(): void {
    this.next = null;
  }
}
