/**
 * The staff phone drawing's own page layouts (22-staff-phone-app.html) for the pages that are not a plain list of
 * buttons: vital signs with NEWS2, the consultation workspace, ward patient tabs, my attendance, the colour guide, my
 * check-in code and the kiosk ticket. Shared parts come from ./ui. No sample rows or figures from the drawing are
 * shipped: what needs a service says "Not connected". Saving says "Not connected — nothing was sent" and keeps the values.
 */
import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText, Icon } from '../components';
import type { IconName } from '../components/Icon';
import { useA11y } from '../a11y/A11yProvider';
import { useSession } from '../shell';
import { space } from '../theme';
import { ButtonGrid, Card, NotConnected, PageHead, R, Vb } from './ui';

type Lang = 'en' | 'fr';
const t = (s: string, l: Lang) => { const [en, fr] = s.split('|'); return l === 'fr' && fr ? fr : en; };

/** The pages drawn with their own layout, by screen id. */
export const CUSTOM_SCREENS = ['vitals', 'consult', 'w-ward-round', 'w-inpatients', 'w-ward-beds', 'w-attendance', 'w-colours', 'w-gate-code', 'ticket'] as const;
export const hasCustom = (id: string) => (CUSTOM_SCREENS as readonly string[]).includes(id);

function SectionHead({ text }: { text: string }) {
  const { palette } = useA11y();
  return <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>{text}</AppText>;
}

function NothingSent({ fr }: { fr: boolean }) {
  const { palette } = useA11y();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: space(2), backgroundColor: palette.warningBg, borderColor: palette.warning, borderWidth: 1, borderRadius: R.button, padding: space(3) }}>
      <Icon name="info" size={18} color={palette.warning} />
      <AppText weight="semibold" color={palette.warning} style={{ flex: 1 }}>{fr ? 'Non connecté — rien n’a été envoyé. Vos saisies sont gardées.' : 'Not connected — nothing was sent. What you typed is kept.'}</AppText>
    </View>
  );
}

function Choice({ options, value, onChange, label, lang }: { options: string[]; value: number; onChange: (i: number) => void; label: string; lang: Lang }) {
  const { palette } = useA11y();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {options.map((o, k) => {
        const on = value === k;
        return (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t(o, lang)} onPress={() => onChange(on ? -1 : k)}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: R.button, borderWidth: 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
            <AppText weight={on ? 'semibold' : 'regular'} style={{ fontSize: 15 }} color={on ? palette.techBlue : palette.nightNavy}>{t(o, lang)}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Field({ label, icon, hint, value, onChange, numeric, invalid, multiline }: { label: string; icon: IconName; hint?: string; value: string; onChange: (v: string) => void; numeric?: boolean; invalid?: boolean; multiline?: boolean }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Icon name={icon} size={16} color={palette.clinicalNavy} />
        <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{label}</AppText>
      </View>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={numeric ? 'decimal-pad' : 'default'} autoComplete="off" multiline={multiline} maxLength={multiline ? 500 : 12}
        style={{ minHeight: multiline ? 96 : 48, borderWidth: highContrast || invalid ? 2 : 1, borderColor: invalid ? palette.danger : highContrast ? palette.ink : palette.silverMist, borderRadius: R.button, backgroundColor: palette.white, paddingHorizontal: 10, paddingTop: multiline ? 10 : undefined, textAlignVertical: multiline ? 'top' : 'center', color: palette.nightNavy, fontSize: 16 }} />
      {hint ? <AppText variant="caption" color={palette.slate}>{hint}</AppText> : null}
    </View>
  );
}

/* ---------------- Vital signs with NEWS2 (Royal College of Physicians NEWS2 scoring table) ---------------- */

type VF = { l: string; icon: IconName; usual?: string; pts?: (v: number) => number };
/** NEWS2 parameter bands as published by the RCP (2017), scale 1 for SpO₂. */
export const NEWS2_TABLE = {
  resp: (v: number) => (v <= 8 ? 3 : v <= 11 ? 1 : v <= 20 ? 0 : v <= 24 ? 2 : 3),
  spo2: (v: number) => (v <= 91 ? 3 : v <= 93 ? 2 : v <= 95 ? 1 : 0),
  sbp: (v: number) => (v <= 90 ? 3 : v <= 100 ? 2 : v <= 110 ? 1 : v <= 219 ? 0 : 3),
  pulse: (v: number) => (v <= 40 ? 3 : v <= 50 ? 1 : v <= 90 ? 0 : v <= 110 ? 1 : v <= 130 ? 2 : 3),
  temp: (v: number) => (v <= 35 ? 3 : v <= 36 ? 1 : v <= 38 ? 0 : v <= 39 ? 1 : 2),
};
const VFIELDS: VF[] = [
  { l: 'Temperature (°C)|Température (°C)', icon: 'thermometer', usual: '36.1–38.0', pts: NEWS2_TABLE.temp },
  { l: 'BP top (mmHg)|TA systolique (mmHg)', icon: 'pulse', usual: '111–219', pts: NEWS2_TABLE.sbp },
  { l: 'BP bottom (mmHg)|TA diastolique (mmHg)', icon: 'pulse' },
  { l: 'Pulse (per minute)|Pouls (par minute)', icon: 'heart', usual: '51–90', pts: NEWS2_TABLE.pulse },
  { l: 'Breathing (per minute)|Respiration (par minute)', icon: 'wind', usual: '12–20', pts: NEWS2_TABLE.resp },
  { l: 'SpO₂ (%)|SpO₂ (%)', icon: 'drop', usual: '96–100', pts: NEWS2_TABLE.spo2 },
  { l: 'Pain (0 to 10)|Douleur (0 à 10)', icon: 'alert' },
];
const AIR = ['Room air|Air ambiant', 'Oxygen|Oxygène'];
const AVPU = ['Alert|Alerte', 'New confusion|Confusion nouvelle', 'Responds to voice|Répond à la voix', 'Responds to pain|Répond à la douleur', 'Unresponsive|Ne répond pas'];

/** NEWS2 total from entered values; null until the five scored readings, air and consciousness are all entered. */
export function news2(values: (number | null)[], air: number, avpu: number): { score: number; any3: boolean } | null {
  let score = 0, any3 = false, have = 0;
  VFIELDS.forEach((f, i) => { const v = values[i]; if (!f.pts || v == null) return; have++; const p = f.pts(v); score += p; if (p === 3) any3 = true; });
  if (have < 5 || air < 0 || avpu < 0) return null;
  if (air === 1) score += 2;
  if (avpu > 0) { score += 3; any3 = true; }
  return { score, any3 };
}
const num = (s: string) => { const x = parseFloat(String(s).replace(',', '.')); return Number.isFinite(x) ? x : null; };

function VitalsPage({ lang }: { lang: Lang }) {
  const { palette } = useA11y();
  const fr = lang === 'fr';
  const [v, setV] = useState<string[]>(() => Array(VFIELDS.length + 2).fill(''));
  const [air, setAir] = useState(-1);
  const [avpu, setAvpu] = useState(-1);
  const [sent, setSent] = useState(false);
  const [miss, setMiss] = useState(false);
  const set = (i: number, x: string) => { setV((o) => o.map((y, k) => (k === i ? x : y))); setSent(false); };
  const nums = v.slice(0, VFIELDS.length).map(num);
  const res = news2(nums, air, avpu);
  const out = VFIELDS.map((f, i) => (f.pts && nums[i] != null && f.pts(nums[i]!) > 0 ? t(f.l, lang).replace(/ \(.*/, '') + ' ' + v[i] : null)).filter(Boolean);
  const level = res ? (res.score >= 7 ? ['bad', 'Emergency: escalate now|Urgence : alerter maintenant'] : res.score >= 5 || res.any3 ? ['bad', 'Urgent: doctor to review now|Urgent : avis médical immédiat'] : res.score >= 1 ? ['warn', 'Keep observing|Poursuivre la surveillance'] : ['ok', 'Within usual range|Dans la norme']) : null;
  const tone = (k: string) => (k === 'bad' ? [palette.dangerBg, palette.danger] : k === 'warn' ? [palette.warningBg, palette.warning] : [palette.successBg, palette.success]);
  const save = () => { const m = [0, 1, 3, 4, 5].some((i) => !v[i].trim()) || air < 0 || avpu < 0; setMiss(m); setSent(!m); };
  return (
    <>
      <PageHead icon="pulse" title={t('Record vital signs|Saisir les signes vitaux', lang)} sub={t('Triage|Triage', lang)} />
      <NotConnected reason={fr ? 'le patient choisi et ses dernières mesures viennent du service des constantes' : 'the chosen patient and their last readings come from the vital signs service'} />
      <Card>
        {VFIELDS.map((f, i) => (
          <Field key={i} label={t(f.l, lang)} icon={f.icon} numeric value={v[i]} onChange={(x) => set(i, x)}
            invalid={!!(f.pts && nums[i] != null && f.pts(nums[i]!) > 0)} hint={f.usual ? `${t('Usual|Normal', lang)} ${f.usual}` : undefined} />
        ))}
        <View accessibilityLiveRegion="polite" style={{ gap: space(2) }}>
          {out.length ? (
            <View style={{ borderWidth: 1, borderColor: palette.warning, backgroundColor: palette.warningBg, borderRadius: R.button, padding: space(3) }}>
              <AppText weight="semibold" color={palette.warning}>{`${t('Outside normal range:|Hors de la norme :', lang)} ${out.join(', ')}`}</AppText>
            </View>
          ) : null}
          {res && level ? (
            <View style={{ borderWidth: 1, borderColor: tone(level[0])[1], backgroundColor: tone(level[0])[0], borderRadius: R.button, padding: space(3), gap: 2 }}>
              <AppText weight="bold" color={tone(level[0])[1]} style={{ fontVariant: ['tabular-nums'] }}>{`NEWS2 ${res.score} · ${t(level[1], lang)}`}</AppText>
              <AppText variant="caption" color={tone(level[0])[1]}>{fr ? 'Pour information : score du barème NEWS2 publié (RCP). Ce n’est pas une décision clinique.' : 'For information: score from the published NEWS2 table (RCP). It is not a clinical decision.'}</AppText>
            </View>
          ) : null}
        </View>
        <View style={{ gap: 4 }}>
          <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{t('SpO₂ taken on|SpO₂ prise sous', lang)} *</AppText>
          <Choice options={AIR} value={air} onChange={(i) => { setAir(i); setSent(false); }} label={t('SpO₂ taken on|SpO₂ prise sous', lang)} lang={lang} />
        </View>
        <View style={{ gap: 4 }}>
          <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{t('Consciousness|Conscience', lang)} *</AppText>
          <Choice options={AVPU} value={avpu} onChange={(i) => { setAvpu(i); setSent(false); }} label={t('Consciousness|Conscience', lang)} lang={lang} />
        </View>
        <Field label={t('Weight (kg)|Poids (kg)', lang)} icon="users" numeric value={v[VFIELDS.length]} onChange={(x) => set(VFIELDS.length, x)} />
        <Field label={t('Comment|Commentaire', lang)} icon="edit" multiline value={v[VFIELDS.length + 1]} onChange={(x) => set(VFIELDS.length + 1, x)} />
        {miss ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{fr ? 'Renseignez les mesures marquées et les deux choix.' : 'Fill in the scored readings and both choices.'}</AppText> : null}
        {sent ? <NothingSent fr={fr} /> : null}
        <Vb go icon="tick" label={t('Save readings|Enregistrer les mesures', lang)} onPress={save} />
      </Card>
    </>
  );
}

/* ---------------- Consultation workspace ---------------- */

function ConsultPage({ lang, open }: { lang: Lang; open: (id: string) => void }) {
  const fr = lang === 'fr';
  return (
    <>
      <PageHead icon="heart" title={t('Consultation|Consultation', lang)} sub={t('Patients you are seeing|Vos patients en consultation', lang)} />
      <NotConnected reason={fr ? 'les consultations ouvertes viennent du service des consultations' : 'open consultations come from the consultation service'} />
      <ButtonGrid items={[{ label: t('Patients in line|Patients en file', lang), icon: 'users', go: true, onPress: () => open('line') }]} />
      <SectionHead text={fr ? 'Dans une consultation' : 'In a consultation'} />
      <Card>
        {['Vital signs|Constantes', 'History and examination|Anamnèse et examen', 'Diagnosis|Diagnostic', 'Orders & prescriptions|Prescriptions et examens', 'Close the visit|Clore la consultation'].map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: space(2), alignItems: 'center', minHeight: 32 }}>
            <Icon name={(['pulse', 'stethoscope', 'clipboard', 'pill', 'tick'] as IconName[])[i]} size={18} color="#073656" />
            <AppText style={{ flex: 1 }}>{t(s, lang)}</AppText>
          </View>
        ))}
      </Card>
    </>
  );
}

/* ---------------- Ward patient tabs ---------------- */

const WARD_TABS: [string, IconName][] = [['Medicines|Médicaments', 'pill'], ['Observations|Surveillance', 'pulse'], ['Fluids|Liquides', 'drop'], ['Notes|Notes', 'edit'], ['Orders|Prescriptions', 'clipboard']];
function WardPage({ lang, title }: { lang: Lang; title: string }) {
  const { palette } = useA11y();
  const fr = lang === 'fr';
  const [tab, setTab] = useState(0);
  return (
    <>
      <PageHead icon="bed" title={title} sub={fr ? 'Patients du service, lit par lit' : 'Ward patients, bed by bed'} />
      <NotConnected reason={fr ? 'les lits et leurs patients viennent du service des hospitalisations' : 'beds and their patients come from the inpatient service'} />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {WARD_TABS.map(([x, ic], i) => (
          <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected: tab === i }} onPress={() => setTab(i)}
            style={{ minHeight: 48, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: space(3), borderRadius: 999, borderWidth: 1, borderColor: tab === i ? palette.clinicalNavy : palette.silverMist, backgroundColor: tab === i ? palette.clinicalNavy : palette.white }}>
            <Icon name={ic} size={16} color={tab === i ? palette.white : palette.clinicalNavy} />
            <AppText weight="semibold" style={{ fontSize: 14 }} color={tab === i ? palette.white : palette.clinicalNavy}>{t(x, lang)}</AppText>
          </Pressable>
        ))}
      </View>
      <Card>
        <AppText weight="bold" color={palette.nightNavy}>{t(WARD_TABS[tab][0], lang)}</AppText>
        <AppText variant="secondary" color={palette.slate}>{fr ? 'Choisissez un patient dans la liste du service pour voir cet onglet.' : 'Choose a patient from the ward list to see this tab.'}</AppText>
      </Card>
    </>
  );
}

/* ---------------- My attendance ---------------- */

function AttendancePage({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  return (
    <>
      <PageHead icon="clock" title={t('My attendance|Ma présence', lang)} sub={t('Timetable, days worked and hours owed|Horaire, jours faits et heures dues', lang)} />
      <Card>
        {['Today’s shift|Garde du jour', 'Days worked this month|Jours faits ce mois', 'Late|Retards', 'Absent|Absences', 'Hours owed|Heures dues'].map((r) => (
          <View key={r} style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 32, alignItems: 'center' }}>
            <AppText>{t(r, lang)}</AppText><AppText color="#526174">—</AppText>
          </View>
        ))}
      </Card>
      <NotConnected reason={fr ? 'les pointages et l’horaire viennent du service de présence' : 'check-ins and the timetable come from the attendance service'} />
    </>
  );
}

/* ---------------- Colour guide ---------------- */

const SW: Record<string, string> = { red: '#B42318', orange: '#C2410C', yellow: '#F2C200', green: '#166534', blue: '#073656', grey: '#8A97A6', black: '#111111' };
const GUIDE: [string, [string, string, string][]][] = [
  ['Triage priority|Priorité au tri', [['red', 'Red|Rouge', 'Life at risk. Act now, do not leave the patient.|Vie en danger. Agir tout de suite, ne pas laisser le patient.'], ['orange', 'Orange|Orange', 'Very urgent. See within minutes.|Très urgent. Voir en quelques minutes.'], ['yellow', 'Yellow|Jaune', 'Urgent. Can wait a short time. Check again.|Urgent. Peut attendre un peu. Revoir.'], ['green', 'Green|Vert', 'Not urgent. Wait in turn.|Non urgent. Attendre son tour.']]],
  ['Mass casualty tags|Étiquettes en cas d’afflux massif', [['red', 'Red|Rouge', 'Treat first.|Traiter en premier.'], ['yellow', 'Yellow|Jaune', 'Serious, can be delayed.|Grave, peut être différé.'], ['green', 'Green|Vert', 'Walking wounded.|Blessés pouvant marcher.'], ['black', 'Black|Noir', 'Died, or cannot be saved with what is available.|Décédé, ou impossible à sauver avec les moyens présents.']]],
  ['On the screens of this app|Sur les écrans de l’application', [['red', 'Red|Rouge', 'Alert: allergy, danger, overdue, refused. Read it before anything else.|Alerte : allergie, danger, retard, refus. À lire avant tout.'], ['yellow', 'Amber|Ambre', 'Needs attention: due, waiting, low stock, expiring.|À suivre : à faire, en attente, stock bas, bientôt périmé.'], ['green', 'Green|Vert', 'Done, valid or normal.|Fait, valable ou normal.'], ['blue', 'Dark blue|Bleu foncé', 'A button or a link. It does something when tapped.|Un bouton ou un lien. Il agit quand on le touche.'], ['grey', 'Grey|Gris', 'Information only, or not available.|Simple information, ou indisponible.']]],
];
function ColoursPage({ lang }: { lang: Lang }) {
  const { palette } = useA11y();
  return (
    <>
      <PageHead icon="eye" title={t('Colour guide|Guide des couleurs', lang)} sub={t('Never act on colour alone: read the word beside it|Ne jamais agir sur la couleur seule : lire le mot à côté', lang)} />
      {GUIDE.map(([h, rows]) => (
        <Card key={h}>
          <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy}>{t(h, lang)}</AppText>
          {rows.map(([c, n, d], i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space(3), alignItems: 'flex-start', borderTopWidth: i ? 1 : 0, borderTopColor: palette.silverMist, paddingTop: i ? space(2) : 0 }}>
              <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: 22, height: 22, borderRadius: 4, backgroundColor: SW[c], marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <AppText weight="bold" color={palette.nightNavy}>{t(n, lang)}</AppText>
                <AppText variant="secondary" color={palette.slate}>{t(d, lang)}</AppText>
              </View>
            </View>
          ))}
        </Card>
      ))}
      <AppText variant="caption" color={palette.slate}>{t('Triage levels and their names are set by the hospital. Confirm this guide with your clinical lead. Other colour codes (waste bins, gas cylinders, tubes, wristbands) follow the hospital’s own protocol and are not listed here.|Les niveaux de tri et leurs noms sont fixés par l’hôpital. Faites confirmer ce guide par le responsable clinique. Les autres codes (poubelles, bouteilles de gaz, tubes, bracelets) suivent le protocole de l’hôpital et ne sont pas listés ici.', lang)}</AppText>
    </>
  );
}

/* ---------------- My check-in code ---------------- */

function GateCodePage({ lang }: { lang: Lang }) {
  const { palette } = useA11y();
  const fr = lang === 'fr';
  const s = useSession();
  // A check-in QR code must never carry a credential or the account id (session.id is the sign-in subject). The signed,
  // renewing code comes from the gate service; it is not connected, so no code is drawn on the phone.
  return (
    <>
      <PageHead icon="qr" title={t('My check-in code|Mon code de pointage', lang)} sub={t('Show it to the gate scanner|À présenter au lecteur de l’entrée', lang)} />
      <Card style={{ alignItems: 'center' }}>
        {s.name ? <AppText weight="bold" color={palette.nightNavy}>{s.name}</AppText> : null}
        <NotConnected reason={fr ? 'service des codes de pointage — aucun code n’est affiché' : 'check-in code service — no code is shown'} />
        <AppText variant="caption" center color={palette.slate}>{t('renews often, a copied picture is refused|renouvelé souvent, une copie est refusée', lang)}</AppText>
      </Card>
      <NotConnected reason={fr ? 'la garde du jour et les pointages viennent du service de l’entrée' : 'today’s shift and check-ins come from the gate service'} />
      <ButtonGrid items={[{ label: t('New code|Nouveau code', lang), icon: 'refresh', go: true, disabled: true, onPress: () => undefined }]} />
      <Card><AppText weight="bold">{t('Without a connection|Sans connexion', lang)}</AppText><AppText variant="secondary" color={palette.slate}>{t('Your code still shows. The gate keeps the scan and sends it when the network returns.|Le code reste affiché. L’entrée garde le passage et l’envoie au retour du réseau.', lang)}</AppText></Card>
    </>
  );
}

/* ---------------- Kiosk ticket ---------------- */

function KioskPage({ lang, go }: { lang: Lang; go: (href: string) => void }) {
  const fr = lang === 'fr';
  return (
    <>
      <PageHead icon="card" title={t('Get my ticket|Prendre mon ticket', lang)} sub={t('Welcome|Bienvenue', lang)} />
      <ButtonGrid items={[
        { label: fr ? 'J’ai un rendez-vous' : 'I have an appointment', icon: 'calendar', go: true, onPress: () => go('/kiosk') },
        { label: fr ? 'Je suis nouveau' : 'I am new here', icon: 'plus', onPress: () => go('/kiosk') },
        { label: fr ? 'Aide urgente' : 'Urgent help', icon: 'siren', danger: true, onPress: () => go('/kiosk') },
      ]} />
      <NotConnected reason={fr ? 'les tickets viennent du service d’accueil' : 'tickets come from the reception service'} />
    </>
  );
}

export function CustomPage({ id, title, open, go }: { id: string; title: string; open: (id: string) => void; go: (href: string) => void }) {
  const { language } = useA11y();
  const lang: Lang = language === 'fr' ? 'fr' : 'en';
  switch (id) {
    case 'vitals': return <VitalsPage lang={lang} />;
    case 'consult': return <ConsultPage lang={lang} open={open} />;
    case 'w-ward-round': case 'w-inpatients': case 'w-ward-beds': return <WardPage lang={lang} title={title} />;
    case 'w-attendance': return <AttendancePage lang={lang} />;
    case 'w-colours': return <ColoursPage lang={lang} />;
    case 'w-gate-code': return <GateCodePage lang={lang} />;
    case 'ticket': return <KioskPage lang={lang} go={go} />;
    default: return null;
  }
}
