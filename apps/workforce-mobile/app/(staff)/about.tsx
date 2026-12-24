/**
 * About Medicuria (staff menu): what Medicuria is, the problem it solves, the
 * Health ID and how to reach the Medicuria team.
 */
import React from 'react';
import { Image, Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Icon, Screen, Watermark } from '../../src/components';
import type { IconName } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { lastProblems } from '../../src/drawn/useLoad';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';

const S = {
  en: {
    eyebrow: 'Integrated Hospital Information System',
    title: 'Medicuria',
    lead: 'One hospital record for every patient, every ward and every team.',
    problemTitle: 'The problem it solves',
    problems: [
      'Crowded waiting rooms where nobody knows who is next.',
      'Paper records: vital signs, results and prescriptions get lost between departments.',
      'Patients wait without information while staff call rooms by hand.',
      'No clear view of bottlenecks, waiting times or who did what.',
    ],
    doesTitle: 'What Medicuria does',
    does: [
      'Patients check in from their phone or at the kiosk and get a ticket.',
      'Pre-consult questions and vital signs are captured before the doctor sees them.',
      'Emergency and urgent cases are scored and called first.',
      'Every role gets one console: nurse, doctor, lab, pharmacy, cashier, ward and gate.',
      'Reports show each person’s day, week, month and year performance.',
    ],
    idTitle: 'One Health ID for every patient',
    idBody: 'Medicuria links each patient to their national Health ID, so the same person is recognised at reception, in the wards, the laboratory and the pharmacy, and at partner facilities.',
    contactTitle: 'Contact us',
    email: 'Email', phone: 'Phone', address: 'Address', hours: 'Support hours', site: 'Website',
    emailValue: 'contact@opesware.com',
    phoneValue: '+(237) 670 416 238',
    addressValue: 'Petite Terrain, Bonamoussadi, Douala, Cameroon',
    hoursValue: 'Monday to Friday, 08:00–18:00',
    siteValue: 'medicuria.com',
    openEmail: 'Send an email to the Medicuria team',
    openPhone: 'Call the Medicuria team',
    openSite: 'Open medicuria.com',
    footer: 'Medicuria is developed by OPES Health Systems.',
  },
  fr: {
    eyebrow: 'Système d’information hospitalier intégré',
    title: 'Medicuria',
    lead: 'Un seul dossier hospitalier pour chaque patient, chaque service et chaque équipe.',
    problemTitle: 'Le problème résolu',
    problems: [
      'Des salles d’attente bondées où personne ne sait qui passe ensuite.',
      'Les dossiers papier : constantes, résultats et ordonnances se perdent entre les services.',
      'Les patients attendent sans information, le personnel appelle les salles à la main.',
      'Aucune vue claire des goulots d’étranglement, des temps d’attente ni de qui a fait quoi.',
    ],
    doesTitle: 'Ce que fait Medicuria',
    does: [
      'Les patients s’enregistrent depuis leur téléphone ou à la borne et reçoivent un ticket.',
      'Les questions de pré-consultation et les constantes sont saisies avant la consultation.',
      'Les urgences sont évaluées et appelées en premier.',
      'Chaque rôle a sa console : infirmier, médecin, laboratoire, pharmacie, caisse, service et entrée.',
      'Les rapports montrent la performance de chacun par jour, semaine, mois et année.',
    ],
    idTitle: 'Un identifiant santé pour chaque patient',
    idBody: 'Medicuria relie chaque patient à son identifiant santé national : la même personne est reconnue à l’accueil, dans les services, au laboratoire, à la pharmacie et chez les établissements partenaires.',
    contactTitle: 'Nous contacter',
    email: 'E-mail', phone: 'Téléphone', address: 'Adresse', hours: 'Heures d’assistance', site: 'Site web',
    emailValue: 'contact@opesware.com',
    phoneValue: '+(237) 670 416 238',
    addressValue: 'Petite Terrain, Bonamoussadi, Douala, Cameroun',
    hoursValue: 'Du lundi au vendredi, 08:00–18:00',
    siteValue: 'medicuria.com',
    openEmail: 'Envoyer un e-mail à l’équipe Medicuria',
    openPhone: 'Appeler l’équipe Medicuria',
    openSite: 'Ouvrir medicuria.com',
    footer: 'Medicuria est développé par OPES Health Systems.',
  },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[styles.card, { backgroundColor: palette.white, borderColor: highContrast ? colors.ink : palette.silverMist }]}>
      <AppText variant="headline" weight="bold" accessibilityRole="header" color={highContrast ? colors.ink : palette.clinicalNavy}>{title}</AppText>
      {children}
    </View>
  );
}

function Bullets({ items }: { items: string[] }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ gap: space(2) }}>
      {items.map((x) => (
        <View key={x} style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start' }}>
          <AppText weight="bold" color={highContrast ? colors.ink : palette.techBlue}>•</AppText>
          <AppText variant="secondary" style={{ flex: 1 }} color={highContrast ? colors.ink : palette.clinicalNavy}>{x}</AppText>
        </View>
      ))}
    </View>
  );
}

function ContactRow({ icon, label, value, onPress, a11y }: { icon: IconName; label: string; value: string; onPress?: () => void; a11y?: string }) {
  const { palette, highContrast } = useA11y();
  const body = (
    <>
      <View style={[styles.contactIcon, { backgroundColor: highContrast ? colors.ink : palette.primaryBg }]}>
        <Icon name={icon} size={20} color={highContrast ? colors.white : palette.techBlue} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <AppText variant="caption" color={highContrast ? colors.ink : palette.slate}>{label}</AppText>
        <AppText weight="semibold" color={highContrast ? colors.ink : palette.techBlue}>{value}</AppText>
      </View>
    </>
  );
  if (!onPress) {
    return <View style={styles.contactRow}>{body}</View>;
  }
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={a11y ?? value} onPress={onPress} style={styles.contactRow}>
      {body}
    </Pressable>
  );
}

export default function About() {
  const { palette, language, highContrast, textScale } = useA11y();
  const s = S[language] ?? S.en;
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const open = (url: string) => { Linking.openURL(url).catch(() => undefined); };

  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      <View style={[styles.hero, { backgroundColor: highContrast ? colors.ink : palette.clinicalNavy }]}>
        <Image source={require('../../assets/medicuria-seal-white.png')} style={{ width: 56, height: 56 }} resizeMode="contain"
          accessibilityIgnoresInvertColors accessible={false} />
        <View style={{ flex: 1, gap: 2, minWidth: 200 }}>
          <AppText variant="caption" weight="semibold" color={highContrast ? colors.white : palette.iceCyan} style={styles.caps}>{s.eyebrow}</AppText>
          <AppText color={highContrast ? colors.white : palette.glacier} weight="bold" accessibilityRole="header"
            style={{ fontSize: typeScale.title * textScale, lineHeight: 34 * textScale }}>{s.title}</AppText>
          <AppText variant="secondary" color={highContrast ? colors.white : palette.softSteel}>{s.lead}</AppText>
        </View>
      </View>

      <View style={{ padding: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: wide ? 760 : undefined, alignSelf: 'center' }}>
        <Section title={s.problemTitle}><Bullets items={s.problems} /></Section>
        <Section title={s.doesTitle}><Bullets items={s.does} /></Section>
        <Section title={s.idTitle}>
          <AppText variant="secondary" color={highContrast ? colors.ink : palette.clinicalNavy}>{s.idBody}</AppText>
        </Section>
        <Section title={s.contactTitle}>
          <ContactRow icon="message" label={s.email} value={s.emailValue} a11y={s.openEmail} onPress={() => open(`mailto:${s.emailValue}`)} />
          <ContactRow icon="phone" label={s.phone} value={s.phoneValue} a11y={s.openPhone} onPress={() => open(`tel:${s.phoneValue.replace(/[^+0-9]/g, '')}`)} />
          <ContactRow icon="mapPin" label={s.address} value={s.addressValue} />
          <ContactRow icon="clock" label={s.hours} value={s.hoursValue} />
          <ContactRow icon="globe" label={s.site} value={s.siteValue} a11y={s.openSite} onPress={() => open('https://medicuria.com')} />
        </Section>
        {lastProblems().length ? <AppText variant="caption" selectable>{`${language === 'fr' ? 'Pages non lues, pour l’équipe Medicuria' : 'Pages that could not be read, for the Medicuria team'}${'\n'}${lastProblems().join('\n')}`}</AppText> : null}
        <AppText variant="caption" center color={highContrast ? colors.ink : palette.slate}>{s.footer}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: space(5), paddingTop: space(6), paddingBottom: space(5), gap: space(3), flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  card: { borderWidth: 1, borderRadius: 18, padding: space(4), gap: space(2.5) },
  caps: { letterSpacing: 1, textTransform: 'uppercase' },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: minTarget, paddingVertical: space(1) },
  contactIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
