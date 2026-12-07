import { describe, expect, it } from 'vitest';
import {
  allowedWorkspaces,
  blankRegistrationDraft,
  duplicateStatus,
  registrationSubmissionLocked,
  selectLocale,
  translate,
  validateRegistrationDraft,
  workspaceLabel,
  type WorkspaceEntry,
} from '../src/index';

describe('ux-core localization & workspace helpers', () => {
  it('selects supported locales and falls back safely to English', () => {
    expect(selectLocale('fr')).toBe('fr');
    expect(selectLocale('en')).toBe('en');
    expect(selectLocale(null)).toBe('en');
    expect(selectLocale(undefined)).toBe('en');
    expect(selectLocale('de')).toBe('en');
  });

  it('translates known keys in EN/FR and falls back to the key for unknown strings', () => {
    expect(translate('en', 'workforce')).toBe('Workforce');
    expect(translate('fr', 'workforce')).toBe('Personnel');
    expect(translate('fr', 'nonexistent_key')).toBe('nonexistent_key');
  });

  it('resolves workspace labels per locale and keeps allowedWorkspaces fail-closed', () => {
    const entry: WorkspaceEntry = {
      id: 'M05',
      href: '/workforce/clinical',
      labelEn: 'Clinical Chart',
      labelFr: 'Dossier clinique',
      shell: 'workforce',
    };
    expect(workspaceLabel('en', entry)).toBe('Clinical Chart');
    expect(workspaceLabel('fr', entry)).toBe('Dossier clinique');
    expect(
      allowedWorkspaces({
        shell: 'workforce',
        grantedCapabilities: new Set(['clinical:read']),
        licensedModules: new Set(['M05']),
      }),
    ).toEqual([]);
  });
});

describe('ux-core patient registration drafts & submission gates', () => {
  it('creates an unverified blank registration draft', () => {
    expect(blankRegistrationDraft()).toEqual({
      name: '',
      birthInformation: 'unknown',
      dateOfBirth: '',
      estimatedAge: '',
      language: 'en',
      duplicateReviewCleared: false,
    });
    expect(blankRegistrationDraft('fr').language).toBe('fr');
  });

  it('reports duplicate verification status clearly in EN and FR', () => {
    expect(duplicateStatus('CLEAR', 'en').status).toBe('No duplicate found');
    expect(duplicateStatus('CLEAR', 'fr').status).toBe('Aucun doublon détecté');
    expect(duplicateStatus('NOT_CHECKED', 'en').status).toBe('Not checked');
    expect(duplicateStatus('POSSIBLE_MATCH', 'fr').status).toBe('Non vérifié');
  });

  it('enforces every submission gate in priority order before unlocking', () => {
    const unlocked = {
      authenticated: true,
      online: true,
      facilityScoped: true,
      reviewCurrent: true,
      serverReleaseVerified: true,
      clinicalSignoff: true,
    };

    expect(registrationSubmissionLocked(unlocked)).toEqual({ locked: false, reason: 'ok' });
    expect(registrationSubmissionLocked({ ...unlocked, authenticated: false })).toEqual({
      locked: true,
      reason: 'authentication_required',
    });
    expect(registrationSubmissionLocked({ ...unlocked, online: false })).toEqual({
      locked: true,
      reason: 'offline',
    });
    expect(registrationSubmissionLocked({ ...unlocked, facilityScoped: false })).toEqual({
      locked: true,
      reason: 'facility_scope_required',
    });
    expect(registrationSubmissionLocked({ ...unlocked, reviewCurrent: false })).toEqual({
      locked: true,
      reason: 'duplicate_review_required',
    });
    expect(registrationSubmissionLocked({ ...unlocked, serverReleaseVerified: false })).toEqual({
      locked: true,
      reason: 'server_release_unverified',
    });
    expect(registrationSubmissionLocked({ ...unlocked, clinicalSignoff: false })).toEqual({
      locked: true,
      reason: 'clinical_signoff_required',
    });
  });

  it('validates registration drafts for name bounds, birth consistency, dates, ages, and duplicate review', () => {
    const today = '2026-12-07';

    expect(
      validateRegistrationDraft(
        {
          name: 'Amina Diallo',
          birthInformation: 'known',
          dateOfBirth: '1992-04-18',
          estimatedAge: '',
          language: 'fr',
          duplicateReviewCleared: true,
        },
        today,
      ),
    ).toEqual([]);

    expect(
      validateRegistrationDraft(
        {
          name: 'A'.repeat(201),
          birthInformation: 'known',
          dateOfBirth: '2027-01-01',
          estimatedAge: '30',
          language: 'en',
          duplicateReviewCleared: false,
        },
        today,
      ),
    ).toEqual(['name_too_long', 'conflicting_birth_fields', 'future_birth', 'review_required']);

    expect(
      validateRegistrationDraft(
        {
          name: 'Bad\x00Name',
          birthInformation: 'known',
          dateOfBirth: '2026-99-99',
          estimatedAge: '',
          language: 'en',
          duplicateReviewCleared: true,
        },
        today,
      ),
    ).toEqual(['name_too_long', 'invalid_date']);

    expect(
      validateRegistrationDraft(
        {
          name: 'Elder Patient',
          birthInformation: 'estimated',
          dateOfBirth: '',
          estimatedAge: '131',
          language: 'en',
          duplicateReviewCleared: true,
        },
        today,
      ),
    ).toEqual(['invalid_estimated_age']);

    expect(
      validateRegistrationDraft(
        {
          name: 'Newborn',
          birthInformation: 'estimated',
          dateOfBirth: '',
          estimatedAge: '0',
          language: 'en',
          duplicateReviewCleared: true,
        },
        today,
      ),
    ).toEqual([]);
  });
});
