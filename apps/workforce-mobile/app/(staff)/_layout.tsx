import React from 'react';

import { Stack } from 'expo-router';
import { Watermark } from '../../src/components';
import { fonts, type } from '../../src/theme';
import { useA11y } from '../../src/a11y/A11yProvider';
import { IdleLock, StaffMenuButton, useSession } from '../../src/shell';
import SyncBanner from '../../src/offline/SyncBanner';
import { usePushRegistration } from '../../src/push';
import EmergencyMonitor from '../../src/emergency/EmergencyMonitor';

const TITLES: Record<string, [string, string]> = {
  'sign-in': ['Staff sign in', 'Connexion du personnel'],
  'doctor-queue': ['My queue', 'Ma file'],
  'nurse-rooms': ['Room balance', 'Équilibre des salles'],
  'antenatal': ['Antenatal (ANC)', 'Prénatal (CPN)'],
  'consult/[id]': ['Consultation', 'Consultation'],
  'chart/[patientId]': ['Patient chart', 'Dossier patient'],
  admin: ['Overview', 'Vue d’ensemble'],
  'admin-staff': ['Staff records', 'Dossiers du personnel'],
  'admin-reports': ['Reports', 'Rapports'],
  'admin-incident': ['IT incident', 'Incident informatique'],
  'cashier-claims': ['Claims & shift close', 'Réclamations et clôture'],
  wards: ['Wards', 'Services'],
  'ward-patients': ['Ward patients', 'Patients hospitalisés'],
  'ward/[id]': ['Ward patient', 'Patient hospitalisé'],
  handover: ['Handover', 'Transmissions'],
  'mar-worklist': ['Doses due', 'Doses prévues'],
  'witness-inbox': ['Awaiting my witness', 'En attente de mon témoignage'],
  'my-tasks': ['My tasks', 'Mes tâches'],
  triage: ['Triage worklist', 'Liste de triage'],
  'vitals/[id]': ['Vitals', 'Constantes'],
  'walk-in': ['Walk-in', 'Patient sans rendez-vous'],
  'access-card': ['Scan access card', 'Scanner une carte d’accès'],
  lab: ['Lab board', 'Tableau du labo'],
  'lab/[id]': ['Lab result', 'Résultat de labo'],
  'lab-critical': ['Critical results', 'Résultats critiques'],
  imaging: ['Imaging board', 'Tableau imagerie'],
  'imaging/[id]': ['Imaging exam', 'Examen imagerie'],
  'my-results': ['My results', 'Mes résultats'],
  pharmacy: ['Pharmacy', 'Pharmacie'],
  'pharmacy/[id]': ['Prescription', 'Ordonnance'],
  cashier: ['Cashier', 'Caisse'],
  gate: ['Gate', 'Entrée'],
  visitors: ['Visitors', 'Visiteurs'],
  alerts: ['Alerts', 'Alertes'],
  'alerts/[id]': ['Alert', 'Alerte'],
  shifts: ['Shifts', 'Gardes'],
  'shifts/[id]': ['Shift detail', 'Détail de la garde'],
  reports: ['My performance', 'Ma performance'],
  certifications: ['Certifications', 'Certifications'],
  'admin-questionnaires': ['Questionnaires', 'Questionnaires'],
  'edit-profile': ['Edit profile', 'Modifier le profil'],
  'pharmacy-stock': ['Stock', 'Stock'],
  timetable: ['Duty timetable', 'Planning des gardes'],
  about: ['About Medicuria', 'À propos de Medicuria'],
  manual: ['User manual', "Manuel d'utilisation"],
  profile: ['Profile', 'Profil'],
  'two-factor': ['Two-step verification', 'Vérification en deux étapes'],
  'admin-audit': ['Audit search', 'Recherche d’audit'],
  'admin-incidents': ['IT incidents', 'Incidents informatiques'],
  'admin-backups': ['Backups', 'Sauvegardes'],
  emergency: ['Emergency status', 'État d’urgence'],
  casualties: ['Casualty board', 'Tableau des victimes'],
  transfusion: ['Blood transfusion', 'Transfusion sanguine'],
  'transfusion-unit': ['Blood unit', 'Unité de sang'],
  referrals: ['Referrals', 'Références'],
  'referrals/[id]': ['Referral', 'Référence'],
  'clinic-day': ['Clinic day', 'Journée de consultation'],
  'bed-board': ['Bed board', 'Tableau des lits'],
  'blood-bank': ['Blood bank', 'Banque de sang'],
  'blood-bank-lab': ['Grouping and crossmatch', 'Groupage et épreuve de compatibilité'],
  'blood-bank-unit': ['Blood unit', 'Unité de sang'],
  'manager-approvals': ['Approvals', 'Approbations'],
  'reception-book': ['Book an appointment', 'Prendre un rendez-vous'],
  diet: ['Diet orders', 'Régimes'],
  'diet-patient': ['Diet orders', 'Prescriptions de régime'],
  kitchen: ['Meal delivery', 'Distribution des repas'],
  'my-leave': ['My leave', 'Mes congés'],
  'ward-round': ['Ward round', 'Visite en service'],
  periop: ['In theatre now', 'Au bloc maintenant'],
  'periop-case': ['Operation record', 'Dossier per-opératoire'],
  director: ['Hospital today', 'L’hôpital aujourd’hui'],
  'billing-office': ['Insurance claims', 'Demandes de remboursement'],
  mortuary: ['Mortuary', 'Morgue'],
  maintenance: ['Maintenance', 'Maintenance'],
  stores: ['Stores', 'Magasin'],
  transport: ['Transport', 'Transport'],
  directory: ['Staff directory', 'Annuaire du personnel'],
  theatre: ['Theatre today', 'Bloc opératoire aujourd’hui'],
  'theatre/[id]': ['Theatre case', 'Dossier opératoire'],
  'emergency-access': ['Emergency access', 'Accès d’urgence'],
  'admin-sessions': ['Sessions and access', 'Sessions et accès'],
  'cashier-refunds': ['Refunds', 'Remboursements'],
  'cashier-cashup': ['Cash-up', 'Arrêté de caisse'],
  'admin-privacy': ['Privacy requests', 'Demandes de confidentialité'],
  'admin-setup': ['Facility setup', 'Configuration'],
  'admin-patients': ['Request a merge', 'Demander une fusion'],
  'staff-id-verify': ['Verify a Staff ID', 'Vérifier un ID du personnel'],
  'gate-attendance': ['Gate attendance', 'Pointage'],
  'offline-sync': ['Offline sync', 'Synchro hors ligne'],
  'registration-preview': ['Patient registration', 'Enregistrement du patient'],
  'desk/index': ['Medicuria', 'Medicuria'],
  'desk/[screen]': ['Medicuria', 'Medicuria'],
  'desk/form': ['Form', 'Formulaire'],
  'desk/doc': ['Document', 'Document'],
};

export default function StaffLayout() {
  const { language, palette, mood } = useA11y();
  const fr = language === 'fr';
  const midnight = mood !== 'daylight';
  const session = useSession();
  // Push alerts once a staff member is signed in (asks permission with a short explanation first).
  usePushRegistration('staff', session.hydrated && session.kind === 'staff', language);
  return (
    <IdleLock>
      <Watermark />
      <EmergencyMonitor />
      <SyncBanner />
      <Stack
        screenOptions={({ route }) => {
          const title = TITLES[route.name];
          let resolvedTitle = title;
          if (route.name === 'lab' && (session.role === 'radiologist' || session.role === 'sonographer')) {
            resolvedTitle = session.role === 'radiologist' ? ['Imaging board', 'Tableau imagerie'] : ['Echography board', 'Tableau échographie'];
          }
          if (route.name === 'imaging' && session.role === 'sonographer') resolvedTitle = ['Echography board', 'Tableau échographie'];
          if (route.name === 'imaging/[id]' && session.role === 'sonographer') resolvedTitle = ['Ultrasound exam', 'Examen échographie'];
          if (route.name === 'lab/[id]' && (session.role === 'radiologist' || session.role === 'sonographer')) {
            resolvedTitle = session.role === 'radiologist' ? ['Imaging exam', 'Examen imagerie'] : ['Ultrasound exam', 'Examen échographie'];
          }
          return {
            headerShown: true,
            // Mood-aware header: midnight navy with glacier ink (the ~25 screens without
            // their own Stack.Screen used the light default, making the header buttons invisible).
            headerStyle: { backgroundColor: midnight ? palette.nightNavy : palette.glacier },
            headerShadowVisible: false,
            headerTitleStyle: { fontSize: type.headline, fontFamily: fonts.semibold },
            headerTintColor: midnight ? palette.glacier : palette.techBlue,
            contentStyle: { backgroundColor: 'transparent' },
            // No raw route-name fallback: an unlisted screen gets a blank title.
            title: resolvedTitle ? resolvedTitle[fr ? 1 : 0] : '',
            headerRight: route.name === 'sign-in' ? undefined : () => <StaffMenuButton />,
          };
        }}
      />
    </IdleLock>
  );
}
