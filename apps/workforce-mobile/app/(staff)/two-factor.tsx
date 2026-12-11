/**
 * Two-step sign-in and password reset for staff. Medicuria manages both on its sign-in service (web page "MFA and account recovery");
 * the app explains this and opens that page instead of offering controls that cannot work here.
 */
import React from 'react';
import { Linking } from 'react-native';
import { AppText, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { useT } from '../../src/i18n/g9';
import { MEDICURIA } from '../../src/medicuria/config';
import { signInSecurityPage } from '../../src/security/twoFactor';

const TEXT = {
  en: {
    body: 'Two-step sign-in, recovery codes and password reset are managed on the Medicuria sign-in page, so they stay the same on the web and on this phone.',
    open: 'Open sign-in security page',
    missing: 'The sign-in address is not set in this app. Ask the IT administrator.',
  },
  fr: {
    body: 'La connexion en deux étapes, les codes de secours et la réinitialisation du mot de passe se gèrent sur la page de connexion Medicuria, pour rester identiques sur le web et sur ce téléphone.',
    open: 'Ouvrir la page de sécurité de connexion',
    missing: 'L’adresse de connexion n’est pas configurée dans cette application. Contactez l’administrateur informatique.',
  },
} as const;

export default function TwoFactorScreen() {
  const t = useT();
  const { language, palette } = useA11y();
  const x = TEXT[language === 'fr' ? 'fr' : 'en'];
  const url = signInSecurityPage(MEDICURIA.issuer);
  return (
    <Screen accessibilityLabel={t.twoStepTitle}>
      <AppText variant="title" accessibilityRole="header">{t.twoStepTitle}</AppText>
      <Card>
        <AppText variant="secondary">{x.body}</AppText>
        {url
          ? <Button label={x.open} onPress={() => { void Linking.openURL(url); }} />
          : <AppText variant="secondary" color={palette.danger} accessibilityRole="alert">{x.missing}</AppText>}
      </Card>
    </Screen>
  );
}
