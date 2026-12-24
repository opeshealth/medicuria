/** Words of phone alerts, which never show patient names or clinical details in English and French. */
const en = {
  askTitle: 'Turn on alerts?',
  askBodyStaff: 'Medicuria can notify you when a patient needs you, even when the app is closed. Alerts never show patient names or clinical details.',
  askBodyPatient: 'Medicuria can tell you when it is your turn or your room changes, even when the app is closed. Alerts never show medical details.',
  allow: 'Turn on',
  notNow: 'Not now',
  channelName: 'Alerts',
  channelDescription: 'Patient and queue alerts from Medicuria',
};
const fr: typeof en = {
  askTitle: 'Activer les alertes ?',
  askBodyStaff: "Medicuria peut vous prévenir quand un patient a besoin de vous, même application fermée. Les alertes n'affichent jamais de nom de patient ni de détail médical.",
  askBodyPatient: "Medicuria peut vous prévenir quand c'est votre tour ou si votre salle change, même application fermée. Les alertes n'affichent jamais de détail médical.",
  allow: 'Activer',
  notNow: 'Plus tard',
  channelName: 'Alertes',
  channelDescription: 'Alertes patients et file d’attente Medicuria',
};
export const push = { en, fr };
export type PushStrings = typeof en;
export function pushStrings(language: 'en' | 'fr' | string | null | undefined): PushStrings {
  return language === 'fr' ? fr : en;
}
