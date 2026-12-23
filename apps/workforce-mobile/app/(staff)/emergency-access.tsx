/**
 * Emergency (break-glass) access to one patient (web G-S09). The grant is made and enforced by the identity service, which the phone
 * cannot reach through the mobile gateway; this screen states the rules and opens the web request page. Nothing here grants access.
 */
import React from 'react';
import { Linking } from 'react-native';
import { AppText, Button, Card, CriticalAlert, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { MEDICURIA } from '../../src/medicuria/config';
import { emergencyAccessRequestPage } from '../../src/breakGlass/webPage';
import { P, useCan } from '../../src/medicuria/permissions';

const TEXT = {
  en: {
    title: 'Emergency access',
    warn: 'Every emergency access is recorded and reviewed by another person.',
    warnDetail: 'Use it only for a patient you must treat now and cannot otherwise open. Access is for that one patient and ends by itself after the time your hospital has set, cannot be extended, and never adds a power you do not already hold.',
    body: 'Emergency access is requested on the Medicuria web page: choose a reason, write why, confirm your identity again, then see when it ends. The hospital server decides whether you may ask.',
    open: 'Open emergency access request',
    missing: 'The sign-in address is not set in this app. Ask the IT administrator.',
    noRights: 'Your role does not include emergency patient access.',
  },
  fr: {
    title: 'Accès d’urgence',
    warn: 'Chaque accès d’urgence est enregistré et revu par une autre personne.',
    warnDetail: 'À utiliser seulement pour un patient que vous devez soigner maintenant et que vous ne pouvez pas ouvrir autrement. L’accès vaut pour ce seul patient et se termine de lui-même après la durée fixée par votre hôpital, ne peut pas être prolongé et n’ajoute aucun droit que vous n’avez pas déjà.',
    body: 'L’accès d’urgence se demande sur la page web Medicuria : choisissez un motif, expliquez pourquoi, confirmez de nouveau votre identité, puis voyez l’heure de fin. Le serveur de l’hôpital décide si vous pouvez le demander.',
    open: 'Ouvrir la demande d’accès d’urgence',
    missing: 'L’adresse de connexion n’est pas configurée dans cette application. Contactez l’administrateur informatique.',
    noRights: 'Votre rôle ne comprend pas l’accès d’urgence aux patients.',
  },
} as const;

export default function EmergencyAccessScreen() {
  const { language, palette } = useA11y();
  const x = TEXT[language === 'fr' ? 'fr' : 'en'];
  const url = emergencyAccessRequestPage(MEDICURIA.issuer);
  const allowed = useCan(P.emergencyPatientAccess);
  return (
    <Screen accessibilityLabel={x.title}>
      <AppText variant="title" accessibilityRole="header">{x.title}</AppText>
      <CriticalAlert headline={x.warn} detail={x.warnDetail} />
      <Card>
        <AppText variant="secondary">{x.body}</AppText>
        {!allowed
          ? <AppText variant="secondary" color={palette.slate}>{x.noRights}</AppText>
          : url
          ? <Button label={x.open} onPress={() => { void Linking.openURL(url); }} />
          : <AppText variant="secondary" color={palette.danger} accessibilityRole="alert">{x.missing}</AppText>}
      </Card>
    </Screen>
  );
}
