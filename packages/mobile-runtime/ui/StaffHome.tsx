import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { Locale, MobileController } from '../src/index';
import { useSnapshot } from './SessionCard';
import { Btn, Card, Chips, Note, P, Row, colors } from './kit';

export type StaffTab = 'work' | 'patients' | 'tasks' | 'more';

const COPY = {
  en: {
    workTitle: 'Shift worklist',
    workSub: 'Active bedside priorities for the current verified shift.',
    filterPlaceholder: 'Filter patients or tasks…',
    noServerWorklist: 'Live ward worklist synchronizes from your connected clinical cell.',
    patientsTitle: 'Bedside NEWS2 quick calculator',
    patientsSub: 'Compute Royal College of Physicians NEWS2 score at the bedside (decision support only).',
    rr: 'Resp. rate (/min)',
    spo2: 'SpO₂ (%)',
    sbp: 'Systolic BP (mmHg)',
    hr: 'Heart rate (/min)',
    temp: 'Temp (°C)',
    o2: 'Supplemental O₂',
    yes: 'Yes',
    no: 'No',
    score: 'NEWS2 total',
    bandLow: 'Low clinical risk — routine ward monitoring',
    bandMedium: 'Medium clinical risk — urgent clinician review',
    bandHigh: 'High clinical risk — immediate emergency assessment',
    reset: 'Reset vitals',
    tasksTitle: 'Shift clinical checklist',
    tasksSub: 'Track bedside verification steps locally before recording in the EHR.',
    addTaskPlaceholder: 'Add shift reminder…',
    addTask: 'Add reminder',
    done: 'Done',
    pending: 'Pending',
    noTasks: 'No pending shift reminders.',
    moreTitle: 'Mobile session & safety controls',
    facility: 'Facility scope',
    role: 'Authorized role',
    privacyNote: 'Screen content is automatically concealed whenever the app moves to the background.'
  },
  fr: {
    workTitle: 'Liste de travail de garde',
    workSub: 'Priorités au lit du patient pour la garde vérifiée en cours.',
    filterPlaceholder: 'Filtrer patients ou tâches…',
    noServerWorklist: 'La liste de service en direct se synchronise depuis votre cellule clinique connectée.',
    patientsTitle: 'Calculateur NEWS2 au lit du patient',
    patientsSub: 'Calcul rapide du score NEWS2 (aide à la décision clinique uniquement).',
    rr: 'Fréq. resp. (/min)',
    spo2: 'SpO₂ (%)',
    sbp: 'TA systolique (mmHg)',
    hr: 'Pouls (/min)',
    temp: 'Temp. (°C)',
    o2: 'O₂ supplémentaire',
    yes: 'Oui',
    no: 'Non',
    score: 'Score NEWS2 total',
    bandLow: 'Risque clinique faible — surveillance habituelle',
    bandMedium: 'Risque clinique modéré — évaluation médicale urgente',
    bandHigh: 'Risque clinique élevé — intervention immédiate requise',
    reset: 'Réinitialiser les constantes',
    tasksTitle: 'Liste de contrôle de garde',
    tasksSub: 'Suivez vos étapes de vérification au lit du patient avant saisie au dossier.',
    addTaskPlaceholder: 'Ajouter un rappel de garde…',
    addTask: 'Ajouter',
    done: 'Fait',
    pending: 'En attente',
    noTasks: 'Aucun rappel de garde en attente.',
    moreTitle: 'Session mobile et contrôles de sécurité',
    facility: 'Établissement',
    role: 'Rôle autorisé',
    privacyNote: 'Le contenu de l’écran est automatiquement masqué dès le passage en arrière-plan.'
  }
} as const;

function computeNews2(rr: number, spo2: number, sbp: number, hr: number, temp: number, o2: boolean) {
  let total = 0;
  let singleThree = false;
  const add = (pts: number) => {
    total += pts;
    if (pts === 3) singleThree = true;
  };
  if (rr <= 8 || rr >= 25) add(3);
  else if (rr >= 21) add(2);
  else if (rr <= 11) add(1);

  if (spo2 <= 91) add(3);
  else if (spo2 <= 93) add(2);
  else if (spo2 <= 95) add(1);

  if (o2) add(2);

  if (sbp <= 90 || sbp >= 220) add(3);
  else if (sbp <= 100) add(2);
  else if (sbp <= 110) add(1);

  if (hr <= 40 || hr >= 131) add(3);
  else if (hr >= 111) add(2);
  else if (hr <= 50 || hr >= 91) add(1);

  if (temp <= 35.0) add(3);
  else if (temp >= 39.1) add(2);
  else if (temp <= 36.0 || temp >= 38.1) add(1);

  const band: 'low' | 'medium' | 'high' = total >= 7 ? 'high' : total >= 5 || singleThree ? 'medium' : 'low';
  return { total, band };
}

export function StaffHome({
  controller,
  locale,
  uuid,
  activeTab = 'work',
  workSlot,
  tasksSlot
}: {
  controller: MobileController;
  locale: Locale;
  uuid: () => string;
  activeTab?: StaffTab;
  workSlot?: React.ReactNode;
  tasksSlot?: React.ReactNode;
}) {
  const snap = useSnapshot(controller);
  const t = COPY[locale];
  const [rr, setRr] = useState('16');
  const [spo2, setSpo2] = useState('98');
  const [sbp, setSbp] = useState('120');
  const [hr, setHr] = useState('76');
  const [temp, setTemp] = useState('36.8');
  const [o2, setO2] = useState<'no' | 'yes'>('no');
  const [taskInput, setTaskInput] = useState('');
  const [tasks, setTasks] = useState<{ id: string; title: string; done: boolean }[]>([]);

  const news2 = useMemo(() => {
    const r = Number(rr), sp = Number(spo2), bp = Number(sbp), h = Number(hr), tp = Number(temp);
    if (![r, sp, bp, h, tp].every(Number.isFinite)) return null;
    return computeNews2(r, sp, bp, h, tp, o2 === 'yes');
  }, [rr, spo2, sbp, hr, temp, o2]);

  const addTask = () => {
    const cleaned = taskInput.trim();
    if (!cleaned) return;
    setTasks(prev => [{ id: uuid(), title: cleaned, done: false }, ...prev]);
    setTaskInput('');
  };

  if (activeTab === 'patients') {
    const tone = news2?.band === 'high' ? 'danger' : news2?.band === 'medium' ? 'warning' : 'success';
    const bandText = news2?.band === 'high' ? t.bandHigh : news2?.band === 'medium' ? t.bandMedium : t.bandLow;
    return (
      <Card title={t.patientsTitle} subtitle={t.patientsSub}>
        <View style={s.grid}>
          <View style={s.field}><Text style={s.label}>{t.rr}</Text><TextInput style={s.input} keyboardType="numeric" value={rr} onChangeText={setRr} /></View>
          <View style={s.field}><Text style={s.label}>{t.spo2}</Text><TextInput style={s.input} keyboardType="numeric" value={spo2} onChangeText={setSpo2} /></View>
          <View style={s.field}><Text style={s.label}>{t.sbp}</Text><TextInput style={s.input} keyboardType="numeric" value={sbp} onChangeText={setSbp} /></View>
          <View style={s.field}><Text style={s.label}>{t.hr}</Text><TextInput style={s.input} keyboardType="numeric" value={hr} onChangeText={setHr} /></View>
          <View style={s.field}><Text style={s.label}>{t.temp}</Text><TextInput style={s.input} keyboardType="decimal-pad" value={temp} onChangeText={setTemp} /></View>
        </View>
        <Text style={[s.label, { marginTop: 8 }]}>{t.o2}</Text>
        <Chips items={[{ id: 'no', label: t.no }, { id: 'yes', label: t.yes }]} active={o2} onSelect={setO2} />
        {news2 ? (
          <Note tone={tone}>
            {`${t.score}: ${news2.total} — ${bandText}`}
          </Note>
        ) : null}
        <Btn secondary label={t.reset} onPress={() => { setRr('16'); setSpo2('98'); setSbp('120'); setHr('76'); setTemp('36.8'); setO2('no'); }} />
      </Card>
    );
  }

  if (activeTab === 'tasks') {
    return (
      <>
        <Card title={t.tasksTitle} subtitle={t.tasksSub}>
          <TextInput
            style={s.input}
            placeholder={t.addTaskPlaceholder}
            placeholderTextColor={colors.muted}
            value={taskInput}
            onChangeText={setTaskInput}
            onSubmitEditing={addTask}
          />
          <Btn label={t.addTask} disabled={!taskInput.trim()} onPress={addTask} />
          {!tasks.length ? <P muted>{t.noTasks}</P> : tasks.map(item => (
            <View key={item.id} style={s.taskRow}>
              <Text style={[s.taskText, item.done && s.taskDone]}>{item.title}</Text>
              <Btn
                secondary
                label={item.done ? t.done : t.pending}
                onPress={() => setTasks(prev => prev.map(x => x.id === item.id ? { ...x, done: !x.done } : x))}
              />
            </View>
          ))}
        </Card>
        {tasksSlot}
      </>
    );
  }

  if (activeTab === 'more') {
    return (
      <Card title={t.moreTitle}>
        <Row label={t.facility} value={snap.facilityName ?? snap.scope ?? '—'} />
        <Row label={t.role} value={snap.role ?? '—'} />
        <Note>{t.privacyNote}</Note>
      </Card>
    );
  }

  return (
    <>
      {workSlot}
      <Card title={t.workTitle} subtitle={t.workSub}>
        <Note>{t.noServerWorklist}</Note>
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { width: '47%', minWidth: 130 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 4 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16
  },
  taskRow: {
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 10,
    marginTop: 10
  },
  taskText: { fontSize: 15, color: colors.text, fontWeight: '500' },
  taskDone: { textDecorationLine: 'line-through', color: colors.muted }
});
