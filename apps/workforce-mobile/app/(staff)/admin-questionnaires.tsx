import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, colors, type as typeScale } from '../../src/theme';
import { KMessage, KScreen, useKit, usePoll } from '../../src/g7/kit';
import { getQuestionnaires, updateQuestionnaire, type Questionnaire } from '../../src/g8/adminApi';

const S = {
  en: {
    eyebrow: 'Administration', title: 'Questionnaires', loading: 'Loading…', error: 'Could not load questionnaires.', empty: 'No questionnaires yet.',
    code: 'Code', titleField: 'Title', titleFr: 'Title (FR)', active: 'Active', save: 'Save', saving: 'Saving…', saved: 'Saved', cancel: 'Cancel',
    questions: 'questions', addQ: 'Add question', removeQ: 'Remove', moveUp: 'Up', moveDown: 'Down',
    qKey: 'Key (unique)', qType: 'Type', qLabel: 'Label', qOptions: 'Options (value=label, one per line)', qRequired: 'Required',
    showIf: 'Show only if…', conditionQuestion: 'Condition question', conditionValues: 'Allowed values (comma-separated)', appliesTo: 'Applies to', sex: 'Sex', male: 'Male', female: 'Female', any: 'Any',
    minAge: 'Min age', maxAge: 'Max age', escalate: 'Escalation', escalateLevel: 'Level', escalateValue: 'Triggering value',
    emergency: 'Emergency', veryUrgent: 'Very urgent', urgent: 'Urgent',
    noQuestions: 'No questions yet.', editQ: 'Edit question', done: 'Done',
  },
  fr: {
    eyebrow: 'Administration', title: 'Questionnaires', loading: 'Chargement…', error: 'Impossible de charger les questionnaires.', empty: 'Aucun questionnaire.',
    code: 'Code', titleField: 'Titre', titleFr: 'Titre (FR)', active: 'Actif', save: 'Enregistrer', saving: 'Enregistrement…', saved: 'Enregistré', cancel: 'Annuler',
    questions: 'questions', addQ: 'Ajouter une question', removeQ: 'Retirer', moveUp: 'Haut', moveDown: 'Bas',
    qKey: 'Clé (unique)', qType: 'Type', qLabel: 'Libellé', qOptions: 'Options (valeur=libellé, une par ligne)', qRequired: 'Obligatoire',
    showIf: 'Afficher seulement si…', conditionQuestion: 'Question de condition', conditionValues: 'Valeurs autorisées (séparées par des virgules)', appliesTo: 'S’applique à', sex: 'Sexe', male: 'Homme', female: 'Femme', any: 'Tous',
    minAge: 'Âge min.', maxAge: 'Âge max.', escalate: 'Escalade', escalateLevel: 'Niveau', escalateValue: 'Valeur déclenchante',
    emergency: 'Urgence', veryUrgent: 'Très urgent', urgent: 'Urgent',
    noQuestions: 'Aucune question.', editQ: 'Modifier la question', done: 'Terminé',
  },
};

const Q_TYPES = ['single', 'multi', 'yes_no', 'scale', 'number', 'text', 'textarea'];

type Q = { key: string; type: string; label: string; options?: Record<string, string>; required?: boolean; help?: string; min?: number; max?: number; show_if?: { key: string; in: string[] }; applies_to?: { sex?: 'male' | 'female'; min_age?: number; max_age?: number }; escalate?: Record<string, string[]> };

export default function AdminQuestionnaires() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const [items, setItems] = useState<Questionnaire[] | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Questionnaire | null>(null);
  const [title, setTitle] = useState('');
  const [titleFr, setTitleFr] = useState('');
  const [active, setActive] = useState(true);
  const [questions, setQuestions] = useState<Q[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draft, setDraft] = useState<Q>({ key: '', type: 'single', label: '', options: {}, required: false, show_if: undefined, applies_to: undefined, escalate: undefined });

  const load = useCallback(async () => {
    try { setItems(await getQuestionnaires()); setError(false); } catch { setError(true); }
  }, []);
  usePoll(load, 60_000);

  const open = (q: Questionnaire) => {
    setSelected(q);
    setTitle(q.title ?? '');
    setTitleFr(q.title_fr ?? '');
    setActive(!!q.is_active);
    setQuestions((q.questions ?? []) as Q[]);
    setSaved(false);
    setEditingIdx(null);
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await updateQuestionnaire(selected.id, { title, title_fr: titleFr || null, is_active: active, questions });
      setItems((prev) => (prev ?? []).map((q) => (q.id === selected.id ? updated : q)));
      setSelected(updated);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const startAdd = () => {
    setDraft({ key: '', type: 'single', label: '', options: {}, required: false, show_if: undefined, applies_to: undefined, escalate: undefined });
    setEditingIdx(-1);
  };

  const startEdit = (idx: number) => {
    const q = questions[idx];
    const opts: Record<string, string> = {};
    if (q.options && typeof q.options === 'object') Object.assign(opts, q.options);
    setDraft({ key: q.key, type: q.type, label: q.label, options: opts, required: !!q.required, help: q.help, min: q.min, max: q.max, show_if: q.show_if, applies_to: q.applies_to, escalate: q.escalate });
    setEditingIdx(idx);
  };

  const commitDraft = () => {
    const d: Q = { ...draft };
    if (!d.key.trim() || !d.label.trim()) return;
    // show_if
    if (d.show_if && d.show_if.key && d.show_if.key.trim()) {
      const vals = (d.show_if.in ?? []).map((v) => v.trim()).filter(Boolean);
      d.show_if = { key: d.show_if.key.trim(), in: vals.length ? vals : [] };
      if (!d.show_if.in.length) delete d.show_if;
    } else {
      delete d.show_if;
    }
    // applies_to
    if (d.applies_to) {
      const at: { sex?: 'male' | 'female'; min_age?: number; max_age?: number } = {};
      if (d.applies_to.sex === 'male' || d.applies_to.sex === 'female') at.sex = d.applies_to.sex;
      if (typeof d.applies_to.min_age === 'number' && !Number.isNaN(d.applies_to.min_age)) at.min_age = d.applies_to.min_age;
      if (typeof d.applies_to.max_age === 'number' && !Number.isNaN(d.applies_to.max_age)) at.max_age = d.applies_to.max_age;
      d.applies_to = Object.keys(at).length ? at : undefined;
      if (!d.applies_to) delete d.applies_to;
    }
    // escalate (only single/multi)
    if (!['single', 'multi'].includes(d.type)) {
      delete d.escalate;
    } else if (d.escalate) {
      const level = Object.keys(d.escalate)[0];
      const value = level ? (d.escalate[level]?.[0] ?? '') : '';
      if (level && value.trim()) {
        d.escalate = { [level]: value.split(',').map((v) => v.trim()).filter(Boolean) };
      } else {
        delete d.escalate;
      }
    }
    if (!d.options || Object.keys(d.options).length === 0) delete d.options;
    const next = [...questions];
    if (editingIdx === -1) next.push(d);
    else if (editingIdx !== null) next[editingIdx] = d;
    setQuestions(next);
    setEditingIdx(null);
  };

  const removeQ = (idx: number) => setQuestions((qs) => qs.filter((_, i) => i !== idx));
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...questions];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    setQuestions(next);
  };

  const inputStyle = { backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, color: k.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? colors.ink : k.p.imperial, marginBottom: 10 };

  // Options text helpers for the draft editor.
  const optionsToText = (opts?: Record<string, string>) => opts ? Object.entries(opts).map(([v, l]) => `${v}=${l}`).join('\n') : '';
  const textToOptions = (txt: string): Record<string, string> => {
    const out: Record<string, string> = {};
    txt.split('\n').forEach((line) => {
      const i = line.indexOf('=');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      else if (line.trim()) out[line.trim()] = line.trim();
    });
    return out;
  };

  return (
    <KScreen dark label={s.title}>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: typeScale.caption }}>{s.eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title, marginBottom: 12 }}>{s.title}</AppText>
      {error ? <KMessage k={k} text={s.error} error /> : null}
      {!items && !error ? <AppText color={k.muted}>{s.loading}</AppText> : null}
      {items && items.length === 0 ? <AppText color={k.muted}>{s.empty}</AppText> : null}
      {items?.map((q) => (
        <Pressable key={String(q.id)} onPress={() => open(q)}
          style={{ backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: selected?.id === q.id ? 2 : 0, borderColor: k.accent }}>
          <AppText weight="semibold" color={k.text} style={{ fontSize: typeScale.body }}>{q.title}</AppText>
          <AppText variant="caption" color={k.muted} style={{ fontSize: typeScale.caption }}>{s.code}: {q.code} · { (q.questions?.length ?? 0) } {s.questions} · {q.is_active ? '✓' : '—'}</AppText>
        </Pressable>
      ))}
      {selected ? (
        <ScrollView style={{ marginTop: 8, backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, borderRadius: 16, padding: 16, maxHeight: 600 }}>
          <AppText variant="caption" color={k.muted} style={{ fontSize: typeScale.caption, marginBottom: 6 }}>{s.code}: {selected.code}</AppText>
          <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.titleField}</AppText>
          <TextInput value={title} onChangeText={setTitle} style={inputStyle} placeholderTextColor={k.muted} accessibilityLabel={s.titleField} />
          <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.titleFr}</AppText>
          <TextInput value={titleFr} onChangeText={setTitleFr} style={inputStyle} placeholderTextColor={k.muted} accessibilityLabel={s.titleFr} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <AppText color={k.text}>{s.active}</AppText>
            <Switch value={active} onValueChange={setActive} accessibilityLabel={s.active} />
          </View>

          <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 6 }}>{s.questions} ({questions.length})</AppText>
          {questions.length === 0 ? <AppText color={k.muted} style={{ marginBottom: 10 }}>{s.noQuestions}</AppText> : null}
          {questions.map((q, idx) => (
            <View key={idx} style={{ backgroundColor: k.hc ? colors.glacier : k.p.imperial, borderRadius: 10, padding: 10, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <AppText weight="semibold" color={k.text} style={{ flex: 1, fontSize: typeScale.caption }}>{q.key} · {q.type}</AppText>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={s.moveUp} onPress={() => move(idx, -1)} style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center', borderRadius: 6, backgroundColor: k.p.slate }}><AppText variant="caption" color={k.p.glacier}>{s.moveUp}</AppText></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={s.moveDown} onPress={() => move(idx, 1)} style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center', borderRadius: 6, backgroundColor: k.p.slate }}><AppText variant="caption" color={k.p.glacier}>{s.moveDown}</AppText></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={s.editQ} onPress={() => startEdit(idx)} style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center', borderRadius: 6, backgroundColor: k.p.techBlue ?? k.p.signalBlue }}><AppText variant="caption" color={k.p.glacier}>{s.editQ}</AppText></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={s.removeQ} onPress={() => removeQ(idx)} style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center', borderRadius: 6, backgroundColor: k.p.danger }}><AppText variant="caption" color={k.p.glacier}>{s.removeQ}</AppText></Pressable>
                </View>
              </View>
              <AppText variant="caption" color={k.muted} style={{ fontSize: typeScale.caption, marginTop: 4 }}>{q.label}</AppText>
            </View>
          ))}

          {editingIdx !== null ? (
            <View style={{ backgroundColor: k.hc ? colors.glacier : k.p.imperial, borderRadius: 12, padding: 12, marginBottom: 10, gap: 8 }}>
              <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption }}>{s.qKey}</AppText>
              <TextInput value={draft.key} onChangeText={(v) => setDraft({ ...draft, key: v })} style={inputStyle} placeholderTextColor={k.muted} accessibilityLabel={s.qKey} />
              <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption }}>{s.qType}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {Q_TYPES.map((tp) => (
                  <Pressable key={tp} accessibilityRole="button" accessibilityLabel={tp} accessibilityState={{ selected: draft.type === tp }} onPress={() => setDraft({ ...draft, type: tp })}
                    style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8, backgroundColor: draft.type === tp ? k.p.techBlue : k.p.slate }}>
                    <AppText variant="caption" color={k.p.glacier}>{tp}</AppText>
                  </Pressable>
                ))}
              </View>
              <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption }}>{s.qLabel}</AppText>
              <TextInput value={draft.label} onChangeText={(v) => setDraft({ ...draft, label: v })} style={inputStyle} placeholderTextColor={k.muted} accessibilityLabel={s.qLabel} />
              {['single', 'multi'].includes(draft.type) ? (
                <>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption }}>{s.qOptions}</AppText>
                  <TextInput value={optionsToText(draft.options)} onChangeText={(v) => setDraft({ ...draft, options: textToOptions(v) })} style={[inputStyle, { minHeight: 80, textAlignVertical: 'top' }]} multiline placeholderTextColor={k.muted} accessibilityLabel={s.qOptions} />
                </>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Switch value={!!draft.required} onValueChange={(v) => setDraft({ ...draft, required: v })} accessibilityLabel={s.qRequired} />
                <AppText color={k.text}>{s.qRequired}</AppText>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Switch value={!!draft.show_if} onValueChange={(v) => setDraft({ ...draft, show_if: v ? { key: '', in: [] } : undefined })} accessibilityLabel={s.showIf} />
                <AppText color={k.text}>{s.showIf}</AppText>
              </View>
              {draft.show_if ? (
                <View style={{ marginBottom: 8 }}>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.conditionQuestion}</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {questions.filter((q) => q.key !== draft.key).map((q) => {
                      const on = draft.show_if?.key === q.key;
                      return (
                        <Pressable key={q.key} accessibilityRole="button" accessibilityLabel={q.key} accessibilityState={{ selected: on }} onPress={() => setDraft({ ...draft, show_if: { ...(draft.show_if ?? { key: '', in: [] }), key: q.key } })}
                          style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8, backgroundColor: on ? k.p.techBlue : k.p.slate }}>
                          <AppText variant="caption" color={k.p.glacier}>{q.key}</AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.conditionValues}</AppText>
                  <TextInput value={(draft.show_if.in ?? []).join(', ')}
                    onChangeText={(v) => setDraft({ ...draft, show_if: { ...(draft.show_if ?? { key: '', in: [] }), in: v.split(',').map((x) => x.trim()).filter(Boolean) } })}
                    style={inputStyle} placeholderTextColor={k.muted} />
                </View>
              ) : null}

              <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.appliesTo}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {['any', 'male', 'female'].map((sex) => {
                  const on = (sex === 'any' && !draft.applies_to?.sex) || draft.applies_to?.sex === sex;
                  return (
                    <Pressable key={sex} accessibilityRole="button" accessibilityLabel={sex === 'any' ? s.any : (sex === 'male' ? s.male : s.female)} accessibilityState={{ selected: on }} onPress={() => setDraft({ ...draft, applies_to: { ...(draft.applies_to ?? {}), sex: sex === 'any' ? undefined : (sex as 'male' | 'female') } })}
                      style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8, backgroundColor: on ? k.p.techBlue : k.p.slate }}>
                      <AppText variant="caption" color={k.p.glacier}>{sex === 'any' ? s.any : (sex === 'male' ? s.male : s.female)}</AppText>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.minAge}</AppText>
                  <TextInput value={draft.applies_to?.min_age != null ? String(draft.applies_to.min_age) : ''}
                    onChangeText={(v) => setDraft({ ...draft, applies_to: { ...(draft.applies_to ?? {}), min_age: v === '' ? undefined : Number(v) } })}
                    keyboardType="numeric" style={inputStyle} placeholderTextColor={k.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.maxAge}</AppText>
                  <TextInput value={draft.applies_to?.max_age != null ? String(draft.applies_to.max_age) : ''}
                    onChangeText={(v) => setDraft({ ...draft, applies_to: { ...(draft.applies_to ?? {}), max_age: v === '' ? undefined : Number(v) } })}
                    keyboardType="numeric" style={inputStyle} placeholderTextColor={k.muted} />
                </View>
              </View>

              {['single', 'multi'].includes(draft.type) ? (
                <View style={{ marginBottom: 8 }}>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.escalate}</AppText>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.escalateLevel}</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {['emergency', 'very_urgent', 'urgent'].map((lvl) => {
                      const currentLevel = draft.escalate ? Object.keys(draft.escalate)[0] : '';
                      const on = currentLevel === lvl;
                      return (
                        <Pressable key={lvl} accessibilityRole="button" accessibilityLabel={lvl === 'emergency' ? s.emergency : (lvl === 'very_urgent' ? s.veryUrgent : s.urgent)} accessibilityState={{ selected: on }} onPress={() => {
                          const val = draft.escalate && currentLevel ? (draft.escalate[currentLevel]?.[0] ?? '') : '';
                          setDraft({ ...draft, escalate: { [lvl]: val ? [val] : [] } });
                        }}
                          style={{ paddingHorizontal: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8, backgroundColor: on ? k.p.techBlue : k.p.slate }}>
                          <AppText variant="caption" color={k.p.glacier}>{lvl === 'emergency' ? s.emergency : (lvl === 'very_urgent' ? s.veryUrgent : s.urgent)}</AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                  <AppText variant="caption" weight="semibold" color={k.text} style={{ fontSize: typeScale.caption, marginBottom: 4 }}>{s.escalateValue}</AppText>
                  <TextInput value={draft.escalate ? (Object.values(draft.escalate)[0]?.[0] ?? '') : ''}
                    onChangeText={(v) => {
                      const lvl = draft.escalate ? (Object.keys(draft.escalate)[0] ?? 'urgent') : 'urgent';
                      setDraft({ ...draft, escalate: { [lvl]: v ? [v] : [] } });
                    }}
                    style={inputStyle} placeholderTextColor={k.muted} />
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={commitDraft} style={{ flex: 1, minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k.hc ? colors.ink : k.p.imperial }}>
                  <AppText weight="semibold" color={k.hc ? colors.white : k.p.glacier}>{s.done}</AppText>
                </Pressable>
                <Pressable onPress={() => setEditingIdx(null)} style={{ flex: 1, minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k.p.slate }}>
                  <AppText weight="semibold" color={k.p.glacier}>{s.cancel}</AppText>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable onPress={startAdd} style={{ minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k.p.techBlue, marginBottom: 12 }}>
              <AppText weight="semibold" color={k.p.glacier}>{s.addQ}</AppText>
            </Pressable>
          )}

          <Pressable onPress={save} disabled={saving}
            style={{ minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k.hc ? colors.ink : k.p.imperial, marginTop: 8 }}>
            <AppText weight="semibold" color={k.hc ? colors.white : k.p.glacier}>{saving ? s.saving : (saved ? s.saved : s.save)}</AppText>
          </Pressable>
        </ScrollView>
      ) : null}
    </KScreen>
  );
}
