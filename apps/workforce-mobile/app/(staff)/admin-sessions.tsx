/**
 * IT admin: user sessions, access revocation, locked accounts and emergency access review (web M33-S05/S06/S07). These are served by the
 * identity service through the web server, not by the mobile gateway, so the phone opens the web pages where reason and confirmation apply.
 */
import React from 'react';
import { Linking } from 'react-native';
import { AppText, Card, ListRow, RowAction, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { MEDICURIA } from '../../src/medicuria/config';
import { P, useCan } from '../../src/medicuria/permissions';
import { accessAdminPage, type AccessAdminPage } from '../../src/accessAdmin/webPage';

const TEXT = {
  en: {
    title: 'Sessions and access',
    body: 'Signed-in sessions, revoking access, unlocking accounts and reviewing emergency access are done on the Medicuria web pages, where each action asks for a reason and a confirmation.',
    open: 'Open',
    missing: 'The sign-in address is not set in this app. Ask the IT administrator.',
    denied: 'You do not have access administration rights.',
    rows: {
      sessions: ['Sessions and locked accounts', 'End sessions, unlock accounts'],
      revocation: ['Access reviews and revocation', 'Revoke a person’s access'],
      emergencyReview: ['Emergency access review', 'Accept or escalate ended grants'],
    },
  },
  fr: {
    title: 'Sessions et accès',
    body: 'Les sessions ouvertes, la révocation des accès, le déverrouillage des comptes et la revue des accès d’urgence se font sur les pages web Medicuria, où chaque action demande un motif et une confirmation.',
    open: 'Ouvrir',
    missing: 'L’adresse de connexion n’est pas configurée dans cette application. Contactez l’administrateur informatique.',
    denied: 'Vous n’avez pas les droits d’administration des accès.',
    rows: {
      sessions: ['Sessions et comptes verrouillés', 'Fermer des sessions, déverrouiller des comptes'],
      revocation: ['Revues et révocation des accès', 'Révoquer l’accès d’une personne'],
      emergencyReview: ['Revue des accès d’urgence', 'Accepter ou signaler les accès terminés'],
    },
  },
} as const;

const PAGES: AccessAdminPage[] = ['sessions', 'revocation', 'emergencyReview'];

export default function AdminSessionsScreen() {
  const { language, palette } = useA11y();
  const x = TEXT[language === 'fr' ? 'fr' : 'en'];
  const can = useCan(P.accessRead);
  return (
    <Screen accessibilityLabel={x.title}>
      <AppText variant="title" accessibilityRole="header">{x.title}</AppText>
      <Card>
        <AppText variant="secondary">{x.body}</AppText>
        {!can ? <AppText variant="secondary" accessibilityRole="alert">{x.denied}</AppText> : null}
        {can && !accessAdminPage(MEDICURIA.issuer, 'sessions')
          ? <AppText variant="secondary" color={palette.danger} accessibilityRole="alert">{x.missing}</AppText> : null}
      </Card>
      {can ? PAGES.map((page) => {
        const url = accessAdminPage(MEDICURIA.issuer, page);
        const [label, hint] = x.rows[page];
        return (
          <ListRow key={page} title={label} subtitle={hint}
            actions={url ? <RowAction label={x.open} icon="arrowRight" onPress={() => { void Linking.openURL(url); }} /> : undefined} />
        );
      }) : null}
    </Screen>
  );
}
