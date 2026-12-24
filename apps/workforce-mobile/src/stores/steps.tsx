/** The step buttons of one line, with the small form a step may need. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, RowAction, type IconName } from '../components';
import { space } from '../theme';
import { Field, NoticeView, type Notice } from './kit';
import { REF, fieldText, type OpsItem } from './ops';

/**
 * One workflow step of an operations item, as listed in services/operations-core domain/ModuleCatalog.java.
 * `inputs` are what the person types; `keep` are required fields copied from the item as it is (OperationalRules.requiredFields).
 */
export type StepDef = {
  action: string; from: string[]; label: string; icon: IconName; allowed: boolean; tone?: 'secondary' | 'danger';
  inputs?: { key: string; label: string; hint?: string; free?: boolean }[]; keep?: string[]; ok: string;
};

/** Worded step buttons for one row, with the step's small form opened below when it needs input. */
export function ItemSteps({ item, steps, busy, notice, run, words }: {
  item: OpsItem; steps: StepDef[]; busy: boolean; notice: Notice;
  run: (item: OpsItem, step: StepDef, fields: Record<string, unknown>) => void;
  words: { required: string; badRef: string; cancel: string };
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [local, setLocal] = useState<string | null>(null);
  const shown = steps.filter((s) => s.allowed && s.from.includes(item.status));
  if (!shown.length) return null;
  const go = (s: StepDef) => {
    const fields: Record<string, unknown> = {};
    for (const k of s.keep ?? []) { const v = fieldText(item, k); if (v) fields[k] = v; }
    for (const i of s.inputs ?? []) {
      const v = (form[i.key] ?? '').trim();
      if (!v) { setLocal(words.required); return; }
      if (!i.free && !REF.test(v)) { setLocal(words.badRef); return; }
      fields[i.key] = v;
    }
    setLocal(null);
    run(item, s, fields);
  };
  const current = shown.find((s) => s.action === open);
  return (
    <View style={{ gap: space(2) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {shown.map((s) => (
          <RowAction key={s.action} label={s.label} icon={s.icon} disabled={busy}
            tone={open === s.action ? 'primary' : s.tone ?? 'secondary'}
            onPress={() => { if (s.inputs?.length) { setOpen(open === s.action ? null : s.action); setForm({}); setLocal(null); } else go(s); }} />
        ))}
      </View>
      {current ? (
        <View style={{ gap: space(2) }}>
          {(current.inputs ?? []).map((i) => (
            <Field key={i.key} label={i.label} hint={i.hint} value={form[i.key] ?? ''} autoCapitalize={i.free ? 'sentences' : 'characters'}
              onChangeText={(v) => setForm((f) => ({ ...f, [i.key]: v }))} />
          ))}
          {local ? <NoticeView notice={{ kind: 'problem', text: local }} /> : <NoticeView notice={notice} />}
          <Button label={current.label} onPress={() => go(current)} loading={busy} disabled={busy} />
          <Button variant="ghost" label={words.cancel} onPress={() => setOpen(null)} />
        </View>
      ) : null}
    </View>
  );
}
