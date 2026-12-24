/** Short user manual for each role. */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space, colors, type as typeScale } from '../../src/theme';
import { useT } from '../../src/i18n/profile';
import { useSession } from '../../src/shell';

const MANUAL = {
  en: {
    title: 'User manual',
    intro: 'Medicuria — quick reference for every role.',
    sections: [
      { role: 'nurse', title: 'Triage nurse', body: '1. Open Triage worklist. 2. Record vitals (pulse, BP, temp, SpO2, weight). 3. The system scores TEWS and assigns a priority. 4. Hand over to the doctor. You cannot see ward patients or beds.' },
      { role: 'ward_nurse', title: 'Attending / ward nurse', body: '1. Open Wards. 2. Accept admissions, assign beds, record temperatures and treatments. 3. Handover at shift end. You cannot see the triage worklist.' },
      { role: 'doctor', title: 'Doctor', body: '1. Open My queue. 2. Call the next patient. 3. Write the SOAP note, add ICD-10 diagnoses. 4. Prescribe, order labs/imaging, set disposition. 5. Complete the consultation.' },
      { role: 'lab', title: 'Lab technician', body: '1. Open Lab board. 2. Collect samples, enter results, verify (second technician), release. 3. Only paid or urgent orders appear. 4. Print results with QR/barcode.' },
      { role: 'radiologist', title: 'Radiologist / imaging', body: '1. Open Lab board (imaging only). 2. Start, enter result, verify, release imaging studies. You cannot order or collect samples.' },
      { role: 'pharmacist', title: 'Pharmacist', body: '1. Open Pharmacy. 2. Filter by to-dispense / dispensed. 3. Dispense from stock batches (FEFO). 4. Check interactions and allergies.' },
      { role: 'cashier', title: 'Cashier', body: '1. Open Cashier. 2. Record payments (cash, mobile money, card, insurance). 3. Defer or waive invoices. 4. Close shift and reconcile.' },
      { role: 'security', title: 'Gate / security', body: '1. Open Gate. 2. Issue visitor passes. 3. Check in/out visitors. 4. Manage access cards.' },
      { role: 'admin', title: 'Administrator', body: '1. Open Overview for live KPIs. 2. Manage staff, rooms, rota, wards. 3. Declare mass casualty. 4. View reports and disease statistics. 5. Manage questionnaires and certifications.' },
    ],
  },
  fr: {
    title: "Manuel d'utilisation",
    intro: "Medicuria — référence rapide pour chaque rôle.",
    sections: [
      { role: 'nurse', title: 'Infirmier(ère) de triage', body: '1. Ouvrez la liste de triage. 2. Enregistrez les constantes (pouls, TA, température, SpO2, poids). 3. Le système calcule le TEWS et assigne une priorité. 4. Transmettez au médecin. Vous ne voyez pas les patients hospitalisés ni les lits.' },
      { role: 'ward_nurse', title: 'Infirmier(ère) soignant(e)', body: '1. Ouvrez Services. 2. Acceptez les admissions, attribuez les lits, enregistrez les températures et traitements. 3. Transmission en fin de garde. Vous ne voyez pas la liste de triage.' },
      { role: 'doctor', title: 'Médecin', body: '1. Ouvrez Ma file. 2. Appelez le patient suivant. 3. Rédigez la note SOAP, ajoutez les diagnostics CIM-10. 4. Prescrivez, demandez des examens, fixez la disposition. 5. Terminez la consultation.' },
      { role: 'lab', title: 'Technicien de laboratoire', body: '1. Ouvrez le tableau du labo. 2. Prélevez, saisissez les résultats, vérifiez (second technicien), libérez. 3. Seuls les examens payés ou urgents apparaissent. 4. Imprimez les résultats avec QR code et code-barres.' },
      { role: 'radiologist', title: 'Radiologue / imagerie', body: '1. Ouvrez le tableau d\'imagerie. 2. Démarrez, saisissez le résultat, vérifiez, libérez. Vous ne pouvez pas commander ni prélever.' },
      { role: 'pharmacist', title: 'Pharmacien(ne)', body: '1. Ouvrez la Pharmacie. 2. Filtrez par à dispenser / dispensé. 3. Dispensez depuis les lots (PEPS). 4. Vérifiez les interactions et allergies.' },
      { role: 'cashier', title: 'Caissier(ère)', body: '1. Ouvrez la Caisse. 2. Enregistrez les paiements (espèces, mobile money, carte, assurance). 3. Différez ou exonérez. 4. Clôturez la garde et rapprochez.' },
      { role: 'security', title: 'Entrée / sécurité', body: '1. Ouvrez l\'Entrée. 2. Émettez des passes visiteurs. 3. Enregistrez les entrées/sorties. 4. Gérez les cartes d\'accès.' },
      { role: 'admin', title: 'Administrateur', body: '1. Ouvrez la Vue d\'ensemble pour les KPI en direct. 2. Gérez le personnel, les salles, le planning, les services. 3. Déclarez un afflux massif. 4. Consultez les rapports et statistiques. 5. Gérez les questionnaires et certifications.' },
    ],
  },
};

export default function Manual() {
  const t = useT();
  const { language, palette, highContrast, textScale } = useA11y();
  const fr = language === 'fr';
  const { role } = useSession();
  const router = useRouter();
  const m = MANUAL[fr ? 'fr' : 'en'];
  // A job without its own section sees them all, never the page of another job as if it were its own.
  const mine = m.sections.filter((s) => s.role === role);
  const shown = mine.length ? mine : m.sections;
  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <View style={{ padding: space(5), gap: space(2) }}>
        <AppText variant="caption" weight="semibold" color={highContrast ? colors.ink : palette.slate} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>Medicuria</AppText>
        <AppText variant="title" accessibilityRole="header" color={highContrast ? colors.ink : palette.clinicalNavy} style={{ fontSize: typeScale.title * textScale }}>{m.title}</AppText>
        <AppText variant="secondary" color={highContrast ? colors.ink : palette.slate}>{m.intro}</AppText>
      </View>
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(8), gap: space(3) }}>
        {shown.map((s) => (
        <View key={s.role} style={{ borderWidth: 1, borderColor: highContrast ? colors.ink : palette.silverMist, borderRadius: 16, padding: space(4), gap: space(2), backgroundColor: palette.white }}>
          <AppText weight="bold" accessibilityRole="header" color={highContrast ? colors.ink : palette.clinicalNavy}>{s.title}</AppText>
          <AppText variant="secondary" color={highContrast ? colors.ink : palette.slate} style={{ lineHeight: 20 * textScale }}>{s.body}</AppText>
        </View>
        ))}
        <Button variant="secondary" label={t.back} onPress={() => router.back()} />
      </ScrollView>
    </Screen>
  );
}
