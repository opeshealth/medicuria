/**
 * Language choice, workspace names and the registration draft: a draft is never ready to send because of the screen alone.
 * Needs the installed npm packages (vitest); no browser or database.
 */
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
    expect(translate('en', 'workforce')).toBe('Clinical workforce');
    expect(translate('fr', 'workforce')).toBe('Équipe soignante');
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
    expect(blankRegistrationDraft('en')).toEqual({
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
    // Only the existence of a review is disclosed, never candidates; no state ever allows submission from the browser.
    expect(duplicateStatus('NOT_CHECKED', 'en')).toEqual({
      status: 'Check not completed',
      instruction: 'Ask an authorized reviewer to check the record',
      action: 'REQUEST_REVIEW',
      canSubmit: false,
    });
    expect(duplicateStatus('NOT_CHECKED', 'fr').status).toBe('Vérification non effectuée');
    expect(duplicateStatus('REVIEW_PENDING', 'en').action).toBe('WAIT');
    expect(duplicateStatus('RESOLVED_SERVER_SIDE', 'fr').status).toBe('Révision enregistrée');
    for (const state of ['NOT_CHECKED', 'REVIEW_REQUIRED', 'REVIEW_PENDING', 'RESOLVED_SERVER_SIDE', 'UNKNOWN'] as const) {
      expect(duplicateStatus(state, 'en').canSubmit).toBe(false);
      expect(duplicateStatus(state, 'fr').canSubmit).toBe(false);
    }
  });

  it('never unlocks submission from local UI conditions and names why it stays locked', () => {
    // P02-B0035: local UI conditions NEVER authorize a patient submission; only the server decides.
    const verified = {
      authenticated: true,
      online: true,
      facilityScoped: true,
      reviewCurrent: true,
      serverReleaseVerified: true,
      clinicalSignoff: true,
    };

    expect(registrationSubmissionLocked(verified)).toEqual({ locked: true, reason: 'CLINICAL_RELEASE_NOT_APPROVED' });
    for (const key of ['authenticated', 'online', 'facilityScoped', 'reviewCurrent', 'serverReleaseVerified'] as const) {
      expect(registrationSubmissionLocked({ ...verified, [key]: false })).toEqual({ locked: true, reason: 'ACCESS_NOT_VERIFIED' });
    }
    expect(registrationSubmissionLocked({ ...verified, clinicalSignoff: false })).toEqual({
      locked: true,
      reason: 'CLINICAL_RELEASE_NOT_APPROVED',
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
    ).toEqual(['name_too_long', 'future_birth', 'conflicting_birth_fields', 'review_required']);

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
