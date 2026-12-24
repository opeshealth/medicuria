/**
 * Patient registration preview (port of apps/staff-mobile/RegistrationPreview.tsx, P02-B0032), restyled with the staff console kit.
 * Source-only and locked: no editable patient data before a trusted session and an approved server workflow. Nothing here can be
 * typed or saved; the action stays disabled and says why. Text comes from packages/ux-core, as in the original.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, radius, space } from '../../src/theme';
import { KHeading, KMessage, KPanel, KScreen, useKit } from '../../src/console/kit';
import { duplicateStatus } from '../../../../packages/ux-core/src/registration-duplicate-status.ts';
import { registrationActionPresentation } from '../../../../packages/ux-core/src/registration-accessible-actions.ts';
import { intakeA11ySummary } from '../../../../packages/ux-core/src/registration-a11y-summary.ts';
import { accessibleLockedStatus } from '../../../../packages/ux-core/src/accessible-locked-status.ts';
import { lockedRegistrationJourney } from '../../../../packages/ux-core/src/locked-registration-journey.ts';
import { registrationReleasePresentation } from '../../../../packages/ux-core/src/registration-release-presentation.ts';

export default function RegistrationPreview() {
  const { language } = useA11y();
  const locale = language === 'fr' ? 'fr' : 'en';
  const fr = locale === 'fr';
  const k = useKit(true);
  const review = duplicateStatus('NOT_CHECKED', locale);
  const release = accessibleLockedStatus(locale, 'CLINICAL_RELEASE_LOCKED');
  const releaseState = registrationReleasePresentation(locale, 'clinical');
  const action = registrationActionPresentation(locale, false, false);
  const summary = intakeA11ySummary(locale, ['ACCESS', 'FACILITY', 'REVIEW', 'OFFLINE']);
  const title = fr ? 'Enregistrement du patient' : 'Patient registration';
  return (
    <KScreen dark label={fr ? 'Enregistrement bloqué' : 'Registration locked'}>
      <KHeading k={k} eyebrow={fr ? 'Aperçu' : 'Preview'} title={title} />
      <KPanel k={k}>
        <AppText color={k.text}>{fr ? 'La vérification du personnel, du site et des doublons est nécessaire avant toute saisie.' : 'Staff, facility and duplicate-review verification are required before intake.'}</AppText>
        <View nativeID={release.id}><KMessage k={k} error text={release.message} /></View>
        <AppText weight="semibold" color={k.text}>{releaseState.title}: {releaseState.reason}</AppText>
        <View nativeID="intake-status"><KMessage k={k} error text={review.status + ': ' + review.instruction} /></View>
      </KPanel>
      <KPanel k={k}>
        {lockedRegistrationJourney(locale).map((step) => <AppText key={step.id} color={k.muted}>{step.label}: {fr ? 'Indisponible' : 'Unavailable'}</AppText>)}
        {summary.items.map((issue) => <AppText key={issue.code} color={k.muted}>{issue.message}</AppText>)}
      </KPanel>
      <Pressable disabled focusable={false} accessibilityRole="button" accessibilityState={{ disabled: true }} accessibilityLabel={`${action.buttonLabel}. ${action.reason}`}
        style={{ minHeight: minTarget, borderRadius: radius.lg, borderWidth: 1, borderColor: k.border, backgroundColor: k.panel, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(4), opacity: 0.6 }}>
        <AppText weight="bold" color={k.muted}>{action.buttonLabel}</AppText>
      </Pressable>
      <AppText weight="semibold" color={k.text}>{fr ? 'Aucune donnée patient ne peut être saisie ou enregistrée.' : 'Patient data entry and saving are disabled.'}</AppText>
    </KScreen>
  );
}
